// Het voorstel (onderwerp 30 op de roadmap, stap B): de app stelt een avond voor uit de voorraad, Marc kijkt hem na.
// Dezelfde regels als functions/wijnclub/domein/voorstel.py, met de gevallen in tests/gedeeld/regels.json onder
// `stelVoor`. De stappen staan daar uitgelegd; hier kort:
//
// 1. Wat mag: kleur, prijs, foto, tekst en minstens minFlessen flessen; niet buiten "drinken van en tot".
// 2. Wat voorgaat: voorkeur, restant, wat het langst ligt, en achteraan wat op de vorige avond niet uitverkocht raakte.
// 3. De mix per kleur, hoogstens één wijn per producent tenzij een kleur anders niet vol komt.
// 4. Minstens één wijn onder en één boven de prijsgrens, door de laatst gekozen wijn te wisselen.
// 5. Bubbels, wit, rosé, rood, zoet; daarbinnen licht tot vol, of van goedkoop naar duur.
// 6. De prijs van de kaart en alles wat er ligt. 7. Te weinig: een korter voorstel, of geen, met `tekort`.
import type { Huisregels } from './huisregels'
import type { Kleur, Volheid, Wijnkaart } from './types'

export const KLEUREN: readonly Kleur[] = ['bubbels', 'wit', 'rosé', 'rood', 'zoet']
const VOLHEID: readonly Volheid[] = ['licht', 'midden', 'vol']

/** Waarom een wijn in het voorstel staat. De zin voor Marc staat in REDEN_TEKST. */
export type VoorstelReden = 'voorkeur' | 'restant' | 'ligt_het_langst' | 'vult_de_mix'

const RANG: Record<VoorstelReden, number> = { voorkeur: 0, restant: 1, ligt_het_langst: 2, vult_de_mix: 3 }

/** Wat Marc bij een voorgestelde wijn leest (docs/schermteksten.md). */
export const REDEN_TEKST: Record<VoorstelReden, string> = {
  voorkeur: 'Jij wilde deze erop',
  restant: 'Was vorige keer op, nu weer aangevuld',
  ligt_het_langst: 'Ligt er het langst',
  vult_de_mix: 'Vult de mix aan',
}

export interface VoorstelWijn {
  kaartId: string
  prijs: number
  aantal: number
  volgorde: number
  reden: VoorstelReden
}

/** Te weinig in de voorraad: hoeveel wijnen er nodig waren, hoeveel er gevonden zijn, en wat per kleur ontbreekt. */
export interface Tekort {
  nodig: number
  gevonden: number
  kleuren: Partial<Record<Kleur, number>>
}

export interface Voorstel {
  wijnen: VoorstelWijn[]
  tekort: Tekort | null
}

/** Een kaart zoals het voorstel hem leest: de kaart in de voorraad, met het vinkje "Deze wil ik erop". */
export type VoorstelKaart = Pick<Wijnkaart, 'kaartId' | 'aangemaakt'> & Partial<Pick<Wijnkaart, 'kleur' | 'prijs' | 'flessen' | 'foto' | 'tekst' | 'drinken' | 'producent' | 'volheid' | 'voorkeur'>>

/** De vorige avond: per wijn de kaart en wat er na de avond over was. */
export interface VorigeAvond {
  wijnen: { kaartId?: string; voorraad: number }[]
}

const JAAR = /\b(19\d\d|2[01]\d\d)\b/g
const VANAF = /(?:vanaf|na)\s+(?:ongeveer\s+|circa\s+)?$/i

/** Van welk jaar tot welk jaar de wijn te drinken is, uit Marcs tekst bij "drinken" (zie voorstel.py). */
export function drinkvenster(drinken: unknown): [number | null, number | null] {
  if (typeof drinken !== 'string') return [null, null]
  const jaren = [...drinken.matchAll(JAAR)]
  if (jaren.length === 0) return [null, null]
  if (jaren.length >= 2) return [Number(jaren[0][1]), Number(jaren.at(-1)![1])]
  const j = jaren[0]
  return VANAF.test(drinken.slice(0, j.index)) ? [Number(j[1]), null] : [null, Number(j[1])]
}

function heel(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 0
}

function tekst(w: unknown): boolean {
  return typeof w === 'string' && w.trim() !== ''
}

function isKleur(k: unknown): k is Kleur {
  return (KLEUREN as readonly unknown[]).includes(k)
}

/** Stap 1: kan deze kaart in een voorstel? */
export function magMee(k: VoorstelKaart, regels: Pick<Huisregels, 'minFlessen'>, nu: string): boolean {
  if (!isKleur(k.kleur)) return false
  if (!(heel(k.prijs) && k.prijs > 0)) return false
  if (!(heel(k.flessen) && k.flessen >= regels.minFlessen)) return false
  if (!tekst(k.foto) || !tekst(k.tekst)) return false
  const jaar = Number(nu.slice(0, 4))
  const [van, tot] = drinkvenster(k.drinken)
  if (van !== null && jaar < van) return false
  if (tot !== null && jaar > tot) return false
  return true
}

function producent(k: VoorstelKaart): string | null {
  return typeof k.producent === 'string' && k.producent.trim() ? k.producent.trim().toLocaleLowerCase('nl') : null
}

function vergelijk(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

type Keuze = { k: VoorstelKaart & { kleur: Kleur; prijs: number; flessen: number }; reden: VoorstelReden }

/**
 * Het voorstel: de wijnen met kaartId, prijs, aantal, volgorde en reden, en `tekort` (null als er genoeg is).
 * `regels` zijn gecontroleerde huisregels (huisregels.ts). Geen willekeur: dezelfde invoer geeft hetzelfde voorstel.
 */
export function stelVoor(kaarten: readonly VoorstelKaart[], regels: Huisregels, vorigeAvond: VorigeAvond | null, nu: string): Voorstel {
  const vorige = new Map<string, number>()
  for (const w of vorigeAvond?.wijnen ?? []) if (typeof w.kaartId === 'string') vorige.set(w.kaartId, w.voorraad || 0)
  const reden = (k: VoorstelKaart): VoorstelReden => {
    if (k.voorkeur === true) return 'voorkeur'
    if (vorige.has(k.kaartId)) return vorige.get(k.kaartId)! <= 0 ? 'restant' : 'vult_de_mix'
    return 'ligt_het_langst'
  }

  // Stap 1 en 2.
  const rij: Keuze[] = kaarten
    .filter((k) => magMee(k, regels, nu))
    .map((k) => ({ k: k as Keuze['k'], reden: reden(k) }))
    .sort((a, b) => RANG[a.reden] - RANG[b.reden] || vergelijk(a.k.aangemaakt ?? '', b.k.aangemaakt ?? '') || vergelijk(a.k.kaartId, b.k.kaartId))

  // Stap 3: de mix.
  const gekozen: Keuze[] = []
  const producenten = new Set<string>()
  for (const kleur of KLEUREN) {
    const nodig = regels.mix[kleur] ?? 0
    const overgeslagen: Keuze['k'][] = []
    let genomen = 0
    for (const x of rij.filter((r) => r.k.kleur === kleur)) {
      if (genomen >= nodig) break
      const p = producent(x.k)
      if (p !== null && producenten.has(p)) {
        overgeslagen.push(x.k)
        continue
      }
      gekozen.push(x)
      genomen++
      if (p !== null) producenten.add(p)
    }
    for (const k of overgeslagen) {
      if (genomen >= nodig) break
      gekozen.push({ k, reden: 'vult_de_mix' })
      genomen++
    }
  }

  // Stap 4: de prijzen.
  const onder = (k: Keuze['k']) => k.prijs < regels.prijsgrens
  if (gekozen.length > 0) {
    const kanten = gekozen.map((x) => onder(x.k))
    // Een wijn met voorkeur blijft staan: Marc wilde hem erop.
    if ((kanten.every(Boolean) || !kanten.some(Boolean)) && gekozen.at(-1)!.reden !== 'voorkeur') {
      const laatste = gekozen.at(-1)!.k
      const al = new Set(gekozen.map((x) => x.k.kaartId))
      const bezet = new Set(gekozen.slice(0, -1).map((x) => producent(x.k)).filter((p): p is string => p !== null))
      const ander = rij.find((x) => {
        if (x.k.kleur !== laatste.kleur || al.has(x.k.kaartId) || onder(x.k) === onder(laatste)) return false
        const p = producent(x.k)
        return p === null || !bezet.has(p)
      })
      if (ander) gekozen[gekozen.length - 1] = { k: ander.k, reden: 'vult_de_mix' }
    }
  }

  // Stap 5: de volgorde.
  const opVolheid = new Set(KLEUREN.filter((kleur) => gekozen.filter((x) => x.k.kleur === kleur).every((x) => VOLHEID.includes(x.k.volheid as Volheid))))
  const vol = (k: Keuze['k']) => (opVolheid.has(k.kleur) ? VOLHEID.indexOf(k.volheid as Volheid) : 0)
  gekozen.sort(
    (a, b) =>
      KLEUREN.indexOf(a.k.kleur) - KLEUREN.indexOf(b.k.kleur) ||
      vol(a.k) - vol(b.k) ||
      a.k.prijs - b.k.prijs ||
      vergelijk(a.k.aangemaakt ?? '', b.k.aangemaakt ?? '') ||
      vergelijk(a.k.kaartId, b.k.kaartId),
  )

  // Stap 6 en 7.
  let wijnen: VoorstelWijn[] = gekozen.map((x, i) => ({ kaartId: x.k.kaartId, prijs: x.k.prijs, aantal: x.k.flessen, volgorde: i + 1, reden: x.reden }))
  let tekort: Tekort | null = null
  if (wijnen.length < regels.aantalWijnen) {
    const kleuren: Partial<Record<Kleur, number>> = {}
    for (const kleur of KLEUREN) {
      const mist = (regels.mix[kleur] ?? 0) - gekozen.filter((x) => x.k.kleur === kleur).length
      if (mist > 0) kleuren[kleur] = mist
    }
    tekort = { nodig: regels.aantalWijnen, gevonden: wijnen.length, kleuren }
    if (wijnen.length < regels.minimumWijnen) wijnen = []
  }
  return { wijnen, tekort }
}

const TELWOORD = ['geen', 'één', 'twee', 'drie', 'vier', 'vijf', 'zes', 'zeven', 'acht', 'negen', 'tien', 'elf', 'twaalf']

function telwoord(n: number): string {
  return TELWOORD[n] ?? String(n)
}

/**
 * Het tekort in gewone taal voor Marc (docs/schermteksten.md). Bijvoorbeeld "Er liggen maar drie wijnen klaar die
 * mee kunnen. Je wilde er zes." en "Er mist één wit en twee rood."
 */
export function tekortTekst(t: Tekort, geenVoorstel: boolean): string[] {
  const zinnen: string[] = []
  if (t.gevonden === 0) zinnen.push(`Er ligt geen wijn klaar die mee kan. Je wilde er ${telwoord(t.nodig)}.`)
  else zinnen.push(`Er ${t.gevonden === 1 ? 'ligt' : 'liggen'} maar ${telwoord(t.gevonden)} ${t.gevonden === 1 ? 'wijn' : 'wijnen'} klaar die mee ${t.gevonden === 1 ? 'kan' : 'kunnen'}. Je wilde er ${telwoord(t.nodig)}.`)
  const delen = KLEUREN.filter((k) => t.kleuren[k]).map((k) => `${telwoord(t.kleuren[k]!)} ${k}`)
  if (delen.length > 0) zinnen.push(`Er mist ${delen.length === 1 ? delen[0] : `${delen.slice(0, -1).join(', ')} en ${delen.at(-1)}`}.`)
  if (geenVoorstel) zinnen.push('Dat is te weinig voor een voorstel. Vul de voorraad aan, of plan de avond zelf.')
  return zinnen
}
