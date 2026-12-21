// De spiegel: met de vlag apiAan aan komen de gegevens van de API, in de vormen uit contract/. De schermen lezen ze
// in de vorm van de voorbeeldserver (ServerStaat), zodat ze niet weten welke bron er achter zit. Deze pure functies
// zetten een antwoord van de API om en voegen het samen met wat de app al had. Zie De gegevensbron in hoofdstuk 5
// van docs/bouwspecificatie.md.
//
// Wat de API niet geeft, vult de spiegel zo in dat een scherm er niets verkeerds van maakt: geen veiling (die bouwt
// week 6), geen volgend bonnummer, de letter uit de volgorde. Het lid in de spiegel is altijd het lid uit het token;
// in de ServerStaat heet dat LID.
import type { Aanbod, BeheerLijst, BeheerWijn, Bestelling as ContractBestelling } from './bron'
import type { Bestelling, FeedItem, Wijn } from './types'
import { LID, type LijstStaat, type ServerStaat } from './voorbeeldserver'

type AanbodWijn = Aanbod['wijnen'][number]
type FeedRij = NonNullable<Aanbod['feed']>[number]

/** De letter bij een plek in de volgorde: A tot Z, dan AA, AB… Alleen Marc ziet hem, bij namens een lid. */
export function letterOp(plek: number): string {
  const a = 'A'.charCodeAt(0)
  return plek < 26 ? String.fromCharCode(a + plek) : String.fromCharCode(a + Math.floor(plek / 26) - 1) + String.fromCharCode(a + (plek % 26))
}

/** Velden zonder waarde weg, zodat een wijn uit de spiegel er net zo uitziet als een uit de voorbeeldserver. */
function zonderLeeg<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, w]) => w !== undefined && w !== null)) as T
}

/**
 * Een wijn uit de API in de staat. `beheer`: uit GET /api/beheer/lijsten, met de tijd en de zin van een avond die
 * vanzelf loopt (die wint). Uit het aanbod komen ze nooit; dan blijven ze zoals Marc ze al had.
 */
function naarWijn(w: AanbodWijn | BeheerWijn, plek: number, eerder?: Wijn, beheer = false): Wijn {
  const b = w as BeheerWijn
  return zonderLeeg({
    wijnId: w.wijnId,
    kaartId: b.kaartId ?? eerder?.kaartId,
    letter: b.letter ?? eerder?.letter ?? letterOp(plek),
    naam: w.naam,
    korteNaam: w.korteNaam,
    producent: w.producent,
    jaargang: w.jaargang,
    kleur: w.kleur,
    druif: w.druif,
    streek: w.streek,
    land: w.land,
    volheid: w.volheid,
    tekst: w.tekst ?? '',
    over: w.over,
    spijs: w.spijs,
    drinken: w.drinken,
    foto: w.foto,
    prijs: w.prijs ?? 0,
    voorraad: w.voorraad ?? 0,
    volgorde: b.volgorde ?? eerder?.volgorde ?? plek + 1,
    partij: w.partij,
    opTafelSinds: w.opTafelSinds ?? undefined,
    opSinds: w.opSinds ?? undefined,
    opTafelGepland: beheer ? b.opTafelGepland : eerder?.opTafelGepland,
    zin: beheer ? b.zin : eerder?.zin,
  }) as Wijn
}

export function naarFeedItem(r: FeedRij): FeedItem {
  if (r.soort === 'wijn') return { id: r.tijdstipId, op: r.tijdstip, soort: 'wijn', wijnId: r.wijnId ?? '' }
  return { id: r.tijdstipId, op: r.tijdstip, soort: r.soort, tekst: r.tekst ?? '' }
}

/** De fase in de voorbeeldserver bij de status van de API. */
function fase(status: 'aangekondigd' | 'open' | 'gesloten' | 'concept'): LijstStaat['fase'] {
  if (status === 'open') return 'live'
  if (status === 'gesloten') return 'gesloten'
  return 'aangekondigd'
}

/** Een avond die er niet is: het aanbod toont dan "Niets open." */
function geenAvond(nu: string): LijstStaat {
  return {
    lijstId: '', titel: '', openVan: nu, openTot: nu, levering: {}, wijnen: [],
    status: 'gesloten', fase: 'gesloten', begin: nu, veilingBegin: nu, aankondigingOp: nu,
  }
}

function avondVan(
  basis: { lijstId: string; titel?: string; inleiding?: string; status: 'aangekondigd' | 'open' | 'gesloten' | 'concept'; openVan?: string; openTot?: string; levering?: LijstStaat['levering']; geslotenOp?: string; vanzelf?: boolean },
  wijnen: Wijn[],
  nu: string,
): LijstStaat {
  const openVan = basis.openVan ?? nu
  return zonderLeeg({
    lijstId: basis.lijstId,
    titel: basis.titel ?? '',
    inleiding: basis.inleiding,
    openVan,
    openTot: basis.openTot ?? openVan,
    levering: basis.levering ?? {},
    wijnen,
    status: basis.status === 'gesloten' ? 'gesloten' : 'open',
    geslotenOp: basis.geslotenOp,
    vanzelf: basis.vanzelf || undefined,
    fase: fase(basis.status),
    begin: openVan,
    // De veiling staat nog op de voorbeeldbron; zonder veiling telt deze tijd niet.
    veilingBegin: openVan,
    aankondigingOp: openVan,
  }) as LijstStaat
}

/** Wat er van de bestellingen verkocht is, uit de wijnen: partij min voorraad. Voor de terugblik van een lid. */
function verkocht(wijnen: Wijn[]): number {
  return wijnen.reduce((som, w) => som + Math.max(0, (w.partij ?? w.voorraad) - w.voorraad), 0)
}

export interface AanbodOpties {
  /** Zonder ?sinds=: de feed in het antwoord is de hele feed. */
  volledig: boolean
  /** Komt wat de app nu heeft al van de API? Zo niet, dan vervangt het eerste antwoord alles. */
  gespiegeld: boolean
  nu: string
}

/**
 * GET /api/aanbod in de staat. Een andere avond, of de eerste keer, vervangt alles. Bij dezelfde avond komt de
 * voorraad uit het antwoord, en alleen de rijen uit de feed die de app nog niet kende; wijnen die Marc klaarzette
 * (uit GET /api/beheer/lijsten) blijven staan tot ze op tafel komen.
 */
export function metAanbod<S extends ServerStaat>(s: S, a: Aanbod, { volledig, gespiegeld, nu }: AanbodOpties): S {
  if (!a.avond) {
    return { ...s, lijst: geenAvond(nu), feed: [], biedingen: [], herinnering: false, volgendeBon: 0 }
  }
  const zelfde = gespiegeld && s.lijst.lijstId === a.avond.lijstId
  const eerder = new Map(zelfde ? s.lijst.wijnen.map((w) => [w.wijnId, w] as const) : [])
  const wijnen = a.wijnen.map((w, i) => naarWijn(w, i, eerder.get(w.wijnId)))
  const inAanbod = new Set(wijnen.map((w) => w.wijnId))
  const klaar = zelfde ? s.lijst.wijnen.filter((w) => !inAanbod.has(w.wijnId) && !w.opTafelSinds) : []
  const rijen = (a.feed ?? []).map(naarFeedItem)
  let feed: FeedItem[]
  if (zelfde && !volledig) {
    const bekend = new Set(s.feed.map((f) => f.id))
    feed = [...s.feed, ...rijen.filter((r) => !bekend.has(r.id))]
  } else {
    const gezien = new Set<string>()
    feed = rijen.filter((r) => (gezien.has(r.id) ? false : (gezien.add(r.id), true)))
  }
  // De tellers van Marc (alleen betaalde bonnen) blijven; anders telt de terugblik wat er van tafel ging.
  const serverTellers = zelfde && s.lijst.tellers?.bonnen !== undefined ? s.lijst.tellers : undefined
  const alle = [...wijnen, ...klaar]
  // Of de avond vanzelf loopt, ziet alleen Marc (GET /api/beheer/lijsten); het aanbod laat het staan.
  const vanzelf = zelfde ? s.lijst.vanzelf : undefined
  const lijst: LijstStaat = { ...avondVan({ ...a.avond, vanzelf }, alle, nu), tellers: serverTellers ?? { flessen: verkocht(wijnen) } }
  return { ...s, lijst, feed, biedingen: [], herinnering: a.avond.herinnerMij, volgendeBon: 0 }
}

/**
 * GET /api/beheer/lijsten in de staat: Marc ziet ook de wijnen die klaarstaan, en de tellers van betaalde bonnen.
 * Een concept hoort hier niet; dat blijft in Plannen. De feed komt van het aanbod.
 */
export function metBeheerLijst<S extends ServerStaat>(s: S, l: BeheerLijst, nu: string): S {
  if (l.status === 'concept') return s
  const zelfde = s.lijst.lijstId === l.lijstId
  const eerder = new Map(zelfde ? s.lijst.wijnen.map((w) => [w.wijnId, w] as const) : [])
  const wijnen = l.wijnen
    .filter((w) => w.soort === 'vast')
    .map((w, i) => naarWijn(w, i, eerder.get(w.wijnId), true))
  const lijst: LijstStaat = { ...avondVan(l, wijnen, nu), ...(l.tellers ? { tellers: l.tellers } : {}) }
  return { ...s, lijst, feed: zelfde ? s.feed : [], biedingen: [], volgendeBon: 0 }
}

/** Het nummer op de bon: de API geeft er geen, dus de eerste acht tekens na b-, zoals op het bankafschrift. */
export function bonVan(bestellingId: string): string {
  return bestellingId.replace(/^b-/, '').slice(0, 8).toUpperCase()
}

export function naarAppBestelling(b: ContractBestelling): Bestelling {
  const zonder = zonderLeeg({
    bestellingId: b.bestellingId,
    bon: b.bon ?? bonVan(b.bestellingId),
    lidId: LID,
    soort: b.soort,
    lijstId: b.lijstId,
    regels: b.regels.map((r) => zonderLeeg({ wijnId: r.wijnId, letter: '', naam: r.naam, jaargang: r.jaargang, foto: r.foto, aantal: r.aantal, prijs: r.prijs })),
    totaal: b.totaal,
    status: b.status,
    betaalVoor: b.betaalVoor,
    levering: b.levering,
    ingevoerdDoor: b.ingevoerdDoor ?? 'lid',
    aangemaakt: b.aangemaakt,
    betaaldOp: b.betaaldOp,
    afgeleverdOp: b.afgeleverdOp,
  }) as Bestelling
  // levering ontbreekt nooit: een gewonnen fles zonder keuze is null.
  return { ...zonder, levering: b.levering ?? null }
}

/**
 * Bestellingen van de API in de staat. alles: het antwoord van GET /api/mijn/bestellingen vervangt wat er stond.
 * Anders werkt één bestelling bij (na bestellen, de status, terug van de bank). De oudste staat voorop, zoals in de
 * voorbeeldserver.
 */
export function metBestellingen<S extends ServerStaat>(s: S, lijst: ContractBestelling[], alles: boolean): S {
  const nieuw = lijst.map(naarAppBestelling)
  const bekend = new Set(nieuw.map((b) => b.bestellingId))
  const blijft = alles ? [] : s.bestellingen.filter((b) => !bekend.has(b.bestellingId))
  const bestellingen = [...blijft, ...nieuw].sort((x, y) => (x.aangemaakt < y.aangemaakt ? -1 : x.aangemaakt > y.aangemaakt ? 1 : 0))
  return { ...s, bestellingen }
}
