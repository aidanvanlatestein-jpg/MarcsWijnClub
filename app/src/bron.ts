// De gegevensbron: de naad tussen de schermen en de gegevens. De schermen vragen hier en weten niet of de
// voorbeeldserver of de API antwoordt. De namen en vormen volgen het contract in contract/; vitest toetst de
// antwoorden van de voorbeeldbron daaraan (contract.test.ts), pytest de handlers (tests/contract).
//
// Een Promise, ook in de voorbeeldbron: de schermen wachten nu al en tonen een fout, net als straks met de API.
// De API-bron kent het aanbod, bestellen, betalen, de bon, je bestellingen, Marcs knoppen op de avond, herken,
// leesEtiket, het profiel en de leden. Bieden en brengen of halen na een gewonnen veiling staan nog alleen op de
// voorbeeldbron: de API heeft de veiling nog niet (week 6). Elke aanroep gaat via vraag() in api.ts, met het
// access-token uit inloggen.ts. Wat de API-bron ontvangt, zet hij met de spiegel (spiegel.ts) in de staat van de app.
import type { Bestelling as AppBestelling, LeverSoort, Levering, Over, Wijn, Wijnkaart } from './types'
import { herkenBericht, hoogsteToegestaneBod, VOORWAARDEN_VERSIE, type Adres } from './regels'
import { ALGEMEEN, maakVraag, ZONDER_SESSIE, type Sessie, type Uitkomst } from './api'
import { voorbeeldEtiket, voorbeeldOver, voorbeeldVoorstellen } from './voorbeeld'
import * as server from './voorbeeldserver'
import {
  geplandeTijden, iso, LID, magBestellen, redenenVoorConcept, tijdenBuitenAvond, zoekConcept, zoekWijn,
  type BiedingStaat, type Concept, type Fout, type FoutCode, type LidStaat, type Melding, type ServerStaat,
} from './voorbeeldserver'

export type { Fout } from './voorbeeldserver'

// ---- De vormen uit het contract ----

/** contract/bestelling-aanvraag.schema.json. Het lid komt uit het token, nooit uit de aanvraag. */
export interface BestelAanvraag {
  regels: { wijnId: string; aantal: number }[]
  levering: LeverSoort
  /** Per bestelpoging. Dezelfde sleutel nog eens geeft dezelfde bestelling terug. */
  sleutel: string
  /** Seconden van het openen van het aanbod tot de tik op Betaal. */
  bestelduur?: number
}

/** contract/bestelling.schema.json: een bestelling zoals het lid hem ziet, zonder lidId. */
export interface Bestelling {
  bestellingId: string
  bon?: string
  soort: 'lijst' | 'namens' | 'bieding'
  lijstId?: string
  regels: { wijnId: string; naam: string; jaargang?: number; foto?: string; aantal: number; prijs: number }[]
  totaal: number
  status: 'open' | 'betaald' | 'verlopen' | 'terugbetaald'
  betaalVoor: string
  levering: LeverSoort | null
  ingevoerdDoor?: 'lid' | 'beheer'
  aangemaakt: string
  betaaldOp?: string
  afgeleverdOp?: string
  /** Alleen bij POST /api/bestellingen: de betaalpagina. */
  betaalUrl?: string
}

/** contract/aanbod.schema.json, de vorm uit hoofdstuk 5 van de bouwspecificatie. */
export interface Aanbod {
  avond?: {
    lijstId: string
    titel: string
    inleiding?: string
    status: 'aangekondigd' | 'open' | 'gesloten'
    openVan: string
    openTot: string
    levering: Levering
    herinnerMij: boolean
  }
  wijnen: {
    wijnId: string
    naam: string
    korteNaam?: string
    producent?: string
    jaargang?: number
    streek?: string
    kleur?: string
    land?: string
    druif?: string
    volheid?: string
    tekst?: string
    over?: Over
    spijs?: string
    drinken?: string
    foto?: string
    prijs: number
    voorraad: number
    partij?: number
    opTafelSinds: string | null
    opSinds: string | null
  }[]
  veiling?: {
    wijnId: string
    naam: string
    biedingStatus: 'klaar' | 'open' | 'gesloten'
    startbod: number
    minimaalVolgendBod: number
    hoogstToegestaan: number
    hoogsteBod?: number
    eindtijd: string
    mijnBodIsHoogste: boolean
    biedlog: { tijdstip: string; bedrag: number; bieder?: number; jij: boolean }[]
    [veld: string]: unknown
  }
  feed?: FeedRij[]
}

/** contract/aanbod.schema.json#/$defs/feedItem: één rij uit de feed, ook het antwoord van POST .../feed. */
export interface FeedRij {
  tijdstipId: string
  tijdstip: string
  soort: 'wijn' | 'bericht' | 'gebeurtenis'
  wijnId?: string
  tekst?: string
}

/** contract/beheer-wijn.schema.json: een wijn zoals Marc hem ziet, ook voordat hij op tafel staat. */
export interface BeheerWijn {
  wijnId: string
  lijstId: string
  kaartId?: string
  volgorde?: number
  soort: 'vast' | 'bieding'
  letter?: string
  naam: string
  korteNaam?: string
  producent?: string
  jaargang?: number
  streek?: string
  kleur?: string
  land?: string
  volheid?: 'licht' | 'midden' | 'vol'
  druif?: string
  tekst?: string
  over?: Over
  spijs?: string
  drinken?: string
  foto?: string
  prijs?: number
  voorraad?: number
  partij?: number
  opTafelSinds?: string
  opSinds?: string
  /** Alleen bij een avond die vanzelf loopt: wanneer hij vanzelf op tafel komt (roadmap 30, stap C). */
  opTafelGepland?: string
  /** Wat Marc erbij zegt als hij op tafel komt. */
  zin?: string
  [veld: string]: unknown
}

/** contract/beheer-lijst.schema.json: één avond in beheer, met alle wijnen en de tellers van betaalde bonnen. */
export interface BeheerLijst {
  lijstId: string
  titel?: string
  inleiding?: string
  status: 'concept' | 'aangekondigd' | 'open' | 'gesloten'
  openVan?: string
  openTot?: string
  levering?: Levering
  aangemaakt?: string
  aangekondigdOp?: string
  geslotenOp?: string
  /** Alleen aanwezig als de avond vanzelf loopt (roadmap 30, stap C). */
  vanzelf?: true
  wijnen: BeheerWijn[]
  tellers?: { flessen: number; bonnen: number; betaald: number }
}

/** contract/herkend.schema.json: de velden uit Marcs bericht. Wat er niet in stond, is null en staat in ontbreekt. */
export interface HerkendBericht {
  naam: string | null
  producent: string | null
  jaargang: number | null
  aantal: number | null
  /** Hele centen. */
  prijs: number | null
  tekst: string | null
  ontbreekt: ('naam' | 'producent' | 'jaargang' | 'aantal' | 'prijs' | 'tekst')[]
}

/** Zo lang mag een bericht zijn (domein/herkennen.py: MAX_BERICHT). */
export const MAX_BERICHT = 2000

/** contract/etiket.schema.json: de velden van het etiket op de foto. Wat het model niet las, is null en staat in ontbreekt. */
export interface Etiket {
  naam: string | null
  producent: string | null
  jaargang: number | null
  druif: string | null
  streek: string | null
  kleur: 'rood' | 'wit' | 'rosé' | 'bubbels' | 'zoet' | null
  land: string | null
  /** Onderwerp 16, stap A: alleen de voorbeeldbron, achter de schakelaar KENMERKEN. */
  volheid?: 'licht' | 'midden' | 'vol'
  ontbreekt: ('naam' | 'producent' | 'jaargang' | 'druif' | 'streek' | 'kleur' | 'land')[]
}

/** contract/over-aanvraag.schema.json: de velden waarmee de app op het web zoekt. Prijs, aantal en Marcs tekst gaan niet mee. */
export interface OverAanvraag {
  naam: string
  producent?: string
  jaargang?: number
  streek?: string
  druif?: string
  kleur?: string
  land?: string
}

/** contract/over.schema.json: de tekst met haar bronnen, of niets gevonden. */
export type OverUitkomst = Over | { tekst: null; bronnen: [] }

/** De velden van een fles in de vorm van contract/over-aanvraag.schema.json: zonder lege velden, hoogstens 120 tekens. */
export function overAanvraag(w: { naam: string; producent?: string; jaargang?: number; streek?: string; druif?: string; kleur?: string; land?: string }): OverAanvraag {
  return zonderLeeg({
    naam: w.naam.trim().slice(0, 120),
    producent: tekstOf(w.producent, 120),
    jaargang: w.jaargang && Number.isInteger(w.jaargang) && w.jaargang >= 1900 && w.jaargang <= 2100 ? w.jaargang : undefined,
    streek: tekstOf(w.streek, 120),
    druif: tekstOf(w.druif, 120),
    kleur: tekstOf(w.kleur, 120),
    land: tekstOf(w.land, 120),
  })
}

/**
 * contract/teksten-aanvraag.schema.json: Marcs steekwoorden, de velden van de fles en, als Marc Over deze wijn al
 * liet opzoeken, die tekst. Daaruit haalt het model alleen feiten over de maker. Prijs en aantal gaan niet mee.
 */
export interface TekstenAanvraag {
  notitie: string
  overTekst?: string
  naam?: string
  producent?: string
  jaargang?: number
  streek?: string
  druif?: string
}

/** contract/teksten.schema.json: een voorstel en de woorden die niet van Marc komen. */
export interface Tekstvoorstel {
  tekst: string
  nieuw: string[]
}

/** Zo lang mag Marcs notitie zijn, en een voorstel (domein/tekst.py). */
export const MAX_NOTITIE = 500
export const MAX_VOORSTEL = 600

/** De aanvraag in de vorm van het contract: zonder lege velden, binnen de grenzen. */
export function tekstenAanvraag(w: { notitie: string; overTekst?: string; naam?: string; producent?: string; jaargang?: number; streek?: string; druif?: string }): TekstenAanvraag {
  return zonderLeeg({
    notitie: w.notitie.trim().slice(0, MAX_NOTITIE),
    overTekst: tekstOf(w.overTekst, MAX_OVER),
    naam: tekstOf(w.naam, 120),
    producent: tekstOf(w.producent, 120),
    jaargang: w.jaargang && Number.isInteger(w.jaargang) && w.jaargang >= 1900 && w.jaargang <= 2100 ? w.jaargang : undefined,
    streek: tekstOf(w.streek, 120),
    druif: tekstOf(w.druif, 120),
  })
}

/** Alleen voorstellen in de vorm van het contract, hoogstens drie. Het antwoord komt van een taalmodel. */
export function geldigeVoorstellen(uit: { voorstellen?: unknown } | undefined | null): Tekstvoorstel[] {
  if (!uit || !Array.isArray(uit.voorstellen)) return []
  return uit.voorstellen
    .filter((v): v is { tekst: string; nieuw: unknown } => !!v && typeof v.tekst === 'string' && v.tekst.trim() !== '' && v.tekst.length <= MAX_VOORSTEL)
    .map((v) => ({ tekst: v.tekst, nieuw: Array.isArray(v.nieuw) ? v.nieuw.filter((w): w is string => typeof w === 'string' && w !== '') : [] }))
    .slice(0, 3)
}

/**
 * Een voorstel in stukken, om de woorden te markeren die niet van Marc komen. Woorden vergelijkt de app zoals de
 * server (`woorden` in domein/modelantwoord.py): in kleine letters, in dezelfde Unicode-vorm.
 */
export function markeerNieuw(tekst: string, nieuw: string[]): { tekst: string; nieuw: boolean }[] {
  const set = new Set(nieuw.map((w) => w.normalize('NFC').toLocaleLowerCase('nl')))
  const stukken: { tekst: string; nieuw: boolean }[] = []
  for (const deel of tekst.split(/([\p{L}\p{N}_]+)/u)) {
    if (!deel) continue
    const isNieuw = set.has(deel.normalize('NFC').toLocaleLowerCase('nl'))
    const vorige = stukken[stukken.length - 1]
    if (vorige && vorige.nieuw === isNieuw && !isNieuw) vorige.tekst += deel
    else stukken.push({ tekst: deel, nieuw: isNieuw })
  }
  return stukken
}

/** Zo lang mag de tekst over een wijn zijn, en zoveel bronnen horen er hoogstens bij (domein/over.py). */
export const MAX_OVER = 1500
export const MAX_BRONNEN = 5

/** Alleen een gewoon https-adres, zoals contract/gedeeld.schema.json#/$defs/bron het vraagt. */
const BRON_ADRES = /^https:\/\/[a-z0-9.-]+\.[a-z0-9-]+([/?#][^\s<>"'`\\]*)?$/

/**
 * `over` zoals het bij een wijn mag staan: een tekst met minstens één bron met een veilig adres. Anders niets. De
 * tekst en de bronnen horen bij elkaar: zonder bronnen toont de app de tekst niet.
 */
export function geldigOver(over: { tekst?: unknown; bronnen?: unknown } | undefined | null): Over | undefined {
  if (!over || typeof over.tekst !== 'string' || !Array.isArray(over.bronnen)) return undefined
  const tekst = over.tekst.split('\n').map((r) => r.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n')
  const bronnen = over.bronnen
    .filter((b): b is { titel: string; url: string } => !!b && typeof b.titel === 'string' && typeof b.url === 'string')
    .map((b) => ({ titel: b.titel.trim().slice(0, 120), url: b.url }))
    .filter((b, i, alle) => b.titel && b.url.length <= 300 && BRON_ADRES.test(b.url) && alle.findIndex((x) => x.url === b.url) === i)
    .slice(0, MAX_BRONNEN)
  if (!tekst || tekst.length > MAX_OVER || bronnen.length === 0) return undefined
  return { tekst, bronnen }
}

/** contract/upload.schema.json: een ondertekende POST naar S3 voor één bestand. */
export interface Upload {
  uploadId: string
  url: string
  velden: Record<string, string>
}

/** Wat de server als foto aanneemt (domein/uploads.py). De web-app stuurt altijd een verkleinde JPEG. */
export const FOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_FOTO = 5 * 1024 * 1024

/** Alleen een adres van S3 in een regio, zoals de handler het geeft; elders gaat een foto nooit heen. */
const S3_ADRES = /^https:\/\/[a-z0-9.-]+\.s3\.[a-z0-9-]+\.amazonaws\.com\/$/

const ONGELDIGE_FOTO: Fout = { fout: 'ongeldig_bestand', bericht: 'Deze foto kan de app niet lezen. Vul zelf in.' }
const UPLOAD_MISLUKT: Fout = { fout: 'fout', bericht: 'De foto kwam niet aan. Vul zelf in.' }

/** contract/leden.schema.json#/$defs/lid: een lid in de lijst van het beheer, zonder het adres zelf. */
export interface LidOverzicht {
  lidId: string
  naam: string
  email: string
  heeftAdres: boolean
  uitgenodigdOp?: string
  ingelogd: boolean
}

/** contract/leden.schema.json#/$defs/uitgenodigd. Niet verstuurd: de mail kon niet weg; Marc kan hem opnieuw sturen. */
export interface Uitgenodigd extends LidOverzicht {
  uitnodigingVerstuurd: boolean
}

/** contract/lid-uitnodiging.schema.json. volwassen: Marc bevestigt dat het lid 18 jaar of ouder is. */
export interface LidUitnodiging {
  naam: string
  email: string
  volwassen: true
  adres?: Adres | null
}

/** contract/profiel.schema.json: het eigen profiel van het lid uit het token, met het adres. */
export interface Profiel {
  lidId: string
  naam: string
  email: string
  telefoon?: string
  adres?: Adres
  leveringVoorkeur?: LeverSoort
  volwassenBevestigdOp?: string
  voorwaardenVersie?: string
  voorwaardenGeaccepteerdOp?: string
  magBestellen: boolean
}

export type { Uitkomst } from './api'

export interface Bron {
  /** GET /api/aanbod, met ?sinds= alleen de rijen uit de feed vanaf dat tijdstip. Weigert bij een fout. */
  aanbod(sinds?: string): Promise<Aanbod>
  /** POST /api/bestellingen */
  bestel(aanvraag: BestelAanvraag): Promise<Uitkomst<Bestelling>>
  /** POST /api/mijn/betalingen */
  startBetaling(bestellingId: string): Promise<Uitkomst<{ betaalUrl: string }>>
  /** GET /api/bestellingen/{id}: de status van een eigen bon. */
  bestelling(bestellingId: string): Promise<Uitkomst<Bestelling>>
  /** POST /api/bestellingen/{id}/terug: het lid kwam terug van de betaalpagina. Geeft de bon. */
  terugVanBetalen(bestellingId: string): Promise<Uitkomst<Bestelling>>
  /** POST /api/wijnen/{wijnId}/biedingen */
  bied(wijnId: string, bedrag: number): Promise<Uitkomst<void>>
  /** PUT /api/bestellingen/{id}/levering */
  kiesLevering(bestellingId: string, levering: LeverSoort): Promise<Uitkomst<Bestelling>>
  /** GET /api/mijn/bestellingen */
  mijnBestellingen(): Promise<Bestelling[]>
  /** POST /api/beheer/herken: de velden uit Marcs WhatsApp-bericht. Alleen voor de groep beheer. */
  herken(bericht: string): Promise<Uitkomst<HerkendBericht>>
  /**
   * Het etiket op een foto lezen. Alleen voor de groep beheer. Met de API drie stappen: een uploadlink vragen
   * (POST /api/beheer/uploads), de foto rechtstreeks naar S3 sturen en lezen (POST /api/beheer/etiket).
   */
  leesEtiket(foto: Blob): Promise<Uitkomst<Etiket>>
  /**
   * POST /api/beheer/over: een tekst over de wijn uit wat het web erover zegt, met de bronnen. Alleen voor de groep
   * beheer. Vond de app niets bruikbaars, dan is `tekst` null. Het is een voorstel: Marc leest het na.
   */
  zoekOver(wijn: OverAanvraag): Promise<Uitkomst<OverUitkomst>>
  /**
   * POST /api/beheer/teksten: drie tekstvoorstellen in Marcs stijl uit zijn steekwoorden. Alleen voor de groep
   * beheer. Het zijn voorstellen: Marc kiest er een, past hem aan of schrijft zelf.
   */
  stelTekstenVoor(aanvraag: TekstenAanvraag): Promise<Uitkomst<Tekstvoorstel[]>>
  /** GET /api/mijn/profiel: het eigen profiel. Zonder rij in leden: geen_lid. */
  profiel(): Promise<Uitkomst<Profiel>>
  /** PUT /api/mijn/profiel met volwassen en de huidige voorwaardenVersie. Nee verandert niets. */
  bevestigVolwassen(ja: boolean): Promise<Uitkomst<Profiel>>
  /** GET /api/beheer/leden. Alleen voor de groep beheer. */
  leden(): Promise<Uitkomst<LidOverzicht[]>>
  /** POST /api/beheer/leden. */
  nodigUit(uitnodiging: LidUitnodiging): Promise<Uitkomst<Uitgenodigd>>
  /** POST /api/beheer/leden/{lidId}/uitnodiging. */
  nodigOpnieuwUit(lidId: string): Promise<Uitkomst<Uitgenodigd>>
  /** PUT /api/beheer/leden/{lidId}/adres. null of drie lege velden wist het adres. */
  zetAdres(lidId: string, adres: Adres | null): Promise<Uitkomst<LidOverzicht>>
  /** DELETE /api/beheer/leden/{lidId}. Niet terug te draaien. */
  verwijderLid(lidId: string): Promise<Uitkomst<{ lidId: string }>>
  /** GET /api/beheer/lijsten: de avond die open, aangekondigd of het laatst gesloten is, met alle wijnen. Geen: null. */
  beheerAvond(): Promise<Uitkomst<BeheerLijst | null>>
  /** Een concept uit Plannen aankondigen: met de API POST /api/beheer/lijsten, de wijnen, dan PUT met aangekondigd. */
  kondigAan(concept: Concept): Promise<Uitkomst<BeheerLijst>>
  /** PUT /api/beheer/lijsten/{lijstId} met status open: Begin de avond. */
  beginAvond(lijstId: string): Promise<Uitkomst<BeheerLijst>>
  /** PUT /api/beheer/lijsten/{lijstId} met status gesloten: Sluit de avond. Niet terug te draaien. */
  sluitAvond(lijstId: string): Promise<Uitkomst<BeheerLijst>>
  /** POST /api/beheer/wijnen/{wijnId}/op-tafel */
  zetOpTafel(wijnId: string): Promise<Uitkomst<BeheerWijn>>
  /** POST /api/beheer/lijsten/{lijstId}/feed: iets tegen de tafel zeggen. */
  zegTegenTafel(lijstId: string, tekst: string): Promise<Uitkomst<FeedRij>>
  /** POST /api/beheer/wijnen: een kaart uit de voorraad klaarzetten op de avond die aangekondigd of open is. */
  zetKlaar(lijstId: string, kaart: Wijnkaart, prijs: number, aantal: number): Promise<Uitkomst<BeheerWijn>>
  /** PUT /api/beheer/wijnen/{wijnId}: prijs en aantal van een wijn die nog klaarstaat. */
  wijzigKlaargezet(wijnId: string, prijs: number, aantal: number): Promise<Uitkomst<BeheerWijn>>
  /**
   * PUT /api/beheer/lijsten/{lijstId} met vanzelf false: "Ik doe het zelf". De avond loopt niet meer vanzelf en de
   * wijnen die nog niet op tafel staan, verliezen hun tijd (roadmap 30, stap C).
   */
  doeHetZelf(lijstId: string): Promise<Uitkomst<BeheerLijst>>
}

// ---- Van de voorbeeldserver naar het contract ----

/** Laat velden zonder waarde weg: in JSON bestaan ze niet. */
function zonderLeeg<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, w]) => w !== undefined)) as T
}

export function naarBestelling(b: AppBestelling): Bestelling {
  return zonderLeeg({
    bestellingId: b.bestellingId,
    bon: b.bon,
    soort: b.soort,
    lijstId: b.lijstId,
    regels: b.regels.map((r) => zonderLeeg({ wijnId: r.wijnId, naam: r.naam, jaargang: r.jaargang, foto: r.foto, aantal: r.aantal, prijs: r.prijs })),
    totaal: b.totaal,
    status: b.status,
    betaalVoor: b.betaalVoor,
    levering: b.levering,
    ingevoerdDoor: b.ingevoerdDoor,
    aangemaakt: b.aangemaakt,
    betaaldOp: b.betaaldOp,
    afgeleverdOp: b.afgeleverdOp,
  })
}

function naarVeiling(s: ServerStaat, b: BiedingStaat): NonNullable<Aanbod['veiling']> {
  const biedlog = b.biedlog.flatMap((l) =>
    l.soort === 'bod' ? [zonderLeeg({ tijdstip: l.op, bedrag: l.bedrag, bieder: l.bieder === 'jij' ? undefined : l.bieder, jij: l.bieder === 'jij' })] : [],
  )
  return zonderLeeg({
    wijnId: b.wijnId,
    naam: b.naam,
    producent: b.producent,
    jaargang: b.jaargang,
    druif: b.druif,
    streek: b.streek,
    tekst: b.tekst,
    spijs: b.spijs,
    drinken: b.drinken,
    foto: b.foto,
    spraakbericht: b.spraakbericht,
    herkomst: b.herkomst,
    bewaring: b.bewaring,
    // Open maar de zaal is nog dicht: in de tabel heet dat klaar.
    biedingStatus: b.biedingStatus === 'open' && !b.geopend ? 'klaar' : b.biedingStatus,
    startbod: b.startbod,
    minimaleVerhoging: b.minimaleVerhoging,
    minimaalVolgendBod: b.minimaalVolgendBod,
    hoogstToegestaan: hoogsteToegestaneBod(b.minimaalVolgendBod),
    hoogsteBod: b.hoogsteBod,
    aantalBiedingen: b.aantalBiedingen,
    veilingBegin: s.lijst.veilingBegin,
    geopend: b.geopend,
    eindtijd: b.eindtijd,
    mijnBodIsHoogste: b.mijnBodIsHoogste,
    biedlog,
  })
}

/** GET /api/aanbod in de vorm uit hoofdstuk 5. Wat er niet is, ontbreekt. */
export function naarAanbod(s: ServerStaat): Aanbod {
  const l = s.lijst
  const status: NonNullable<Aanbod['avond']>['status'] = l.status === 'gesloten' || l.fase === 'gesloten' ? 'gesloten' : l.fase === 'live' ? 'open' : 'aangekondigd'
  // Bij aangekondigd alle wijnen die klaarstaan, daarna alleen wat op tafel staat of stond.
  const wijnen = l.wijnen
    .filter((w) => status === 'aangekondigd' || w.opTafelSinds)
    .map((w) =>
      zonderLeeg({
        wijnId: w.wijnId,
        naam: w.naam,
        korteNaam: w.korteNaam,
        producent: w.producent,
        jaargang: w.jaargang,
        streek: w.streek,
        kleur: w.kleur,
        land: w.land,
        druif: w.druif,
        volheid: w.volheid,
        tekst: w.tekst,
        over: geldigOver(w.over),
        spijs: w.spijs,
        drinken: w.drinken,
        foto: w.foto,
        prijs: w.prijs,
        voorraad: w.voorraad,
        partij: w.partij,
        opTafelSinds: w.opTafelSinds ?? null,
        opSinds: w.opSinds ?? null,
      }),
    )
  const veiling = server.veilingVanAvond(s)
  return zonderLeeg({
    avond: zonderLeeg({
      lijstId: l.lijstId, titel: l.titel, inleiding: l.inleiding, status, openVan: l.openVan, openTot: l.openTot,
      levering: l.levering, herinnerMij: s.herinnering,
    }),
    wijnen,
    veiling: veiling ? naarVeiling(s, veiling) : undefined,
    feed: s.feed.length ? s.feed.map(naarFeedRij) : undefined,
  })
}

/** Een rij uit de feed van de voorbeeldserver, in de vorm van het contract. */
export function naarFeedRij(f: ServerStaat['feed'][number]): FeedRij {
  return f.soort === 'wijn'
    ? { tijdstipId: `${f.op}#${f.id}`, tijdstip: f.op, soort: f.soort, wijnId: f.wijnId }
    : { tijdstipId: `${f.op}#${f.id}`, tijdstip: f.op, soort: f.soort, tekst: f.tekst }
}

const KLEUREN = ['rood', 'wit', 'rosé', 'bubbels', 'zoet']

/** Een wijn van de voorbeeldserver zoals Marc hem in beheer ziet (contract/beheer-wijn.schema.json). */
export function naarBeheerWijn(w: Wijn, lijstId: string): BeheerWijn {
  return zonderLeeg({
    wijnId: w.wijnId, lijstId, kaartId: w.kaartId, volgorde: w.volgorde, soort: 'vast' as const, letter: w.letter, naam: w.naam,
    korteNaam: w.korteNaam, producent: w.producent, jaargang: w.jaargang, streek: w.streek,
    kleur: w.kleur && KLEUREN.includes(w.kleur) ? w.kleur : undefined, land: w.land, volheid: w.volheid, druif: w.druif,
    tekst: w.tekst || undefined, over: geldigOver(w.over), spijs: w.spijs, drinken: w.drinken, foto: w.foto, prijs: w.prijs, voorraad: w.voorraad,
    partij: w.partij, opTafelSinds: w.opTafelSinds, opSinds: w.opSinds, opTafelGepland: w.opTafelGepland, zin: w.zin,
  })
}

/** De avond van de voorbeeldserver zoals GET /api/beheer/lijsten hem geeft, met de tellers van betaalde bonnen. */
export function naarBeheerLijst(s: ServerStaat): BeheerLijst {
  const l = s.lijst
  const status: BeheerLijst['status'] = l.status === 'gesloten' || l.fase === 'gesloten' ? 'gesloten' : l.fase === 'live' ? 'open' : 'aangekondigd'
  const betaald = s.bestellingen.filter((b) => b.lijstId === l.lijstId && b.status === 'betaald')
  return zonderLeeg({
    lijstId: l.lijstId, titel: l.titel, inleiding: l.inleiding, status, openVan: l.openVan, openTot: l.openTot, levering: l.levering,
    aangekondigdOp: l.aankondigingOp, geslotenOp: l.geslotenOp, vanzelf: l.vanzelf ? (true as const) : undefined,
    wijnen: l.wijnen.map((w) => naarBeheerWijn(w, l.lijstId)),
    tellers: {
      flessen: betaald.reduce((som, b) => som + b.regels.reduce((x, r) => x + r.aantal, 0), 0),
      bonnen: betaald.length,
      betaald: betaald.reduce((som, b) => som + b.totaal, 0),
    },
  })
}

/** Een tekst voor een veld met minLength 1: een lege tekst gaat niet mee. */
function tekstOf(waarde: string | undefined, max: number): string | undefined {
  const schoon = waarde?.trim()
  return schoon ? schoon.slice(0, max) : undefined
}

/**
 * POST /api/beheer/wijnen (contract/wijn-aanvraag.schema.json) uit een wijn of kaart, met prijs en aantal. Bij een
 * avond die vanzelf loopt ook de tijd en de zin (roadmap 30, stap C).
 */
export function wijnAanvraag(
  lijstId: string,
  w: Omit<Wijn, 'wijnId' | 'letter' | 'volgorde' | 'prijs' | 'voorraad'> & { letter?: string },
  prijs: number,
  aantal: number,
  plan: { opTafelGepland?: string; zin?: string } = {},
) {
  return zonderLeeg({
    lijstId,
    naam: w.naam.trim().slice(0, 120),
    korteNaam: tekstOf(w.korteNaam, 40),
    producent: tekstOf(w.producent, 120),
    jaargang: w.jaargang && w.jaargang >= 1900 && w.jaargang <= 2100 ? w.jaargang : undefined,
    streek: tekstOf(w.streek, 60),
    kleur: w.kleur && KLEUREN.includes(w.kleur) ? w.kleur : undefined,
    land: tekstOf(w.land, 40),
    volheid: w.volheid,
    druif: tekstOf(w.druif, 120),
    tekst: tekstOf(w.tekst, 1000),
    over: geldigOver(w.over),
    spijs: tekstOf(w.spijs, 200),
    drinken: tekstOf(w.drinken, 200),
    prijs,
    voorraad: aantal,
    letter: w.letter && /^[A-Z]{1,2}$/.test(w.letter) ? w.letter : undefined,
    opTafelGepland: plan.opTafelGepland,
    zin: tekstOf(plan.zin, 280),
  })
}

/** Een lid in de lijst van het beheer, zoals handlers/leden.py het geeft: zonder het adres zelf. */
export function naarLidOverzicht(l: LidStaat): LidOverzicht {
  return zonderLeeg({ lidId: l.lidId, naam: l.naam, email: l.email, heeftAdres: !!l.adres, uitgenodigdOp: l.uitgenodigdOp, ingelogd: !!l.eersteLoginOp })
}

/** Het eigen profiel, zoals handlers/profiel.py het geeft. */
export function naarProfiel(l: LidStaat): Profiel {
  return zonderLeeg({
    lidId: l.lidId, naam: l.naam, email: l.email, telefoon: l.telefoon, adres: l.adres, leveringVoorkeur: l.leveringVoorkeur,
    volwassenBevestigdOp: l.volwassenBevestigdOp, voorwaardenVersie: l.voorwaardenVersie, voorwaardenGeaccepteerdOp: l.voorwaardenGeaccepteerdOp,
    magBestellen: magBestellen(l),
  })
}

/** De leden op naam, zoals de handler ze geeft. */
function opNaam(leden: LidStaat[]): LidOverzicht[] {
  return leden.map(naarLidOverzicht).sort((a, b) => a.naam.toLowerCase().localeCompare(b.naam.toLowerCase()))
}

// ---- De voorbeeldbron ----

/** Waar de voorbeeldbron de ServerStaat leest en het resultaat terugschrijft: de staat van de app. */
export interface Winkel {
  lees(): ServerStaat
  schrijf(staat: ServerStaat, melding?: Melding): void
}

function nuUtc(): string {
  return iso(new Date())
}

/**
 * De bron achter de schermen zolang er geen API is: hij roept de voorbeeldserver aan voor het ingelogde
 * lid en geeft de vorm uit het contract terug. Het nagebootste betalen houdt zijn eigen pagina.
 */
export function maakVoorbeeldBron(winkel: Winkel, klok: () => string = nuUtc, wacht: (ms: number) => Promise<void> = wachtEven): Bron {
  // Dezelfde sleutel nog eens geeft dezelfde bestelling terug, zonder nieuwe betaling.
  const pogingen = new Map<string, string>()
  const uitkomst = <T, U>(uit: server.Uitvoer<T>, vorm: (antwoord: T) => U): Uitkomst<U> => {
    if (uit.fout) return { ok: false, fout: uit.fout }
    winkel.schrijf(uit.staat, uit.melding)
    return { ok: true, waarde: vorm(uit.antwoord as T) }
  }
  return {
    async aanbod(sinds) {
      const aanbod = naarAanbod(winkel.lees())
      if (sinds === undefined || !aanbod.feed) return aanbod
      // sinds is inclusief, zoals in de handler: de rijen met tijdstipId vanaf dat tijdstip.
      const feed = aanbod.feed.filter((r) => r.tijdstipId >= sinds)
      const { feed: _, ...zonder } = aanbod
      return feed.length ? { ...zonder, feed } : zonder
    },
    async bestel(aanvraag) {
      const s = winkel.lees()
      const eerder = pogingen.get(aanvraag.sleutel)
      const bestaand = eerder ? server.zoekBestelling(s, eerder) : undefined
      if (bestaand) return { ok: true, waarde: { ...naarBestelling(bestaand), betaalUrl: `#/bon/${encodeURIComponent(bestaand.bestellingId)}` } }
      const uit = server.bestel(s, { lidId: LID, regels: aanvraag.regels, levering: aanvraag.levering, door: 'lid', nu: klok() })
      return uitkomst(uit, (b) => {
        pogingen.set(aanvraag.sleutel, b.bestellingId)
        return { ...naarBestelling(b), betaalUrl: `#/bon/${encodeURIComponent(b.bestellingId)}` }
      })
    },
    async startBetaling(bestellingId) {
      return uitkomst(server.startBetaling(winkel.lees(), { lidId: LID, bestellingId, nu: klok() }), (a) => a)
    },
    async bestelling(bestellingId) {
      return eigenBestelling(winkel.lees(), bestellingId)
    },
    async terugVanBetalen(bestellingId) {
      // Het nagebootste betalen heeft geen tijdlijn; terugkomen verandert niets.
      return eigenBestelling(winkel.lees(), bestellingId)
    },
    async bied(wijnId, bedrag) {
      return uitkomst(server.bied(winkel.lees(), { wijnId, bedrag, nu: klok() }), () => undefined)
    },
    async kiesLevering(bestellingId, levering) {
      return uitkomst(server.leveringBieding(winkel.lees(), { lidId: LID, bestellingId, levering }), naarBestelling)
    },
    async mijnBestellingen() {
      const s = winkel.lees()
      // De bestellingen van de laatste avond, en gewonnen flessen die nog niet zijn afgeleverd.
      return s.bestellingen
        .filter((b) => b.lidId === LID && (b.lijstId === s.lijst.lijstId || (b.soort === 'bieding' && !b.afgeleverdOp)))
        .map(naarBestelling)
    },
    async herken(bericht) {
      return herkenMetRegel(bericht)
    },
    async leesEtiket(foto) {
      // Zelfde grenzen als de handler; het model kijkt niet echt. Even wachten, zoals het model ook doet.
      if (!(FOTO_TYPES as readonly string[]).includes(foto.type) || foto.size === 0 || foto.size > MAX_FOTO) return { ok: false, fout: ONGELDIGE_FOTO }
      await wacht(VOORBEELD_LEESTIJD)
      return { ok: true, waarde: voorbeeldEtiketUitkomst() }
    },
    async zoekOver(wijn) {
      // Zelfde grens als de handler: zonder naam geen zoekvraag. De app zoekt niet echt; de tekst is een voorbeeld.
      if (!wijn.naam?.trim()) return { ok: false, fout: { fout: 'ongeldige_wijn', bericht: 'De invoer klopt niet.' } }
      await wacht(VOORBEELD_LEESTIJD)
      return { ok: true, waarde: { tekst: voorbeeldOver.tekst, bronnen: voorbeeldOver.bronnen.map((b) => ({ ...b })) } }
    },
    async stelTekstenVoor(aanvraag) {
      // Zelfde grens als de handler: zonder steekwoorden geen voorstel. Het model schrijft niet echt; de teksten zijn
      // voorbeelden. Met een tekst over de wijn krijgt het tweede voorstel er de voorbeeldalinea over de maker bij.
      if (!aanvraag.notitie?.trim() || aanvraag.notitie.length > MAX_NOTITIE || (aanvraag.overTekst !== undefined && (!aanvraag.overTekst.trim() || aanvraag.overTekst.length > MAX_OVER))) {
        return { ok: false, fout: { fout: 'ongeldige_notitie', bericht: 'De invoer klopt niet.' } }
      }
      await wacht(VOORBEELD_LEESTIJD)
      return { ok: true, waarde: voorbeeldVoorstellen(!!aanvraag.overTekst) }
    },
    async profiel() {
      return uitkomst(server.profiel(winkel.lees(), { lidId: LID, nu: klok() }), naarProfiel)
    },
    async bevestigVolwassen(ja) {
      return uitkomst(
        server.bevestigVolwassen(winkel.lees(), { lidId: LID, volwassen: ja, voorwaardenVersie: VOORWAARDEN_VERSIE, nu: klok() }),
        naarProfiel,
      )
    },
    async leden() {
      return { ok: true, waarde: opNaam(winkel.lees().leden) }
    },
    async nodigUit(uitnodiging) {
      // Er gaat geen mail weg; in het voorbeeld is hij altijd "verstuurd".
      return uitkomst(server.nodigUit(winkel.lees(), { ...uitnodiging, nu: klok() }), (l) => ({ ...naarLidOverzicht(l), uitnodigingVerstuurd: true }))
    },
    async nodigOpnieuwUit(lidId) {
      return uitkomst(server.nodigOpnieuwUit(winkel.lees(), { lidId, nu: klok() }), (l) => ({ ...naarLidOverzicht(l), uitnodigingVerstuurd: true }))
    },
    async zetAdres(lidId, adres) {
      return uitkomst(server.zetAdres(winkel.lees(), { lidId, adres }), naarLidOverzicht)
    },
    async verwijderLid(lidId) {
      return uitkomst(server.verwijderLid(winkel.lees(), { lidId }), (a) => a)
    },
    async beheerAvond() {
      return { ok: true, waarde: naarBeheerLijst(winkel.lees()) }
    },
    async kondigAan(concept) {
      const s = winkel.lees()
      const c = zoekConcept(s, concept.lijstId)
      if (!c) return { ok: false, fout: { fout: 'niet_gevonden', bericht: 'Deze avond is er niet (meer).' } }
      const redenen = redenenVoorConcept(s, c, klok())
      if (redenen.length > 0) return { ok: false, fout: { fout: 'niet_aan_te_kondigen', bericht: 'De avond is nog niet klaar om aan te kondigen.', redenen } }
      if (tijdenBuitenAvond(c).length > 0) return { ok: false, fout: TIJD_BUITEN_AVOND }
      const na = server.kondigAan(s, c.lijstId, klok())
      winkel.schrijf(na)
      return { ok: true, waarde: naarBeheerLijst(na) }
    },
    async beginAvond(lijstId) {
      const s = winkel.lees()
      if (s.lijst.lijstId !== lijstId) return { ok: false, fout: NIET_GEVONDEN }
      if (s.lijst.fase !== 'aangekondigd') return { ok: false, fout: ANDERE_STAND }
      return uitkomst(server.beginAvond(s, klok()), () => naarBeheerLijst(winkel.lees()))
    },
    async sluitAvond(lijstId) {
      const s = winkel.lees()
      if (s.lijst.lijstId !== lijstId) return { ok: false, fout: NIET_GEVONDEN }
      if (s.lijst.fase !== 'live' || s.lijst.status !== 'open') return { ok: false, fout: ANDERE_STAND }
      return uitkomst(server.sluitLijst(s, klok()), () => naarBeheerLijst(winkel.lees()))
    },
    async zetOpTafel(wijnId) {
      const s = winkel.lees()
      const w = zoekWijn(s, wijnId)
      if (!w) return { ok: false, fout: NIET_GEVONDEN }
      if (s.lijst.fase !== 'live' || s.lijst.status !== 'open') return { ok: false, fout: AVOND_DICHT }
      if (w.opTafelSinds) return { ok: false, fout: AL_OP_TAFEL }
      const na = server.zetOpTafel(s, wijnId, klok())
      winkel.schrijf(na)
      return { ok: true, waarde: naarBeheerWijn(zoekWijn(na, wijnId)!, na.lijst.lijstId) }
    },
    async zegTegenTafel(lijstId, tekst) {
      const s = winkel.lees()
      const schoon = tekst.trim()
      if (!schoon || schoon.length > MAX_TAFELBERICHT || /[\r\n]/.test(schoon) || /https?:\/\/|www\./i.test(schoon)) {
        return { ok: false, fout: { fout: 'ongeldig_bericht', bericht: 'Schrijf één regel van hoogstens 280 tekens, zonder link.' } }
      }
      if (s.lijst.lijstId !== lijstId) return { ok: false, fout: NIET_GEVONDEN }
      if (s.lijst.fase !== 'live' || s.lijst.status !== 'open') return { ok: false, fout: AVOND_DICHT }
      const na = server.bericht(s, schoon, klok())
      winkel.schrijf(na)
      return { ok: true, waarde: naarFeedRij(na.feed.at(-1)!) }
    },
    async zetKlaar(lijstId, kaart, prijs, aantal) {
      const s = winkel.lees()
      // Meerdere wijnen na elkaar (roadmap 29, O1) vallen in dezelfde milliseconde: het volgnummer houdt ze uit elkaar.
      const wijnId = `wijn-${Date.now()}-${s.lijst.wijnen.length}`
      const na = server.zetKlaar(s, { lijstId, kaartId: kaart.kaartId, wijnId, prijs, aantal })
      if (na === s) return { ok: false, fout: { fout: 'ongeldige_wijn', bericht: 'Deze wijn kan niet op die avond. Staat hij er al?' } }
      winkel.schrijf(na)
      const w = zoekWijn(na, wijnId)
      return { ok: true, waarde: w ? naarBeheerWijn(w, lijstId) : { wijnId, lijstId, soort: 'vast', naam: kaart.naam, prijs, voorraad: aantal } }
    },
    async wijzigKlaargezet(wijnId, prijs, aantal) {
      const s = winkel.lees()
      const na = server.wijzigKlaargezet(s, s.lijst.lijstId, wijnId, { prijs, aantal })
      if (na === s) return { ok: false, fout: AL_OP_TAFEL }
      winkel.schrijf(na)
      return { ok: true, waarde: naarBeheerWijn(zoekWijn(na, wijnId)!, na.lijst.lijstId) }
    },
    async doeHetZelf(lijstId) {
      const s = winkel.lees()
      if (s.lijst.lijstId !== lijstId) return { ok: false, fout: NIET_GEVONDEN }
      if (s.lijst.status !== 'open') return { ok: false, fout: AVOND_DICHT }
      winkel.schrijf(server.doeHetZelf(s))
      return { ok: true, waarde: naarBeheerLijst(winkel.lees()) }
    },
  }
}

/** Zo lang mag een bericht aan de tafel zijn (contract/feed-aanvraag.schema.json). */
export const MAX_TAFELBERICHT = 280

const NIET_GEVONDEN: Fout = { fout: 'niet_gevonden', bericht: 'Dit is er niet (meer).' }
const ANDERE_STAND: Fout = { fout: 'ongeldige_overgang', bericht: 'De avond staat al anders. Kijk hoe hij nu staat.' }
const AVOND_DICHT: Fout = { fout: 'avond_dicht', bericht: 'De avond is niet open.' }
const AL_OP_TAFEL: Fout = { fout: 'al_op_tafel', bericht: 'Deze wijn staat al op tafel.' }
const TIJD_BUITEN_AVOND: Fout = { fout: 'tijd_buiten_avond', bericht: 'Die tijd valt buiten de avond.' }

/** Een bon van het ingelogde lid in de vorm van het contract; van een ander lid niet_gevonden, net als de handler. */
function eigenBestelling(s: ServerStaat, bestellingId: string): Uitkomst<Bestelling> {
  const b = server.zoekBestelling(s, bestellingId)
  if (!b || b.lidId !== LID) return { ok: false, fout: { fout: 'niet_gevonden', bericht: 'Deze bon is er niet (meer).' } }
  return { ok: true, waarde: naarBestelling(b) }
}

/** Zo lang doet de voorbeeldbron over het etiket: lang genoeg om "Ik lees het etiket…" te zien. */
export const VOORBEELD_LEESTIJD = 600

function wachtEven(ms: number): Promise<void> {
  return new Promise((klaar) => setTimeout(klaar, ms))
}

/** Het voorbeeldetiket in de vorm van het contract. Een foto zonder bericht geeft zo ook een naam en een jaar. */
export function voorbeeldEtiketUitkomst(): Etiket {
  return {
    naam: voorbeeldEtiket.naam,
    producent: voorbeeldEtiket.producent,
    jaargang: voorbeeldEtiket.jaargang,
    druif: voorbeeldEtiket.druif,
    streek: voorbeeldEtiket.streek,
    kleur: voorbeeldEtiket.kleur,
    land: voorbeeldEtiket.land,
    volheid: voorbeeldEtiket.volheid,
    ontbreekt: [],
  }
}

/**
 * Het voorbeeld van herkennen: een eenvoudige regel in plaats van het taalmodel, in de vorm van het contract.
 * Zelfde grenzen als de handler: een leeg of te lang bericht is ongeldig.
 */
export function herkenMetRegel(bericht: string): Uitkomst<HerkendBericht> {
  if (!bericht.trim() || bericht.length > MAX_BERICHT) return { ok: false, fout: { fout: 'ongeldig_bericht', bericht: 'De invoer klopt niet.' } }
  const h = herkenBericht(bericht)
  const waarde: Omit<HerkendBericht, 'ontbreekt'> = {
    naam: h.naam || null,
    producent: null,
    jaargang: h.jaargang ?? null,
    aantal: h.aantal ?? null,
    prijs: h.prijs || null,
    tekst: h.tekst || null,
  }
  const ontbreekt = (Object.keys(waarde) as (keyof typeof waarde)[]).filter((veld) => waarde[veld] === null)
  return { ok: true, waarde: { ...waarde, ontbreekt } }
}

/** Zolang de koppeling er niet is: een duidelijke fout in plaats van voorbeeldgegevens die echt lijken. */
export function nietGekoppeldeBron(): Bron {
  const fout: Fout = { fout: 'fout', bericht: 'De koppeling met de wijnclub is er nog niet.' }
  const nee = async () => ({ ok: false as const, fout })
  return {
    aanbod: () => Promise.reject(new Error(fout.bericht)),
    bestel: nee,
    startBetaling: nee,
    bestelling: nee,
    terugVanBetalen: nee,
    bied: nee,
    kiesLevering: nee,
    mijnBestellingen: () => Promise.reject(new Error(fout.bericht)),
    herken: nee,
    leesEtiket: nee,
    zoekOver: nee,
    stelTekstenVoor: nee,
    profiel: nee,
    bevestigVolwassen: nee,
    leden: nee,
    nodigUit: nee,
    nodigOpnieuwUit: nee,
    zetAdres: nee,
    verwijderLid: nee,
    beheerAvond: nee,
    kondigAan: nee,
    beginAvond: nee,
    sluitAvond: nee,
    zetOpTafel: nee,
    zegTegenTafel: nee,
    zetKlaar: nee,
    wijzigKlaargezet: nee,
    doeHetZelf: nee,
  }
}

// ---- De API-bron ----

/**
 * Waar de API-bron zet wat hij ontvangt: de staat van de app, via spiegel.ts. Zo lezen de schermen de gegevens van de
 * API op dezelfde plek als die van de voorbeeldbron. Zonder spiegel (in de tests) geeft de bron alleen antwoord.
 */
export interface Spiegel {
  /** Het hele aanbod, zonder ?sinds=. Het pollen (pollen.ts) zet de tussenstanden zelf. */
  aanbod(aanbod: Aanbod): void
  /** alles: GET /api/mijn/bestellingen, dat vervangt wat er stond. Anders één bon die bijgewerkt is. */
  bestellingen(bestellingen: Bestelling[], alles: boolean): void
  beheerLijst(lijst: BeheerLijst): void
}

/** De avond die Marc nu ziet: open, anders aangekondigd, anders de laatst gesloten. Zoals opslag.huidige_avond. */
export function huidigeAvond(lijsten: BeheerLijst[]): BeheerLijst | null {
  for (const status of ['open', 'aangekondigd', 'gesloten'] as const) {
    const gevonden = lijsten.filter((l) => l.status === status).sort((a, b) => ((a.openTot ?? '') < (b.openTot ?? '') ? 1 : -1))[0]
    if (gevonden) return gevonden
  }
  return null
}

const VEILING_NOG_NIET: Fout = {
  fout: 'fout',
  bericht: 'Een veiling kan de app nog niet aankondigen. Haal de veiling van deze avond en probeer het opnieuw.',
}

/** Wat de API-bron nodig heeft. De sessie en fetch zijn te vervangen, voor de tests. */
export interface ApiOpties {
  /** Het begin van elk pad, uit config.json: "/api". */
  api: string
  /** Het inloggen (inloggen.ts): het access-token, verversen bij een 401, uitloggen. */
  sessie?: Sessie
  /** Alleen een token, zonder verversen. Voor de tests. */
  token?: () => Promise<string | undefined>
  doeFetch?: typeof fetch
  /** Waar de antwoorden heen gaan; zie Spiegel. */
  spiegel?: Spiegel
}

/**
 * De bron die met de API praat. Bieden en brengen of halen na een gewonnen veiling geven "nog niet gekoppeld" tot de
 * veiling er is (week 6). Een fout gaat nooit als uitzondering naar het scherm, en nooit met details van het netwerk.
 * Alleen aanbod() en mijnBestellingen() weigeren hun Promise, zoals de voorbeeldbron.
 */
export function maakApiBron({ api, sessie, token, doeFetch, spiegel }: ApiOpties): Bron {
  const vraag = maakVraag({ api, sessie: sessie ?? (token ? { ...ZONDER_SESSIE, token } : ZONDER_SESSIE), doeFetch })
  const naarS3 = doeFetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const pad = (deel: string) => encodeURIComponent(deel)
  /** Een concept dat half aangekondigd is: de avond en de wijnen die al op de server staan. Opnieuw gaat verder. */
  const halfAangekondigd = new Map<string, { lijstId: string; wijnen: Set<string> }>()

  async function aanbod(sinds?: string): Promise<Aanbod> {
    const uit = await vraag<Aanbod>(sinds === undefined ? '/aanbod' : `/aanbod?sinds=${encodeURIComponent(sinds)}`)
    if (!uit.ok) throw new Error(uit.fout.bericht)
    if (!Array.isArray(uit.waarde.wijnen)) throw new Error(ALGEMEEN.bericht)
    return uit.waarde
  }
  /** Na een wijziging: het hele aanbod opnieuw in de spiegel. Lukt het niet, dan haalt het pollen het in. */
  async function ververs(): Promise<void> {
    if (!spiegel) return
    try {
      spiegel.aanbod(await aanbod())
    } catch {
      // Het pollen vraagt over drie seconden opnieuw.
    }
  }
  async function beheerAvond(): Promise<Uitkomst<BeheerLijst | null>> {
    const uit = await vraag<{ lijsten: BeheerLijst[] }>('/beheer/lijsten')
    if (!uit.ok) return uit
    if (!Array.isArray(uit.waarde.lijsten)) return { ok: false, fout: ALGEMEEN }
    const avond = huidigeAvond(uit.waarde.lijsten)
    if (avond) spiegel?.beheerLijst(avond)
    return { ok: true, waarde: avond }
  }
  /** Na een knop van Marc: zijn avond en het aanbod opnieuw, zodat tellers, voorraad en feed kloppen. */
  async function naMarc<T>(uit: Uitkomst<T>): Promise<Uitkomst<T>> {
    if (uit.ok) await Promise.all([beheerAvond(), ververs()])
    return uit
  }
  async function eenBon(uit: Uitkomst<Bestelling>): Promise<Uitkomst<Bestelling>> {
    if (uit.ok) spiegel?.bestellingen([uit.waarde], false)
    return uit
  }
  return {
    ...nietGekoppeldeBron(),
    aanbod,
    async bestel(aanvraag) {
      const uit = await vraag<Bestelling>('/bestellingen', { method: 'POST', inhoud: aanvraag })
      if (uit.ok) {
        const { betaalUrl: _, ...bon } = uit.waarde
        spiegel?.bestellingen([bon], false)
      }
      // Is er iets net op, of veranderde de avond, dan meteen de nieuwe stand: het scherm Net op zegt dan welke wijn.
      if (!uit.ok && ['uitverkocht', 'niet_op_tafel', 'avond_dicht'].includes(uit.fout.fout)) await ververs()
      return uit
    },
    startBetaling: (bestellingId) => vraag<{ betaalUrl: string }>('/mijn/betalingen', { method: 'POST', inhoud: { bestellingId } }),
    bestelling: async (bestellingId) => eenBon(await vraag<Bestelling>(`/bestellingen/${pad(bestellingId)}`)),
    terugVanBetalen: async (bestellingId) => eenBon(await vraag<Bestelling>(`/bestellingen/${pad(bestellingId)}/terug`, { method: 'POST' })),
    async mijnBestellingen() {
      const uit = await vraag<{ bestellingen: Bestelling[] }>('/mijn/bestellingen')
      if (!uit.ok) throw new Error(uit.fout.bericht)
      if (!Array.isArray(uit.waarde.bestellingen)) throw new Error(ALGEMEEN.bericht)
      spiegel?.bestellingen(uit.waarde.bestellingen, true)
      return uit.waarde.bestellingen
    },
    beheerAvond,
    async kondigAan(concept) {
      if (concept.veiling) return { ok: false, fout: VEILING_NOG_NIET }
      // Bij vanzelf: de avond met vanzelf, en elke wijn met zijn tijd en zin (roadmap 30, stap C).
      const tijden = geplandeTijden(concept)
      let stand = halfAangekondigd.get(concept.lijstId)
      if (!stand) {
        const nieuw = await vraag<BeheerLijst>('/beheer/lijsten', {
          method: 'POST',
          inhoud: zonderLeeg({
            titel: concept.titel.trim() || undefined,
            inleiding: concept.inleiding?.trim() || undefined,
            openVan: concept.openVan,
            openTot: concept.openTot,
            levering: concept.levering,
            vanzelf: concept.vanzelf ? true : undefined,
          }),
        })
        if (!nieuw.ok) return nieuw
        stand = { lijstId: nieuw.waarde.lijstId, wijnen: new Set() }
        halfAangekondigd.set(concept.lijstId, stand)
      }
      for (const w of [...concept.wijnen].sort((a, b) => a.volgorde - b.volgorde)) {
        if (stand.wijnen.has(w.wijnId)) continue
        const plan = concept.vanzelf ? { opTafelGepland: tijden.get(w.wijnId), zin: w.zin } : {}
        const klaar = await vraag<BeheerWijn>('/beheer/wijnen', { method: 'POST', inhoud: wijnAanvraag(stand.lijstId, w, w.prijs, w.partij ?? w.voorraad, plan) })
        if (!klaar.ok) return klaar
        stand.wijnen.add(w.wijnId)
      }
      const uit = await vraag<BeheerLijst>(`/beheer/lijsten/${pad(stand.lijstId)}`, { method: 'PUT', inhoud: { status: 'aangekondigd' } })
      if (uit.ok) halfAangekondigd.delete(concept.lijstId)
      return naMarc(uit)
    },
    beginAvond: async (lijstId) => naMarc(await vraag<BeheerLijst>(`/beheer/lijsten/${pad(lijstId)}`, { method: 'PUT', inhoud: { status: 'open' } })),
    sluitAvond: async (lijstId) => naMarc(await vraag<BeheerLijst>(`/beheer/lijsten/${pad(lijstId)}`, { method: 'PUT', inhoud: { status: 'gesloten' } })),
    zetOpTafel: async (wijnId) => naMarc(await vraag<BeheerWijn>(`/beheer/wijnen/${pad(wijnId)}/op-tafel`, { method: 'POST' })),
    zegTegenTafel: async (lijstId, tekst) => naMarc(await vraag<FeedRij>(`/beheer/lijsten/${pad(lijstId)}/feed`, { method: 'POST', inhoud: { tekst: tekst.trim() } })),
    zetKlaar: async (lijstId, kaart, prijs, aantal) => naMarc(await vraag<BeheerWijn>('/beheer/wijnen', { method: 'POST', inhoud: wijnAanvraag(lijstId, kaart, prijs, aantal) })),
    wijzigKlaargezet: async (wijnId, prijs, aantal) => naMarc(await vraag<BeheerWijn>(`/beheer/wijnen/${pad(wijnId)}`, { method: 'PUT', inhoud: { prijs, voorraad: aantal } })),
    doeHetZelf: async (lijstId) => naMarc(await vraag<BeheerLijst>(`/beheer/lijsten/${pad(lijstId)}`, { method: 'PUT', inhoud: { vanzelf: false } })),
    herken: (bericht) => vraag<HerkendBericht>('/beheer/herken', { method: 'POST', inhoud: { bericht } }),
    async leesEtiket(foto) {
      if (!(FOTO_TYPES as readonly string[]).includes(foto.type) || foto.size === 0 || foto.size > MAX_FOTO) return { ok: false, fout: ONGELDIGE_FOTO }
      // 1. Een uploadlink. De server kiest de naam.
      const link = await vraag<Upload>('/beheer/uploads', { method: 'POST', inhoud: { soort: 'foto', type: foto.type } })
      if (!link.ok) return link
      const { uploadId, url, velden } = link.waarde
      if (typeof uploadId !== 'string' || typeof url !== 'string' || !S3_ADRES.test(url) || !velden || typeof velden !== 'object') {
        return { ok: false, fout: UPLOAD_MISLUKT }
      }
      // 2. De foto rechtstreeks naar S3, zonder token: de handtekening in de velden is de toestemming. Het
      // bestand komt als laatste veld, zoals S3 vraagt.
      try {
        const formulier = new FormData()
        for (const [sleutel, waarde] of Object.entries(velden)) formulier.append(sleutel, String(waarde))
        formulier.append('file', foto)
        const antwoord = await naarS3(url, { method: 'POST', body: formulier })
        if (!antwoord.ok) return { ok: false, fout: UPLOAD_MISLUKT }
      } catch {
        return { ok: false, fout: UPLOAD_MISLUKT }
      }
      // 3. Lezen.
      return vraag<Etiket>('/beheer/etiket', { method: 'POST', inhoud: { uploadId } })
    },
    async zoekOver(wijn) {
      const uit = await vraag<OverUitkomst>('/beheer/over', { method: 'POST', inhoud: overAanvraag(wijn) })
      if (!uit.ok) return uit
      // Het antwoord is een voorstel van buiten: alleen een tekst met bronnen met een veilig adres komt op het scherm.
      return { ok: true, waarde: geldigOver(uit.waarde) ?? { tekst: null, bronnen: [] } }
    },
    async stelTekstenVoor(aanvraag) {
      const uit = await vraag<{ voorstellen: Tekstvoorstel[] }>('/beheer/teksten', { method: 'POST', inhoud: tekstenAanvraag(aanvraag) })
      if (!uit.ok) return uit
      return { ok: true, waarde: geldigeVoorstellen(uit.waarde) }
    },
    profiel: () => vraag<Profiel>('/mijn/profiel'),
    bevestigVolwassen: (ja) =>
      vraag<Profiel>('/mijn/profiel', { method: 'PUT', inhoud: ja ? { volwassen: true, voorwaardenVersie: VOORWAARDEN_VERSIE } : { volwassen: false } }),
    async leden() {
      const uit = await vraag<{ leden: LidOverzicht[] }>('/beheer/leden')
      if (!uit.ok) return uit
      return Array.isArray(uit.waarde.leden) ? { ok: true, waarde: uit.waarde.leden } : { ok: false, fout: ALGEMEEN }
    },
    nodigUit: (uitnodiging) => vraag<Uitgenodigd>('/beheer/leden', { method: 'POST', inhoud: uitnodiging }),
    nodigOpnieuwUit: (lidId) => vraag<Uitgenodigd>(`/beheer/leden/${encodeURIComponent(lidId)}/uitnodiging`, { method: 'POST' }),
    zetAdres: (lidId, adres) => vraag<LidOverzicht>(`/beheer/leden/${encodeURIComponent(lidId)}/adres`, { method: 'PUT', inhoud: { adres } }),
    verwijderLid: (lidId) => vraag<{ lidId: string }>(`/beheer/leden/${encodeURIComponent(lidId)}`, { method: 'DELETE' }),
  }
}

// ---- Welke bron ----

/** Wat de web-app uit config.json leest. De web-stack schrijft het bestand bij de uitrol. */
export interface Config {
  api?: string
  /** Voor het inloggen via Cognito. De web-stack schrijft ze bij de uitrol. */
  regio?: string
  userPoolId?: string
  clientId?: string
  /** De vlag die de API aanzet. Zonder vlag blijft de app op de voorbeeldbron, ook als er een api is. */
  apiAan?: boolean
}

/** Eén plek: de API alleen als config.json een api heeft én de vlag aanzet. Anders de voorbeeldbron. */
export function kiesBron(config: Config | null | undefined): 'voorbeeld' | 'api' {
  return typeof config?.api === 'string' && config.api.length > 0 && config.apiAan === true ? 'api' : 'voorbeeld'
}

/**
 * De bron die kiest zodra config.json gelezen is. Het lezen begint meteen; een vraag die eerder komt, wacht
 * erop. Zo kiest één plek, en hoeft een scherm niet te weten welke bron antwoordt.
 */
export function bronNaConfig(laad: () => Promise<Config>, maak: (soort: 'voorbeeld' | 'api', config: Config) => Bron): Bron {
  const gekozen = laad().then((config) => maak(kiesBron(config), config))
  return {
    aanbod: async (sinds) => (await gekozen).aanbod(sinds),
    bestel: async (aanvraag) => (await gekozen).bestel(aanvraag),
    startBetaling: async (bestellingId) => (await gekozen).startBetaling(bestellingId),
    bied: async (wijnId, bedrag) => (await gekozen).bied(wijnId, bedrag),
    kiesLevering: async (bestellingId, levering) => (await gekozen).kiesLevering(bestellingId, levering),
    mijnBestellingen: async () => (await gekozen).mijnBestellingen(),
    herken: async (bericht) => (await gekozen).herken(bericht),
    leesEtiket: async (foto) => (await gekozen).leesEtiket(foto),
    zoekOver: async (wijn) => (await gekozen).zoekOver(wijn),
    stelTekstenVoor: async (aanvraag) => (await gekozen).stelTekstenVoor(aanvraag),
    profiel: async () => (await gekozen).profiel(),
    bevestigVolwassen: async (ja) => (await gekozen).bevestigVolwassen(ja),
    leden: async () => (await gekozen).leden(),
    nodigUit: async (uitnodiging) => (await gekozen).nodigUit(uitnodiging),
    nodigOpnieuwUit: async (lidId) => (await gekozen).nodigOpnieuwUit(lidId),
    zetAdres: async (lidId, adres) => (await gekozen).zetAdres(lidId, adres),
    verwijderLid: async (lidId) => (await gekozen).verwijderLid(lidId),
    bestelling: async (bestellingId) => (await gekozen).bestelling(bestellingId),
    terugVanBetalen: async (bestellingId) => (await gekozen).terugVanBetalen(bestellingId),
    beheerAvond: async () => (await gekozen).beheerAvond(),
    kondigAan: async (concept) => (await gekozen).kondigAan(concept),
    beginAvond: async (lijstId) => (await gekozen).beginAvond(lijstId),
    sluitAvond: async (lijstId) => (await gekozen).sluitAvond(lijstId),
    zetOpTafel: async (wijnId) => (await gekozen).zetOpTafel(wijnId),
    zegTegenTafel: async (lijstId, tekst) => (await gekozen).zegTegenTafel(lijstId, tekst),
    zetKlaar: async (lijstId, kaart, prijs, aantal) => (await gekozen).zetKlaar(lijstId, kaart, prijs, aantal),
    wijzigKlaargezet: async (wijnId, prijs, aantal) => (await gekozen).wijzigKlaargezet(wijnId, prijs, aantal),
    doeHetZelf: async (lijstId) => (await gekozen).doeHetZelf(lijstId),
  }
}

/**
 * config.json naast de web-app. Ontbreekt het of is het onleesbaar, dan een lege configuratie: de voorbeeldbron.
 * Verlaat het lid de pagina terwijl het verzoek nog loopt, dan breekt de app het zelf af. Anders meldt Safari
 * een afgebroken verzoek als fout.
 */
export async function laadConfig(): Promise<Config> {
  const stop = new AbortController()
  const weg = () => stop.abort()
  window.addEventListener('pagehide', weg)
  try {
    const antwoord = await fetch('config.json', { cache: 'no-store', signal: stop.signal })
    if (!antwoord.ok) return {}
    const inhoud: unknown = await antwoord.json()
    return inhoud && typeof inhoud === 'object' ? (inhoud as Config) : {}
  } catch {
    return {}
  } finally {
    window.removeEventListener('pagehide', weg)
  }
}

/** Een sleutel per bestelpoging, zoals bestelling-aanvraag.schema.json vraagt. */
export function nieuweSleutel(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10).padEnd(8, '0')).join('-')
}

// ---- Naar de betaalpagina ----

/**
 * Waar de betaalUrl heen wijst. Een adres binnen de app (#/bon/…): de nagebootste betaalpagina van de voorbeeldbron.
 * Anders de betaalpagina van Mollie, alleen over https en alleen op een adres van Mollie: een ander adres volgt de app
 * niet, ook niet als het uit de API komt.
 */
export type Betaalpagina = { soort: 'app'; bestellingId: string } | { soort: 'mollie'; url: string } | { soort: 'geen' }

export function betaalpagina(betaalUrl: string | undefined, bestellingId: string): Betaalpagina {
  if (!betaalUrl) return { soort: 'geen' }
  if (betaalUrl.startsWith('#/')) return { soort: 'app', bestellingId }
  try {
    const adres = new URL(betaalUrl)
    if (adres.protocol === 'https:' && (adres.hostname === 'mollie.com' || adres.hostname.endsWith('.mollie.com'))) return { soort: 'mollie', url: adres.href }
  } catch {
    // Geen geldig adres.
  }
  return { soort: 'geen' }
}

// ---- Een fout op het scherm ----

/**
 * Elke foutcode uit contract/fout.schema.json met een tekst voor het lid, in de je-vorm, en altijd met een weg
 * verder: wat je nu kunt doen. bericht: de fout zegt zelf iets dat de app niet weet (welke wijn op is, het minimale
 * bod, waarom een lid niet uitgenodigd kan worden); dan staat dat bericht op het scherm.
 */
export const FOUTTEKSTEN: Record<FoutCode, { kop: string; tekst: string; bericht?: true }> = {
  niet_ingelogd: { kop: 'Log opnieuw in', tekst: 'Je bent uitgelogd. Log opnieuw in met je e-mailadres; je keuze blijft staan.' },
  niet_bevestigd: { kop: 'Eerst je leeftijd', tekst: 'Bevestig dat je 18 jaar of ouder bent. Daarna kun je bestellen en bieden.' },
  geen_toegang: { kop: 'Geen toegang', tekst: 'Dit kan alleen Marc. Ga terug naar het aanbod.' },
  te_veel: { kop: 'Even rustig aan', tekst: 'Dat ging net heel vaak. Wacht een minuut en probeer het opnieuw.' },
  fout: { kop: 'Dat lukte niet', tekst: 'Er ging iets mis. Probeer het opnieuw.', bericht: true },
  niet_gevonden: { kop: 'Niet gevonden', tekst: 'Dit is er niet (meer). Kijk in het aanbod of bij je bestellingen.' },
  geen_levering: { kop: 'Kies breng of haal', tekst: 'Kies of Marc je flessen brengt of dat je ze haalt.' },
  onbekende_levering: { kop: 'Kies opnieuw', tekst: 'Kies breng of haal.' },
  levering_niet_aangeboden: { kop: 'Kies opnieuw', tekst: 'Dat biedt Marc deze keer niet aan. Kies de andere manier.' },
  geen_adres: { kop: 'Geen adres bekend', tekst: 'Marc heeft nog geen adres van je. Kies haal, of vraag Marc je adres toe te voegen.' },
  ongeldige_regels: { kop: 'Bestellen lukte niet', tekst: 'Je bon klopt niet meer. Kies je flessen opnieuw.' },
  uitverkocht: { kop: 'Net op', tekst: 'Een van je wijnen is net op. Er is niets besteld.', bericht: true },
  niet_op_tafel: { kop: 'Nog niet op tafel', tekst: 'Die wijn staat nog niet op tafel. Wacht tot Marc hem neerzet.', bericht: true },
  avond_dicht: { kop: 'De avond is gesloten', tekst: 'Er kan nu niets meer bij. Kijk in het aanbod hoe de avond staat.' },
  niet_open: { kop: 'Betalen kan niet', tekst: 'Deze bon is al betaald of vervallen. Kijk bij je bestellingen.' },
  niet_betaald: { kop: 'Eerst betalen', tekst: 'Betaal eerst; daarna kies je breng of haal.' },
  al_afgeleverd: { kop: 'Al afgeleverd', tekst: 'Je fles is al bij je. Iets niet goed? Vraag het Marc.' },
  bod_te_laag: { kop: 'Je bod is te laag', tekst: 'Iemand bood al hoger. Kies een hoger bod.', bericht: true },
  bod_te_hoog: { kop: 'Je bod is te hoog', tekst: 'Een bod is hoogstens drie keer het minimum. Kies een lager bod.', bericht: true },
  al_hoogste: { kop: 'Je bent al de hoogste', tekst: 'Je hebt het hoogste bod. Wacht tot iemand je overbiedt.' },
  bieding_gesloten: { kop: 'Bieden kan niet', tekst: 'De veiling is nog niet begonnen of al voorbij.', bericht: true },
  ongeldig_bedrag: { kop: 'Bod klopt niet', tekst: 'Kies een bod uit de lijst en probeer het opnieuw.' },
  ongeldig_bericht: { kop: 'Bericht klopt niet', tekst: 'Leeg, te lang of met een link. Pas het aan en probeer het opnieuw.' },
  ongeldige_notitie: { kop: 'Notitie klopt niet', tekst: 'Schrijf een paar woorden, hoogstens 500 tekens.' },
  model_niet_beschikbaar: { kop: 'Geen antwoord', tekst: 'Het lezen lukt nu niet. Vul zelf in.', bericht: true },
  zoeken_niet_beschikbaar: { kop: 'Geen antwoord', tekst: 'Opzoeken lukt nu niet. Schrijf zelf.', bericht: true },
  geen_levering_aangeboden: { kop: 'Brengen of halen?', tekst: 'Bied minstens brengen of halen aan.' },
  ongeldige_levering: { kop: 'Levering klopt niet', tekst: 'Kijk de tijden van brengen en halen na: het begin vóór het einde, en halen met een plek.' },
  ongeldig_moment: { kop: 'Tijden kloppen niet', tekst: 'Het begin moet vóór het einde liggen. Pas de tijden aan.' },
  geen_ophaalplek: { kop: 'Waar ophalen?', tekst: 'Vul in waar leden hun flessen halen.' },
  veiling_loopt: { kop: 'De veiling loopt nog', tekst: 'Sluiten kan na de hamer.' },
  ongeldig_bestand: { kop: 'Foto klopt niet', tekst: 'Deze foto kan de app niet lezen. Vul zelf in.', bericht: true },
  ongeldige_avond: { kop: 'Avond klopt niet', tekst: 'Kijk titel en aankondiging na: een titel van hoogstens 120 tekens op één regel.' },
  niet_aan_te_kondigen: { kop: 'Nog niet aan te kondigen', tekst: 'Kijk bij Controleren wat er nog ontbreekt.' },
  ongeldige_overgang: { kop: 'Dat kan nu niet', tekst: 'De avond veranderde net. Kijk hoe hij nu staat en probeer het opnieuw.' },
  ongeldige_wijn: { kop: 'Wijn klopt niet', tekst: 'Kijk naam, prijs en aantal na.', bericht: true },
  al_op_tafel: { kop: 'Staat al op tafel', tekst: 'Deze wijn staat al op tafel; wijzigen kan niet meer.' },
  tijd_buiten_avond: { kop: 'Tijd buiten de avond', tekst: 'Kies voor elke wijn een tijd tussen het begin en het einde van de avond.' },
  ongeldig_lid: { kop: 'Uitnodigen lukte niet', tekst: 'Kijk naam en e-mailadres na.', bericht: true },
  al_lid: { kop: 'Al lid', tekst: 'Dit e-mailadres is al lid. Stuur zo nodig de uitnodiging opnieuw.', bericht: true },
  ongeldig_adres: { kop: 'Adres klopt niet', tekst: 'Kijk straat, postcode en plaats na.', bericht: true },
  lid_is_beheer: { kop: 'Kan niet', tekst: 'Iemand van het beheer verwijder je hier niet.', bericht: true },
  geen_lid: { kop: 'Geen lid', tekst: 'Je bent geen lid (meer). Vraag Marc om een nieuwe uitnodiging.' },
  ongeldig_profiel: { kop: 'Profiel klopt niet', tekst: 'Kijk je gegevens na en probeer het opnieuw.' },
}

/** De melding bij een fout van de bron, in de je-vorm. Een onbekende code krijgt het bericht van de fout. */
export function meldingVoor(fout: Fout): Melding {
  const t = (FOUTTEKSTEN as Partial<Record<string, { kop: string; tekst: string; bericht?: true }>>)[fout.fout]
  if (!t) return { kop: 'Dat lukte niet', tekst: fout.bericht || ALGEMEEN.bericht }
  return { kop: t.kop, tekst: t.bericht && fout.bericht ? fout.bericht : t.tekst }
}
