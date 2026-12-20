// Vanzelf plannen (onderwerp 30 op de roadmap, stap D): de app kondigt het voorstel zelf aan, tenzij Marc het
// tegenhoudt. Dezelfde regels als functions/wijnclub/domein/vanzelf.py, met de gevallen in tests/gedeeld/regels.json
// onder `vanzelf`. In het prototype doet de klok van de voorbeeldserver (kondigVanzelf) wat in AWS later de taak
// `kondig` doet; alleen met de schakelaar VANZELF.
import { DAG, inNederland, utcVanNederland } from './nederland'
import { waaromNietAankondigen, type Reden } from './regels'

export const STANDEN = ['vraag', 'doe-maar'] as const
export type Stand = (typeof STANDEN)[number]

/**
 * De vaste zin: één of meer regels, zonder link, met hoogstens één keer {wijnen}. Met twaalf namen van hoogstens 120
 * tekens erin blijft de aankondiging onder MAX_INLEIDING (2000), zodat ze altijd als inleiding past.
 */
export const MAX_ZIN = 500
export const PLEK = '{wijnen}'
const LINK = /https?:\/\/|www\./i

/** Met "Doe maar" komt het voorstel minstens twee dagen voor de avond: een dag bedenktijd en dan nog tijd. */
export const MIN_DAGEN_VOORAF = 2
export const BEDENKTIJD = DAG

/** De rust in Nederland: van 21:30 tot 9:00 gaat er geen melding uit en kondigt de app niets aan. */
const RUST_VAN = 21 * 60 + 30
const RUST_TOT = 9 * 60

/** Waarom de app niet zelf aankondigt, in deze volgorde; daarachter de redenen van waaromNietAankondigen. */
export const VANZELF_REDENEN = ['stand_vraag', 'geen_voorstel', 'tegengehouden', 'geen_zin', 'tekort', 'kaart_veranderd', 'rust'] as const
export type VanzelfReden = (typeof VANZELF_REDENEN)[number] | Reden

/** Waarom de stand terugging naar vraag. */
export const TERUG_REDENEN = ['tegengehouden', 'telling_klopte_niet', 'geen_voorraad', 'kaart_veranderd', 'tekort'] as const
export type TerugReden = (typeof TERUG_REDENEN)[number]
export interface TerugGezet {
  reden: TerugReden
  op: string
}
/** Na deze redenen van magVanzelf gaat de stand terug: de voorraad klopt niet meer met wat de app dacht. */
export const TERUG_NA: readonly TerugReden[] = ['tekort', 'kaart_veranderd']

const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/

/** Marcs vaste zin, zonder spaties eromheen; null als hij niet klopt. Leeg klopt ook niet. */
export function controleerZin(zin: unknown): string | null {
  if (typeof zin !== 'string') return null
  const schoon = zin.trim()
  if (!schoon || schoon.length > MAX_ZIN || LINK.test(schoon) || schoon.split(PLEK).length > 2) return null
  return schoon
}

/** "A", "A en B", "A, B en C". */
export function namen(korteNamen: readonly string[]): string {
  const rij = korteNamen.filter(Boolean)
  if (rij.length <= 1) return rij.join('')
  return `${rij.slice(0, -1).join(', ')} en ${rij[rij.length - 1]}`
}

/** Marcs zin, met op de plek van {wijnen} de namen in volgorde. Een zin zonder {wijnen} blijft zoals hij is. */
export function aankondiging(zin: string, korteNamen: readonly string[]): string {
  return zin.trim().split(PLEK).join(namen(korteNamen))
}

/**
 * De velden van stap D in de huisregels, gecontroleerd (zie controleerHuisregels in huisregels.ts). Alleen wat erin
 * stond, komt eruit; null als iets niet klopt. "Doe maar" kan alleen met een zin en minstens twee dagen vooraf.
 */
export function controleerVanzelf(h: Record<string, unknown>, dagenVooraf: number): { stand?: Stand; aankondiging?: string; terugGezet?: TerugGezet } | null {
  const uit: { stand?: Stand; aankondiging?: string; terugGezet?: TerugGezet } = {}
  if ('stand' in h) {
    if (!(STANDEN as readonly unknown[]).includes(h.stand)) return null
    uit.stand = h.stand as Stand
  }
  if ('aankondiging' in h) {
    const zin = controleerZin(h.aankondiging)
    if (zin === null) return null
    uit.aankondiging = zin
  }
  if ('terugGezet' in h) {
    const t = h.terugGezet
    if (typeof t !== 'object' || t === null || Array.isArray(t)) return null
    const r = t as Record<string, unknown>
    const sleutels = Object.keys(r).sort()
    if (sleutels.join(',') !== 'op,reden' || !(TERUG_REDENEN as readonly unknown[]).includes(r.reden)) return null
    if (typeof r.op !== 'string' || !UTC.test(r.op) || Number.isNaN(Date.parse(r.op))) return null
    uit.terugGezet = { reden: r.reden as TerugReden, op: r.op }
  }
  if (uit.stand === 'doe-maar' && (uit.aankondiging === undefined || dagenVooraf < MIN_DAGEN_VOORAF)) return null
  return uit
}

// ---- De tijd ----

function utc(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** Valt dit moment tussen 21:30 en 9:00 in Nederland? */
export function inRust(moment: string): boolean {
  const nl = inNederland(new Date(moment))
  const minuut = nl.uur * 60 + nl.minuut
  return minuut >= RUST_VAN || minuut < RUST_TOT
}

/** Het moment zelf, of in de rust het eerstvolgende 9:00 in Nederland. */
export function buitenRust(moment: string): string {
  if (!inRust(moment)) return moment
  const nl = inNederland(new Date(moment))
  const morgen = nl.uur * 60 + nl.minuut >= RUST_VAN
  // De datum van morgen in Nederland: middag van vandaag plus een dag, zodat een wissel van de klok niet uitmaakt.
  const dag = morgen ? inNederland(new Date(Date.parse(utcVanNederland(nl.jaar, nl.maand, nl.dag, 12, 0)) + DAG)) : nl
  return utcVanNederland(dag.jaar, dag.maand, dag.dag, RUST_TOT / 60, 0)
}

/**
 * Wanneer Marc het voorstel ziet (meldingOp) en wanneer de app aankondigt (kondigAanOp). De melding gaat niet uit in
 * de rust; de aankondiging volgt 24 uur na de melding en valt ook niet in de rust.
 */
export function momenten(gemaaktOp: string): { meldingOp: string; kondigAanOp: string } {
  const melding = buitenRust(gemaaktOp)
  return { meldingOp: melding, kondigAanOp: buitenRust(utc(Date.parse(melding) + BEDENKTIJD)) }
}

// ---- Mag de app aankondigen? ----

export interface VanzelfHuisregels {
  aan: boolean
  stand?: string
  aankondiging?: string
  aantalWijnen: number
  minFlessen: number
}

export interface VanzelfAvond {
  titel?: string
  openVan?: string
  openTot?: string
  levering: { brengen?: unknown; halen?: unknown }
  veilingEindtijd?: string
  wijnen: { kaartId?: string; voorraad: number }[]
  voorstel?: { gemaaktOp: string }
  tegengehouden?: string
}

export interface VanzelfKaart {
  kaartId: string
  flessen?: number
  prijs?: number
  geteldOp?: string
}

function kaartVeranderd(w: { voorraad: number }, k: VanzelfKaart | undefined, gemaaktOp: string, minFlessen: number): boolean {
  if (!k || !k.prijs || k.flessen === undefined || k.flessen === null) return true
  if (k.geteldOp && gemaaktOp && k.geteldOp > gemaaktOp) return true
  return (w.voorraad || 0) < minFlessen
}

/**
 * De redenen waarom de app dit concept nu niet zelf mag aankondigen, in een vaste volgorde. Leeg: het mag.
 * `schakelaar` is die van Aidan (VANZELF): uit doet de app nooit iets zelf.
 */
export function magVanzelf(
  huisregels: VanzelfHuisregels,
  avond: VanzelfAvond,
  kaarten: readonly VanzelfKaart[],
  a: { andereOpen: boolean; schakelaar: boolean; nu: string },
): VanzelfReden[] {
  const redenen: VanzelfReden[] = []
  if (!a.schakelaar || !huisregels.aan || huisregels.stand !== 'doe-maar') redenen.push('stand_vraag')
  if (!avond.voorstel) redenen.push('geen_voorstel')
  if (avond.tegengehouden) redenen.push('tegengehouden')
  if (controleerZin(huisregels.aankondiging) === null) redenen.push('geen_zin')
  if (avond.wijnen.length < (huisregels.aantalWijnen || 0)) redenen.push('tekort')
  const perKaart = new Map(kaarten.map((k) => [k.kaartId, k]))
  const gemaaktOp = avond.voorstel?.gemaaktOp ?? ''
  const minFlessen = huisregels.minFlessen || 1
  if (avond.wijnen.some((w) => w.kaartId && kaartVeranderd(w, perKaart.get(w.kaartId), gemaaktOp, minFlessen))) redenen.push('kaart_veranderd')
  if (inRust(a.nu)) redenen.push('rust')
  redenen.push(
    ...waaromNietAankondigen(
      { titel: avond.titel, openVan: avond.openVan, openTot: avond.openTot, levering: avond.levering, wijnen: avond.wijnen.length, veilingEindtijd: avond.veilingEindtijd },
      a.andereOpen,
      a.nu,
    ),
  )
  return redenen
}

/** De huisregels met de stand terug op vraag, en waarom en wanneer. Stond de stand al op vraag: ongewijzigd. */
export function terugNaarVraag<H extends { stand?: string; terugGezet?: TerugGezet }>(huisregels: H, reden: TerugReden, nu: string): H {
  if (!(TERUG_REDENEN as readonly string[]).includes(reden)) throw new Error('onbekende reden')
  if (huisregels.stand !== 'doe-maar') return huisregels
  return { ...huisregels, stand: 'vraag', terugGezet: { reden, op: nu } }
}

/**
 * Waarom de klok een voorstel niet aankondigde: een reden van magVanzelf, of tijd_buiten_avond als aankondigen daarna
 * nog niet kon (een wijn van een avond die vanzelf loopt, staat op een tijd buiten de avond; stap C).
 */
export type NietVanzelf = VanzelfReden | 'tijd_buiten_avond'

/** Wat Marc leest als de app niet zelf aankondigde, of terugging naar Vraag mij eerst. */
export const VANZELF_TEKST: Record<NietVanzelf | TerugReden, string> = {
  stand_vraag: 'Je huisregels staan op Vraag mij eerst.',
  geen_voorstel: 'Deze avond begon je zelf; die kondigt de app nooit aan.',
  tegengehouden: 'Je hield het voorstel tegen.',
  geen_zin: 'Er is geen vaste zin voor de aankondiging.',
  tekort: 'Er staan minder wijnen op dan je huisregels vragen.',
  kaart_veranderd: 'Een kaart is veranderd sinds het voorstel: opnieuw geteld, zonder prijs, of te weinig flessen.',
  rust: 'Het is rust: tussen 21:30 en 9:00 kondigt de app niets aan.',
  telling_klopte_niet: 'Je telde een kaart van de vorige avond opnieuw.',
  geen_voorraad: 'Een wijn kon niet op tafel: er waren geen flessen.',
  andere_avond: 'Er is al een avond aangekondigd of open.',
  geen_titel: 'De avond heeft geen titel.',
  geen_tijd: 'Begin of einde ontbreekt.',
  tijd_omgekeerd: 'Het einde ligt voor het begin.',
  begin_voorbij: 'Het begin is al voorbij.',
  geen_levering: 'Brengen of halen ontbreekt.',
  geen_wijn: 'Er staat geen wijn op.',
  hamer_buiten_avond: 'De hamer van de veiling valt niet binnen de avond.',
  tijd_buiten_avond: 'Een wijn staat op een tijd buiten de avond.',
}
