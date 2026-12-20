// Regels die in de web-app zelf draaien: een WhatsApp-bericht van Marc lezen en
// "G2 H1" omzetten in regels. Zie docs/bouwspecificatie.md, hoofdstuk 5.
//
// Het herkennen van een bericht doet met de API het taalmodel via POST /api/beheer/herken
// (bron.ts, maakApiBron). Hier staat een eenvoudige regel voor de voorbeeldbron en de letter.

export interface Herkend {
  letter?: string
  naam: string
  jaargang?: number
  aantal?: number
  /** Hele centen. */
  prijs?: number
  tekst: string
}

const AANTAL = /(\d+)\s*(?:flessen|fles|fl)\b/i
const PRIJS = /€\s*(\d+)(?:[.,](\d{1,2}))?/
const JAAR = /\b(19\d{2}|20\d{2})\b/

function centen(euros: string, rest?: string): number {
  const deel = rest ? (rest.length === 1 ? Number(rest) * 10 : Number(rest)) : 0
  return Number(euros) * 100 + deel
}

export function herkenBericht(bericht: string): Herkend {
  const regels = bericht
    .split('\n')
    .map((r) => r.replace(/[*_~]/g, '').trim())
    .filter(Boolean)
  const kopIndex = Math.max(0, regels.findIndex((r) => /^wijn\s+[a-z]\b/i.test(r)))
  const kop = regels[kopIndex] ?? ''
  const uit: Herkend = { naam: '', tekst: '' }

  let rest = kop
  const letter = /^wijn\s+([a-z])\b\s*(.*)$/i.exec(kop)
  if (letter) {
    uit.letter = letter[1].toUpperCase()
    rest = letter[2]
  }
  const jaar = JAAR.exec(rest)
  if (jaar) {
    uit.jaargang = Number(jaar[1])
    rest = rest.replace(jaar[0], ' ')
  }
  uit.naam = rest.replace(/\s+/g, ' ').trim()

  const tekst: string[] = []
  for (const [i, regel] of regels.entries()) {
    if (i === kopIndex) continue
    const aantal = AANTAL.exec(regel)
    const prijs = PRIJS.exec(regel)
    if (aantal && uit.aantal === undefined) uit.aantal = Number(aantal[1])
    if (prijs && uit.prijs === undefined) uit.prijs = centen(prijs[1], prijs[2])
    if (!aantal && !prijs) tekst.push(regel)
  }
  uit.tekst = tekst.join(' ')
  return uit
}

/** "11,50", "11.5", "€ 11" of "10,-" naar hele centen. Geen geldig bedrag: null. Zoals lees_euro in domein/geld.py. */
export function leesEuro(invoer: string): number | null {
  const m = /^\s*€?\s*(\d{1,5})(?:[.,](\d{1,2}|-))?\s*$/.exec(invoer)
  if (!m) return null
  return centen(m[1], m[2] === '-' ? undefined : m[2])
}

// ---- Regels die ook in functions/wijnclub/domein staan ----
// Het prototype speelt de server na. Deze regels moeten daarom precies doen wat het domein doet;
// tests/gedeeld/regels.json bevat de gevallen die beide kanten moeten halen.

const MINUUT = 60_000

/** Zo lang houdt Marc de flessen vast terwijl het lid betaalt (domein/bestelling.py: HOUDTIJD). */
export const HOUDTIJD = 15 * MINUUT
/** Namens een lid en na een gewonnen bieding (domein/bestelling.py: BETAALTERMIJN). */
export const BETAALTERMIJN = 48 * 60 * MINUUT
/** Een bod in de laatste twee minuten verlengt de eindtijd met twee minuten (domein/bieding.py: VERLENGING). */
export const VERLENGING = 2 * MINUUT
/** Een bod is hoogstens drie keer het minimum (domein/bieding.py: HOOGSTE_FACTOR). */
export const HOOGSTE_FACTOR = 3

export function plus(utc: string, ms: number): string {
  return new Date(new Date(utc).getTime() + ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** Het totaal van een bestelling in hele centen (domein/geld.py: totaal). */
export function totaal(regels: readonly { prijs: number; aantal: number }[]): number {
  return regels.reduce((som, r) => som + r.prijs * r.aantal, 0)
}

/** Het hoogste bod dat nog doorgaat (domein/bieding.py: hoogste_toegestane_bod). */
export function hoogsteToegestaneBod(minimaalVolgendBod: number): number {
  return minimaalVolgendBod * HOOGSTE_FACTOR
}

/** De eindtijd na een bod: verlengd als het bod in de laatste twee minuten valt (domein/bieding.py: nieuwe_eindtijd). */
export function nieuweEindtijd(eindtijd: string, nu: string): string {
  return new Date(eindtijd).getTime() - new Date(nu).getTime() <= VERLENGING ? plus(nu, VERLENGING) : eindtijd
}

/** Tot wanneer betaald kan worden (domein/bestelling.py: betaal_voor). */
export function betaalVoor(soort: 'lijst' | 'namens' | 'bieding', aangemaakt: string): string {
  return plus(aangemaakt, soort === 'lijst' ? HOUDTIJD : BETAALTERMIJN)
}

export interface LetterRegel {
  letter: string
  aantal: number
}

/** "G2 H1" of "g 2, h" naar regels. Een letter zonder aantal telt als één fles. */
export function leesLetters(invoer: string): { regels: LetterRegel[]; fout: string | null } {
  const schoon = invoer.toUpperCase().replace(/([A-Z])\s+(\d)/g, '$1$2')
  const stukken = schoon.split(/[\s,;+]+/).filter(Boolean)
  const totaal = new Map<string, number>()
  for (const stuk of stukken) {
    const m = /^([A-Z])(\d{1,2})?$/.exec(stuk)
    if (!m) return { regels: [], fout: `"${stuk}" begrijp ik niet. Schrijf een letter en een aantal, zoals G2.` }
    const aantal = m[2] ? Number(m[2]) : 1
    if (aantal < 1) return { regels: [], fout: `Het aantal bij ${m[1]} moet minstens 1 zijn.` }
    totaal.set(m[1], (totaal.get(m[1]) ?? 0) + aantal)
  }
  return { regels: [...totaal].map(([letter, aantal]) => ({ letter, aantal })), fout: null }
}

/** Cognito stuurt bij inloggen met EMAIL_OTP een code van acht cijfers (bouwspecificatie, hoofdstuk 6). */
export const CODELENGTE = 8

/**
 * De inlogcode uit wat een lid typt of plakt. Plakken mag de hele zin uit de mail zijn ("Je code is 1234 5678"):
 * staat er een los getal van precies acht cijfers in, dan is dat de code. Anders tellen alle cijfers op volgorde,
 * afgekapt op acht: zo vallen spaties en streepjes tussen de cijfers weg.
 */
export function leesCode(invoer: string): string {
  const los = new RegExp(`(?<!\\d)\\d{${CODELENGTE}}(?!\\d)`).exec(invoer)
  return los ? los[0] : invoer.replace(/\D/g, '').slice(0, CODELENGTE)
}

// ---- Een avond die vanzelf loopt (domein/avond.py: verdeel) ----

/** De laatste wijn komt uiterlijk een halfuur voor het einde op tafel, zodat leden hem nog kunnen bestellen. */
export const LAATSTE_VOOR_EINDE = 30 * MINUUT

/**
 * De tijden waarop `aantal` wijnen op tafel komen: de eerste op `openVan`, de rest op gelijke afstand in hele minuten,
 * de laatste uiterlijk een halfuur voor `openTot`. Is de avond daarvoor te kort, dan allemaal op `openVan`.
 */
export function verdeel(openVan: string, openTot: string, aantal: number): string[] {
  if (aantal < 1) return []
  const ruimte = new Date(openTot).getTime() - LAATSTE_VOOR_EINDE - new Date(openVan).getTime()
  const minuten = ruimte > 0 ? Math.floor(ruimte / MINUUT) : 0
  const stap = aantal > 1 ? Math.floor(minuten / (aantal - 1)) : 0
  return Array.from({ length: aantal }, (_, i) => plus(openVan, stap * i * MINUUT))
}

// ---- Een avond aankondigen (domein/avond.py: waarom_niet_aankondigen) ----

/** Waarom een concept nog niet aangekondigd kan worden, in de volgorde waarin het scherm ze toont. */
export type Reden =
  | 'andere_avond' | 'geen_titel' | 'geen_tijd' | 'tijd_omgekeerd' | 'begin_voorbij' | 'geen_levering' | 'geen_wijn' | 'hamer_buiten_avond'

export interface AvondVoorAankondigen {
  titel?: string
  openVan?: string
  openTot?: string
  levering: { brengen?: unknown; halen?: unknown }
  /** Het aantal wijnen op de lijst. Een veiling telt niet mee. */
  wijnen: number
  veilingEindtijd?: string
}

/** Leeg: aankondigen mag. `andereOpen`: er is al een avond aangekondigd of open; er is er hoogstens één tegelijk. */
export function waaromNietAankondigen(avond: AvondVoorAankondigen, andereOpen: boolean, nu: string): Reden[] {
  const redenen: Reden[] = []
  if (andereOpen) redenen.push('andere_avond')
  if (!avond.titel?.trim()) redenen.push('geen_titel')
  const { openVan: van, openTot: tot } = avond
  if (!van || !tot) redenen.push('geen_tijd')
  else {
    if (tot <= van) redenen.push('tijd_omgekeerd')
    if (van <= nu) redenen.push('begin_voorbij')
  }
  if (!avond.levering.brengen && !avond.levering.halen) redenen.push('geen_levering')
  if (avond.wijnen < 1) redenen.push('geen_wijn')
  const hamer = avond.veilingEindtijd
  if (hamer && ((van && hamer <= van) || (tot && hamer > tot))) redenen.push('hamer_buiten_avond')
  return redenen
}

// ---- Leden: het adres, de uitnodiging en de voorwaarden (domein/leden.py) ----

/** De versie van de clubvoorwaarden; dezelfde als VOORWAARDEN_VERSIE in domein/leden.py en tests/gedeeld/regels.json. */
export const VOORWAARDEN_VERSIE = '2026-12-17'

export const MAX_NAAM = 80
export const MAX_STRAAT = 100
export const MAX_PLAATS = 60
const MAX_EMAIL = 254

export interface Adres {
  straat: string
  postcode: string
  plaats: string
}

const REGELEINDE = /[\r\n\u2028\u2029]/

/** Een Nederlandse postcode als "1234 AB", met of zonder spatie en in elke schrijfwijze. Anders null. */
export function leesPostcode(invoer: string): string | null {
  const gevonden = /^([1-9][0-9]{3}) ?([a-z]{2})$/.exec(invoer.trim().toLowerCase())
  return gevonden ? `${gevonden[1]} ${gevonden[2].toUpperCase()}` : null
}

/**
 * Het afleveradres zoals de server het opslaat. Leeg (null of drie lege velden) is wissen: { adres: null }.
 * Een fout: { fout: true }. Dezelfde regel als controleer_adres in domein/leden.py.
 */
export function controleerAdres(invoer: { straat: string; postcode: string; plaats: string } | null): { adres: Adres | null; fout?: undefined } | { fout: true } {
  if (!invoer || [invoer.straat, invoer.postcode, invoer.plaats].every((deel) => !deel.trim())) return { adres: null }
  const straat = invoer.straat.trim()
  const plaats = invoer.plaats.trim()
  const postcode = leesPostcode(invoer.postcode)
  if (!straat || straat.length > MAX_STRAAT || !/[0-9]/.test(straat) || REGELEINDE.test(straat)) return { fout: true }
  if (!plaats || plaats.length > MAX_PLAATS || REGELEINDE.test(plaats)) return { fout: true }
  if (!postcode) return { fout: true }
  return { adres: { straat, postcode, plaats } }
}

/** Een geldig e-mailadres in kleine letters, of null. Dezelfde regel als controleer_email in domein/leden.py. */
export function leesEmail(invoer: string): string | null {
  const email = invoer.trim().toLowerCase()
  return email.length <= MAX_EMAIL && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email) ? email : null
}

/** Een naam: verplicht, hoogstens 80 tekens, op één regel. Anders null. */
export function leesNaam(invoer: string): string | null {
  const naam = invoer.trim()
  return naam && naam.length <= MAX_NAAM && !REGELEINDE.test(naam) ? naam : null
}
