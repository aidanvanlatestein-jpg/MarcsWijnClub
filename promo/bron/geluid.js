// Maakt de geluidsband: een eigen instrumentale hiphopbeat (90 BPM) en geluidjes op de gebeurtenissen.
// Alles wordt hier gesynthetiseerd; er zitten geen samples of muziek van anderen in.
// Gebruik: node geluid.js <tijdlijn.json> <uit.wav>
const fs = require('fs')
const [, , tijdlijnPad, uitPad] = process.argv
const tl = JSON.parse(fs.readFileSync(tijdlijnPad, 'utf8'))
const t0 = tl.beelden[0].t
const duur = tl.beelden[tl.beelden.length - 1].t - t0 + 0.2
const ev = tl.gebeurd.map((g) => ({ soort: g.soort, t: g.t - t0 }))
const tijdVan = (soort, n = 0) => ev.filter((e) => e.soort === soort)[n]?.t

const SR = 44100
const N = Math.ceil(duur * SR)
const L = new Float32Array(N), R = new Float32Array(N)
let zaad = 12345
const ruis = () => { zaad = (zaad * 1103515245 + 12345) & 0x7fffffff; return zaad / 0x3fffffff - 1 }
const voeg = (i, l, r = l) => { if (i >= 0 && i < N) { L[i] += l; R[i] += r } }

// --- instrumenten ---
function kick(t, v = 1) {
  const s = Math.floor(t * SR); let fase = 0
  for (let i = 0; i < 0.45 * SR; i++) {
    const x = i / SR, f = 45 + 75 * Math.exp(-x * 28)
    fase += 2 * Math.PI * f / SR
    voeg(s + i, Math.sin(fase) * Math.exp(-x * 7) * v * 0.9)
  }
}
function snare(t, v = 1) {
  const s = Math.floor(t * SR); let hp = 0, vorig = 0
  for (let i = 0; i < 0.3 * SR; i++) {
    const x = i / SR, n = ruis()
    hp = 0.85 * (hp + n - vorig); vorig = n
    const a = Math.exp(-x * 16) * v
    const toon = Math.sin(2 * Math.PI * 185 * x) * Math.exp(-x * 30)
    voeg(s + i, (hp * 0.32 + toon * 0.25) * a * 0.9, (hp * 0.36 + toon * 0.25) * a * 0.9)
  }
}
function hat(t, v = 1, open = false) {
  const s = Math.floor(t * SR); let hp = 0, vorig = 0
  const len = open ? 0.22 : 0.05
  for (let i = 0; i < len * SR; i++) {
    const x = i / SR, n = ruis()
    hp = 0.6 * (hp + n - vorig); vorig = n
    const a = Math.exp(-x * (open ? 14 : 70)) * v * 0.12
    voeg(s + i, hp * a * 0.8, hp * a)
  }
}
function bas(t, f, lengte, v = 1) {
  const s = Math.floor(t * SR)
  for (let i = 0; i < lengte * SR; i++) {
    const x = i / SR
    const a = Math.min(1, x * 200) * Math.min(1, (lengte - x) * 30) * v * 0.32
    voeg(s + i, (Math.sin(2 * Math.PI * f * x) + 0.25 * Math.sin(4 * Math.PI * f * x)) * a)
  }
}
function toets(t, f, lengte, v = 1, pan = 0) {
  // Elektrische piano: sinus met wat boventonen en tremolo
  const s = Math.floor(t * SR)
  for (let i = 0; i < (lengte + 0.6) * SR; i++) {
    const x = i / SR
    const los = x > lengte ? Math.exp(-(x - lengte) * 6) : 1
    const a = Math.min(1, x * 120) * Math.exp(-x * 1.1) * los * v * 0.055
    const trem = 1 + 0.12 * Math.sin(2 * Math.PI * 4.5 * x)
    const golf = Math.sin(2 * Math.PI * f * x) + 0.35 * Math.sin(4 * Math.PI * f * x) * Math.exp(-x * 4) + 0.08 * Math.sin(6 * Math.PI * f * x) * Math.exp(-x * 8)
    voeg(s + i, golf * a * trem * (1 - pan * 0.5), golf * a * trem * (1 + pan * 0.5))
  }
}
const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12)

// --- geluidjes ---
function klik(t, v = 1) {
  const s = Math.floor(t * SR)
  for (let i = 0; i < 0.03 * SR; i++) { const x = i / SR; voeg(s + i, (Math.sin(2 * Math.PI * 1500 * x) * 0.5 + ruis() * 0.3) * Math.exp(-x * 180) * 0.45 * v) }
}
function sluiter(t) {
  for (const d of [0, 0.07]) {
    const s = Math.floor((t + d) * SR)
    for (let i = 0; i < 0.06 * SR; i++) { const x = i / SR; voeg(s + i, ruis() * Math.exp(-x * 60) * 0.35) }
  }
}
function sweep(t, f1, f2, lengte, v = 1) {
  const s = Math.floor(t * SR); let fase = 0
  for (let i = 0; i < lengte * SR; i++) {
    const x = i / SR, f = f1 + (f2 - f1) * (x / lengte)
    fase += 2 * Math.PI * f / SR
    voeg(s + i, Math.sin(fase) * Math.sin(Math.PI * x / lengte) * 0.22 * v)
  }
}
function woesj(t, lengte = 0.5, v = 1) {
  const s = Math.floor(t * SR); let lp = 0
  for (let i = 0; i < lengte * SR; i++) {
    const x = i / SR, k = 0.02 + 0.3 * Math.sin(Math.PI * x / lengte)
    lp += k * (ruis() - lp)
    const a = Math.sin(Math.PI * x / lengte) * 0.5 * v
    voeg(s + i, lp * a * (1 - x / lengte), lp * a * (x / lengte))
  }
}
function bel(t, f, v = 1) {
  const s = Math.floor(t * SR)
  for (let i = 0; i < 1.4 * SR; i++) {
    const x = i / SR
    const a = Math.min(1, x * 400) * Math.exp(-x * 3.2) * 0.14 * v
    voeg(s + i, (Math.sin(2 * Math.PI * f * x) + 0.3 * Math.sin(2 * Math.PI * f * 2.76 * x) * Math.exp(-x * 6)) * a)
  }
}

// --- de beat ---
const BPM = 90, tel = 60 / BPM, stap = tel / 4, maat = tel * 4
const zwaai = 0.055 // swing op de oneven zestienden
const drumBegin = tijdVan('kaart', 0) + 3.35 // als de telefoon verschijnt
const drumEind = tijdVan('kaart', 1) ?? duur // slotkaart: drums stil
// Akkoorden: Fmaj9 – Em7 – Dm9 – Cmaj7 (midi)
const akkoorden = [
  { bas: 41, noten: [57, 60, 64, 67] },
  { bas: 40, noten: [55, 59, 62, 67] },
  { bas: 38, noten: [57, 60, 64, 65] },
  { bas: 36, noten: [55, 59, 64, 67] },
]
const KICK = [0, 7, 10], SNARE = [4, 12]
for (let m = 0; m * maat < duur; m++) {
  const tm = m * maat
  const ak = akkoorden[m % 4]
  ak.noten.forEach((n, j) => toets(tm + j * 0.012, hz(n), tel * 2.2, 1, j % 2 ? 0.4 : -0.4))
  ak.noten.slice(1).forEach((n, j) => toets(tm + tel * 2.5 + j * 0.01, hz(n + 12), tel * 0.8, 0.45, j % 2 ? -0.5 : 0.5))
  for (let st = 0; st < 16; st++) {
    const t = tm + st * stap + (st % 2 ? zwaai : 0)
    if (t < drumBegin - 0.01 || t >= drumEind) continue
    if (KICK.includes(st)) { kick(t, st === 0 ? 1 : 0.8); bas(t, hz(ak.bas), st === 0 ? tel * 1.6 : tel * 0.7) }
    if (SNARE.includes(st)) snare(t, 1)
    if (st % 2 === 0) hat(t, st % 4 === 0 ? 1 : 0.7)
    else if (st === 15 && m % 2 === 1) hat(t, 0.6, true)
  }
}
// slotakkoord
akkoorden[0].noten.forEach((n, j) => toets(drumEind + j * 0.03, hz(n), 3, 1.1, j % 2 ? 0.4 : -0.4))
bas(drumEind, hz(akkoorden[0].bas), 2.6, 0.8)

// plaatgeruis
for (let i = 0; i < N; i++) {
  if (ruis() > 0.9993) { const k = ruis() * 0.05; for (let j = 0; j < 30; j++) voeg(i + j, k * Math.exp(-j / 6)) }
  voeg(i, ruis() * 0.0025)
}

// --- geluidjes op de gebeurtenissen ---
for (const e of ev) {
  switch (e.soort) {
    case 'tik': klik(e.t); break
    case 'sluiter': sluiter(e.t + 0.02); break
    case 'toets': klik(e.t, 0.25); break
    case 'plak': sweep(e.t, 700, 1100, 0.06, 0.6); break
    case 'stuur': sweep(e.t, 420, 980, 0.11, 1); break
    case 'plop': sweep(e.t, 650, 380, 0.07, 0.9); break
    case 'woesj': woesj(e.t - 0.05, 0.55, 0.8); break
    case 'wissel': woesj(e.t - 0.1, 0.4, 0.45); break
    case 'kaart': if (e.t > 1) woesj(e.t - 0.1, 0.6, 0.7); break
    case 'betaald': bel(e.t + 0.15, 1318.5); bel(e.t + 0.28, 1975.5, 0.8); break
  }
}

// mengen: zachte begrenzer, in- en uitfaden
const uitfade = 2.2
let piek = 0
for (let i = 0; i < N; i++) {
  const x = i / SR
  const g = Math.min(1, x / 0.6) * Math.min(1, (duur - x) / uitfade)
  L[i] = Math.tanh(L[i] * 1.1) * g * 0.85
  R[i] = Math.tanh(R[i] * 1.1) * g * 0.85
  piek = Math.max(piek, Math.abs(L[i]), Math.abs(R[i]))
}
const buf = Buffer.alloc(44 + N * 4)
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8); buf.write('fmt ', 12)
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24)
buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40)
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4)
  buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4)
}
fs.writeFileSync(uitPad, buf)
console.log('geluid', duur.toFixed(2), 's, piek', piek.toFixed(2))
