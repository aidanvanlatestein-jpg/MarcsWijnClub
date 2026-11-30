// De staat van het scherm: wat de reducer zelf onthoudt (het mandje, brengen of halen, meldingen) en de
// proefacties van de voorbeeldbalk. Wat de server doet, staat in voorbeeldserver.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { plus } from './regels'
import { beginStaat, reducer, serverDeel, zoekBieding, zoekBestelling, zoekWijn, type Actie, type Staat } from './staat'
import * as server from './voorbeeldserver'

const BEGIN = '2026-11-22T18:30:00Z'
const op = (minuten: number, seconden = 0) => plus(BEGIN, (minuten * 60 + seconden) * 1000)

/** Een avond die net begonnen is, met de Verdejo (6 flessen van € 9,75) op tafel. */
function avond(): Staat {
  const basis = beginStaat()
  let s: Staat = { ...basis, ingelogd: true, instellingen: { ...basis.instellingen, veilingAltijd: false } }
  s = reducer(s, { type: 'beginAvond', nu: BEGIN })
  return reducer(s, { type: 'zetOpTafel', wijnId: 'wijn-f', nu: op(1) })
}

function bestel(s: Staat, regels: { wijnId: string; aantal: number }[], extra: Partial<Extract<Actie, { type: 'bestel' }>> = {}): Staat {
  return reducer(s, { type: 'bestel', lidId: 'lid-1', regels, levering: 'brengen', door: 'lid', nu: op(2), ...extra })
}

beforeEach(() => {
  // beginStaat rekent vanaf de klok: om 18:00 begint de avond om 18:30.
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-22T18:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('bestellen', () => {
  it('leegt het mandje en onthoudt brengen of halen', () => {
    let s = reducer(avond(), { type: 'mandje', wijnId: 'wijn-f', aantal: 2 })
    s = bestel(s, [{ wijnId: 'wijn-f', aantal: 2 }])
    expect(s.bestellingen.at(-1)).toMatchObject({ lidId: 'lid-1', soort: 'lijst', status: 'open', totaal: 1950 })
    expect(s.mandje).toEqual({})
    expect(s.levering).toBe('brengen')
  })

  it('laat het mandje staan als de bestelling niet doorgaat', () => {
    const s = reducer(avond(), { type: 'mandje', wijnId: 'wijn-f', aantal: 7 })
    expect(bestel(s, [{ wijnId: 'wijn-f', aantal: 7 }])).toBe(s)
  })

  it('neemt de uitkomst van de gegevensbron over, met het mandje erbij', () => {
    const s = reducer(avond(), { type: 'mandje', wijnId: 'wijn-f', aantal: 2 })
    const uit = server.bestel(serverDeel(s), { lidId: 'lid-1', regels: [{ wijnId: 'wijn-f', aantal: 2 }], levering: 'brengen', door: 'lid', nu: op(2) })
    const na = reducer(s, { type: 'server', staat: uit.staat })
    expect(zoekWijn(na, 'wijn-f')?.voorraad).toBe(4)
    expect(na.mandje).toEqual({ 'wijn-f': 2 })
    expect(reducer(na, { type: 'besteld', levering: 'halen' })).toMatchObject({ mandje: {}, levering: 'halen' })
  })
})

describe('meldingen', () => {
  it('meldt een vervallen bon', () => {
    const s = bestel(avond(), [{ wijnId: 'wijn-f', aantal: 2 }])
    const id = s.bestellingen.at(-1)!.bestellingId
    const na = reducer(s, { type: 'tik', nu: op(17) })
    expect(zoekBestelling(na, id)?.status).toBe('verlopen')
    expect(na.melding?.kop).toBe('Je bon is vervallen')
  })

  it('onthoudt de laatste betaalpoging, ook als die mislukt', () => {
    const s = bestel(avond(), [{ wijnId: 'wijn-f', aantal: 2 }])
    const id = s.bestellingen.at(-1)!.bestellingId
    const na = reducer(s, { type: 'betaal', bestellingId: id, gelukt: false, nu: op(10) })
    expect(na.betaling).toEqual({ bestellingId: id, gelukt: false, op: op(10) })
    expect(zoekBestelling(na, id)?.status).toBe('open')
  })

  it('meldt dat je gewonnen hebt', () => {
    let s = reducer(avond(), { type: 'openVeiling', wijnId: 'bieding-1', nu: op(30) })
    s = reducer(s, { type: 'bied', wijnId: 'bieding-1', bedrag: 25000, nu: op(40) })
    s = reducer(s, { type: 'tik', nu: op(90) })
    expect(s.melding?.kop).toBe('Je hebt de Barolo gewonnen')
  })
})

describe('proefacties', () => {
  const geopend = () => reducer(avond(), { type: 'openVeiling', wijnId: 'bieding-1', nu: op(30) })
  const bied = (s: Staat, bedrag: number, nu = op(40)) => reducer(s, { type: 'bied', wijnId: 'bieding-1', bedrag, nu })
  const veiling = (s: Staat) => zoekBieding(s, 'bieding-1')!

  it('meldt het als een ander lid je overbiedt', () => {
    const s = reducer(bied(geopend(), 25000), { type: 'anderBiedt', wijnId: 'bieding-1', nu: op(45) })
    expect(veiling(s)).toMatchObject({ hoogsteBod: 26000, mijnBodIsHoogste: false, minimaalVolgendBod: 27000 })
    expect(s.melding?.kop).toBe('Je bent overboden op de Barolo')
  })

  it('maakt geen bon als een ander lid wint', () => {
    let s = reducer(bied(geopend(), 25000), { type: 'anderBiedt', wijnId: 'bieding-1', nu: op(45) })
    const aantal = s.bestellingen.length
    s = reducer(s, { type: 'tik', nu: op(90) })
    expect(veiling(s).biedingStatus).toBe('gesloten')
    expect(s.bestellingen).toHaveLength(aantal)
  })

  it('een ander lid koopt de laatste flessen op; je mandje blijft staan', () => {
    let s = reducer(avond(), { type: 'mandje', wijnId: 'wijn-f', aantal: 2 })
    s = reducer(s, { type: 'levering', levering: 'halen' })
    s = reducer(s, { type: 'anderKooptOp', wijnId: 'wijn-f', nu: op(3) })
    expect(zoekWijn(s, 'wijn-f')?.voorraad).toBe(0)
    expect(s.mandje).toEqual({ 'wijn-f': 2 })
    expect(s.levering).toBe('halen')
  })

  it('springt naar een avond die al loopt, met bestellingen en een bericht van Marc', () => {
    const s = reducer(beginStaat(), { type: 'springNaarAvond', nu: op(22) })
    expect(s.lijst.fase).toBe('live')
    expect(s.bestellingen.length).toBeGreaterThan(0)
    expect(s.feed[0]).toMatchObject({ soort: 'bericht' })
  })
})
