// De voorraad telt mee (onderwerp 30 op de roadmap, stap A). Dezelfde regels als functions/wijnclub/domein/voorraad.py,
// met de gevallen in tests/gedeeld/regels.json onder `voorraad`.
//
// Een kaart kan een aantal flessen en een prijs dragen. Klaarzetten haalt het aantal van de kaart af; wat na het
// sluiten over is, komt terug. Een kaart zonder `flessen` telt niet: dat is nooit een fout. Het aantal op de kaart is
// wat Marc nog vrij heeft; wat op een avond klaarstaat, telt daar niet meer mee.
import { leesEuro } from './regels'

/** Zoveel flessen kan een kaart hoogstens tellen (MAX_VOORRAAD in domein/wijnen.py). */
export const MAX_VOORRAAD = 999
/** € 1000 per fles, in hele centen (MAX_PRIJS in domein/wijnen.py). */
export const MAX_PRIJS = 100_000

/** Het deel van een kaart dat telt. */
export interface Telling {
  flessen?: number | null
  prijs?: number | null
}

function heel(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0
}

/** Het aantal flessen op de kaart, of null als de kaart niet telt. */
export function vrij(kaart: Telling): number | null {
  return heel(kaart.flessen) ? kaart.flessen : null
}

/** Mag Marc `aantal` flessen van deze kaart klaarzetten? Hoogstens wat er ligt; een kaart die niet telt, mag altijd. */
export function magKlaarzetten(kaart: Telling, aantal: number): boolean {
  const erLigt = vrij(kaart)
  return erLigt === null || aantal <= erLigt
}

function bij(kaart: Telling, verschil: number): number | null {
  const erLigt = vrij(kaart)
  return erLigt === null ? null : Math.max(0, erLigt + verschil)
}

/** Het nieuwe aantal op de kaart als Marc `aantal` flessen klaarzet. Nooit onder 0; null als de kaart niet telt. */
export function naKlaarzetten(kaart: Telling, aantal: number): number | null {
  return bij(kaart, -aantal)
}

/** Het nieuwe aantal op de kaart als het aantal van een klaargezette wijn van `was` naar `wordt` gaat. */
export function naWijzigen(kaart: Telling, was: number, wordt: number): number | null {
  return bij(kaart, was - wordt)
}

/** Het nieuwe aantal op de kaart als Marc een wijn met `aantal` flessen van de avond haalt: ze komen terug. */
export function naWeghalen(kaart: Telling, aantal: number): number | null {
  return bij(kaart, aantal)
}

/** Het nieuwe aantal op de kaart na het sluiten van de avond: wat niet verkocht is (`rest`), komt terug. */
export function naSluiten(kaart: Telling, rest: number): number | null {
  return bij(kaart, rest)
}

/**
 * `flessen` en `prijs` van een kaart, gecontroleerd. `flessen` is 0 tot en met MAX_VOORRAAD, `prijs` hele centen van 1
 * tot en met MAX_PRIJS. Beide optioneel; null haalt de waarde weg. Alles daarbuiten is een fout, geen stille correctie.
 * Andere velden kijkt deze regel niet na.
 */
export function controleerTelling(inhoud: unknown): { telling: Telling } | { fout: true } {
  if (typeof inhoud !== 'object' || inhoud === null || Array.isArray(inhoud)) return { fout: true }
  const bron = inhoud as Record<string, unknown>
  const telling: Telling = {}
  for (const [veld, van, tot] of [['flessen', 0, MAX_VOORRAAD], ['prijs', 1, MAX_PRIJS]] as const) {
    if (!(veld in bron)) continue
    const waarde = bron[veld]
    if (waarde !== null && !(heel(waarde) && waarde >= van && waarde <= tot)) return { fout: true }
    telling[veld] = waarde as number | null
  }
  return { telling }
}

/** "12 flessen · € 12,50", "1 fles", "€ 12,50" of "niet geteld": wat de voorraad bij een kaart zegt. */
export function telRegel(kaart: Telling, euro: (centen: number) => string): string {
  const n = vrij(kaart)
  const delen: string[] = []
  if (n !== null) delen.push(`${n} ${n === 1 ? 'fles' : 'flessen'}`)
  else delen.push('niet geteld')
  if (heel(kaart.prijs) && kaart.prijs > 0) delen.push(euro(kaart.prijs))
  return delen.join(' · ')
}

/**
 * Wat Marc typte bij het aantal en de prijs van een kaart. Leeg mag: dan telt de kaart niet of heeft hij geen prijs.
 * Anders binnen de grenzen van controleerTelling; daarbuiten een melding, geen stille correctie.
 */
export function leesTelInvoer(flessen: string, prijs: string): { flessen?: number; prijs?: number } | { fout: string } {
  const uit: { flessen?: number; prijs?: number } = {}
  if (flessen.trim()) {
    if (!/^\d{1,3}$/.test(flessen.trim())) return { fout: `Het aantal klopt niet. Schrijf een heel getal van 0 tot en met ${MAX_VOORRAAD}.` }
    uit.flessen = Number(flessen.trim())
  }
  if (prijs.trim()) {
    const centen = leesEuro(prijs)
    if (!centen || centen > MAX_PRIJS) return { fout: 'De prijs klopt niet. Schrijf hem als 10,50.' }
    uit.prijs = centen
  }
  return uit
}
