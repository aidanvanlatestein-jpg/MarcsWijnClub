// De gegevensbron: de naad tussen de schermen en de gegevens. De schermen vragen hier en weten niet of de
// voorbeeldserver of de API antwoordt. De namen en vormen volgen het contract in contract/; vitest toetst de
// antwoorden van de voorbeeldbron daaraan (contract.test.ts), pytest de handlers (tests/contract).
//
// Een Promise, ook in de voorbeeldbron: de schermen wachten nu al en tonen een fout, net als straks met de API.
// Een API-bron is er nog niet; die komt met de koppeling (bouwplan inloggen-cognito).
import type { Bestelling as AppBestelling, LeverSoort, Levering } from './types'
import { hoogsteToegestaneBod } from './regels'
import * as server from './voorbeeldserver'
import { iso, LID, type BiedingStaat, type Fout, type Melding, type ServerStaat } from './voorbeeldserver'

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

export type Uitkomst<T> = { ok: true; waarde: T } | { ok: false; fout: Fout }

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
export function maakVoorbeeldBron(winkel: Winkel, klok: () => string = nuUtc): Bron {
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
  }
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
  }
}

// ---- Welke bron ----

/** Wat de web-app uit config.json leest. De web-stack schrijft het bestand bij de uitrol. */
export interface Config {
  api?: string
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
export function bronNaConfig(laad: () => Promise<Config>, maak: (soort: 'voorbeeld' | 'api') => Bron): Bron {
  const gekozen = laad().then((config) => maak(kiesBron(config)))
  return {
    aanbod: async () => (await gekozen).aanbod(),
    bestel: async (aanvraag) => (await gekozen).bestel(aanvraag),
    startBetaling: async (bestellingId) => (await gekozen).startBetaling(bestellingId),
    bied: async (wijnId, bedrag) => (await gekozen).bied(wijnId, bedrag),
    kiesLevering: async (bestellingId, levering) => (await gekozen).kiesLevering(bestellingId, levering),
    mijnBestellingen: async () => (await gekozen).mijnBestellingen(),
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
}

/** De melding bij een fout van de bron, in de je-vorm. */
export function meldingVoor(fout: Fout): Melding {
  return { kop: KOP[fout.fout] ?? 'Dat lukte niet', tekst: fout.bericht }
}
