// De voorbeeldserver: wat de server zou doen, los van wat het scherm onthoudt. Pure functies op een
// ServerStaat, zonder React en zonder de browser. Elke functie geeft { staat, antwoord } of { staat, fout }
// terug, met de foutcodes uit hoofdstuk 5 van docs/bouwspecificatie.md en contract/fout.schema.json.
// Een fout laat de staat precies zoals hij was: alles of niets, zoals de transactie in DynamoDB.
//
// Daarnaast kan een functie een melding geven: wat de server het ingelogde lid als pushmelding zou sturen
// ("Je bent overboden", "Je hebt gewonnen"). Het scherm toont die; de voorbeeldserver onthoudt hem niet.
//
// De regels die ook in functions/wijnclub/domein staan, komen uit regels.ts, zodat de gedeelde gevallen in
// tests/gedeeld/regels.json blijven gelden. De vorm naar buiten (het contract) maakt bron.ts.
import type { Bestelling, Bieding, Fase, FeedItem, Levering, LeverSoort, Lijst, LogItem, Regel, Wijn, Wijnkaart } from './types'
import { dagDatum, euro, tijd, tijdvak } from './opmaak'
import {
  betaalVoor, controleerAdres, hoogsteToegestaneBod, leesEmail, leesNaam, nieuweEindtijd, plus, totaal, verdeel, VOORWAARDEN_VERSIE, waaromNietAankondigen,
  type Adres, type Reden,
} from './regels'
import { leveringVoor, VOORBEELD_HUISREGELS, volgendeAvond, type Huisregels } from './huisregels'
import { VANZELF, VOORRAAD_TELT } from './schakelaars'
import { voorbeeldBiedingen, voorbeeldLeden, voorbeeldLid, voorbeeldLijst } from './voorbeeld'
import { controleerTelling, magKlaarzetten, naKlaarzetten, naSluiten, naWeghalen, naWijzigen, vrij } from './voorraad'
import { stelVoor as kiesWijnen, type Tekort, type VoorstelReden } from './voorstel'
import { aankondiging, buitenRust, magVanzelf, momenten, TERUG_NA, terugNaarVraag, VANZELF_TEKST, type NietVanzelf, type TerugReden, type VanzelfAvond, type VanzelfReden } from './vanzelf'

/** Het lid dat in het prototype is ingelogd. In de echte app komt het lid uit het token. */
export const LID = voorbeeldLid.lidId

export const MINUUT = 60_000
export const UUR = 60 * MINUUT
/** De veiling begint een half uur na het begin van de avond, de hamer valt een uur later. */
export const VEILING_NA_BEGIN = 30 * MINUUT
export const VEILING_DUUR = 60 * MINUUT

export interface LijstStaat extends Lijst {
  /** Open: er kan besteld worden zodra een wijn op tafel staat. */
  status: 'open' | 'gesloten'
  geslotenOp?: string
  fase: Fase
  /** Begin van de avond, zoals 19:30. */
  begin: string
  /** Wanneer de veiling begint als Marc niet eerder op NU STARTEN tikt. */
  veilingBegin: string
  aankondigingOp: string
  /**
   * De tellers zoals de API ze geeft (GET /api/beheer/lijsten): alleen betaalde bonnen. Alleen in de spiegel van de
   * API (spiegel.ts); de voorbeeldserver telt zelf uit de bestellingen.
   */
  tellers?: { flessen: number; bonnen?: number; betaald?: number }
  /**
   * De voorraad telt mee (onderwerp 30, stap A): wat na het sluiten terugging naar de kaarten, per wijn met een kaart
   * die telt. Alleen in de voorbeeldserver; in AWS staat dit later als terugOp op de wijn.
   */
  terugInVoorraad?: Terug[]
  /** Het voorstel van de app waar deze avond mee begon (onderwerp 30, stap B), overgenomen van het concept. */
  voorstel?: AvondVoorstel
  /** Hoeveel kaarten bij het aankondigen anders waren dan het voorstel. Alleen bij een avond met een voorstel. */
  gewisseld?: number
  /** De avond loopt vanzelf (roadmap 30, stap C): de wijnen komen op hun opTafelGepland op tafel. */
  vanzelf?: boolean
  /** Vanzelf plannen (roadmap 30, stap D): wie een avond met een voorstel aankondigde, Marc of de taak (de klok). */
  aangekondigdDoor?: 'marc' | 'taak'
  /** Wanneer Marc het voorstel te zien kreeg, bij een voorstel dat vanzelf aangekondigd zou worden. */
  meldingOp?: string
}

/**
 * Het voorstel op een avond (onderwerp 30, stap B): wanneer de app het maakte, welke kaarten ze koos en waarom. Blijft
 * staan als Marc wisselt, zodat kondigAan kan tellen hoeveel hij wisselde.
 */
export interface AvondVoorstel {
  gemaaktOp: string
  kaartIds: string[]
  redenen: Record<string, VoorstelReden>
  /** Een korter voorstel: wat er ontbrak. */
  tekort?: Tekort
}

/** Flessen van een wijn die na het sluiten terug in de voorraad gingen. */
export interface Terug {
  wijnId: string
  kaartId: string
  flessen: number
}

export interface BiedingStaat extends Bieding {
  /** De avond waar deze veiling bij hoort. Een avond heeft hoogstens één veiling. */
  lijstId?: string
  /** De kaart in de voorraad waar de fles van komt. */
  kaartId?: string
  /** Het laatste bod van het ingelogde lid. */
  mijnBod?: number
  /** Wanneer de zaal openging. Leeg: de veiling is nog niet begonnen. */
  geopend?: string
  /** Biedingen en berichten van Marc, oudste eerst. */
  biedlog: LogItem[]
}

/** Een pushmelding aan het ingelogde lid. */
export interface Melding {
  kop: string
  tekst: string
}

/**
 * Een avond die Marc voorbereidt maar nog niet aankondigde: status concept in hoofdstuk 3 van de
 * bouwspecificatie. Leden zien hem niet. Er kunnen er meerdere naast elkaar bestaan.
 */
export interface Concept {
  lijstId: string
  titel: string
  inleiding?: string
  /** Begin van de avond. Leeg zolang Marc het niet koos. */
  openVan?: string
  openTot?: string
  levering: Levering
  /** De wijnen op de lijst, met prijs, aantal, letter en volgorde. */
  wijnen: Wijn[]
  /** Hoogstens één veiling per avond. */
  veiling?: BiedingStaat
  aangemaakt: string
  /** Gemaakt met Stel een avond voor (onderwerp 30, stap B). */
  voorstel?: AvondVoorstel
  /** "Zet ze op tijd op tafel" (roadmap 30, stap C). Zonder: Marc zet ze zelf op tafel, zoals altijd. */
  vanzelf?: boolean
  /** Vanzelf plannen (stap D): wanneer Marc het voorstel te zien kreeg (in AWS: de melding). */
  meldingOp?: string
  /** Wanneer de klok dit voorstel aankondigt. Leeg: de app kondigt het niet zelf aan. */
  kondigAanOp?: string
  /** Marc hield dit voorstel tegen; het blijft een concept dat hij zelf kan aankondigen. */
  tegengehouden?: string
  /** De klok mocht dit voorstel niet aankondigen: wanneer, en waarom. */
  nietVanzelf?: { op: string; redenen: NietVanzelf[] }
  /** Het begin van de avond waarvan dit concept zijn instellingen overnam (roadmap 29, O3). Alleen voor het scherm. */
  overgenomenVan?: string
}

/** Wat de server bewaart. Het mandje, de keuze voor brengen of halen en de meldingen horen bij het scherm. */
export interface ServerStaat {
  /** De avond die aangekondigd, open of het laatst gesloten is. Dit is wat leden zien. */
  lijst: LijstStaat
  /** Marcs voorraad: de kaarten van alle wijnen die hij ooit invoerde. */
  voorraad: Wijnkaart[]
  /** Avonden in voorbereiding. */
  concepten: Concept[]
  biedingen: BiedingStaat[]
  bestellingen: Bestelling[]
  feed: FeedItem[]
  volgendeBon: number
  volgendId: number
  /** Het lid koos "herinner mij" voor de aangekondigde avond. */
  herinnering: boolean
  /** De tabel leden: wie Marc uitnodigde, met het profiel. Verzonnen leden (voorbeeld.ts). */
  leden: LidStaat[]
  /**
   * De huisregels voor het voorstel (onderwerp 30, stap B). Ontbreekt in een staat van voor stap B; dan gelden de
   * huisregels van het voorbeeld (huisregelsVan).
   */
  huisregels?: Huisregels
}

/** Een rij in de tabel leden (bouwspecificatie, hoofdstuk 2). */
export interface LidStaat {
  lidId: string
  naam: string
  email: string
  adres?: Adres
  telefoon?: string
  leveringVoorkeur?: LeverSoort
  uitgenodigdOp: string
  volwassenVolgensMarc: boolean
  volwassenBevestigdOp?: string
  voorwaardenVersie?: string
  voorwaardenGeaccepteerdOp?: string
  eersteLoginOp?: string
  /** In de groep beheer van Cognito. Zo iemand verwijder je hier niet. */
  beheer?: boolean
}

export const SERVER_VELDEN = ['lijst', 'voorraad', 'concepten', 'biedingen', 'bestellingen', 'feed', 'volgendeBon', 'volgendId', 'herinnering', 'leden', 'huisregels'] as const

/** De foutcodes die de voorbeeldserver geeft; contract.test.ts toetst dat ze in contract/fout.schema.json staan. */
export const FOUTCODES = [
  'niet_gevonden', 'fout',
  'ongeldige_regels', 'onbekende_levering', 'levering_niet_aangeboden',
  'uitverkocht', 'niet_op_tafel', 'avond_dicht',
  'niet_open', 'niet_betaald', 'al_afgeleverd',
  'bod_te_laag', 'bod_te_hoog', 'al_hoogste', 'bieding_gesloten',
  'ongeldig_bericht', 'tijd_buiten_avond',
  'ongeldig_lid', 'al_lid', 'ongeldig_adres', 'lid_is_beheer', 'geen_lid', 'ongeldig_profiel',
] as const

/**
 * De foutcodes die alleen de echte API geeft: inloggen, toegang, het taalmodel, het profiel, de levering, het bieden
 * en de avond in beheer. Samen met FOUTCODES zijn dit precies de codes in contract/fout.schema.json; contract.test.ts
 * houdt dat vast, en bron.ts geeft elke code een tekst voor het lid.
 */
export const API_FOUTCODES = [
  'niet_ingelogd', 'niet_bevestigd', 'geen_toegang', 'te_veel', 'model_niet_beschikbaar', 'zoeken_niet_beschikbaar', 'ongeldig_bestand',
  'geen_levering', 'geen_adres', 'ongeldig_bedrag', 'ongeldige_notitie',
  'geen_levering_aangeboden', 'ongeldige_levering', 'ongeldig_moment', 'geen_ophaalplek', 'veiling_loopt',
  'ongeldige_avond', 'niet_aan_te_kondigen', 'ongeldige_overgang', 'ongeldige_wijn', 'al_op_tafel',
] as const

export type FoutCode = (typeof FOUTCODES)[number] | (typeof API_FOUTCODES)[number]

/** Een fout in de vorm van contract/fout.schema.json. */
export interface Fout {
  fout: FoutCode
  bericht: string
  /** Bij uitverkocht: de wijnen die op zijn. */
  wijnen?: string[]
  /** Bij een geweigerd bod. */
  minimaalVolgendBod?: number
  hoogstToegestaan?: number
  /** Bij niet_aan_te_kondigen: waarom niet, in de volgorde van domein/avond.py. */
  redenen?: string[]
}

export type Uitvoer<T = undefined, S extends ServerStaat = ServerStaat> =
  | { staat: S; antwoord: T; fout?: undefined; melding?: Melding }
  | { staat: S; fout: Fout; antwoord?: undefined; melding?: undefined }

function gelukt<T, S extends ServerStaat>(staat: S, antwoord: T, melding?: Melding): Uitvoer<T, S> {
  return melding ? { staat, antwoord, melding } : { staat, antwoord }
}

function mislukt<T, S extends ServerStaat>(staat: S, fout: FoutCode, bericht: string, extra: Partial<Fout> = {}): Uitvoer<T, S> {
  return { staat, fout: { fout, bericht, ...extra } }
}

// ---- Tijd ----

export function iso(moment: Date): string {
  return moment.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/** Het eerstvolgende hele of halve uur dat minstens een kwartier weg is. Zo blijft het voorbeeld actueel. */
function volgendHalfUur(nu: Date): string {
  const d = new Date(nu.getTime() + 15 * MINUUT)
  d.setUTCSeconds(0, 0)
  const m = d.getUTCMinutes()
  if (m > 30) d.setUTCHours(d.getUTCHours() + 1, 0)
  else if (m > 0) d.setUTCMinutes(30)
  return iso(d)
}

export function heleMinuut(utc: string): string {
  const d = new Date(utc)
  d.setUTCSeconds(0, 0)
  return iso(d)
}

/** Brengen twee dagen na de avond, ophalen vier dagen erna. Zo blijft het voorbeeld actueel. */
function leveringNa(begin: string): Lijst['levering'] {
  const dag = (n: number, uur: number) => {
    const d = new Date(plus(begin, n * 24 * UUR))
    d.setUTCHours(uur, 0, 0, 0)
    return iso(d)
  }
  const halen = voorbeeldLijst.levering.halen
  return {
    brengen: { van: dag(2, 17), tot: dag(2, 19) },
    ...(halen && { halen: { ...halen, van: dag(4, 9), tot: dag(4, 11) } }),
  }
}

/** De kaart van een wijn of een veilingfles: wat de fles is, zonder prijs, aantal of avond. */
export function kaartVan(w: Omit<Wijn, 'wijnId' | 'letter' | 'prijs' | 'voorraad' | 'volgorde'> | Bieding, kaartId: string, aangemaakt: string): Wijnkaart {
  const k: Wijnkaart = { kaartId, naam: w.naam, tekst: w.tekst ?? '', aangemaakt }
  for (const veld of KAART_VELDEN) {
    const waarde = (w as Partial<Wijnkaart>)[veld]
    if (waarde !== undefined) (k as unknown as Record<string, unknown>)[veld] = waarde
  }
  return k
}

/** De velden die klaarzetten van de kaart naar de wijn op de avond kopieert, naast naam en tekst. */
const KAART_VELDEN = ['korteNaam', 'producent', 'jaargang', 'kleur', 'druif', 'streek', 'land', 'volheid', 'over', 'spijs', 'drinken', 'foto'] as const

/**
 * Wat de voorbeeldkaarten tellen als de voorraad meetelt (VOORRAAD_TELT): de flessen die Marc nog vrij heeft, naast
 * wat al op een avond staat, en de prijs per fles. De Janasse telt niet, voor de test: daar typt Marc het aantal zelf,
 * zoals eerst. De Verdejo telt wel, maar heeft nog geen prijs. De veilingfles telt nooit: het is één fles.
 */
export const VOORBEELD_TELLING: Record<string, { flessen: number; prijs?: number }> = {
  'kaart-wijn-f': { flessen: 24 },
  'kaart-wijn-g': { flessen: 6, prijs: 1600 },
  'kaart-wijn-i': { flessen: 12, prijs: 1150 },
  'kaart-montepulciano': { flessen: 24, prijs: 1250 },
  'kaart-primitivo': { flessen: 12, prijs: 1100 },
  'kaart-albarino': { flessen: 18, prijs: 1450 },
  'kaart-cotes-de-provence': { flessen: 12, prijs: 1300 },
}

/**
 * Het voorbeeld: de wijnen van de avond en de veilingfles staan ook in de voorraad, met kaarten die nog nergens op
 * staan. Met `telt` dragen de kaarten een aantal en een prijs (VOORBEELD_TELLING), en zijn er drie kaarten meer, zodat
 * Marc zes wijnen kan klaarzetten zonder een veld te typen. Zonder `telt` is de voorraad zoals voor onderwerp 30.
 */
export function voorbeeldVoorraad(aangemaakt: string, telt = VOORRAAD_TELT): Wijnkaart[] {
  const kaarten: Wijnkaart[] = [
    ...voorbeeldLijst.wijnen.map((w) => kaartVan(w, `kaart-${w.wijnId}`, aangemaakt)),
    ...voorbeeldBiedingen.map((b) => kaartVan(b, `kaart-${b.wijnId}`, aangemaakt)),
    {
      kaartId: 'kaart-montepulciano', naam: "Montepulciano d'Abruzzo", korteNaam: 'Montepulciano', jaargang: 2022,
      kleur: 'rood', druif: 'Montepulciano', streek: 'Abruzzo', land: 'Italië', foto: '/voorbeeld/chianti.jpg',
      tekst: 'Voorbeeld: soepel en fruitig, voor elke dag.', aangemaakt,
    },
  ]
  if (!telt) return kaarten
  kaarten.push(
    {
      kaartId: 'kaart-primitivo', naam: 'Primitivo di Manduria', korteNaam: 'Primitivo', jaargang: 2021,
      kleur: 'rood', druif: 'Primitivo', streek: 'Puglia', land: 'Italië', foto: '/voorbeeld/candido.jpg',
      tekst: 'Voorbeeld: rijp en warm, bij iets van de grill.', aangemaakt,
    },
    {
      kaartId: 'kaart-albarino', naam: 'Albariño Rías Baixas', korteNaam: 'Albariño', jaargang: 2024,
      kleur: 'wit', druif: 'Albariño', streek: 'Rías Baixas', land: 'Spanje', foto: '/voorbeeld/verdejo.jpg',
      tekst: 'Voorbeeld: zilt en fris, bij schaaldieren.', aangemaakt,
    },
    {
      kaartId: 'kaart-cotes-de-provence', naam: 'Côtes de Provence Rosé', korteNaam: 'Provence', jaargang: 2024,
      kleur: 'rosé', streek: 'Provence', land: 'Frankrijk', foto: '/voorbeeld/verdejo.jpg',
      tekst: 'Voorbeeld: droog en licht, voor op het terras.', aangemaakt,
    },
  )
  return kaarten.map((k) => (VOORBEELD_TELLING[k.kaartId] ? { ...k, ...VOORBEELD_TELLING[k.kaartId], geteldOp: aangemaakt } : k))
}

/** Het voorbeeld: een concept voor een week later, met twee wijnen uit de voorraad en nog zonder veiling. */
function voorbeeldConcept(begin: string, voorraad: Wijnkaart[], aangemaakt: string): Concept {
  const van = plus(begin, 7 * 24 * UUR)
  let c: Concept = { lijstId: 'lijst-48', titel: 'Lijst van volgende week', openVan: van, openTot: plus(van, 2 * UUR), levering: leveringNa(van), wijnen: [], aangemaakt }
  for (const [i, kaartId] of ['kaart-wijn-g', 'kaart-wijn-i'].entries()) {
    const k = voorraad.find((x) => x.kaartId === kaartId)!
    c = { ...c, wijnen: herletter([...c.wijnen, wijnVanKaart(k, { wijnId: `wijn-48-${i + 1}`, prijs: 1500 + i * 100, aantal: 6, volgorde: i + 1 })]) }
  }
  return c
}

/** Een aangekondigde avond die om het volgende halve uur begint, met de voorbeeldwijnen en de veiling. */
export function beginServer(): ServerStaat {
  const nu = iso(new Date())
  const begin = volgendHalfUur(new Date())
  const aangemaakt = heleMinuut(plus(nu, -3 * 24 * UUR))
  const voorraad = voorbeeldVoorraad(aangemaakt)
  return {
    voorraad,
    concepten: [voorbeeldConcept(begin, voorraad, aangemaakt)],
    lijst: {
      ...voorbeeldLijst,
      levering: leveringNa(begin),
      wijnen: voorbeeldLijst.wijnen.map((w) => ({ ...w, kaartId: `kaart-${w.wijnId}` })),
      openVan: begin,
      openTot: plus(begin, VEILING_NA_BEGIN + VEILING_DUUR + 30 * MINUUT),
      status: 'open',
      fase: 'aangekondigd',
      begin,
      veilingBegin: plus(begin, VEILING_NA_BEGIN),
      aankondigingOp: heleMinuut(plus(nu, -5 * UUR)),
    },
    biedingen: voorbeeldBiedingen.map((b) => ({
      ...b, lijstId: voorbeeldLijst.lijstId, kaartId: `kaart-${b.wijnId}`, eindtijd: plus(begin, VEILING_NA_BEGIN + VEILING_DUUR), biedlog: [],
    })),
    bestellingen: [],
    feed: [],
    volgendeBon: 144,
    volgendId: 1,
    herinnering: false,
    leden: voorbeeldLedenStaat(nu),
    huisregels: VOORBEELD_HUISREGELS,
  }
}

/**
 * De verzonnen leden als rijen in leden. Lid 1 is het ingelogde lid van het prototype en heeft nog nooit ingelogd;
 * Lid 4 ook niet. De anderen bevestigden 18 jaar met de huidige voorwaarden.
 */
function voorbeeldLedenStaat(nu: string): LidStaat[] {
  const uitgenodigd = heleMinuut(plus(nu, -10 * 24 * UUR))
  const ingelogd = heleMinuut(plus(nu, -9 * 24 * UUR))
  return voorbeeldLeden.map((l) => {
    const lid: LidStaat = {
      lidId: l.lidId, naam: l.naam, email: l.email ?? `${l.lidId}@voorbeeld.nl`, uitgenodigdOp: uitgenodigd, volwassenVolgensMarc: true,
    }
    if (l.adres) lid.adres = { ...l.adres }
    if (l.lidId !== LID && l.lidId !== 'lid-4') {
      Object.assign(lid, { eersteLoginOp: ingelogd, volwassenBevestigdOp: ingelogd, voorwaardenVersie: VOORWAARDEN_VERSIE, voorwaardenGeaccepteerdOp: ingelogd })
    }
    return lid
  })
}

// ---- Opzoeken ----

export function bonNummer(n: number): string {
  return String(n).padStart(4, '0')
}

export function zoekWijn(s: ServerStaat, wijnId: string): Wijn | undefined {
  return s.lijst.wijnen.find((w) => w.wijnId === wijnId)
}

export function zoekBieding(s: ServerStaat, wijnId: string): BiedingStaat | undefined {
  return s.biedingen.find((b) => b.wijnId === wijnId)
}

export function zoekBestelling(s: ServerStaat, bestellingId: string): Bestelling | undefined {
  return s.bestellingen.find((b) => b.bestellingId === bestellingId)
}

/** De veiling die nu loopt: open en de zaal is open. */
export function lopendeVeiling(s: ServerStaat): BiedingStaat | undefined {
  return s.biedingen.find((b) => b.biedingStatus === 'open' && b.geopend)
}

/** Hoort deze veiling bij de avond? Een veiling zonder avond hoort bij elke avond, zoals in eerdere versies. */
function vanAvond(b: BiedingStaat, lijstId: string): boolean {
  return !b.lijstId || b.lijstId === lijstId
}

/** De veiling van deze avond: de eerste bieding die nog open is, anders de laatste. */
export function veilingVanAvond(s: ServerStaat): BiedingStaat | undefined {
  const eigen = s.biedingen.filter((b) => vanAvond(b, s.lijst.lijstId))
  return eigen.find((b) => b.biedingStatus === 'open') ?? eigen.at(-1)
}

export function zoekKaart(s: ServerStaat, kaartId: string): Wijnkaart | undefined {
  return s.voorraad.find((k) => k.kaartId === kaartId)
}

export function zoekConcept(s: ServerStaat, lijstId: string): Concept | undefined {
  return s.concepten.find((c) => c.lijstId === lijstId)
}

/** Is er een avond aangekondigd of open? Dan kan er geen tweede bij, en kan Marc op die avond nog wijnen klaarzetten. */
export function avondLoopt(s: ServerStaat): boolean {
  return s.lijst.status === 'open'
}

/** Waar een kaart uit de voorraad op staat: de lopende avond en de concepten, met het begin van de avond. */
export function waarStaatKaart(s: ServerStaat, kaartId: string): { lijstId: string; titel: string; openVan?: string; lopend: boolean }[] {
  const uit: { lijstId: string; titel: string; openVan?: string; lopend: boolean }[] = []
  const l = s.lijst
  if (avondLoopt(s) && (l.wijnen.some((w) => w.kaartId === kaartId) || s.biedingen.some((b) => b.kaartId === kaartId && vanAvond(b, l.lijstId)))) {
    uit.push({ lijstId: l.lijstId, titel: l.titel, openVan: l.begin, lopend: true })
  }
  for (const c of s.concepten) {
    if (c.wijnen.some((w) => w.kaartId === kaartId) || c.veiling?.kaartId === kaartId) uit.push({ lijstId: c.lijstId, titel: c.titel, openVan: c.openVan, lopend: false })
  }
  return uit
}

/**
 * Bij een concept dat vanzelf loopt: de tijd van elke wijn, in de volgorde van de avond. Wat Marc zelf koos, blijft;
 * de rest komt uit verdeel (regels.ts). Zonder vanzelf, of zonder begin en einde: leeg.
 */
export function geplandeTijden(c: Pick<Concept, 'vanzelf' | 'openVan' | 'openTot' | 'wijnen'>): Map<string, string> {
  if (!c.vanzelf || !c.openVan || !c.openTot) return new Map()
  const rij = herletter(c.wijnen)
  const verdeeld = verdeel(c.openVan, c.openTot, rij.length)
  return new Map(rij.map((w, i) => [w.wijnId, w.opTafelGepland ?? verdeeld[i]] as const))
}

/** Een tijd die niet binnen de avond valt (domein/avond.py: tijd_buiten_avond). Dan kan aankondigen niet. */
export function tijdenBuitenAvond(c: Concept): string[] {
  return [...geplandeTijden(c)].filter(([, t]) => t < c.openVan! || t > c.openTot!).map(([wijnId]) => wijnId)
}

/** Waarom dit concept nog niet aangekondigd kan worden; leeg als het mag. De regel staat in regels.ts. */
export function redenenVoorConcept(s: ServerStaat, c: Concept, nu: string): Reden[] {
  return waaromNietAankondigen(
    { titel: c.titel, openVan: c.openVan, openTot: c.openTot, levering: c.levering, wijnen: c.wijnen.length, veilingEindtijd: c.veiling?.eindtijd },
    avondLoopt(s),
    nu,
  )
}

export interface Levermoment {
  soort: LeverSoort
  /** "Donderdag tussen 18:00 en 20:00" */
  wanneer: string
  waar?: string
}

/** Wat Marc deze avond aanbiedt, in zijn volgorde: brengen, dan halen. */
export function levermomenten(s: ServerStaat): Levermoment[] {
  const { brengen, halen } = s.lijst.levering
  const uit: Levermoment[] = []
  if (brengen) uit.push({ soort: 'brengen', wanneer: tijdvak(brengen.van, brengen.tot) })
  if (halen) uit.push({ soort: 'halen', wanneer: tijdvak(halen.van, halen.tot), waar: halen.waar })
  return uit
}

export function levermoment(s: ServerStaat, soort: LeverSoort | null): Levermoment | undefined {
  return levermomenten(s).find((l) => l.soort === soort)
}

/** De naam in lijsten en op de bon: "Janasse Côtes du Rhône". */
export function korteNaam(w: { naam: string; korteNaam?: string }): string {
  return w.korteNaam ?? w.naam
}

export function eersteWoord(naam: string): string {
  return naam.split(' ')[0]
}

/** Het woord waarmee de feed een wijn noemt: "JANASSE", "DE VERDEJO". */
export function roepNaam(w: { naam: string; korteNaam?: string }): string {
  return eersteWoord(korteNaam(w)).toUpperCase()
}

// ---- Bouwstenen ----

type ZonderId<T> = T extends unknown ? Omit<T, 'id'> : never

/** Een regel in de feed, met een eigen nummer. */
export function metFeed<S extends ServerStaat>(s: S, item: ZonderId<FeedItem>): S {
  return { ...s, feed: [...s.feed, { ...item, id: `f-${s.volgendId}` } as FeedItem], volgendId: s.volgendId + 1 }
}

function nieuweBestelling<S extends ServerStaat>(s: S, b: Omit<Bestelling, 'bestellingId' | 'bon'>): [Bestelling, S] {
  const bon = bonNummer(s.volgendeBon)
  const bestelling = { ...b, bestellingId: `b-${bon}`, bon }
  return [bestelling, { ...s, bestellingen: [...s.bestellingen, bestelling], volgendeBon: s.volgendeBon + 1 }]
}

function metBestelling<S extends ServerStaat>(s: S, bestellingId: string, wijzig: Partial<Bestelling>): S {
  return { ...s, bestellingen: s.bestellingen.map((b) => (b.bestellingId === bestellingId ? { ...b, ...wijzig } : b)) }
}

function deWijn(w: Wijn): string {
  return `de ${korteNaam(w)}`
}

function enVan(delen: string[]): string {
  return delen.length === 1 ? delen[0] : `${delen.slice(0, -1).join(', ')} en ${delen.at(-1)}`
}

// ---- Wat een lid doet ----

export interface BestelInvoer {
  lidId: string
  regels: { wijnId: string; aantal: number }[]
  levering: LeverSoort
  door: 'lid' | 'beheer'
  nu: string
}

/** POST /api/bestellingen, en namens een lid POST /api/beheer/bestellingen. Alles of niets. */
export function bestel<S extends ServerStaat>(s: S, a: BestelInvoer): Uitvoer<Bestelling, S> {
  if (s.lijst.status !== 'open') return mislukt(s, 'avond_dicht', 'De avond is gesloten; bestellen kan niet meer.')
  if (a.levering !== 'brengen' && a.levering !== 'halen') return mislukt(s, 'onbekende_levering', 'Kies brengen of halen.')
  if (!levermoment(s, a.levering)) {
    return mislukt(s, 'levering_niet_aangeboden', a.levering === 'brengen' ? 'Marc brengt deze keer niet; je kunt je flessen halen.' : 'Halen kan deze keer niet; Marc brengt je flessen.')
  }
  if (a.regels.length === 0) return mislukt(s, 'ongeldige_regels', 'Je hebt nog geen flessen gekozen.')
  const regels: Regel[] = []
  const op: Wijn[] = []
  for (const r of a.regels) {
    const w = zoekWijn(s, r.wijnId)
    if (!w || !Number.isInteger(r.aantal) || r.aantal < 1) return mislukt(s, 'ongeldige_regels', 'Je bon klopt niet. Kies je flessen opnieuw.')
    // Een wijn die nog klaarstaat, is niet te koop.
    if (!w.opTafelSinds) return mislukt(s, 'niet_op_tafel', `Marc heeft ${deWijn(w)} nog niet op tafel gezet.`)
    if (r.aantal > w.voorraad) op.push(w)
    regels.push({ wijnId: w.wijnId, letter: w.letter, naam: korteNaam(w), jaargang: w.jaargang, foto: w.foto, aantal: r.aantal, prijs: w.prijs })
  }
  if (op.length > 0) {
    const namen = enVan(op.map(deWijn))
    return mislukt(s, 'uitverkocht', `${namen[0].toUpperCase()}${namen.slice(1)} ${op.length === 1 ? 'is' : 'zijn'} net op. Er is niets besteld.`, {
      wijnen: op.map((w) => w.wijnId),
    })
  }
  let [bestelling, na] = nieuweBestelling(s, {
    lidId: a.lidId,
    soort: a.door === 'lid' ? 'lijst' : 'namens',
    lijstId: s.lijst.lijstId,
    regels,
    totaal: totaal(regels),
    status: 'open',
    // Het lid betaalt meteen; Marc houdt de flessen 15 minuten vast. Namens een lid stuurt Marc een betaallink.
    betaalVoor: betaalVoor(a.door === 'lid' ? 'lijst' : 'namens', a.nu),
    levering: a.levering,
    ingevoerdDoor: a.door,
    aangemaakt: a.nu,
  })
  const wijnen = s.lijst.wijnen.map((w) => {
    const r = regels.find((x) => x.wijnId === w.wijnId)
    if (!r) return w
    const voorraad = w.voorraad - r.aantal
    return { ...w, voorraad, opSinds: voorraad === 0 ? a.nu : w.opSinds }
  })
  na = { ...na, lijst: { ...s.lijst, wijnen } }
  // Gebeurtenissen in de feed, zonder namen: het plan zegt dat leden niet zien wie iets kocht.
  const wie = a.lidId === LID ? 'JE NAM' : 'EEN LID NAM'
  for (const r of regels) na = metFeed(na, { soort: 'gebeurtenis', op: a.nu, tekst: `${wie} ${r.aantal} × ${roepNaam(zoekWijn(s, r.wijnId)!)}` })
  for (const w of wijnen) {
    if (w.voorraad === 0 && zoekWijn(s, w.wijnId)!.voorraad > 0) na = metFeed(na, { soort: 'gebeurtenis', op: a.nu, tekst: `DE ${roepNaam(w)} IS OP` })
  }
  return gelukt(na, bestelling)
}

/** POST /api/mijn/betalingen: een betaling starten voor één open bestelling van het lid. */
export function startBetaling<S extends ServerStaat>(s: S, a: { lidId: string; bestellingId: string; nu: string }): Uitvoer<{ betaalUrl: string }, S> {
  const b = zoekBestelling(s, a.bestellingId)
  if (!b || b.lidId !== a.lidId) return mislukt(s, 'niet_gevonden', 'Deze bon is er niet (meer).')
  if (b.status !== 'open' || a.nu >= b.betaalVoor) {
    return mislukt(s, 'niet_open', b.status === 'betaald' ? 'Deze bon is al betaald.' : 'Deze bon is vervallen; betalen kan niet meer.')
  }
  // Het nagebootste betalen heeft zijn eigen pagina: de bon in de app.
  return gelukt(s, { betaalUrl: `#/bon/${encodeURIComponent(b.bestellingId)}` })
}

/** De melding van Mollie (POST /api/webhooks/mollie). Alleen een open bon binnen de termijn gaat naar betaald. */
export function betaal<S extends ServerStaat>(s: S, a: { bestellingId: string; gelukt: boolean; nu: string }): Uitvoer<Bestelling, S> {
  const b = zoekBestelling(s, a.bestellingId)
  if (!b) return mislukt(s, 'niet_gevonden', 'Deze bon is er niet (meer).')
  // Een tweede melding van dezelfde betaling verandert niets.
  if (!a.gelukt || b.status !== 'open' || a.nu >= b.betaalVoor) return gelukt(s, b)
  const na = metBestelling(s, a.bestellingId, { status: 'betaald', betaaldOp: a.nu })
  return gelukt(na, zoekBestelling(na, a.bestellingId)!)
}

/** POST /api/wijnen/{wijnId}/biedingen, voor het ingelogde lid. */
export function bied<S extends ServerStaat>(s: S, a: { wijnId: string; bedrag: number; nu: string }): Uitvoer<undefined, S> {
  const b = zoekBieding(s, a.wijnId)
  if (!b) return mislukt(s, 'niet_gevonden', 'Deze veiling is er niet (meer).')
  if (b.biedingStatus !== 'open' || !b.geopend || a.nu >= b.eindtijd) {
    return mislukt(s, 'bieding_gesloten', b.geopend ? 'De hamer is al gevallen; bieden kan niet meer.' : 'De veiling is nog niet begonnen.')
  }
  const grenzen = { minimaalVolgendBod: b.minimaalVolgendBod, hoogstToegestaan: hoogsteToegestaneBod(b.minimaalVolgendBod) }
  // Je eigen hoogste bod overbieden kan niet, en een bod is hoogstens drie keer het minimum.
  if (b.mijnBodIsHoogste) return mislukt(s, 'al_hoogste', 'Je hebt al het hoogste bod.', grenzen)
  if (!Number.isInteger(a.bedrag) || a.bedrag < b.minimaalVolgendBod) {
    return mislukt(s, 'bod_te_laag', `Iemand bood al hoger. Je bod moet minstens ${euro(b.minimaalVolgendBod, { heel: true })} zijn.`, grenzen)
  }
  if (a.bedrag > grenzen.hoogstToegestaan) {
    return mislukt(s, 'bod_te_hoog', `Je bod kan hoogstens ${euro(grenzen.hoogstToegestaan, { heel: true })} zijn.`, grenzen)
  }
  const nieuw: BiedingStaat = {
    ...b,
    hoogsteBod: a.bedrag,
    mijnBod: a.bedrag,
    mijnBodIsHoogste: true,
    minimaalVolgendBod: a.bedrag + b.minimaleVerhoging,
    aantalBiedingen: (b.aantalBiedingen ?? 0) + 1,
    // Een bod in de laatste twee minuten verlengt de eindtijd.
    eindtijd: nieuweEindtijd(b.eindtijd, a.nu),
    biedlog: [...b.biedlog, { soort: 'bod', op: a.nu, bedrag: a.bedrag, bieder: 'jij' }],
  }
  return gelukt<undefined, S>({ ...s, biedingen: s.biedingen.map((x) => (x.wijnId === a.wijnId ? nieuw : x)) }, undefined)
}

/** PUT /api/bestellingen/{id}/levering: na het betalen kiest de winnaar brengen of halen. */
export function leveringBieding<S extends ServerStaat>(s: S, a: { lidId: string; bestellingId: string; levering: LeverSoort }): Uitvoer<Bestelling, S> {
  const b = zoekBestelling(s, a.bestellingId)
  if (!b || b.lidId !== a.lidId || b.soort !== 'bieding') return mislukt(s, 'niet_gevonden', 'Deze bon is er niet (meer).')
  if (a.levering !== 'brengen' && a.levering !== 'halen') return mislukt(s, 'onbekende_levering', 'Kies brengen of halen.')
  // Bewaren bij Marc is uit de pilot.
  if (!levermoment(s, a.levering)) return mislukt(s, 'levering_niet_aangeboden', 'Dat biedt Marc deze keer niet aan.')
  if (b.status !== 'betaald') return mislukt(s, 'niet_betaald', 'Betaal eerst; daarna kies je brengen of halen.')
  if (b.afgeleverdOp) return mislukt(s, 'al_afgeleverd', 'Je fles is al bij je.')
  const na = metBestelling(s, a.bestellingId, { levering: a.levering })
  return gelukt(na, zoekBestelling(na, a.bestellingId)!)
}

/** POST /api/mijn/herinneringen: "herinner mij" aan of uit. */
export function herinner<S extends ServerStaat>(s: S): Uitvoer<undefined, S> {
  return gelukt<undefined, S>({ ...s, herinnering: !s.herinnering }, undefined)
}

// ---- Wat de server op tijd doet ----

/** Niet betaald binnen de termijn: de bestelling verloopt en de flessen komen terug op tafel. */
function verloop<S extends ServerStaat>(s: S, nu: string): [S, Melding | undefined] {
  const weg = s.bestellingen.filter((b) => b.status === 'open' && nu >= b.betaalVoor)
  if (weg.length === 0) return [s, undefined]
  const ids = new Set(weg.map((b) => b.bestellingId))
  const terug = new Map<string, number>()
  for (const b of weg) {
    if (b.soort === 'bieding') continue
    for (const r of b.regels) terug.set(r.wijnId, (terug.get(r.wijnId) ?? 0) + r.aantal)
  }
  const mijn = weg.find((b) => b.lidId === LID && b.soort === 'lijst')
  // De voorraad telt mee: is de avond al gesloten en ging de rest al naar een kaart die telt, dan gaan deze flessen
  // ook naar de kaart, anders raken ze zoek (bouwspecificatie, hoofdstuk 3).
  const naarKaart = new Map<string, number>()
  if (s.lijst.status === 'gesloten') {
    for (const [wijnId, n] of terug) {
      const k = zoekKaart(s, zoekWijn(s, wijnId)?.kaartId ?? '')
      if (k && vrij(k) !== null) naarKaart.set(wijnId, n)
    }
  }
  let na: S = {
    ...s,
    bestellingen: s.bestellingen.map((b) => (ids.has(b.bestellingId) ? { ...b, status: 'verlopen' as const } : b)),
    lijst: {
      ...s.lijst,
      wijnen: s.lijst.wijnen.map((w) => {
        const n = terug.get(w.wijnId)
        return n && !naarKaart.has(w.wijnId) ? { ...w, voorraad: w.voorraad + n, opSinds: undefined } : w
      }),
    },
  }
  for (const [wijnId, n] of naarKaart) na = terugNaarKaart(na, zoekWijn(na, wijnId)!, n)
  return [na, mijn ? { kop: 'Je bon is vervallen', tekst: 'Je betaalde niet binnen 15 minuten. De flessen staan weer op tafel.' } : undefined]
}

/** De zaal gaat open. Is de eindtijd al voorbij, dan loopt de veiling vanaf nu een uur. */
export function openZaal<S extends ServerStaat>(s: S, wijnId: string, nu: string): S {
  const b = zoekBieding(s, wijnId)
  if (!b || b.geopend || b.biedingStatus !== 'open') return s
  const eindtijd = b.eindtijd > nu ? b.eindtijd : plus(nu, VEILING_DUUR)
  return {
    ...s,
    biedingen: s.biedingen.map((x) =>
      x.wijnId === wijnId ? { ...x, geopend: nu, eindtijd, biedlog: [...x.biedlog, { soort: 'open', op: nu, bedrag: x.startbod }] } : x,
    ),
  }
}

/** De hamer valt. Wint het ingelogde lid, dan krijgt het een bon die 48 uur te betalen is. */
export function sluitBieding<S extends ServerStaat>(s: S, wijnId: string, nu: string): Uitvoer<undefined, S> {
  const [na, melding] = sluit(s, wijnId, nu)
  return gelukt(na, undefined, melding)
}

function sluit<S extends ServerStaat>(s: S, wijnId: string, nu: string): [S, Melding | undefined] {
  const b = zoekBieding(s, wijnId)
  if (!b || b.biedingStatus !== 'open') return [s, undefined]
  const biedingen = s.biedingen.map((x) =>
    x.wijnId === b.wijnId ? { ...x, biedingStatus: 'gesloten' as const, eindtijd: nu < x.eindtijd ? nu : x.eindtijd } : x,
  )
  let na: S = { ...s, biedingen }
  if (b.hoogsteBod) {
    na = metFeed(na, { soort: 'gebeurtenis', op: nu, tekst: `DE ${eersteWoord(b.naam).toUpperCase()} GING VOOR ${euro(b.hoogsteBod, { heel: true })}` })
  }
  if (!b.mijnBodIsHoogste || !b.hoogsteBod) {
    return [na, b.mijnBod ? { kop: 'De veiling is afgelopen', tekst: `De ${b.naam} ging voor ${euro(b.hoogsteBod ?? 0, { heel: true })}.` } : undefined]
  }
  const [, metBon] = nieuweBestelling(na, {
    lidId: LID,
    soort: 'bieding',
    regels: [{ wijnId: b.wijnId, letter: '', naam: b.naam, jaargang: b.jaargang, foto: b.foto, aantal: 1, prijs: b.hoogsteBod }],
    totaal: b.hoogsteBod,
    status: 'open',
    betaalVoor: betaalVoor('bieding', nu),
    levering: null,
    ingevoerdDoor: 'lid',
    aangemaakt: nu,
  })
  return [metBon, { kop: `Je hebt de ${eersteWoord(b.naam)} gewonnen`, tekst: `Voor ${euro(b.hoogsteBod, { heel: true })}. Betaal binnen 48 uur.` }]
}

/**
 * De klok: een bon die niet op tijd betaald is laten verlopen, de veiling openen op de begintijd en de
 * hamer laten vallen op de eindtijd. In AWS doen taken in EventBridge Scheduler dit.
 */
export function tik<S extends ServerStaat>(s: S, nu: string): Uitvoer<undefined, S> {
  let [na, melding] = verloop(s, nu)
  // Vanzelf plannen (roadmap 30, D): een voorstel waarvan de tijd om is, kondigt de klok aan, als het mag.
  const [aangekondigd, kondigMelding] = kondigVanzelf(na, nu)
  na = aangekondigd
  melding = kondigMelding ?? melding
  // Een avond die vanzelf loopt: de taak op openVan opent hem, de taken tafel zetten de wijnen neer (roadmap 30, C).
  const [vanzelf, beginMelding] = loopVanzelf(na, nu)
  na = vanzelf
  melding = beginMelding ?? melding
  for (const b of s.biedingen) {
    if (b.biedingStatus !== 'open') continue
    if (!b.geopend && s.lijst.fase === 'live' && nu >= s.lijst.veilingBegin) na = openZaal(na, b.wijnId, nu)
    const nuB = zoekBieding(na, b.wijnId)!
    if (nuB.geopend && nu >= nuB.eindtijd) {
      const [gesloten, m] = sluit(na, b.wijnId, nuB.eindtijd)
      na = gesloten
      melding = m ?? melding
    }
  }
  return gelukt(na, undefined, melding)
}

/** Moet de klok iets doen? Zo hoeft niet elke seconde de hele app opnieuw te tekenen. */
export function teDoen(s: ServerStaat, nu: string): boolean {
  if (s.bestellingen.some((b) => b.status === 'open' && nu >= b.betaalVoor)) return true
  if (vanzelfTeDoen(s, nu)) return true
  if (VANZELF && s.concepten.some((c) => c.kondigAanOp && c.kondigAanOp <= nu)) return true
  return s.biedingen.some(
    (b) => b.biedingStatus === 'open' && ((!b.geopend && s.lijst.fase === 'live' && nu >= s.lijst.veilingBegin) || (b.geopend && nu >= b.eindtijd)),
  )
}

// ---- De avond loopt vanzelf (roadmap 30, stap C) ----
// Wat in AWS de taken open en tafel doen. Alleen bij een avond met vanzelf; een andere avond verandert niet.

/** Een wijn die nu vanzelf op tafel moet: tijd voorbij, nog niet op tafel, en met flessen. */
function wijnenTeZetten(s: ServerStaat, nu: string): Wijn[] {
  if (!s.lijst.vanzelf || s.lijst.status !== 'open' || s.lijst.fase !== 'live') return []
  return s.lijst.wijnen
    .filter((w) => w.opTafelGepland && w.opTafelGepland <= nu && !w.opTafelSinds && w.voorraad > 0)
    .sort((a, b) => (a.opTafelGepland! < b.opTafelGepland! ? -1 : a.opTafelGepland! > b.opTafelGepland! ? 1 : a.volgorde - b.volgorde))
}

function vanzelfTeDoen(s: ServerStaat, nu: string): boolean {
  if (s.lijst.vanzelf && s.lijst.fase === 'aangekondigd' && s.lijst.status === 'open' && nu >= s.lijst.openVan) return true
  return wijnenTeZetten(s, nu).length > 0
}

function loopVanzelf<S extends ServerStaat>(s: S, nu: string): [S, Melding | undefined] {
  if (!s.lijst.vanzelf) return [s, undefined]
  let na = s
  let melding: Melding | undefined
  if (na.lijst.fase === 'aangekondigd' && na.lijst.status === 'open' && nu >= na.lijst.openVan) {
    // Zoals de taak op openVan: de avond gaat open op zijn begin, niet op het moment van de tik.
    const begonnen = beginAvond(na, na.lijst.openVan)
    na = begonnen.staat
    melding = begonnen.melding
  }
  for (const w of wijnenTeZetten(na, nu)) na = zetOpTafel(na, w.wijnId, w.opTafelGepland!)
  // Stap D: een wijn van een voorstel kon op zijn tijd niet op tafel omdat er geen flessen waren. Dan gaat de stand
  // van de huisregels terug naar Vraag mij eerst.
  const leeg = na.lijst.voorstel && na.lijst.fase === 'live' && na.lijst.wijnen.some((w) => w.opTafelGepland && w.opTafelGepland <= nu && !w.opTafelSinds && w.voorraad <= 0)
  if (leeg) na = metTerug(na, 'geen_voorraad', nu)
  return [na, melding]
}

/**
 * "Ik doe het zelf": de avond loopt niet meer vanzelf en de wijnen die nog niet op tafel staan, verliezen hun tijd
 * (PUT /api/beheer/lijsten/{lijstId} met vanzelf false). Een gesloten avond verandert niet.
 */
export function doeHetZelf<S extends ServerStaat>(s: S): S {
  if (!s.lijst.vanzelf || s.lijst.status !== 'open') return s
  return {
    ...s,
    lijst: {
      ...s.lijst,
      vanzelf: undefined,
      wijnen: s.lijst.wijnen.map((w) => (w.opTafelSinds || !w.opTafelGepland ? w : { ...w, opTafelGepland: undefined })),
    },
  }
}

// ---- Wat Marc doet ----
// Deze aanroepen vallen onder /api/beheer en hebben nog geen schema in contract/. Kan iets niet, dan blijft
// de staat zoals hij was, zoals in het prototype.

export function beginAvond<S extends ServerStaat>(s: S, nu: string): Uitvoer<undefined, S> {
  if (s.lijst.fase !== 'aangekondigd') return gelukt(s, undefined)
  const begin = heleMinuut(nu)
  const na: S = {
    ...s,
    lijst: { ...s.lijst, fase: 'live', begin, openVan: begin, veilingBegin: plus(begin, VEILING_NA_BEGIN) },
    biedingen: s.biedingen.map((b) => (b.geopend ? b : { ...b, eindtijd: plus(begin, VEILING_NA_BEGIN + VEILING_DUUR) })),
  }
  const melding = s.herinnering ? { kop: 'Marc is begonnen', tekst: 'De eerste wijn komt zo op tafel.' } : undefined
  return gelukt(na, undefined, melding)
}

export function zetOpTafel<S extends ServerStaat>(s: S, wijnId: string, nu: string): S {
  const w = zoekWijn(s, wijnId)
  if (!w || w.opTafelSinds || s.lijst.fase !== 'live') return s
  const na = metFeed(
    { ...s, lijst: { ...s.lijst, wijnen: s.lijst.wijnen.map((x) => (x.wijnId === wijnId ? { ...x, opTafelSinds: nu } : x)) } },
    { soort: 'wijn', op: nu, wijnId },
  )
  // Wat Marc vooraf bij de wijn schreef, komt een seconde later als bericht, zoals in domein/avond.py.
  return w.zin ? metFeed(na, { soort: 'bericht', op: plus(nu, 1000), tekst: w.zin }) : na
}

/** Iets tegen de tafel zeggen. Loopt de veiling, dan staat het bericht ook in de biedlog. */
export function bericht<S extends ServerStaat>(s: S, tekst: string, nu: string): S {
  const schoon = tekst.trim()
  if (!schoon || s.lijst.fase !== 'live') return s
  const na = metFeed(s, { soort: 'bericht', op: nu, tekst: schoon })
  return {
    ...na,
    biedingen: na.biedingen.map((b) =>
      b.geopend && b.biedingStatus === 'open' ? { ...b, biedlog: [...b.biedlog, { soort: 'bericht' as const, op: nu, tekst: schoon }] } : b,
    ),
  }
}

/** Marc tikt op NU STARTEN: de veiling begint eerder dan veilingBegin. */
export function openVeiling<S extends ServerStaat>(s: S, wijnId: string, nu: string): Uitvoer<undefined, S> {
  const na = openZaal(s, wijnId, nu)
  if (na === s) return gelukt(s, undefined)
  const b = zoekBieding(na, wijnId)!
  return gelukt(na, undefined, {
    kop: 'De veiling is begonnen',
    tekst: `${b.naam}, vanaf ${euro(b.startbod, { heel: true })}. Hamer om ${tijd(b.eindtijd)}.`,
  })
}

/**
 * Marc sluit de avond. Open bonnen kunnen nog tot hun termijn betaald worden. Wat niet verkocht is van een wijn met een
 * kaart die telt, gaat terug naar de kaart (onderwerp 30, stap A); terugInVoorraad zegt wat.
 */
export function sluitLijst<S extends ServerStaat>(s: S, nu: string): Uitvoer<undefined, S> {
  if (s.lijst.status !== 'open') return gelukt(s, undefined)
  let gesloten: S = { ...s, lijst: { ...s.lijst, status: 'gesloten', fase: 'gesloten', geslotenOp: nu } }
  for (const w of s.lijst.wijnen) if (w.voorraad > 0) gesloten = terugNaarKaart(gesloten, w, w.voorraad)
  return gelukt(metFeed(gesloten, { soort: 'gebeurtenis', op: nu, tekst: 'MARC SLOOT DE AVOND' }), undefined, {
    kop: 'De avond is gesloten',
    tekst: 'Zodra er een nieuwe avond is, krijg je een melding.',
  })
}

/** Een nieuwe wijn staat klaar op de lopende avond; Marc zet hem tijdens de avond op tafel. Zie zetKlaar. */
export function nieuweWijn<S extends ServerStaat>(s: S, wijn: Wijn): S {
  return { ...s, lijst: { ...s.lijst, wijnen: [...s.lijst.wijnen, { ...wijn, opTafelSinds: undefined }] } }
}

export function nieuweBieding<S extends ServerStaat>(s: S, bieding: BiedingStaat): S {
  return { ...s, biedingen: [...s.biedingen, bieding] }
}

export function wijzigLijst<S extends ServerStaat>(s: S, w: { titel?: string; inleiding?: string; openTot?: string }): S {
  return {
    ...s,
    lijst: {
      ...s.lijst,
      ...(w.titel !== undefined && { titel: w.titel }),
      ...(w.inleiding !== undefined && { inleiding: w.inleiding }),
      ...(w.openTot !== undefined && { openTot: w.openTot }),
    },
  }
}

/** Afvinken bij afleveren, of het vinkje weghalen. */
export function afgeleverd<S extends ServerStaat>(s: S, bestellingId: string, ja: boolean, nu: string): S {
  return metBestelling(s, bestellingId, { afgeleverdOp: ja ? nu : undefined })
}

// ---- De voorraad en een avond plannen ----
// Marc maakt een kaart in de voorraad, zet hem op een avond met een prijs en een aantal, en kondigt de avond
// aan. Zie "Een avond plannen" in hoofdstuk 3 van docs/bouwspecificatie.md.

/** Een wijn op een avond, gemaakt van een kaart. De kaart blijft zoals hij is. */
export function wijnVanKaart(k: Wijnkaart, a: { wijnId: string; prijs: number; aantal: number; volgorde: number; letter?: string }): Wijn {
  const w: Wijn = {
    wijnId: a.wijnId, kaartId: k.kaartId, letter: a.letter ?? '', naam: k.naam, tekst: k.tekst,
    prijs: a.prijs, voorraad: a.aantal, partij: a.aantal, volgorde: a.volgorde,
  }
  for (const veld of KAART_VELDEN) {
    if (k[veld] !== undefined) (w as unknown as Record<string, unknown>)[veld] = k[veld]
  }
  return w
}

/** De wijnen van een concept in hun volgorde, genummerd vanaf 1 en met de letters A, B, C… zoals in WhatsApp. */
export function herletter(wijnen: Wijn[]): Wijn[] {
  return [...wijnen]
    .sort((a, b) => a.volgorde - b.volgorde)
    .map((w, i) => ({ ...w, volgorde: i + 1, letter: String.fromCharCode('A'.charCodeAt(0) + Math.min(i, 25)) }))
}

function volgendeLetterVan(wijnen: Wijn[]): string {
  const hoogste = wijnen.reduce((max, w) => Math.max(max, w.letter.charCodeAt(0) || 0), 'A'.charCodeAt(0) - 1)
  return String.fromCharCode(Math.min(hoogste + 1, 'Z'.charCodeAt(0)))
}

function geldigAantal(n: number): boolean {
  return Number.isInteger(n) && n >= 1
}

function metConcept<S extends ServerStaat>(s: S, lijstId: string, wijzig: (c: Concept) => Concept | null): S {
  const c = zoekConcept(s, lijstId)
  const na = c && wijzig(c)
  return na ? { ...s, concepten: s.concepten.map((x) => (x.lijstId === lijstId ? na : x)) } : s
}

// ---- De voorraad telt mee (onderwerp 30, stap A; regels in voorraad.ts) ----
// Een kaart met `flessen` telt: klaarzetten haalt flessen van de kaart, wijzigen en weghalen boeken het verschil,
// sluiten geeft de rest terug. Een kaart zonder `flessen` blijft zoals hij is.

/** De kaart met een nieuw aantal flessen. Telt de kaart niet, of verandert er niets, dan blijft de staat dezelfde. */
function metFlessen<S extends ServerStaat>(s: S, kaartId: string | undefined, nieuw: (k: Wijnkaart) => number | null): S {
  const k = kaartId ? zoekKaart(s, kaartId) : undefined
  const n = k ? nieuw(k) : null
  if (!k || n === null || n === k.flessen) return s
  return { ...s, voorraad: s.voorraad.map((x) => (x.kaartId === k.kaartId ? { ...x, flessen: n } : x)) }
}

/** Flessen van een wijn van een gesloten avond terug naar zijn kaart, als die telt, en onthouden in terugInVoorraad. */
function terugNaarKaart<S extends ServerStaat>(s: S, w: Wijn, rest: number): S {
  const na = metFlessen(s, w.kaartId, (k) => naSluiten(k, rest))
  if (na === s) return s
  const al = s.lijst.terugInVoorraad ?? []
  const terug = al.some((t) => t.wijnId === w.wijnId)
    ? al.map((t) => (t.wijnId === w.wijnId ? { ...t, flessen: t.flessen + rest } : t))
    : [...al, { wijnId: w.wijnId, kaartId: w.kaartId!, flessen: rest }]
  return { ...na, lijst: { ...na.lijst, terugInVoorraad: terug } }
}

/** Klopt de telling van een (deel van een) kaart? Een veld dat ontbreekt of leeg is, telt als weggehaald. */
function tellingKlopt(w: Partial<Wijnkaart>): boolean {
  const telling: Record<string, unknown> = {}
  if ('flessen' in w) telling.flessen = w.flessen ?? null
  if ('prijs' in w) telling.prijs = w.prijs ?? null
  return !('fout' in controleerTelling(telling))
}

/** Een kaart zonder de velden van de telling die leeg zijn. */
function zonderLegeTelling(k: Wijnkaart): Wijnkaart {
  const uit = { ...k }
  for (const veld of ['flessen', 'prijs', 'geteldOp'] as const) if (uit[veld] === undefined) delete uit[veld]
  return uit
}

/** POST /api/beheer/kaarten: een nieuwe kaart in de voorraad. Een naam is nodig; een aantal en een prijs mogen. */
export function nieuweKaart<S extends ServerStaat>(s: S, kaart: Wijnkaart): S {
  if (!kaart.naam.trim() || zoekKaart(s, kaart.kaartId) || !tellingKlopt(kaart)) return s
  return { ...s, voorraad: [...s.voorraad, zonderLegeTelling(kaart)] }
}

/**
 * PUT /api/beheer/kaarten/{kaartId}. Wijnen die al klaarstaan, houden wat er stond toen Marc ze klaarzette. Verandert
 * `flessen`, dan is `nu` het moment waarop Marc telde (geteldOp). Een aantal of prijs buiten de grenzen verandert niets.
 */
export function wijzigKaart<S extends ServerStaat>(s: S, kaartId: string, w: Partial<Omit<Wijnkaart, 'kaartId' | 'aangemaakt'>>, nu?: string): S {
  const k = zoekKaart(s, kaartId)
  if (!k || (w.naam !== undefined && !w.naam.trim()) || !tellingKlopt(w)) return s
  const geteld = 'flessen' in w && w.flessen !== k.flessen && nu ? { geteldOp: nu } : {}
  const na = { ...s, voorraad: s.voorraad.map((x) => (x.kaartId === kaartId ? zonderLegeTelling({ ...x, ...w, ...geteld }) : x)) }
  // Stap D: telt Marc na een avond een kaart van die avond opnieuw, dan klopte de telling niet. De app vraagt het hem
  // dan weer eerst.
  const naAvond = s.lijst.status === 'gesloten' && s.lijst.wijnen.some((x) => x.kaartId === kaartId)
  return 'geteldOp' in geteld && naAvond ? metTerug(na, 'telling_klopte_niet', nu!) : na
}

const WEEK = 7
/** Een avond duurt hoogstens zo lang; een vorige avond die langer lijkt, geeft geen duur door. */
const LANGSTE_AVOND = 12 * 3_600_000
const GEWONE_AVOND = 150 * 60_000

/** Een tijd zoveel dagen later, op hetzelfde uur op de klok van het apparaat: ook over de wissel van zomer- en wintertijd. */
function dagenLater(utc: string, dagen: number): string {
  const d = new Date(utc)
  d.setDate(d.getDate() + dagen)
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/**
 * Wat een nieuwe avond overneemt van de vorige (roadmap 29, O3): de titel, het begin en de duur, en brengen en
 * halen met hun tijden en de plek. De vorige is de avond met het laatste begin: de avond van nu of een concept met
 * een datum. Alles schuift een heel aantal weken op, tot het begin in de toekomst ligt: dezelfde weekdag, dezelfde
 * tijd. De inleiding, de wijnen, de prijzen en de veiling gaan niet mee; die horen bij één avond.
 */
export function voorstelNieuweAvond(s: ServerStaat, nu: string): Pick<Concept, 'titel' | 'openVan' | 'openTot' | 'levering' | 'overgenomenVan'> | undefined {
  const avonden = [
    { titel: s.lijst.titel, begin: s.lijst.begin, einde: s.lijst.openTot, levering: s.lijst.levering },
    ...s.concepten.flatMap((c) => (c.openVan ? [{ titel: c.titel, begin: c.openVan, einde: c.openTot, levering: c.levering }] : [])),
  ].filter((a) => a.begin && !Number.isNaN(new Date(a.begin).getTime()))
  const vorige = avonden.sort((a, b) => (a.begin < b.begin ? 1 : -1))[0]
  if (!vorige) return undefined
  let weken = 1
  while (dagenLater(vorige.begin, weken * WEEK) <= nu && weken < 520) weken += 1
  const later = (utc: string) => dagenLater(utc, weken * WEEK)
  const openVan = later(vorige.begin)
  const duur = vorige.einde ? new Date(vorige.einde).getTime() - new Date(vorige.begin).getTime() : NaN
  const { brengen, halen } = vorige.levering
  return {
    titel: vorige.titel.trim(),
    openVan,
    openTot: plus(openVan, duur > 0 && duur <= LANGSTE_AVOND ? duur : GEWONE_AVOND),
    levering: {
      ...(brengen ? { brengen: { van: later(brengen.van), tot: later(brengen.tot) } } : {}),
      ...(halen ? { halen: { van: later(halen.van), tot: later(halen.tot), waar: halen.waar } } : {}),
    },
    overgenomenVan: vorige.begin,
  }
}

/**
 * De instellingen uit de huisregels (onderwerp 30, stap B): de titel, de eerstvolgende vaste avond na nu (en na de
 * avond die loopt), de duur, en brengen en halen zoals de huisregels ze zetten.
 */
export function instellingenUitHuisregels(s: ServerStaat, nu: string): Pick<Concept, 'titel' | 'openVan' | 'openTot' | 'levering'> {
  const regels = huisregelsVan(s)
  const na = avondLoopt(s) && s.lijst.begin > nu ? s.lijst.begin : nu
  const openVan = volgendeAvond(regels, na)
  return { titel: regels.titel, openVan, openTot: plus(openVan, regels.duurMinuten * MINUUT), levering: leveringVoor(regels, openVan) }
}

/**
 * POST /api/beheer/lijsten: een nieuwe avond als concept. Hij begint met de instellingen van de vorige avond
 * (voorstelNieuweAvond); Marc past aan wat afwijkt. Zonder vorige avond is hij leeg.
 *
 * Met `huisregels` (in het prototype alleen met de schakelaar VOORSTEL) en de huisregels aan komen de instellingen uit
 * de huisregels in plaats van van de vorige avond: wat Marc als vaste avond instelde, gaat voor wat hij de vorige keer
 * deed. Staan de huisregels uit, dan geldt de vorige avond zoals altijd (roadmap 29, O3).
 */
export function nieuwConcept<S extends ServerStaat>(s: S, a: { lijstId: string; nu: string; huisregels?: boolean }): S {
  if (zoekConcept(s, a.lijstId) || s.lijst.lijstId === a.lijstId) return s
  const voorstel = (a.huisregels && huisregelsVan(s).aan ? instellingenUitHuisregels(s, a.nu) : voorstelNieuweAvond(s, a.nu)) ?? { titel: '', levering: {} }
  return { ...s, concepten: [...s.concepten, { lijstId: a.lijstId, ...voorstel, wijnen: [], aangemaakt: a.nu }] }
}

/** PUT /api/beheer/lijsten/{lijstId} zolang de avond een concept is. Een veld dat ontbreekt, blijft zoals het was. */
export function wijzigConcept<S extends ServerStaat>(
  s: S,
  lijstId: string,
  w: { titel?: string; inleiding?: string; openVan?: string; openTot?: string; levering?: Levering; vanzelf?: boolean },
): S {
  return metConcept(s, lijstId, (c) => {
    const na = { ...c }
    if (w.vanzelf !== undefined) {
      na.vanzelf = w.vanzelf || undefined
      // "Ik zet ze zelf op tafel": de tijden die Marc koos, gaan weg; de zinnen blijven.
      if (!w.vanzelf) na.wijnen = c.wijnen.map((x) => ({ ...x, opTafelGepland: undefined }))
    }
    if (w.titel !== undefined) na.titel = w.titel
    if (w.inleiding !== undefined) na.inleiding = w.inleiding || undefined
    if (w.openVan !== undefined) na.openVan = w.openVan || undefined
    if (w.openTot !== undefined) na.openTot = w.openTot || undefined
    if (w.levering !== undefined) na.levering = w.levering
    return na
  })
}

/**
 * De tijd en de zin van een wijn in een concept dat vanzelf loopt. Een lege tijd gaat terug naar die uit verdeel; een
 * lege zin gaat weg. De zin staat er zoals Marc hem typt; bij aankondigen gaat hij opgeschoond mee, en Plannen houdt
 * aankondigen tegen zolang een zin niet klopt (één regel van hoogstens 280 tekens, zonder link).
 */
export function planWijn<S extends ServerStaat>(s: S, lijstId: string, wijnId: string, a: { opTafelGepland?: string | null; zin?: string | null }): S {
  return metConcept(s, lijstId, (c) => {
    if (!c.wijnen.some((w) => w.wijnId === wijnId)) return null
    const zin = a.zin === undefined ? undefined : a.zin?.trim() ? a.zin : ''
    return {
      ...c,
      wijnen: c.wijnen.map((w) => {
        if (w.wijnId !== wijnId) return w
        const na = { ...w }
        if (a.opTafelGepland !== undefined) na.opTafelGepland = a.opTafelGepland || undefined
        if (zin !== undefined) na.zin = zin || undefined
        return na
      }),
    }
  })
}

/** Een concept weggooien. De kaarten blijven in de voorraad; een kaart die telt, krijgt zijn flessen terug. */
export function verwijderConcept<S extends ServerStaat>(s: S, lijstId: string): S {
  const c = zoekConcept(s, lijstId)
  if (!c) return s
  let na: S = { ...s, concepten: s.concepten.filter((x) => x.lijstId !== lijstId) }
  for (const w of c.wijnen) na = metFlessen(na, w.kaartId, (k) => naWeghalen(k, w.voorraad))
  return na
}

/**
 * POST /api/beheer/wijnen: een kaart uit de voorraad klaarzetten op een avond, met prijs en aantal. Dat kan op een
 * concept, of op de avond die aangekondigd of open is; daar staat de wijn klaar tot Marc hem op tafel zet.
 * Dezelfde kaart staat hoogstens één keer op een avond. Telt de kaart, dan niet meer flessen dan er liggen, en het
 * aantal gaat van de kaart af.
 */
export function zetKlaar<S extends ServerStaat>(s: S, a: { lijstId: string; kaartId: string; wijnId: string; prijs: number; aantal: number }): S {
  const k = zoekKaart(s, a.kaartId)
  if (!k || !geldigAantal(a.prijs) || !geldigAantal(a.aantal) || !magKlaarzetten(k, a.aantal)) return s
  let na: S
  if (a.lijstId === s.lijst.lijstId) {
    const l = s.lijst
    if (!avondLoopt(s) || l.wijnen.some((w) => w.kaartId === a.kaartId || w.wijnId === a.wijnId)) return s
    const volgorde = l.wijnen.reduce((m, w) => Math.max(m, w.volgorde), 0) + 1
    na = nieuweWijn(s, wijnVanKaart(k, { ...a, volgorde, letter: volgendeLetterVan(l.wijnen) }))
  } else {
    na = metConcept(s, a.lijstId, (c) => {
      if (c.wijnen.some((w) => w.kaartId === a.kaartId || w.wijnId === a.wijnId)) return null
      return { ...c, wijnen: herletter([...c.wijnen, wijnVanKaart(k, { ...a, volgorde: c.wijnen.length + 1 })]) }
    })
  }
  return na === s ? s : metFlessen(na, k.kaartId, (x) => naKlaarzetten(x, a.aantal))
}

export interface VeilingInvoer {
  lijstId: string
  kaartId: string
  wijnId: string
  startbod: number
  minimaleVerhoging: number
  eindtijd: string
  herkomst?: string
  bewaring?: string
}

/**
 * Een kaart als veiling op een avond. Een concept krijgt de veiling in plaats van de vorige. Op de lopende avond
 * kan het alleen als die nog geen veiling heeft.
 */
export function zetVeilingKlaar<S extends ServerStaat>(s: S, a: VeilingInvoer): S {
  const k = zoekKaart(s, a.kaartId)
  if (!k || !geldigAantal(a.startbod) || !geldigAantal(a.minimaleVerhoging) || !a.eindtijd) return s
  const bieding: BiedingStaat = {
    wijnId: a.wijnId, kaartId: k.kaartId, lijstId: a.lijstId, naam: k.naam, producent: k.producent, jaargang: k.jaargang,
    druif: k.druif, streek: k.streek, tekst: k.tekst || undefined, spijs: k.spijs, drinken: k.drinken, foto: k.foto,
    herkomst: a.herkomst?.trim() || undefined, bewaring: a.bewaring?.trim() || undefined,
    startbod: a.startbod, minimaleVerhoging: a.minimaleVerhoging, minimaalVolgendBod: a.startbod, eindtijd: a.eindtijd,
    aantalBiedingen: 0, biedingStatus: 'open', mijnBodIsHoogste: false, biedlog: [],
  }
  if (a.lijstId === s.lijst.lijstId) {
    if (!avondLoopt(s) || s.biedingen.some((b) => vanAvond(b, a.lijstId))) return s
    return nieuweBieding(s, bieding)
  }
  return metConcept(s, a.lijstId, (c) => ({ ...c, veiling: bieding }))
}

/** Heeft de lopende avond al een veiling? Dan kan er geen tweede bij. */
export function heeftVeiling(s: ServerStaat, lijstId: string): boolean {
  if (lijstId === s.lijst.lijstId) return s.biedingen.some((b) => vanAvond(b, lijstId))
  return Boolean(zoekConcept(s, lijstId)?.veiling)
}

/** Een wijn of de veiling van een avond halen, zolang hij niet op tafel staat of de veiling niet begon. */
export function haalVanAvond<S extends ServerStaat>(s: S, lijstId: string, wijnId: string): S {
  // De flessen van een wijn van de lijst gaan terug naar zijn kaart, als die telt.
  const terug = (na: S, w: Wijn) => metFlessen(na, w.kaartId, (k) => naWeghalen(k, w.voorraad))
  if (lijstId === s.lijst.lijstId) {
    const w = zoekWijn(s, wijnId)
    if (w && !w.opTafelSinds) return terug({ ...s, lijst: { ...s.lijst, wijnen: s.lijst.wijnen.filter((x) => x.wijnId !== wijnId) } }, w)
    const b = zoekBieding(s, wijnId)
    if (b && vanAvond(b, lijstId) && !b.geopend && b.biedingStatus === 'open') return { ...s, biedingen: s.biedingen.filter((x) => x.wijnId !== wijnId) }
    return s
  }
  const w = zoekConcept(s, lijstId)?.wijnen.find((x) => x.wijnId === wijnId)
  const na = metConcept(s, lijstId, (c) => {
    if (c.veiling?.wijnId === wijnId) return { ...c, veiling: undefined }
    if (!w) return null
    return { ...c, wijnen: herletter(c.wijnen.filter((x) => x.wijnId !== wijnId)) }
  })
  return w && na !== s ? terug(na, w) : na
}

/** Een wijn in een concept een plek naar voren (-1) of naar achteren (1). De letters schuiven mee. */
export function verschuif<S extends ServerStaat>(s: S, lijstId: string, wijnId: string, richting: -1 | 1): S {
  return metConcept(s, lijstId, (c) => {
    const rij = herletter(c.wijnen)
    const i = rij.findIndex((w) => w.wijnId === wijnId)
    const j = i + richting
    if (i < 0 || j < 0 || j >= rij.length) return null
    ;[rij[i], rij[j]] = [rij[j], rij[i]]
    return { ...c, wijnen: herletter(rij.map((w, n) => ({ ...w, volgorde: n + 1 }))) }
  })
}

/** PUT /api/beheer/wijnen/{wijnId}: prijs en aantal van een wijn die klaarstaat. Op tafel kan het niet meer. */
export function wijzigKlaargezet<S extends ServerStaat>(s: S, lijstId: string, wijnId: string, a: { prijs: number; aantal: number }): S {
  if (!geldigAantal(a.prijs) || !geldigAantal(a.aantal)) return s
  const nieuw = (w: Wijn): Wijn => ({ ...w, prijs: a.prijs, voorraad: a.aantal, partij: a.aantal })
  const w = lijstId === s.lijst.lijstId ? zoekWijn(s, wijnId) : zoekConcept(s, lijstId)?.wijnen.find((x) => x.wijnId === wijnId)
  if (!w) return s
  // Telt de kaart, dan kan het aantal niet hoger dan wat er klaarstaat plus wat er nog op de kaart ligt.
  const k = w.kaartId ? zoekKaart(s, w.kaartId) : undefined
  if (k && !magKlaarzetten(k, a.aantal - w.voorraad)) return s
  let na: S
  if (lijstId === s.lijst.lijstId) {
    if (w.opTafelSinds || !avondLoopt(s)) return s
    na = { ...s, lijst: { ...s.lijst, wijnen: s.lijst.wijnen.map((x) => (x.wijnId === wijnId ? nieuw(x) : x)) } }
  } else {
    na = metConcept(s, lijstId, (c) => ({ ...c, wijnen: c.wijnen.map((x) => (x.wijnId === wijnId ? nieuw(x) : x)) }))
  }
  return metFlessen(na, w.kaartId, (x) => naWijzigen(x, w.voorraad, a.aantal))
}

/**
 * PUT /api/beheer/lijsten/{lijstId} naar aangekondigd: het concept wordt de avond die leden zien. Alleen als
 * redenenVoorConcept leeg is, dus ook alleen als er geen andere avond aangekondigd of open is. De feed begint
 * opnieuw; bestellingen van eerdere avonden blijven bestaan.
 */
export function kondigAan<S extends ServerStaat>(s: S, lijstId: string, nu: string, taak?: { aankondiging: string }): S {
  const c = zoekConcept(s, lijstId)
  if (!c || redenenVoorConcept(s, c, nu).length > 0 || tijdenBuitenAvond(c).length > 0) return s
  const begin = c.openVan!
  // Bij vanzelf krijgt elke wijn zijn tijd vast; zonder vanzelf heeft geen wijn een tijd.
  const tijden = geplandeTijden(c)
  const lijst: LijstStaat = {
    // Kondigt de klok aan (stap D), dan is Marcs vaste zin met de namen de inleiding, tenzij hij er zelf een schreef.
    lijstId: c.lijstId, titel: c.titel.trim(), inleiding: taak && !c.inleiding?.trim() ? taak.aankondiging : c.inleiding, openVan: begin, openTot: c.openTot!, levering: c.levering,
    wijnen: herletter(c.wijnen).map((w) => ({ ...w, opTafelGepland: tijden.get(w.wijnId), zin: w.zin?.trim() || undefined })),
    status: 'open', fase: 'aangekondigd', begin, veilingBegin: plus(begin, VEILING_NA_BEGIN), aankondigingOp: nu,
    ...(c.voorstel && { voorstel: c.voorstel, gewisseld: gewisseld(c.voorstel, c.wijnen) }),
    ...(c.vanzelf ? { vanzelf: true } : {}),
    ...(c.voorstel && (taak || c.meldingOp) && { aangekondigdDoor: taak ? ('taak' as const) : ('marc' as const) }),
    ...(c.meldingOp && { meldingOp: c.meldingOp }),
  }
  // "Deze wil ik erop" gaat uit voor elke kaart die nu op een avond staat.
  const erop = new Set(c.wijnen.map((w) => w.kaartId))
  const voorraad = s.voorraad.some((k) => k.voorkeur && erop.has(k.kaartId))
    ? s.voorraad.map((k) => (k.voorkeur && erop.has(k.kaartId) ? zonderVoorkeur(k) : k))
    : s.voorraad
  return {
    ...s,
    lijst,
    voorraad,
    concepten: s.concepten.filter((x) => x.lijstId !== lijstId),
    biedingen: c.veiling ? [...s.biedingen, { ...c.veiling, lijstId }] : s.biedingen,
    feed: [],
    herinnering: false,
  }
}


// ---- Het voorstel (onderwerp 30, stap B; regels in voorstel.ts en huisregels.ts) ----
// De app stelt een avond voor uit de voorraad; Marc kijkt hem na, wisselt wat hij wil en kondigt aan zoals altijd.

/** De huisregels van de club; een staat van voor stap B heeft ze nog niet, dan gelden die van het voorbeeld. */
export function huisregelsVan(s: ServerStaat): Huisregels {
  return s.huisregels ?? VOORBEELD_HUISREGELS
}

/** PUT /api/beheer/huisregels (deel 2). De huisregels zijn al gecontroleerd met controleerHuisregels. */
export function zetHuisregels<S extends ServerStaat>(s: S, huisregels: Huisregels): S {
  return { ...s, huisregels }
}

/** Zet "Deze wil ik erop" aan of uit op een kaart. */
export function zetVoorkeur<S extends ServerStaat>(s: S, kaartId: string, aan: boolean): S {
  const k = zoekKaart(s, kaartId)
  if (!k || Boolean(k.voorkeur) === aan) return s
  return { ...s, voorraad: s.voorraad.map((x) => (x.kaartId === kaartId ? (aan ? { ...x, voorkeur: true } : zonderVoorkeur(x)) : x)) }
}

function zonderVoorkeur(k: Wijnkaart): Wijnkaart {
  const { voorkeur: _, ...rest } = k
  return rest
}

/**
 * Hoeveel kaarten anders zijn dan het voorstel: het grootste van wat eruit ging en wat erbij kwam. Eén wijn wisselen
 * is 1, net als één wijn weghalen of één wijn toevoegen.
 */
export function gewisseld(voorstel: AvondVoorstel, wijnen: Wijn[]): number {
  const nu = new Set(wijnen.map((w) => w.kaartId).filter((k): k is string => Boolean(k)))
  const toen = new Set(voorstel.kaartIds)
  const weg = [...toen].filter((k) => !nu.has(k)).length
  const erbij = [...nu].filter((k) => !toen.has(k)).length
  return Math.max(weg, erbij)
}

/** Is het concept nog precies het voorstel? Dan toont Plannen "Voorstel van de app". */
export function nogHetVoorstel(c: Concept): boolean {
  return Boolean(c.voorstel) && gewisseld(c.voorstel!, c.wijnen) === 0
}

/** De uitkomst van stelVoor: het nieuwe concept, of waarom er geen is. */
export type VoorstelUitvoer<S extends ServerStaat> =
  | { staat: S; lijstId: string; tekort: Tekort | null; uit?: undefined }
  /** Geen concept: de huisregels staan uit (`uit`), of er is te weinig voor een voorstel (`tekort`). */
  | { staat: S; lijstId?: undefined; tekort: Tekort | null; uit: boolean }

/**
 * Stel een avond voor (POST /api/beheer/voorstel in deel 2): een nieuw concept met de instellingen uit de huisregels
 * (instellingenUitHuisregels), en de wijnen die voorstel.ts kiest, klaargezet met zetKlaar zodat de
 * kaarten aftellen. De vorige avond is de avond die leden het laatst zagen. Het concept onthoudt het voorstel.
 */
export function stelVoor<S extends ServerStaat>(s: S, a: { lijstId: string; nu: string; vanzelf?: boolean }): VoorstelUitvoer<S> {
  const regels = huisregelsVan(s)
  if (!regels.aan) return { staat: s, tekort: null, uit: true }
  if (zoekConcept(s, a.lijstId) || s.lijst.lijstId === a.lijstId) return { staat: s, tekort: null, uit: false }
  const vorige = { wijnen: s.lijst.wijnen.map((w) => ({ kaartId: w.kaartId, voorraad: w.voorraad })) }
  const keuze = kiesWijnen(s.voorraad, regels, vorige, a.nu)
  if (keuze.wijnen.length === 0) return { staat: s, tekort: keuze.tekort, uit: false }

  // De instellingen komen uit de huisregels, niet van de vorige avond (dus ook geen overgenomenVan).
  let staat = nieuwConcept(s, { lijstId: a.lijstId, nu: a.nu, huisregels: true })
  for (const w of keuze.wijnen) {
    staat = zetKlaar(staat, { lijstId: a.lijstId, kaartId: w.kaartId, wijnId: `wijn-${a.lijstId}-${w.volgorde}`, prijs: w.prijs, aantal: w.aantal })
  }
  const c = zoekConcept(staat, a.lijstId)!
  const kaartIds = herletter(c.wijnen).map((w) => w.kaartId!).filter(Boolean)
  const redenen: Record<string, VoorstelReden> = {}
  for (const w of keuze.wijnen) if (kaartIds.includes(w.kaartId)) redenen[w.kaartId] = w.reden
  const voorstel: AvondVoorstel = { gemaaktOp: a.nu, kaartIds, redenen, ...(keuze.tekort && { tekort: keuze.tekort }) }
  // Stap D: met "Doe maar" kondigt de klok het voorstel een dag na de melding aan. Een korter voorstel nooit.
  const doeMaar = (a.vanzelf ?? VANZELF) && regels.stand === 'doe-maar' && !keuze.tekort
  staat = metConcept(staat, a.lijstId, (x) => ({ ...x, voorstel, ...(doeMaar && momenten(a.nu)) }))
  return { staat, lijstId: a.lijstId, tekort: keuze.tekort }
}

// ---- Vanzelf plannen (onderwerp 30, stap D; regels in vanzelf.ts) ----
// Met "Doe maar" kondigt de klok een voorstel zelf aan op kondigAanOp, tenzij Marc het tegenhield. In AWS doet de taak
// `kondig` dit (deel 2, nog niet gebouwd).

/** De huisregels met de stand terug op Vraag mij eerst. Stond hij daar al, dan verandert er niets. */
function metTerug<S extends ServerStaat>(s: S, reden: TerugReden, nu: string): S {
  const regels = huisregelsVan(s)
  const na = terugNaarVraag(regels, reden, nu)
  return na === regels ? s : { ...s, huisregels: na }
}

function zonderKondig(c: Concept): Concept {
  const { kondigAanOp: _, ...rest } = c
  return rest
}

/** Een concept zoals magVanzelf het leest. */
export function alsVanzelfAvond(c: Concept): VanzelfAvond {
  return {
    titel: c.titel, openVan: c.openVan, openTot: c.openTot, levering: c.levering, veilingEindtijd: c.veiling?.eindtijd,
    wijnen: c.wijnen.map((w) => ({ kaartId: w.kaartId, voorraad: w.voorraad })), voorstel: c.voorstel, tegengehouden: c.tegengehouden,
  }
}

/** Waarom de klok dit concept nu niet mag aankondigen; leeg als het mag. */
export function redenenVoorVanzelf(s: ServerStaat, c: Concept, nu: string, schakelaar = VANZELF): VanzelfReden[] {
  return magVanzelf(huisregelsVan(s), alsVanzelfAvond(c), s.voorraad, { andereOpen: avondLoopt(s), schakelaar, nu })
}

/**
 * De klok (de taak `kondig` in AWS): elk concept waarvan kondigAanOp voorbij is. Mag het, dan kondigt de klok aan
 * zoals Marc dat doet, met zijn vaste zin en de namen. Mag het niet, dan blijft het concept staan, krijgt Marc de reden,
 * en gaat de stand terug naar Vraag mij eerst na een tekort of een veranderde kaart. Alleen de rust stelt uit tot 9:00.
 */
export function kondigVanzelf<S extends ServerStaat>(s: S, nu: string, schakelaar = VANZELF): [S, Melding | undefined] {
  let na = s
  let melding: Melding | undefined
  const klaar = s.concepten.filter((c) => c.kondigAanOp && c.kondigAanOp <= nu).sort((a, b) => (a.kondigAanOp! < b.kondigAanOp! ? -1 : 1))
  for (const { lijstId } of klaar) {
    const c = zoekConcept(na, lijstId)
    if (!c) continue
    const redenen = redenenVoorVanzelf(na, c, nu, schakelaar)
    if (redenen.length === 1 && redenen[0] === 'rust') {
      na = metConcept(na, lijstId, (x) => ({ ...x, kondigAanOp: buitenRust(nu) }))
      continue
    }
    if (redenen.length === 0) {
      const namen = herletter(c.wijnen).map((w) => korteNaam(w))
      const tekst = aankondiging(huisregelsVan(na).aankondiging ?? '', namen)
      const aan = kondigAan(na, lijstId, nu, { aankondiging: tekst })
      if (aan !== na) {
        na = aan
        melding = { kop: 'Aangekondigd', tekst: `Je avond van ${dagDatum(c.openVan!)} is aangekondigd. Zet het bericht in de groep.` }
        continue
      }
    }
    // Niet aangekondigd: het concept blijft, zonder tijd, met de redenen.
    const waarom: NietVanzelf[] = redenen.length ? redenen : ['tijd_buiten_avond']
    na = metConcept(na, lijstId, (x) => ({ ...zonderKondig(x), nietVanzelf: { op: nu, redenen: waarom } }))
    const terug = TERUG_NA.find((r) => (waarom as string[]).includes(r))
    if (terug) na = metTerug(na, terug, nu)
    melding = { kop: 'Niet aangekondigd', tekst: VANZELF_TEKST[waarom[0]] }
  }
  return [na, melding]
}

/**
 * Houd tegen (POST /api/beheer/lijsten/{lijstId}/houd-tegen in deel 2): het voorstel wordt niet vanzelf aangekondigd.
 * Het concept blijft, zodat Marc het kan aanpassen en zelf aankondigen. De stand gaat terug naar Vraag mij eerst.
 */
export function houdTegen<S extends ServerStaat>(s: S, lijstId: string, nu: string): S {
  const c = zoekConcept(s, lijstId)
  if (!c?.kondigAanOp) return s
  const na = metConcept(s, lijstId, (x) => ({ ...zonderKondig(x), tegengehouden: nu }))
  return metTerug(na, 'tegengehouden', nu)
}

// ---- Leden: uitnodigen, bijhouden, verwijderen en het profiel (bouwspecificatie, hoofdstuk 5 en 6) ----
// Dezelfde regels en foutcodes als handlers/leden.py en handlers/profiel.py. Er gaat geen mail weg.

export interface Uitnodiging {
  naam: string
  email: string
  volwassen: boolean
  adres?: Adres | null
}

/** Het lid uit het token mag bestellen en bieden: 18 jaar of ouder bevestigd, met de huidige voorwaarden. */
export function magBestellen(lid: LidStaat | undefined): boolean {
  return !!lid?.volwassenBevestigdOp && lid.voorwaardenVersie === VOORWAARDEN_VERSIE
}

export function zoekLid(s: ServerStaat, lidId: string): LidStaat | undefined {
  return s.leden.find((l) => l.lidId === lidId)
}

function metLid(s: ServerStaat, lid: LidStaat): ServerStaat {
  return { ...s, leden: s.leden.map((l) => (l.lidId === lid.lidId ? lid : l)) }
}

/** POST /api/beheer/leden. Marc vinkt verplicht aan dat het lid 18 jaar of ouder is. */
export function nodigUit(s: ServerStaat, invoer: Uitnodiging & { nu: string }): Uitvoer<LidStaat> {
  const naam = leesNaam(invoer.naam)
  const email = leesEmail(invoer.email)
  const adres = controleerAdres(invoer.adres ?? null)
  if (!naam || !email || invoer.volwassen !== true || adres.fout) {
    return mislukt(s, 'ongeldig_lid', 'Vul een naam en een geldig e-mailadres in, en vink 18 jaar of ouder aan.')
  }
  if (s.leden.some((l) => l.email === email)) return mislukt(s, 'al_lid', 'Dit e-mailadres is al lid.')
  const lid: LidStaat = { lidId: `lid-n${s.volgendId}`, naam, email, uitgenodigdOp: invoer.nu, volwassenVolgensMarc: true }
  if (adres.adres) lid.adres = adres.adres
  return gelukt({ ...s, leden: [...s.leden, lid], volgendId: s.volgendId + 1 }, lid)
}

/** POST /api/beheer/leden/{lidId}/uitnodiging: dezelfde mail opnieuw, uitgenodigdOp op nu. */
export function nodigOpnieuwUit(s: ServerStaat, { lidId, nu }: { lidId: string; nu: string }): Uitvoer<LidStaat> {
  const lid = zoekLid(s, lidId)
  if (!lid) return mislukt(s, 'niet_gevonden', 'Dit lid bestaat niet (meer).')
  const na = { ...lid, uitgenodigdOp: nu }
  return gelukt(metLid(s, na), na)
}

/** PUT /api/beheer/leden/{lidId}/adres. Leeg wist het adres. */
export function zetAdres(s: ServerStaat, { lidId, adres }: { lidId: string; adres: Adres | null }): Uitvoer<LidStaat> {
  const gelezen = controleerAdres(adres)
  if (gelezen.fout) return mislukt(s, 'ongeldig_adres', 'Vul straat met huisnummer, postcode en plaats in, of laat alles leeg.')
  const lid = zoekLid(s, lidId)
  if (!lid) return mislukt(s, 'niet_gevonden', 'Dit lid bestaat niet (meer).')
  const { adres: _oud, ...zonder } = lid
  const na: LidStaat = gelezen.adres ? { ...zonder, adres: gelezen.adres } : zonder
  return gelukt(metLid(s, na), na)
}

/**
 * DELETE /api/beheer/leden/{lidId}. Iemand van het beheer niet. Een lid dat al weg is, telt als gelukt. Bestellingen
 * en biedingen blijven staan.
 */
export function verwijderLid(s: ServerStaat, { lidId }: { lidId: string }): Uitvoer<{ lidId: string }> {
  if (zoekLid(s, lidId)?.beheer) return mislukt(s, 'lid_is_beheer', 'Iemand van het beheer kun je hier niet verwijderen.')
  return gelukt({ ...s, leden: s.leden.filter((l) => l.lidId !== lidId) }, { lidId })
}

/** GET /api/mijn/profiel. Zonder rij: geen_lid. De eerste aanroep zet eersteLoginOp. */
export function profiel(s: ServerStaat, { lidId, nu }: { lidId: string; nu: string }): Uitvoer<LidStaat> {
  const lid = zoekLid(s, lidId)
  if (!lid) return mislukt(s, 'geen_lid', 'Je bent geen lid (meer) van de wijnclub.')
  if (lid.eersteLoginOp) return gelukt(s, lid)
  const na = { ...lid, eersteLoginOp: nu }
  return gelukt(metLid(s, na), na)
}

/** PUT /api/mijn/profiel met de bevestiging van 18 jaar. Nee verandert niets. */
export function bevestigVolwassen(
  s: ServerStaat,
  { lidId, volwassen, voorwaardenVersie, nu }: { lidId: string; volwassen: boolean; voorwaardenVersie?: string; nu: string },
): Uitvoer<LidStaat> {
  const lid = zoekLid(s, lidId)
  if (!lid) return mislukt(s, 'geen_lid', 'Je bent geen lid (meer) van de wijnclub.')
  if (!volwassen) return gelukt(s, lid)
  if (voorwaardenVersie !== VOORWAARDEN_VERSIE) return mislukt(s, 'ongeldig_profiel', 'Dit kun je zo niet opslaan.')
  const na = { ...lid, volwassenBevestigdOp: nu, voorwaardenVersie: VOORWAARDEN_VERSIE, voorwaardenGeaccepteerdOp: nu }
  return gelukt(metLid(s, na), na)
}
