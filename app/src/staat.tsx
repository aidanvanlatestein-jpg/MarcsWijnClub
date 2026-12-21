// De staat van het klikbare prototype: wat het scherm onthoudt, met daarnaast de ServerStaat van de
// voorbeeldserver. Alles staat in het geheugen van de browser; er gaat niets naar de API.
//
// Drie soorten wijzigingen:
// - wat de server doet (bestellen, betalen, bieden, verlopen, de hamer, wat Marc doet) staat in
//   voorbeeldserver.ts; de reducer voert die functies uit en neemt hun melding over;
// - wat het scherm onthoudt: inloggen, het mandje, brengen of halen, meldingen;
// - de proefacties van de voorbeeldbalk: ze spelen andere leden en Marc na en werken rechtstreeks op de
//   ServerStaat.
//
// De schermen bestellen en bieden via de gegevensbron (bron.ts, useBron); de bron roept de voorbeeldserver
// aan en schrijft het resultaat terug met de actie `server`.
//
// Met de vlag apiAan aan (staat.spiegel) speelt de app niets na: de ServerStaat is dan een spiegel van wat de API
// gaf (spiegel.ts), via de acties `aanbod`, `bestellingen` en `beheerLijst`. Het pollen (pollen.ts) houdt het aanbod
// bij. De klok, de veiling en de proefacties staan dan stil.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import type { Bestelling, Levering, LeverSoort, Wijn, Wijnkaart } from './types'
import { euro, tijd } from './opmaak'
import { nieuweEindtijd, plus, VERLENGING } from './regels'
import { voorbeeldBerichten, voorbeeldBestellingen } from './voorbeeld'
import * as server from './voorbeeldserver'
import {
  beginServer, eersteWoord, heleMinuut, iso, LID, lopendeVeiling, MINUUT, metFeed, openZaal,
  SERVER_VELDEN, UUR, VEILING_DUUR, VEILING_NA_BEGIN, zoekBieding, zoekWijn,
  type BiedingStaat, type Melding, type ServerStaat, type Uitvoer, type VeilingInvoer,
} from './voorbeeldserver'
import { bronNaConfig, kiesBron, laadConfig, maakApiBron, maakVoorbeeldBron, type Aanbod, type BeheerLijst, type Bron, type Bestelling as ContractBestelling, type Config } from './bron'
import { metAanbod, metBeheerLijst, metBestellingen } from './spiegel'
import { usePollen, type LaadStatus } from './pollen'
import type { Inloggen } from './inloggen'
import type { Huisregels } from './huisregels'
import { SLEUTEL, type Sessie } from './api'

// De regels die ook in functions/wijnclub/domein staan, staan in regels.ts; wat de server doet in voorbeeldserver.ts.
export { plus }
export {
  avondLoopt, bonNummer, eersteWoord, geplandeTijden, heeftVeiling, herletter, kaartVan, korteNaam, LID, levermoment, levermomenten, lopendeVeiling,
  huisregelsVan, nogHetVoorstel, redenenVoorConcept, redenenVoorVanzelf, roepNaam, stelVoor, tijdenBuitenAvond, veilingVanAvond, waarStaatKaart, zoekBestelling, zoekBieding, zoekConcept, zoekKaart, zoekWijn,
} from './voorbeeldserver'
export type { AvondVoorstel, BiedingStaat, Concept, Levermoment, LijstStaat, Melding, ServerStaat } from './voorbeeldserver'

const OPSLAG = 'wijnclub-voorbeeld-6'
/** De laatste twee minuten van een veiling: "eenmaal, andermaal". */
export const LAATSTE_MINUTEN = VERLENGING

/** De laatste poging om een bon te betalen. Mislukt: de bon toont "Niet betaald". */
export interface Betaalpoging {
  bestellingId: string
  gelukt: boolean
  op: string
}

/**
 * Punten waar design-v3 bewust afwijkt van het pilotplan ("Open beslissingen"). Ze staan aan,
 * maar zijn uit te zetten in de voorbeeldbalk zodat Aidan en Marc beide kunnen zien.
 */
export interface Instellingen {
  /** Bieders als "Bieder 7". Uit: alleen bedragen en tijden. */
  bijnamen: boolean
  /** Live-stip, NET OP TAFEL en de klok in de laatste twee minuten. Uit: zo rustig als het plan. */
  levendig: boolean
  /**
   * Alleen om te testen, geen open beslissing: er staat altijd een veiling open, ook vóór en na de
   * avond. Valt de hamer, dan begint er een nieuwe. Uit: de veiling begint op de avond, zoals het plan.
   */
  veilingAltijd: boolean
}

const STANDAARD_INSTELLINGEN: Instellingen = { bijnamen: true, levendig: true, veilingAltijd: true }

/** De ServerStaat van de voorbeeldserver, met wat het scherm onthoudt. */
export interface Staat extends ServerStaat {
  versie: 4
  ingelogd: boolean
  mandje: Record<string, number>
  /** Brengen of halen: wat het lid de vorige keer koos. */
  levering: LeverSoort | null
  betaling: Betaalpoging | null
  melding: Melding | null
  /** Marc typt in het beheer: de feed toont "Marc typt…". */
  marcTypt: boolean
  /** Uit: de live-balk zegt "VERBINDING HERSTELLEN…". */
  verbinding: boolean
  instellingen: Instellingen
  /** Aan: de ServerStaat komt van de API (vlag apiAan), niet van de voorbeeldserver. */
  spiegel?: boolean
  /**
   * Het lid ging net naar de betaalpagina van deze bon: de nagebootste in de app, of die van Mollie. De bon opent de
   * nagebootste betaalpagina dan meteen, en zegt na terugkomst van Mollie eerst "Even kijken".
   */
  betaalpagina?: Betaalpagina | null
}

export interface Betaalpagina {
  bestellingId: string
  soort: 'app' | 'mollie'
  op: string
}

export type Actie =
  // Het scherm
  | { type: 'inloggen' }
  | { type: 'uitloggen' }
  | { type: 'mandje'; wijnId: string; aantal: number }
  | { type: 'pasMandjeAan' }
  | { type: 'levering'; levering: LeverSoort }
  | { type: 'besteld'; levering: LeverSoort }
  | { type: 'melding'; melding: Melding | null }
  // De uitkomst van de gegevensbron
  | { type: 'server'; staat: ServerStaat; melding?: Melding }
  // De spiegel van de API (vlag apiAan)
  | { type: 'spiegel'; aan: boolean }
  | { type: 'aanbod'; aanbod: Aanbod; volledig: boolean; nu: string }
  | { type: 'bestellingen'; bestellingen: ContractBestelling[]; alles: boolean }
  | { type: 'beheerLijst'; lijst: BeheerLijst; nu: string }
  | { type: 'betaalpagina'; waarde: Betaalpagina | null }
  // De voorbeeldserver: wat een lid doet, de klok en Marc
  | { type: 'bestel'; lidId: string; regels: { wijnId: string; aantal: number }[]; levering: LeverSoort; door: 'lid' | 'beheer'; nu: string }
  | { type: 'betaal'; bestellingId: string; gelukt: boolean; nu: string }
  | { type: 'bied'; wijnId: string; bedrag: number; nu: string }
  | { type: 'leveringBieding'; bestellingId: string; levering: LeverSoort }
  | { type: 'herinner' }
  | { type: 'tik'; nu: string }
  | { type: 'beginAvond'; nu: string }
  | { type: 'zetOpTafel'; wijnId: string; nu: string }
  | { type: 'bericht'; tekst: string; nu: string }
  | { type: 'openVeiling'; wijnId: string; nu: string }
  | { type: 'sluitLijst'; nu: string }
  | { type: 'sluitBieding'; wijnId: string; nu: string }
  | { type: 'nieuweWijn'; wijn: Wijn }
  | { type: 'nieuweBieding'; bieding: BiedingStaat }
  | { type: 'wijzigLijst'; titel?: string; inleiding?: string; openTot?: string }
  | { type: 'afgeleverd'; bestellingId: string; ja: boolean; nu: string }
  // De voorraad en een avond plannen
  | { type: 'nieuweKaart'; kaart: Wijnkaart }
  | { type: 'wijzigKaart'; kaartId: string; wijzig: Partial<Omit<Wijnkaart, 'kaartId' | 'aangemaakt'>>; /** Het moment van de wijziging, voor geteldOp. */ op?: string }
  | { type: 'nieuwConcept'; lijstId: string; nu: string; huisregels?: boolean }
  | { type: 'wijzigConcept'; lijstId: string; titel?: string; inleiding?: string; openVan?: string; openTot?: string; levering?: Levering; vanzelf?: boolean }
  | { type: 'planWijn'; lijstId: string; wijnId: string; opTafelGepland?: string | null; zin?: string | null }
  | { type: 'verwijderConcept'; lijstId: string }
  | { type: 'zetKlaar'; lijstId: string; kaartId: string; wijnId: string; prijs: number; aantal: number }
  | ({ type: 'zetVeilingKlaar' } & VeilingInvoer)
  | { type: 'haalVanAvond'; lijstId: string; wijnId: string }
  | { type: 'verschuif'; lijstId: string; wijnId: string; richting: -1 | 1 }
  | { type: 'wijzigKlaargezet'; lijstId: string; wijnId: string; prijs: number; aantal: number }
  | { type: 'kondigAan'; lijstId: string; nu: string }
  // Het voorstel (onderwerp 30, stap B)
  | { type: 'stelVoor'; lijstId: string; nu: string }
  | { type: 'zetVoorkeur'; kaartId: string; aan: boolean }
  | { type: 'zetHuisregels'; huisregels: Huisregels }
  // Vanzelf plannen (onderwerp 30, stap D)
  | { type: 'houdTegen'; lijstId: string; nu: string }
  // Proefacties van de voorbeeldbalk
  | { type: 'anderBiedt'; wijnId: string; nu: string }
  | { type: 'anderKooptOp'; wijnId: string; nu: string }
  | { type: 'springNaarAvond'; nu: string }
  | { type: 'laatsteMinuten'; wijnId: string; nu: string }
  | { type: 'opnieuw'; staat: Staat }
  | { type: 'verbinding'; ja: boolean }
  | { type: 'instelling'; naam: keyof Instellingen; aan: boolean }
  | { type: 'marcTypt'; ja: boolean }

export function beginStaat(): Staat {
  return {
    ...beginServer(),
    versie: 4,
    ingelogd: false,
    mandje: {},
    levering: null,
    betaling: null,
    melding: null,
    marcTypt: false,
    verbinding: true,
    instellingen: { ...STANDAARD_INSTELLINGEN },
    spiegel: false,
    betaalpagina: null,
  }
}

/**
 * De staat als de app aan de API hangt, voordat het eerste aanbod er is: geen avond, geen bestellingen, geen feed en
 * geen veiling van het voorbeeld. De voorraad en de concepten van Plannen blijven: die staan nog op de voorbeeldbron.
 */
function spiegelStaat(s: Staat): Staat {
  const leeg = beginStaat()
  return {
    ...leeg,
    ingelogd: s.ingelogd,
    instellingen: s.instellingen,
    voorraad: s.voorraad,
    concepten: s.concepten,
    huisregels: s.huisregels,
    lijst: { ...leeg.lijst, lijstId: '', titel: '', wijnen: [], status: 'gesloten', fase: 'gesloten', levering: {} },
    bestellingen: [],
    biedingen: [],
    feed: [],
    leden: [],
    spiegel: true,
  }
}

/**
 * Een andere avond, of de avond ging dicht: het mandje van de vorige gaat leeg en "Marc typt…" stopt. Er volgt geen
 * betaalverzoek: wie bestelde, betaalde al.
 */
function naWissel(voor: Staat, na: Staat): Staat {
  const ander = voor.lijst.lijstId !== na.lijst.lijstId
  const dicht = voor.lijst.status === 'open' && na.lijst.status === 'gesloten'
  return ander || dicht ? { ...na, mandje: {}, marcTypt: false } : na
}

/** Alleen het deel van de server, zoals de gegevensbron het leest. */
export function serverDeel(s: ServerStaat): ServerStaat {
  const uit = {} as Record<string, unknown>
  for (const veld of SERVER_VELDEN) uit[veld] = s[veld]
  return uit as unknown as ServerStaat
}

/** Neemt het deel van de server over uit een uitkomst van de voorbeeldserver, met de melding. */
function metServer(s: Staat, staat: ServerStaat, melding?: Melding): Staat {
  const na = { ...s } as Record<string, unknown>
  for (const veld of SERVER_VELDEN) na[veld] = staat[veld]
  return { ...(na as unknown as Staat), melding: melding ?? s.melding }
}

/** Een uitkomst van de voorbeeldserver in de staat. Een fout verandert niets; zo werkte de reducer al. */
function voer(s: Staat, uit: Uitvoer<unknown, Staat>): Staat {
  if (uit.fout) return s
  return uit.melding ? { ...uit.staat, melding: uit.melding } : uit.staat
}

// ---- Afgeleide gegevens ----

export function gesorteerd(wijnen: Wijn[]): Wijn[] {
  return [...wijnen].sort((a, b) => a.volgorde - b.volgorde)
}

/** Wijnen die Marc op tafel zette, in de volgorde waarin dat gebeurde. */
export function opTafel(s: ServerStaat): Wijn[] {
  return s.lijst.wijnen
    .filter((w) => w.opTafelSinds)
    .sort((a, b) => (a.opTafelSinds! < b.opTafelSinds! ? -1 : 1))
}

/** Wijnen die klaarstaan maar nog niet op tafel liggen, in Marcs volgorde. */
export function klaar(s: ServerStaat): Wijn[] {
  return gesorteerd(s.lijst.wijnen).filter((w) => !w.opTafelSinds)
}

/** De wijn die het laatst op tafel kwam. */
export function nieuwste(s: ServerStaat): Wijn | undefined {
  return opTafel(s).at(-1)
}

export function mandjeRegels(s: Staat): { wijn: Wijn; aantal: number }[] {
  return gesorteerd(s.lijst.wijnen)
    .filter((w) => (s.mandje[w.wijnId] ?? 0) > 0)
    .map((w) => ({ wijn: w, aantal: s.mandje[w.wijnId] }))
}

/** Wijnen in het mandje waarvan er minder over zijn dan gekozen. */
export function tekorten(s: Staat): Wijn[] {
  return mandjeRegels(s).filter(({ wijn, aantal }) => aantal > wijn.voorraad).map(({ wijn }) => wijn)
}

/** De bestellingen van het ingelogde lid op de lopende lijst, ook wat Marc namens het lid invoerde. */
export function mijnLijstBestellingen(s: ServerStaat): Bestelling[] {
  return s.bestellingen.filter((b) => b.lidId === LID && b.lijstId === s.lijst.lijstId && b.soort !== 'bieding')
}

export function volgendeLetter(s: ServerStaat): string {
  const hoogste = s.lijst.wijnen.reduce((max, w) => Math.max(max, w.letter.charCodeAt(0)), 'A'.charCodeAt(0) - 1)
  return String.fromCharCode(Math.min(hoogste + 1, 'Z'.charCodeAt(0)))
}

/** De tellers van de avond: flessen, leden en biedingen (terugblik en beheer). */
export function tellers(s: ServerStaat) {
  // Met de API: de tellers uit GET /api/beheer/lijsten (alleen betaalde bonnen), of voor een lid de verkochte flessen.
  const t = s.lijst.tellers
  if (t) return { flessen: t.flessen, leden: 0, bestellingen: t.bonnen ?? 0, betaald: t.betaald ?? 0, biedingen: 0 }
  const bestellingen = s.bestellingen.filter((b) => b.lijstId === s.lijst.lijstId && b.status !== 'verlopen')
  const flessen = bestellingen.reduce((som, b) => som + b.regels.reduce((x, r) => x + r.aantal, 0), 0)
  const leden = new Set(bestellingen.map((b) => b.lidId)).size
  const betaald = bestellingen.filter((b) => b.status === 'betaald').reduce((som, b) => som + b.totaal, 0)
  const biedingen = s.biedingen.reduce((som, b) => som + (b.aantalBiedingen ?? 0), 0)
  return { flessen, leden, bestellingen: bestellingen.length, betaald, biedingen }
}

/** De bestelling die ontstaat als het lid een bieding wint. */
export function mijnBiedingBestelling(s: ServerStaat, wijnId: string): Bestelling | undefined {
  return s.bestellingen.find((x) => x.soort === 'bieding' && x.lidId === LID && x.regels[0]?.wijnId === wijnId)
}

// ---- Proefacties: andere leden en Marc nagespeeld, rechtstreeks op de ServerStaat ----

/** Bieder 7 en bieder 3 wisselen elkaar af; zo staat het in het ontwerp. */
function volgendeBieder(b: BiedingStaat): number {
  const laatste = [...b.biedlog].reverse().find((l) => l.soort === 'bod' && l.bieder !== 'jij')
  return laatste && laatste.soort === 'bod' && laatste.bieder === 7 ? 3 : 7
}

/** Een ander lid biedt het minimum. */
function anderBod(b: BiedingStaat, nu: string): BiedingStaat {
  const bod = b.minimaalVolgendBod
  return {
    ...b,
    hoogsteBod: bod,
    minimaalVolgendBod: bod + b.minimaleVerhoging,
    aantalBiedingen: (b.aantalBiedingen ?? 0) + 1,
    mijnBodIsHoogste: false,
    eindtijd: nieuweEindtijd(b.eindtijd, nu),
    biedlog: [...b.biedlog, { soort: 'bod', op: nu, bedrag: bod, bieder: volgendeBieder(b) }],
  }
}

/**
 * Voor het testen (instelling `veilingAltijd`): zorgt dat er altijd een veiling loopt. Een veiling
 * die klaarstaat gaat meteen open, ook vóór de avond. Is de hamer gevallen, dan begint er een nieuwe
 * ronde met dezelfde voorbeeldfles onder een eigen nummer; de afgelopen ronde blijft staan, met de
 * winnaar en de betaling.
 */
function houdVeilingGaande(s: Staat, nu: string): Staat {
  if (!s.instellingen.veilingAltijd || lopendeVeiling(s)) return s
  const klaarVoorDeZaal = s.biedingen.find((b) => b.biedingStatus === 'open')
  if (klaarVoorDeZaal) return openZaal(s, klaarVoorDeZaal.wijnId, nu)
  const vorige = s.biedingen.at(-1)
  if (!vorige) return s
  const ronde: BiedingStaat = {
    ...vorige,
    wijnId: `bieding-r${s.volgendId}`,
    biedingStatus: 'open',
    hoogsteBod: undefined,
    mijnBod: undefined,
    mijnBodIsHoogste: false,
    minimaalVolgendBod: vorige.startbod,
    aantalBiedingen: 0,
    geopend: nu,
    eindtijd: plus(nu, VEILING_DUUR),
    biedlog: [{ soort: 'open', op: nu, bedrag: vorige.startbod }],
  }
  return { ...s, biedingen: [...s.biedingen, ronde], volgendId: s.volgendId + 1 }
}

/** Een avond die al 22 minuten loopt, zoals op scherm 03 en 15. */
function lopendeAvond(s: Staat, nu: string): Staat {
  const begin = heleMinuut(plus(nu, -22 * MINUUT))
  const op = (min: number) => plus(begin, min * MINUUT)
  const basis = beginStaat()
  let na: Staat = {
    ...basis,
    ingelogd: s.ingelogd,
    instellingen: s.instellingen,
    // Wat Marc in de voorraad en de concepten deed, blijft staan.
    voorraad: s.voorraad,
    concepten: s.concepten,
    huisregels: s.huisregels,
    herinnering: s.herinnering,
    lijst: {
      ...basis.lijst,
      fase: 'live',
      begin,
      openVan: begin,
      openTot: plus(begin, VEILING_NA_BEGIN + VEILING_DUUR + 30 * MINUUT),
      veilingBegin: plus(begin, VEILING_NA_BEGIN),
      aankondigingOp: heleMinuut(plus(begin, -5 * UUR)),
    },
    biedingen: basis.biedingen.map((b) => ({ ...b, eindtijd: plus(begin, VEILING_NA_BEGIN + VEILING_DUUR) })),
  }
  na = metFeed(na, { soort: 'bericht', op: op(0), tekst: voorbeeldBerichten.begin })
  const bestelVoorbeeld = (i: number) => {
    const v = voorbeeldBestellingen[i]
    const uit = server.bestel(na, { lidId: v.lidId, door: v.door, levering: v.levering, regels: [{ wijnId: v.wijnId, aantal: v.aantal }], nu: op(v.minuut) })
    na = voer(na, uit)
    if (v.betaald && uit.antwoord) na = voer(na, server.betaal(na, { bestellingId: uit.antwoord.bestellingId, gelukt: true, nu: op(v.minuut + 1) }))
  }
  // In de volgorde van de tijd, zodat de feed klopt.
  na = server.zetOpTafel(na, 'wijn-f', op(1))
  bestelVoorbeeld(0)
  na = server.zetOpTafel(na, 'wijn-h', op(8))
  bestelVoorbeeld(1)
  bestelVoorbeeld(2)
  na = metFeed(na, { soort: 'bericht', op: op(21), tekst: voorbeeldBerichten.laatste })
  na = server.zetOpTafel(na, 'wijn-i', op(21))
  bestelVoorbeeld(3)
  return na
}

// ---- Wijzigingen ----

/** Alle wijzigingen van de staat. Geëxporteerd voor de tests in staat.test.ts. */
export function reducer(s: Staat, a: Actie): Staat {
  const na = stap(s, a)
  // Acties zonder tijdstip (een instelling, opnieuw beginnen) vangt de klok binnen een seconde op. Met de API
  // speelt de app geen veiling na.
  return 'nu' in a && !na.spiegel ? houdVeilingGaande(na, a.nu) : na
}

function stap(s: Staat, a: Actie): Staat {
  switch (a.type) {
    // ---- Het scherm ----
    case 'inloggen':
      return { ...s, ingelogd: true }
    case 'uitloggen':
      // Met de API: de bonnen van dit lid blijven niet op het toestel staan voor wie hierna inlogt.
      return s.spiegel ? { ...s, ingelogd: false, mandje: {}, bestellingen: [], betaling: null, betaalpagina: null } : { ...s, ingelogd: false, mandje: {} }
    case 'mandje': {
      const mandje = { ...s.mandje }
      if (a.aantal > 0) mandje[a.wijnId] = a.aantal
      else delete mandje[a.wijnId]
      return { ...s, mandje }
    }
    case 'pasMandjeAan': {
      const mandje: Record<string, number> = {}
      for (const [wijnId, aantal] of Object.entries(s.mandje)) {
        const over = Math.min(aantal, zoekWijn(s, wijnId)?.voorraad ?? 0)
        if (over > 0) mandje[wijnId] = over
      }
      return { ...s, mandje }
    }
    case 'levering':
      return server.levermoment(s, a.levering) ? { ...s, levering: a.levering } : s
    case 'besteld':
      // Het lid bestelde zelf: het mandje is leeg en de app onthoudt brengen of halen.
      return { ...s, mandje: {}, levering: a.levering }
    case 'melding':
      return { ...s, melding: a.melding }

    // ---- De uitkomst van de gegevensbron ----
    case 'server':
      return naWissel(s, metServer(s, a.staat, a.melding))

    // ---- De spiegel van de API ----
    case 'spiegel':
      if (Boolean(s.spiegel) === a.aan) return s
      return a.aan ? spiegelStaat(s) : { ...beginStaat(), ingelogd: s.ingelogd, instellingen: s.instellingen }
    case 'aanbod':
      if (!s.spiegel) return s
      return naWissel(s, metAanbod(s, a.aanbod, { volledig: a.volledig, gespiegeld: true, nu: a.nu }))
    case 'bestellingen':
      return s.spiegel ? metBestellingen(s, a.bestellingen, a.alles) : s
    case 'beheerLijst':
      return s.spiegel ? naWissel(s, metBeheerLijst(s, a.lijst, a.nu)) : s
    case 'betaalpagina':
      return { ...s, betaalpagina: a.waarde }

    // ---- De voorbeeldserver ----
    case 'bestel': {
      const na = voer(s, server.bestel(s, a))
      if (na === s || a.door !== 'lid' || a.lidId !== LID) return na
      return stap(na, { type: 'besteld', levering: a.levering })
    }
    case 'betaal': {
      if (!server.zoekBestelling(s, a.bestellingId)) return s
      // Het scherm onthoudt de laatste poging, ook als die niets verandert.
      return { ...voer(s, server.betaal(s, a)), betaling: { bestellingId: a.bestellingId, gelukt: a.gelukt, op: a.nu } }
    }
    case 'bied':
      return voer(s, server.bied(s, a))
    case 'leveringBieding':
      return voer(s, server.leveringBieding(s, { ...a, lidId: LID }))
    case 'herinner':
      return voer(s, server.herinner(s))
    case 'tik':
      return s.spiegel ? s : voer(s, server.tik(s, a.nu))
    case 'beginAvond':
      return voer(s, server.beginAvond(s, a.nu))
    case 'zetOpTafel':
      return server.zetOpTafel(s, a.wijnId, a.nu)
    case 'bericht': {
      const na = server.bericht(s, a.tekst, a.nu)
      return na === s ? s : { ...na, marcTypt: false }
    }
    case 'openVeiling':
      return voer(s, server.openVeiling(s, a.wijnId, a.nu))
    case 'sluitLijst': {
      const na = voer(s, server.sluitLijst(s, a.nu))
      // Er volgt geen betaalverzoek: wie bestelde, betaalde al. Het mandje gaat leeg.
      return na === s ? s : { ...na, mandje: {}, marcTypt: false }
    }
    case 'sluitBieding':
      return voer(s, server.sluitBieding(s, a.wijnId, a.nu))
    case 'nieuweWijn':
      return server.nieuweWijn(s, a.wijn)
    case 'nieuweBieding':
      return server.nieuweBieding(s, a.bieding)
    case 'wijzigLijst':
      return server.wijzigLijst(s, a)
    case 'afgeleverd':
      return server.afgeleverd(s, a.bestellingId, a.ja, a.nu)

    // ---- De voorraad en een avond plannen ----
    case 'nieuweKaart':
      return server.nieuweKaart(s, a.kaart)
    case 'wijzigKaart':
      return server.wijzigKaart(s, a.kaartId, a.wijzig, a.op)
    case 'nieuwConcept':
      return server.nieuwConcept(s, a)
    case 'wijzigConcept': {
      const { type: _, lijstId, ...wijzig } = a
      return server.wijzigConcept(s, lijstId, wijzig)
    }
    case 'planWijn': {
      const { type: _, lijstId, wijnId, ...plan } = a
      return server.planWijn(s, lijstId, wijnId, plan)
    }
    case 'verwijderConcept':
      return server.verwijderConcept(s, a.lijstId)
    case 'zetKlaar':
      return server.zetKlaar(s, a)
    case 'zetVeilingKlaar':
      return server.zetVeilingKlaar(s, a)
    case 'haalVanAvond':
      return server.haalVanAvond(s, a.lijstId, a.wijnId)
    case 'verschuif':
      return server.verschuif(s, a.lijstId, a.wijnId, a.richting)
    case 'wijzigKlaargezet':
      return server.wijzigKlaargezet(s, a.lijstId, a.wijnId, a)
    case 'kondigAan': {
      const na = server.kondigAan(s, a.lijstId, a.nu)
      // Een nieuwe avond: het mandje van de vorige gaat leeg.
      return na === s ? s : { ...na, mandje: {} }
    }
    case 'stelVoor':
      return server.stelVoor(s, a).staat
    case 'zetVoorkeur':
      return server.zetVoorkeur(s, a.kaartId, a.aan)
    case 'zetHuisregels':
      return server.zetHuisregels(s, a.huisregels)
    case 'houdTegen':
      return server.houdTegen(s, a.lijstId, a.nu)

    // ---- Proefacties van de voorbeeldbalk ----
    case 'anderBiedt': {
      let na = openZaal(s, a.wijnId, a.nu)
      let melding = na.melding
      const biedingen = na.biedingen.map((b) => {
        if (b.wijnId !== a.wijnId || b.biedingStatus !== 'open') return b
        const nieuw = anderBod(b, a.nu)
        if (b.mijnBodIsHoogste) {
          melding = {
            kop: `Je bent overboden op de ${eersteWoord(b.naam)}`,
            tekst: `Hoogste bod nu ${euro(nieuw.hoogsteBod!, { heel: true })}. Hamer om ${tijd(nieuw.eindtijd)}.`,
          }
        }
        return nieuw
      })
      na = { ...na, biedingen, melding }
      return na
    }
    case 'anderKooptOp': {
      const w = zoekWijn(s, a.wijnId)
      if (!w || w.voorraad <= 0 || s.lijst.status !== 'open' || !w.opTafelSinds) return s
      // Een ander lid bestelt de laatste flessen. Het mandje blijft staan, zodat te zien is wat er dan gebeurt.
      return voer(s, server.bestel(s, {
        lidId: 'lid-3', regels: [{ wijnId: w.wijnId, aantal: w.voorraad }],
        levering: server.levermomenten(s)[0].soort, door: 'lid', nu: a.nu,
      }))
    }
    case 'springNaarAvond':
      return lopendeAvond(s, a.nu)
    case 'laatsteMinuten': {
      // Voor het voorbeeld: de veiling springt naar de laatste minuten, met een paar biedingen erin.
      let na = openZaal(s, a.wijnId, plus(a.nu, -40 * MINUUT))
      const b = zoekBieding(na, a.wijnId)
      if (!b || b.biedingStatus !== 'open') return s
      let x: BiedingStaat = b
      if (x.biedlog.filter((l) => l.soort === 'bod').length < 2) {
        x = anderBod(x, plus(a.nu, -29 * MINUUT))
        x = anderBod(x, plus(a.nu, -22 * MINUUT))
      }
      x = { ...x, eindtijd: plus(a.nu, 100_000) }
      na = { ...na, biedingen: na.biedingen.map((y) => (y.wijnId === a.wijnId ? x : y)) }
      return na
    }
    case 'opnieuw':
      return a.staat
    case 'verbinding':
      return { ...s, verbinding: a.ja }
    case 'instelling':
      return { ...s, instellingen: { ...s.instellingen, [a.naam]: a.aan } }
    case 'marcTypt':
      return s.marcTypt === a.ja ? s : { ...s, marcTypt: a.ja }
  }
}

/** Moet de klok iets doen? Zo hoeft niet elke seconde de hele app opnieuw te tekenen. */
function teDoen(s: Staat, nu: string): boolean {
  if (s.spiegel) return false
  if (s.instellingen.veilingAltijd && !lopendeVeiling(s) && s.biedingen.length > 0) return true
  return server.teDoen(s, nu)
}

// ---- Bewaren in de browser ----
// Alleen voor het gemak: na herladen staat het voorbeeld er nog. Lukt het niet, dan begint het opnieuw.

function zonderTijdelijkeFoto<T extends { foto?: string }>(item: T): T {
  return item.foto?.startsWith('blob:') ? { ...item, foto: undefined } : item
}

function laad(): Staat {
  try {
    const ruw = window.sessionStorage.getItem(OPSLAG)
    if (ruw) {
      const s = JSON.parse(ruw) as Staat
      if (s && s.versie === 4 && s.lijst && Array.isArray(s.bestellingen) && Array.isArray(s.feed) && Array.isArray(s.voorraad) && Array.isArray(s.concepten) && Array.isArray(s.leden)) {
        const geladen: Staat = {
          ...s,
          melding: null,
          marcTypt: false,
          instellingen: { ...STANDAARD_INSTELLINGEN, ...s.instellingen },
          lijst: { ...s.lijst, wijnen: s.lijst.wijnen.map(zonderTijdelijkeFoto) },
          biedingen: s.biedingen.map(zonderTijdelijkeFoto),
          voorraad: s.voorraad.map(zonderTijdelijkeFoto),
          concepten: s.concepten.map((c) => ({
            ...c, wijnen: c.wijnen.map(zonderTijdelijkeFoto), veiling: c.veiling && zonderTijdelijkeFoto(c.veiling),
          })),
        }
        return geladen.spiegel ? geladen : houdVeilingGaande(geladen, iso(new Date()))
      }
    }
  } catch {
    // Geen opslag beschikbaar of onleesbaar: begin opnieuw.
  }
  return houdVeilingGaande(beginStaat(), iso(new Date()))
}

type Waarde = readonly [Staat, (actie: Actie) => void]

const StaatContext = createContext<Waarde | null>(null)
const BronContext = createContext<Bron | null>(null)

/**
 * Hoe de app inlogt. Zolang config.json niet gelezen is: laden. Met de vlag apiAan uit: het nagebootste inloggen
 * van het prototype (staat.ingelogd). Met de vlag aan: Cognito, en het lid komt uit het token.
 */
export type Koppeling =
  | { soort: 'laden' }
  | { soort: 'voorbeeld' }
  | { soort: 'api'; inloggen: Inloggen | null; ingelogd: boolean; beheer: boolean }

const KoppelingContext = createContext<Koppeling>({ soort: 'laden' })

interface Opzet {
  config: Config
  inloggen: Inloggen | null
}

/**
 * config.json één keer lezen. Met de vlag aan en de gegevens van Cognito erin: het inloggen. De client van
 * Cognito laadt pas dan, als eigen stuk van de bundel; zonder de vlag haalt de app hem niet op.
 */
async function zetOp(): Promise<Opzet> {
  const config = await laadConfig()
  if (kiesBron(config) !== 'api' || !config.regio || !config.clientId) return { config, inloggen: null }
  try {
    const { maakInloggen } = await import('./inloggen')
    return { config, inloggen: maakInloggen({ regio: config.regio, clientId: config.clientId }) }
  } catch {
    // Het stuk laadde niet (geen netwerk): dan kan het lid nu niet inloggen.
    return { config, inloggen: null }
  }
}

/** De sessie voor de API-bron: het inloggen zodra config.json gelezen is. */
function sessieNa(opzet: Promise<Opzet>): Sessie {
  return {
    token: async () => (await opzet).inloggen?.token(),
    ververs: async () => (await (await opzet).inloggen?.ververs()) ?? false,
    uitloggen: async () => (await opzet).inloggen?.uitloggen(),
  }
}

/** Staat er een refresh-token in deze browser? Dan wacht het scherm op het verversen in plaats van het inloggen te tonen. */
export function heeftOpgeslagenSessie(): boolean {
  try {
    return window.localStorage.getItem(SLEUTEL) !== null
  } catch {
    return false
  }
}

export function StaatProvider({ children }: { children: ReactNode }) {
  const [staat, zetStaat] = useState(laad)
  // De staat ook buiten React, en direct na elke actie bijgewerkt: de gegevensbron leest hem tussen twee
  // acties door, ook voordat React opnieuw tekent. Zo werkt de bron nooit op een verouderde staat.
  const laatste = useRef(staat)
  const dispatch = useCallback((actie: Actie) => {
    laatste.current = reducer(laatste.current, actie)
    zetStaat(laatste.current)
  }, [])
  useEffect(() => {
    try {
      window.sessionStorage.setItem(OPSLAG, JSON.stringify({ ...staat, melding: null }))
    } catch {
      // Niet erg: dan begint het voorbeeld na herladen opnieuw.
    }
  }, [staat])
  useEffect(() => {
    const t = window.setInterval(() => {
      const nu = iso(new Date())
      if (teDoen(laatste.current, nu)) dispatch({ type: 'tik', nu })
    }, 1000)
    return () => window.clearInterval(t)
  }, [dispatch])
  // config.json één keer lezen; daaruit volgen de bron en het inloggen.
  const opzet = useMemo(() => zetOp(), [])
  // Eén plek kiest de gegevensbron: standaard de voorbeeldbron, de API alleen als config.json dat zegt.
  const bron = useMemo(
    () =>
      bronNaConfig(
        async () => (await opzet).config,
        // oxlint-disable-next-line react/refs -- de bron leest de ref pas als hij wordt aangeroepen, niet tijdens het tekenen
        (soort, config) =>
          soort === 'api'
            ? maakApiBron({
                api: config.api ?? '',
                sessie: sessieNa(opzet),
                // Wat de API geeft, komt in de staat; zo lezen de schermen het op dezelfde plek als bij het voorbeeld.
                spiegel: {
                  aanbod: (aanbod) => dispatch({ type: 'aanbod', aanbod, volledig: true, nu: iso(new Date()) }),
                  bestellingen: (bestellingen, alles) => dispatch({ type: 'bestellingen', bestellingen, alles }),
                  beheerLijst: (lijst) => dispatch({ type: 'beheerLijst', lijst, nu: iso(new Date()) }),
                },
              })
            : maakVoorbeeldBron({
                lees: () => serverDeel(laatste.current),
                schrijf: (staat, melding) => dispatch({ type: 'server', staat, melding }),
              }),
      ),
    [opzet, dispatch],
  )
  const [koppeling, zetKoppeling] = useState<Koppeling>({ soort: 'laden' })
  useEffect(() => {
    let weg = false
    let stop = () => {}
    void opzet.then(async ({ config, inloggen }) => {
      if (weg) return
      if (kiesBron(config) !== 'api') {
        zetKoppeling({ soort: 'voorbeeld' })
        return
      }
      const werkBij = () => {
        if (!weg) zetKoppeling({ soort: 'api', inloggen, ingelogd: inloggen?.isIngelogd() ?? false, beheer: inloggen?.isBeheer() ?? false })
      }
      if (inloggen) {
        stop = inloggen.luister(werkBij)
        // Bij het openen: met een refresh-token meteen naar binnen.
        if (inloggen.heeftSessie() && !inloggen.isIngelogd()) await inloggen.ververs()
      }
      werkBij()
    })
    return () => {
      weg = true
      stop()
    }
  }, [opzet])
  // Met de vlag aan: de staat spiegelt de API. Zonder de vlag: weer het voorbeeld, ook na een eerdere proef met de API.
  useEffect(() => {
    if (koppeling.soort !== 'laden') dispatch({ type: 'spiegel', aan: koppeling.soort === 'api' })
  }, [koppeling.soort, dispatch])
  // Met de vlag aan en een token: het aanbod pollen, en je bestellingen één keer ophalen. Na uitloggen: weg van dit toestel.
  const metApi = koppeling.soort === 'api' && koppeling.ingelogd
  const [aanbodStatus, zetAanbodStatus] = useState<LaadStatus>('laden')
  const opnieuw = usePollen(metApi, {
    haal: (sinds) => bron.aanbod(sinds),
    verwerk: (aanbod, volledig) => dispatch({ type: 'aanbod', aanbod, volledig, nu: iso(new Date()) }),
    status: (nieuw) => {
      zetAanbodStatus(nieuw)
      if (nieuw === 'klaar' || nieuw === 'weg') dispatch({ type: 'verbinding', ja: nieuw === 'klaar' })
    },
  })
  useEffect(() => {
    if (metApi) {
      bron.mijnBestellingen().catch(() => {
        // Je bestellingen vraagt het scherm zelf opnieuw.
      })
    } else if (koppeling.soort === 'api' && laatste.current.spiegel) {
      dispatch({ type: 'uitloggen' })
    }
  }, [metApi, koppeling.soort, bron, dispatch])
  const laden = useMemo(() => ({ status: metApi ? aanbodStatus : 'klaar' as LaadStatus, opnieuw }), [metApi, aanbodStatus, opnieuw])
  const waarde = useMemo(() => [staat, dispatch] as const, [staat, dispatch])
  return (
    <KoppelingContext.Provider value={koppeling}>
      <BronContext.Provider value={bron}>
        <LadenContext.Provider value={laden}>
          <StaatContext.Provider value={waarde}>{children}</StaatContext.Provider>
        </LadenContext.Provider>
      </BronContext.Provider>
    </KoppelingContext.Provider>
  )
}

/** Hoe het aanbod van de API binnenkomt; zonder de vlag altijd klaar. opnieuw: meteen vragen, voor "Probeer opnieuw". */
export interface Laden {
  status: LaadStatus
  opnieuw: () => void
}

const LadenContext = createContext<Laden>({ status: 'klaar', opnieuw: () => undefined })

export function useLaden(): Laden {
  return useContext(LadenContext)
}

/** Hoe de app inlogt: nagebootst of via Cognito. Zie Koppeling. */
export function useKoppeling(): Koppeling {
  return useContext(KoppelingContext)
}

/**
 * Met de vlag aan: het profiel zegt dat het lid 18 jaar of ouder bevestigde met de huidige voorwaarden. Het profiel
 * (GET /api/mijn/profiel) beslist; dit onthoudt alleen die uitkomst op dit toestel, zodat de app bij het openen met een
 * refresh-token meteen naar binnen gaat. Na uitloggen weg.
 */
const ACHTTIEN = 'wijnclub-achttien'

export function weetAchttien(): boolean {
  try {
    return window.localStorage.getItem(ACHTTIEN) === 'ja'
  } catch {
    return false
  }
}

export function onthoudAchttien() {
  try {
    window.localStorage.setItem(ACHTTIEN, 'ja')
  } catch {
    // Geen opslag: dan vraagt de app het profiel de volgende keer opnieuw.
  }
}

export function vergeetAchttien() {
  try {
    window.localStorage.removeItem(ACHTTIEN)
  } catch {
    // Geen opslag: dan stond er ook niets.
  }
}

/**
 * Is het lid binnen? Nagebootst: staat.ingelogd. Met de vlag aan: met een token van Cognito, en als het profiel de
 * stap 18 of ouder bevestigd had op dit toestel.
 */
export function isBinnen(koppeling: Koppeling, staat: Staat): boolean {
  return koppeling.soort === 'api' ? koppeling.ingelogd && weetAchttien() : staat.ingelogd
}

export function useStaat(): Waarde {
  const waarde = useContext(StaatContext)
  if (!waarde) throw new Error('useStaat buiten StaatProvider')
  return waarde
}

/** De gegevensbron: bestellen, betalen en bieden gaan hierlangs. */
export function useBron(): Bron {
  const bron = useContext(BronContext)
  if (!bron) throw new Error('useBron buiten StaatProvider')
  return bron
}

/** De huidige tijd in milliseconden, elke `ms` ververst. Voor de klok en "2 min". */
export function useNu(ms = 1000): number {
  const [nu, setNu] = useReducer((_: number, x: number) => x, 0, () => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNu(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return nu
}
