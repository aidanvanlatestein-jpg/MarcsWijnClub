// De gegevensbron: de naad tussen de schermen en de gegevens. De schermen vragen hier en weten niet of de
// voorbeeldserver of de API antwoordt. De namen en vormen volgen het contract in contract/; vitest toetst de
// antwoorden van de voorbeeldbron daaraan (contract.test.ts), pytest de handlers (tests/contract).
//
// Een Promise, ook in de voorbeeldbron: de schermen wachten nu al en tonen een fout, net als straks met de API.
// De API-bron kent nu aanbod, herken, leesEtiket, het profiel en de leden; de andere methoden volgen per route. Elke aanroep gaat via vraag() in
// api.ts, met het access-token uit inloggen.ts.
import type { Bestelling as AppBestelling, LeverSoort, Levering } from './types'
import { herkenBericht, hoogsteToegestaneBod, VOORWAARDEN_VERSIE, type Adres } from './regels'
import { ALGEMEEN, maakVraag, ZONDER_SESSIE, type Sessie, type Uitkomst } from './api'
import { voorbeeldEtiket } from './voorbeeld'
import * as server from './voorbeeldserver'
import { iso, LID, magBestellen, type BiedingStaat, type Fout, type LidStaat, type Melding, type ServerStaat } from './voorbeeldserver'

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
  feed?: { tijdstipId: string; tijdstip: string; soort: 'wijn' | 'bericht' | 'gebeurtenis'; wijnId?: string; tekst?: string }[]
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
  streek: string | null
  kleur: 'rood' | 'wit' | 'rosé' | 'bubbels' | 'zoet' | null
  land: string | null
  /** Onderwerp 16, stap A: alleen de voorbeeldbron, achter de schakelaar KENMERKEN. */
  volheid?: 'licht' | 'midden' | 'vol'
  ontbreekt: ('naam' | 'producent' | 'jaargang' | 'streek' | 'kleur' | 'land')[]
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
const UPLOAD_MISLUKT: Fout = { fout: 'interne_fout', bericht: 'De foto kwam niet aan. Vul zelf in.' }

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
  /** GET /api/aanbod */
  aanbod(): Promise<Aanbod>
  /** POST /api/bestellingen */
  bestel(aanvraag: BestelAanvraag): Promise<Uitkomst<Bestelling>>
  /** POST /api/mijn/betalingen */
  startBetaling(bestellingId: string): Promise<Uitkomst<{ betaalUrl: string }>>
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
    feed: s.feed.length
      ? s.feed.map((f) =>
          f.soort === 'wijn'
            ? { tijdstipId: `${f.op}#${f.id}`, tijdstip: f.op, soort: f.soort, wijnId: f.wijnId }
            : { tijdstipId: `${f.op}#${f.id}`, tijdstip: f.op, soort: f.soort, tekst: f.tekst },
        )
      : undefined,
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
    async aanbod() {
      return naarAanbod(winkel.lees())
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
  }
}

/** Zo lang doet de voorbeeldbron over het etiket: lang genoeg om "Ik lees het etiket…" te zien. */
export const VOORBEELD_LEESTIJD = 600

function wachtEven(ms: number): Promise<void> {
  return new Promise((klaar) => setTimeout(klaar, ms))
}

/** Het voorbeeldetiket in de vorm van het contract: naam en jaargang komen uit het bericht. */
export function voorbeeldEtiketUitkomst(): Etiket {
  return {
    naam: null,
    producent: voorbeeldEtiket.producent,
    jaargang: null,
    streek: voorbeeldEtiket.streek,
    kleur: voorbeeldEtiket.kleur,
    land: voorbeeldEtiket.land,
    volheid: voorbeeldEtiket.volheid,
    ontbreekt: ['naam', 'jaargang'],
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
  const fout: Fout = { fout: 'interne_fout', bericht: 'De koppeling met de wijnclub is er nog niet.' }
  const nee = async () => ({ ok: false as const, fout })
  return {
    aanbod: () => Promise.reject(new Error(fout.bericht)),
    bestel: nee,
    startBetaling: nee,
    bied: nee,
    kiesLevering: nee,
    mijnBestellingen: () => Promise.reject(new Error(fout.bericht)),
    herken: nee,
    leesEtiket: nee,
    profiel: nee,
    bevestigVolwassen: nee,
    leden: nee,
    nodigUit: nee,
    nodigOpnieuwUit: nee,
    zetAdres: nee,
    verwijderLid: nee,
  }
}

// ---- De API-bron ----

/** Wat de API-bron nodig heeft. De sessie en fetch zijn te vervangen, voor de tests. */
export interface ApiOpties {
  /** Het begin van elk pad, uit config.json: "/api". */
  api: string
  /** Het inloggen (inloggen.ts): het access-token, verversen bij een 401, uitloggen. */
  sessie?: Sessie
  /** Alleen een token, zonder verversen. Voor de tests. */
  token?: () => Promise<string | undefined>
  doeFetch?: typeof fetch
}

/**
 * De bron die met de API praat. Nu aanbod, herken en leesEtiket; de andere methoden geven "nog niet gekoppeld" tot hun route
 * aangesloten is. Een fout gaat nooit als uitzondering naar het scherm, en nooit met details van het netwerk.
 * Alleen aanbod() en mijnBestellingen() weigeren hun Promise, zoals de voorbeeldbron.
 */
export function maakApiBron({ api, sessie, token, doeFetch }: ApiOpties): Bron {
  const vraag = maakVraag({ api, sessie: sessie ?? (token ? { ...ZONDER_SESSIE, token } : ZONDER_SESSIE), doeFetch })
  const naarS3 = doeFetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  return {
    ...nietGekoppeldeBron(),
    async aanbod() {
      const uit = await vraag<Aanbod>('/aanbod')
      if (!uit.ok) throw new Error(uit.fout.bericht)
      return uit.waarde
    },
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
    aanbod: async () => (await gekozen).aanbod(),
    bestel: async (aanvraag) => (await gekozen).bestel(aanvraag),
    startBetaling: async (bestellingId) => (await gekozen).startBetaling(bestellingId),
    bied: async (wijnId, bedrag) => (await gekozen).bied(wijnId, bedrag),
    kiesLevering: async (bestellingId, levering) => (await gekozen).kiesLevering(bestellingId, levering),
    mijnBestellingen: async () => (await gekozen).mijnBestellingen(),
    herken: async (bericht) => (await gekozen).herken(bericht),
    leesEtiket: async (foto) => (await gekozen).leesEtiket(foto),
    profiel: async () => (await gekozen).profiel(),
    bevestigVolwassen: async (ja) => (await gekozen).bevestigVolwassen(ja),
    leden: async () => (await gekozen).leden(),
    nodigUit: async (uitnodiging) => (await gekozen).nodigUit(uitnodiging),
    nodigOpnieuwUit: async (lidId) => (await gekozen).nodigOpnieuwUit(lidId),
    zetAdres: async (lidId, adres) => (await gekozen).zetAdres(lidId, adres),
    verwijderLid: async (lidId) => (await gekozen).verwijderLid(lidId),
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

// ---- Een fout op het scherm ----

const KOP: Partial<Record<Fout['fout'], string>> = {
  uitverkocht: 'Net op',
  niet_op_tafel: 'Nog niet op tafel',
  avond_dicht: 'De avond is gesloten',
  levering_niet_aangeboden: 'Kies opnieuw',
  onbekende_levering: 'Kies opnieuw',
  ongeldige_regels: 'Bestellen lukte niet',
  niet_open: 'Betalen kan niet',
  niet_betaald: 'Eerst betalen',
  al_afgeleverd: 'Al afgeleverd',
  bod_te_laag: 'Je bod is te laag',
  bod_te_hoog: 'Je bod is te hoog',
  al_hoogste: 'Je bent al de hoogste',
  bieding_gesloten: 'Bieden kan niet',
  niet_gevonden: 'Niet gevonden',
  niet_ingelogd: 'Log opnieuw in',
  geen_toegang: 'Geen toegang',
  al_lid: 'Al lid',
  ongeldig_lid: 'Uitnodigen lukte niet',
  ongeldig_adres: 'Adres klopt niet',
  lid_is_beheer: 'Kan niet',
  geen_lid: 'Geen lid',
}

/** De melding bij een fout van de bron, in de je-vorm. */
export function meldingVoor(fout: Fout): Melding {
  return { kop: KOP[fout.fout] ?? 'Dat lukte niet', tekst: fout.bericht }
}
