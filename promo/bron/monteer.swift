// Voegt de beelden (jpg met tijdstempels) en de geluidsband samen tot een H.264-mp4 op 30 beelden per seconde.
// Er is geen ffmpeg met H.264 nodig: dit gebruikt AVFoundation van macOS.
// Bouwen: swiftc -O monteer.swift -o monteer
// Gebruik: ./monteer <opnamemap> <geluid.wav> <uit.mp4> [beginSec]
import AVFoundation
import Foundation

let args = CommandLine.arguments
let map = args[1], wavPad = args[2], uitPad = args[3]
let beginSec = args.count > 4 ? Double(args[4])! : 0
let fps: Int32 = 30
let W = 1080, H = 1920

struct Beeld: Decodable { let t: Double; let f: String }
struct Tijdlijn: Decodable { let beelden: [Beeld] }
let tl = try! JSONDecoder().decode(Tijdlijn.self, from: Data(contentsOf: URL(fileURLWithPath: "\(map)/tijdlijn.json")))
let t0 = tl.beelden[0].t
let tijden = tl.beelden.map { $0.t - t0 }
let duur = tijden.last! + 0.2 - beginSec
let aantal = Int(duur * Double(fps))

try? FileManager.default.removeItem(atPath: uitPad)
let writer = try! AVAssetWriter(outputURL: URL(fileURLWithPath: uitPad), fileType: .mp4)
let video = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 6_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
                                    AVVideoMaxKeyFrameIntervalKey: 60, AVVideoExpectedSourceFrameRateKey: fps],
])
video.expectsMediaDataInRealTime = false
let adapter = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H,
])
let audio = AVAssetWriterInput(mediaType: .audio, outputSettings: [
  AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000,
])
audio.expectsMediaDataInRealTime = false
writer.add(video); writer.add(audio)
writer.startWriting()
writer.startSession(atSourceTime: .zero)

func laad(_ f: String) -> CGImage {
  let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: "\(map)/beelden/\(f)") as CFURL, nil)!
  return CGImageSourceCreateImageAtIndex(src, 0, nil)!
}

// Beeld en geluid worden tegelijk aangeboden; anders wacht de writer op het andere spoor en loopt hij vast.
var vorigBestand = "", vorigBeeld: CGImage? = nil
var j = 0, i = 0
let groep = DispatchGroup()
groep.enter(); groep.enter()
video.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
  while video.isReadyForMoreMediaData {
    if i >= aantal { video.markAsFinished(); groep.leave(); return }
    // per uitvoerbeeld: het laatste opgenomen beeld op of vóór dit moment
    let t = beginSec + Double(i) / Double(fps)
    while j + 1 < tijden.count && tijden[j + 1] <= t { j += 1 }
    let f = tl.beelden[j].f
    if f != vorigBestand { vorigBeeld = laad(f); vorigBestand = f }
    var pb: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, adapter.pixelBufferPool!, &pb)
    CVPixelBufferLockBaseAddress(pb!, [])
    let ctx = CGContext(data: CVPixelBufferGetBaseAddress(pb!), width: W, height: H, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pb!),
                        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
    ctx.interpolationQuality = .high
    ctx.draw(vorigBeeld!, in: CGRect(x: 0, y: 0, width: W, height: H))
    CVPixelBufferUnlockBaseAddress(pb!, [])
    adapter.append(pb!, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: fps))
    if i % 300 == 0 { print("beeld", i, "van", aantal) }
    i += 1
  }
}

let wav = AVURLAsset(url: URL(fileURLWithPath: wavPad))
let reader = try! AVAssetReader(asset: wav)
reader.timeRange = CMTimeRange(start: CMTime(seconds: beginSec, preferredTimescale: 44100), duration: CMTime(seconds: duur, preferredTimescale: 44100))
let out = AVAssetReaderTrackOutput(track: wav.tracks(withMediaType: .audio)[0], outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM])
reader.add(out)
reader.startReading()
audio.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
  while audio.isReadyForMoreMediaData {
    guard let sb = out.copyNextSampleBuffer() else { audio.markAsFinished(); groep.leave(); return }
    // tijdstempels verschuiven zodat het geluid op 0 begint, gelijk met het beeld
    var timing = CMSampleTimingInfo()
    CMSampleBufferGetSampleTimingInfo(sb, at: 0, timingInfoOut: &timing)
    timing.presentationTimeStamp = CMTimeSubtract(timing.presentationTimeStamp, CMTime(seconds: beginSec, preferredTimescale: 44100))
    var nieuw: CMSampleBuffer?
    CMSampleBufferCreateCopyWithNewTiming(allocator: nil, sampleBuffer: sb, sampleTimingEntryCount: 1, sampleTimingArray: &timing, sampleBufferOut: &nieuw)
    audio.append(nieuw!)
  }
}
groep.wait()

let klaar = DispatchSemaphore(value: 0)
writer.finishWriting { klaar.signal() }
klaar.wait()
if writer.status != .completed {
  print("mislukt:", writer.error?.localizedDescription ?? "onbekend")
  exit(1)
}
print("klaar", String(format: "%.1f s", duur))
