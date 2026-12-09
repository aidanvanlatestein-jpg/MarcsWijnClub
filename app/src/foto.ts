// Een foto van het etiket verkleinen in de browser, voordat hij de telefoon verlaat. Zie hoofdstuk 5 van de
// bouwspecificatie ("Een etiket lezen", "Uploads zijn een risico").
//
// Elke gekozen foto wordt opnieuw geschreven als JPEG van hoogstens 1600 px aan de lange kant. Zo is hij klein
// genoeg voor de upload (hoogstens 5 MB), en verdwijnen de locatie en andere gegevens uit de foto. De fles blijft
// rechtop: createImageBitmap draait de foto zoals de camera hem bedoelde (imageOrientation: 'from-image').

/** De lange kant van de verkleinde foto, in pixels. */
export const MAX_ZIJDE = 1600
/** De ruwe controle vóór het verkleinen: een foto van een telefoon is zelden groter. */
export const MAX_RUW = 20_000_000
/** De kwaliteit van de JPEG: scherp genoeg voor kleine letters op een etiket. */
export const KWALITEIT = 0.85

export class FotoFout extends Error {}

export const KAN_NIET_OPENEN = 'Deze foto kan de app niet openen. Maak een nieuwe foto of kies een JPEG.'
export const GEEN_FOTO = 'Kies een foto, zoals een JPEG, van hoogstens 20 MB.'

/**
 * De maat van de verkleinde foto: de lange kant hoogstens `max`, de verhouding blijft. Een kleinere foto blijft
 * even groot; hij wordt nooit vergroot. Hele pixels, minstens 1.
 */
export function nieuweMaat(breedte: number, hoogte: number, max: number = MAX_ZIJDE): { breedte: number; hoogte: number } {
  if (!(breedte > 0 && hoogte > 0 && Number.isFinite(breedte) && Number.isFinite(hoogte))) throw new FotoFout(KAN_NIET_OPENEN)
  const factor = Math.min(1, max / Math.max(breedte, hoogte))
  return { breedte: Math.max(1, Math.round(breedte * factor)), hoogte: Math.max(1, Math.round(hoogte * factor)) }
}

/** De ruwe controle op het gekozen bestand: een afbeelding van hoogstens 20 MB. Een melding in de je-vorm, of null. */
export function controleerKeuze(bestand: { type: string; size: number }): string | null {
  // Een SVG is een tekening met mogelijk script erin, geen foto.
  if (!bestand.type.startsWith('image/') || bestand.type === 'image/svg+xml' || bestand.size <= 0 || bestand.size > MAX_RUW) return GEEN_FOTO
  return null
}

/**
 * Maakt van de gekozen foto een JPEG van hoogstens MAX_ZIJDE px. Lukt het openen niet, bijvoorbeeld een HEIC in
 * een browser die dat niet kan lezen, dan een FotoFout met een melding in de je-vorm.
 */
export async function verklein(bestand: Blob): Promise<Blob> {
  let beeld: ImageBitmap
  try {
    beeld = await createImageBitmap(bestand, { imageOrientation: 'from-image' })
  } catch {
    throw new FotoFout(KAN_NIET_OPENEN)
  }
  try {
    const maat = nieuweMaat(beeld.width, beeld.height)
    const doek = document.createElement('canvas')
    doek.width = maat.breedte
    doek.height = maat.hoogte
    const tekenen = doek.getContext('2d')
    if (!tekenen) throw new FotoFout(KAN_NIET_OPENEN)
    tekenen.drawImage(beeld, 0, 0, maat.breedte, maat.hoogte)
    const uit = await new Promise<Blob | null>((klaar) => doek.toBlob(klaar, 'image/jpeg', KWALITEIT))
    if (!uit || uit.type !== 'image/jpeg') throw new FotoFout(KAN_NIET_OPENEN)
    return uit
  } finally {
    beeld.close()
  }
}
