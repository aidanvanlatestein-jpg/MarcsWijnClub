// De huisregels (onderwerp 30 op de roadmap, stap B): hoe Marc een avond wil als de app hem voorstelt. Dezelfde
// controle als functions/wijnclub/domein/huisregels.py, met de gevallen in tests/gedeeld/regels.json onder
// `controleerHuisregels`. In het prototype staan de huisregels in de voorbeeldserver (ServerStaat.huisregels); in AWS
// komen ze als één rij in de tabel instellingen (deel 2, nog niet gebouwd).
import type { Kleur, Levering } from './types'
import { MAX_PRIJS, MAX_VOORRAAD } from './voorraad'
import { KLEUREN } from './voorstel'

export const WEEKDAGEN = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'] as const
export type Weekdag = (typeof WEEKDAGEN)[number]

export const MIN_DUUR = 30
export const MAX_DUUR = 720
export const MAX_WIJNEN = 12
export const MAX_DAGEN_VOORAF = 6
/** Zoals een titel van een avond (MAX_TITEL in domein/avond.py). */
export const MAX_TITEL = 120
export const MAX_WAAR = 120

export interface Huisregels {
  /** De schakelaar van Marc. Uit: geen voorstel (en in deel 2 geen geplande taak). */
  aan: boolean
  /** De vaste avond, in de tijd van Nederland. */
  weekdag: Weekdag
  /** "19:30", Nederlandse tijd. */
  begintijd: string
  duurMinuten: number
  titel: string
  /**
   * Brengen, halen of allebei, met de ophaalplek. De tijden volgen uit het begin, zoals bij een nieuwe avond op
   * Plannen: brengen twee dagen later van 17:00 tot 19:00 Nederlandse tijd, halen vier dagen later van 9:00 tot 11:00.
   */
  levering: { brengen: boolean; halen: boolean; waar?: string }
  aantalWijnen: number
  /** Onder dit aantal komt er geen voorstel. */
  minimumWijnen: number
  /** Het aantal per kleur; samen aantalWijnen. */
  mix: Partial<Record<Kleur, number>>
  /** Zoveel flessen moet een kaart hebben. */
  minFlessen: number
  /** Minstens één wijn eronder en één erboven, in hele centen. */
  prijsgrens: number
  /** Hoeveel dagen voor de avond de geplande taak het voorstel maakt (deel 2). */
  dagenVooraf: number
}

const VELDEN = [
  'aan', 'weekdag', 'begintijd', 'duurMinuten', 'titel', 'levering', 'aantalWijnen', 'minimumWijnen', 'mix', 'minFlessen', 'prijsgrens', 'dagenVooraf',
] as const

const TIJD = /^([01]\d|2[0-3]):[0-5]\d$/

function heel(n: unknown, van: number, tot: number): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= van && n <= tot
}

function regel(w: unknown, max: number): w is string {
  return typeof w === 'string' && w.trim() !== '' && w.trim().length <= max && !w.includes('\n')
}

/** De huisregels, gecontroleerd. Alles buiten de grenzen is een fout, geen stille correctie. */
export function controleerHuisregels(inhoud: unknown): { huisregels: Huisregels } | { fout: true } {
  const fout = { fout: true } as const
  if (typeof inhoud !== 'object' || inhoud === null || Array.isArray(inhoud)) return fout
  const h = inhoud as Record<string, unknown>
  const sleutels = Object.keys(h)
  if (sleutels.length !== VELDEN.length || !VELDEN.every((v) => v in h)) return fout
  if (typeof h.aan !== 'boolean') return fout
  if (!(WEEKDAGEN as readonly unknown[]).includes(h.weekdag)) return fout
  if (typeof h.begintijd !== 'string' || !TIJD.test(h.begintijd)) return fout
  if (!heel(h.duurMinuten, MIN_DUUR, MAX_DUUR)) return fout
  if (!regel(h.titel, MAX_TITEL)) return fout

  const l = h.levering
  if (typeof l !== 'object' || l === null || Array.isArray(l)) return fout
  const lev = l as Record<string, unknown>
  if (!Object.keys(lev).every((k) => ['brengen', 'halen', 'waar'].includes(k))) return fout
  if (typeof lev.brengen !== 'boolean' || typeof lev.halen !== 'boolean' || !(lev.brengen || lev.halen)) return fout
  const levering: Huisregels['levering'] = { brengen: lev.brengen, halen: lev.halen }
  if ('waar' in lev) {
    if (!regel(lev.waar, MAX_WAAR)) return fout
    levering.waar = lev.waar.trim()
  }

  const aantal = h.aantalWijnen
  if (!heel(aantal, 1, MAX_WIJNEN)) return fout
  if (!heel(h.minimumWijnen, 1, aantal)) return fout
  const m = h.mix
  if (typeof m !== 'object' || m === null || Array.isArray(m)) return fout
  const ruw = m as Record<string, unknown>
  if (!Object.keys(ruw).every((k) => (KLEUREN as readonly string[]).includes(k))) return fout
  if (!Object.values(ruw).every((n) => heel(n, 0, aantal))) return fout
  if ((Object.values(ruw) as number[]).reduce((a, b) => a + b, 0) !== aantal) return fout
  if (!heel(h.minFlessen, 1, MAX_VOORRAAD)) return fout
  if (!heel(h.prijsgrens, 1, MAX_PRIJS)) return fout
  if (!heel(h.dagenVooraf, 1, MAX_DAGEN_VOORAF)) return fout

  const mix: Huisregels['mix'] = {}
  for (const k of KLEUREN) if (k in ruw) mix[k] = ruw[k] as number
  return {
    huisregels: {
      aan: h.aan, weekdag: h.weekdag as Weekdag, begintijd: h.begintijd, duurMinuten: h.duurMinuten, titel: h.titel.trim(), levering,
      aantalWijnen: aantal, minimumWijnen: h.minimumWijnen, mix, minFlessen: h.minFlessen, prijsgrens: h.prijsgrens, dagenVooraf: h.dagenVooraf,
    },
  }
}

/**
 * De huisregels van het voorbeeld. Ze staan uit tot Marc ze aanzet, zoals in het plan. De mix past bij de
 * voorbeeldvoorraad met de telling aan: één wit, één rosé en drie rood boven en onder € 12,00.
 */
export const VOORBEELD_HUISREGELS: Huisregels = {
  aan: false,
  weekdag: 'donderdag',
  begintijd: '19:30',
  duurMinuten: 150,
  titel: 'Lijst van de week',
  levering: { brengen: true, halen: true, waar: 'bij Marc in Roermond' },
  aantalWijnen: 5,
  minimumWijnen: 4,
  mix: { wit: 1, 'rosé': 1, rood: 3 },
  minFlessen: 6,
  prijsgrens: 1200,
  dagenVooraf: 3,
}

// ---- De tijd van Nederland ----
// De begintijd is Nederlandse tijd en de avond staat in UTC. De browser rekent om met Europe/Amsterdam, zodat de
// wissel naar zomer- en wintertijd klopt, waar de browser of de test ook draait.

const ZONE = 'Europe/Amsterdam'
const DAG = 24 * 3_600_000

/** Datum, weekdag en tijd van een UTC-moment in Nederland. */
function inNederland(utc: Date): { jaar: number; maand: number; dag: number; uur: number; minuut: number } {
  const delen = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(utc)
  const deel = (t: string) => Number(delen.find((d) => d.type === t)!.value)
  return { jaar: deel('year'), maand: deel('month'), dag: deel('day'), uur: deel('hour'), minuut: deel('minute') }
}

/** Het UTC-moment van een datum en tijd in Nederland. */
export function utcVanNederland(jaar: number, maand: number, dag: number, uur: number, minuut: number): string {
  const alsUtc = Date.UTC(jaar, maand - 1, dag, uur, minuut)
  // Het verschil met UTC op dat moment; twee keer, zodat een moment vlak na de wissel ook klopt.
  let moment = alsUtc
  for (let i = 0; i < 2; i++) {
    const nl = inNederland(new Date(moment))
    moment = alsUtc - (Date.UTC(nl.jaar, nl.maand - 1, nl.dag, nl.uur, nl.minuut) - moment)
  }
  return new Date(moment).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/**
 * Het begin van de eerstvolgende vaste avond na `na`, in UTC: de weekdag en begintijd van de huisregels in
 * Nederlandse tijd. Een avond die vandaag al begon, telt niet.
 */
export function volgendeAvond(regels: Pick<Huisregels, 'weekdag' | 'begintijd'>, na: string): string {
  const [uur, minuut] = regels.begintijd.split(':').map(Number)
  const vanaf = new Date(na)
  for (let i = 0; i <= 7; i++) {
    const d = inNederland(new Date(vanaf.getTime() + i * DAG))
    // getUTCDay van de datum zelf: 0 is zondag.
    const weekdag = WEEKDAGEN[(new Date(Date.UTC(d.jaar, d.maand - 1, d.dag)).getUTCDay() + 6) % 7]
    if (weekdag !== regels.weekdag) continue
    const begin = utcVanNederland(d.jaar, d.maand, d.dag, uur, minuut)
    if (begin > na) return begin
  }
  // Vandaag is de weekdag maar de avond begon al: een week later.
  const d = inNederland(new Date(vanaf.getTime() + 7 * DAG))
  return utcVanNederland(d.jaar, d.maand, d.dag, uur, minuut)
}

/** Een tijd in Nederland, een aantal dagen na `begin`. */
function dagenNa(begin: string, dagen: number, uur: number): string {
  const d = inNederland(new Date(new Date(begin).getTime() + dagen * DAG))
  return utcVanNederland(d.jaar, d.maand, d.dag, uur, 0)
}

/** Brengen en halen voor een avond die op `begin` begint, uit de huisregels. */
export function leveringVoor(regels: Pick<Huisregels, 'levering'>, begin: string): Levering {
  const uit: Levering = {}
  if (regels.levering.brengen) uit.brengen = { van: dagenNa(begin, 2, 17), tot: dagenNa(begin, 2, 19) }
  if (regels.levering.halen) uit.halen = { van: dagenNa(begin, 4, 9), tot: dagenNa(begin, 4, 11), waar: regels.levering.waar?.trim() || 'bij Marc' }
  return uit
}
