// De spiegel: wat de API geeft, in de staat waaruit de schermen lezen. Met de vlag aan speelt de app niets na.
import { describe, expect, it } from 'vitest'
import type { Aanbod, BeheerLijst, Bestelling } from './bron'
import { bonVan, letterOp, metAanbod, metBeheerLijst, metBestellingen } from './spiegel'
import { beginStaat, reducer, tellers, type Staat } from './staat'
import { LID } from './voorbeeldserver'

const NU = '2026-11-22T18:45:00Z'
const AVOND = {
  lijstId: 'lijst-1', titel: 'Voorbeeldavond', status: 'open', openVan: '2026-11-22T18:30:00Z', openTot: '2026-11-22T21:30:00Z',
  levering: { halen: { van: '2026-11-24T10:00:00Z', tot: '2026-11-24T12:00:00Z', waar: 'Voorbeeldstraat 1' } }, herinnerMij: true,
} as const

function aanbod(over: Partial<Aanbod> = {}): Aanbod {
  return {
    avond: AVOND,
    wijnen: [
      { wijnId: 'wijn-1', naam: 'Voorbeeldwijn Rood', korteNaam: 'Rood', prijs: 1450, voorraad: 4, partij: 6, opTafelSinds: '2026-11-22T18:35:00Z', opSinds: null },
      { wijnId: 'wijn-2', naam: 'Voorbeeldwijn Wit', prijs: 1100, voorraad: 0, partij: 3, opTafelSinds: '2026-11-22T18:40:00Z', opSinds: '2026-11-22T18:44:00Z' },
    ],
    feed: [{ tijdstipId: '2026-11-22T18:35:00Z#f1', tijdstip: '2026-11-22T18:35:00Z', soort: 'wijn', wijnId: 'wijn-1' }],
    ...over,
  } as Aanbod
}

const BON: Bestelling = {
  bestellingId: `b-${'abcdef0123456789'.repeat(2)}`, soort: 'lijst', lijstId: 'lijst-1',
  regels: [{ wijnId: 'wijn-1', naam: 'Rood', aantal: 2, prijs: 1450 }], totaal: 2900, status: 'open',
  betaalVoor: '2026-11-22T19:00:00Z', levering: 'halen', ingevoerdDoor: 'lid', aangemaakt: '2026-11-22T18:45:00Z',
}

/** Een staat die de API spiegelt, met het eerste aanbod erin. */
function gespiegeld(a = aanbod()): Staat {
  const s = reducer(beginStaat(), { type: 'spiegel', aan: true })
  return reducer(s, { type: 'aanbod', aanbod: a, volledig: true, nu: NU })
}

describe('de spiegel van de API', () => {
  it('begint zonder iets van het voorbeeld: geen avond, bestellingen, feed of veiling', () => {
    const s = reducer({ ...beginStaat(), ingelogd: true }, { type: 'spiegel', aan: true })
    expect(s.spiegel).toBe(true)
    expect(s.ingelogd).toBe(true)
    expect(s.lijst.lijstId).toBe('')
    expect([s.bestellingen, s.feed, s.biedingen, s.leden]).toEqual([[], [], [], []])
    // Twee keer aan verandert niets: na herladen blijven de bonnen staan.
    expect(reducer(s, { type: 'spiegel', aan: true })).toBe(s)
  })

  it('zet het aanbod om naar de avond van de schermen', () => {
    const s = gespiegeld()
    expect(s.lijst).toMatchObject({ lijstId: 'lijst-1', status: 'open', fase: 'live', begin: AVOND.openVan, levering: AVOND.levering })
    expect(s.lijst.wijnen.map((w) => [w.wijnId, w.letter, w.volgorde, w.voorraad])).toEqual([['wijn-1', 'A', 1, 4], ['wijn-2', 'B', 2, 0]])
    expect(s.lijst.wijnen[0].opSinds).toBeUndefined()
    expect(s.feed).toEqual([{ id: '2026-11-22T18:35:00Z#f1', op: '2026-11-22T18:35:00Z', soort: 'wijn', wijnId: 'wijn-1' }])
    expect(s.herinnering).toBe(true)
    expect(s.biedingen).toEqual([])
    // De terugblik telt wat er van tafel ging: 2 van de rode en 3 van de witte.
    expect(tellers(s).flessen).toBe(5)
  })

  it('kent elke fase: aangekondigd, open en gesloten, en geen avond', () => {
    expect(gespiegeld(aanbod({ avond: { ...AVOND, status: 'aangekondigd' } })).lijst).toMatchObject({ status: 'open', fase: 'aangekondigd' })
    expect(gespiegeld(aanbod({ avond: { ...AVOND, status: 'gesloten' } })).lijst).toMatchObject({ status: 'gesloten', fase: 'gesloten' })
    const geen = gespiegeld({ wijnen: [] })
    expect(geen.lijst).toMatchObject({ lijstId: '', status: 'gesloten', fase: 'gesloten' })
  })

  it('voegt alleen nieuwe rijen toe aan de feed, en vervangt hem bij een volledig antwoord', () => {
    const s = gespiegeld()
    const rij = { tijdstipId: '2026-11-22T18:46:00Z#f2', tijdstip: '2026-11-22T18:46:00Z', soort: 'bericht' as const, tekst: 'Nog tien minuten.' }
    const na = metAanbod(s, aanbod({ feed: [aanbod().feed![0], rij] }), { volledig: false, gespiegeld: true, nu: NU })
    expect(na.feed.map((f) => f.id)).toEqual(['2026-11-22T18:35:00Z#f1', rij.tijdstipId])
    const alles = metAanbod(na, aanbod({ feed: [rij] }), { volledig: true, gespiegeld: true, nu: NU })
    expect(alles.feed.map((f) => f.id)).toEqual([rij.tijdstipId])
  })

  it('houdt letter en volgorde van een wijn, en de wijnen die Marc klaarzette', () => {
    const marc = metBeheerLijst(gespiegeld(), {
      lijstId: 'lijst-1', status: 'open', openVan: AVOND.openVan, openTot: AVOND.openTot,
      wijnen: [
        { wijnId: 'wijn-2', lijstId: 'lijst-1', soort: 'vast', naam: 'Voorbeeldwijn Wit', letter: 'C', volgorde: 3, prijs: 1100, voorraad: 0, opTafelSinds: '2026-11-22T18:40:00Z' },
        { wijnId: 'wijn-3', lijstId: 'lijst-1', soort: 'vast', naam: 'Voorbeeldwijn Rosé', letter: 'D', volgorde: 4, prijs: 1200, voorraad: 6 },
        { wijnId: 'bieding-1', lijstId: 'lijst-1', soort: 'bieding', naam: 'Voorbeeldfles' },
      ],
      tellers: { flessen: 2, bonnen: 1, betaald: 2900 },
    }, NU)
    expect(marc.lijst.wijnen.map((w) => w.wijnId)).toEqual(['wijn-2', 'wijn-3'])
    expect(tellers(marc)).toMatchObject({ flessen: 2, bestellingen: 1, betaald: 2900 })
    const na = reducer(marc, { type: 'aanbod', aanbod: aanbod(), volledig: false, nu: NU })
    expect(na.lijst.wijnen.find((w) => w.wijnId === 'wijn-2')).toMatchObject({ letter: 'C', volgorde: 3 })
    // De rosé staat klaar maar niet op tafel: hij blijft, en de tellers van betaalde bonnen ook.
    expect(na.lijst.wijnen.map((w) => w.wijnId)).toEqual(['wijn-1', 'wijn-2', 'wijn-3'])
    expect(tellers(na).bestellingen).toBe(1)
    // Een concept hoort niet in de avond.
    expect(metBeheerLijst(na, { lijstId: 'lijst-9', status: 'concept', wijnen: [] } as BeheerLijst, NU)).toBe(na)
  })

  it('maakt van een bon van de API een bon van het ingelogde lid, met een nummer uit het id', () => {
    const s = metBestellingen(gespiegeld(), [BON], false)
    expect(s.bestellingen).toHaveLength(1)
    expect(s.bestellingen[0]).toMatchObject({ bestellingId: BON.bestellingId, lidId: LID, bon: 'ABCDEF01', totaal: 2900, levering: 'halen' })
    expect(bonVan('b-0123abcd')).toBe('0123ABCD')
    const betaald = metBestellingen(s, [{ ...BON, status: 'betaald', betaaldOp: NU }], false)
    expect(betaald.bestellingen).toHaveLength(1)
    expect(betaald.bestellingen[0].status).toBe('betaald')
    expect(metBestellingen(betaald, [], true).bestellingen).toEqual([])
    expect(metBestellingen(s, [{ ...BON, levering: null }], true).bestellingen[0].levering).toBeNull()
  })

  it('leegt het mandje als de avond dichtgaat of een andere avond begint', () => {
    let s = reducer(gespiegeld(), { type: 'mandje', wijnId: 'wijn-1', aantal: 2 })
    s = reducer(s, { type: 'aanbod', aanbod: aanbod(), volledig: false, nu: NU })
    expect(s.mandje).toEqual({ 'wijn-1': 2 })
    const dicht = reducer(s, { type: 'aanbod', aanbod: aanbod({ avond: { ...AVOND, status: 'gesloten' } }), volledig: false, nu: NU })
    expect(dicht.mandje).toEqual({})
    const ander = reducer(s, { type: 'aanbod', aanbod: aanbod({ avond: { ...AVOND, lijstId: 'lijst-2' } }), volledig: true, nu: NU })
    expect(ander.mandje).toEqual({})
  })

  it('speelt niets na: de klok verloopt geen bonnen en start geen veiling', () => {
    const s = metBestellingen(gespiegeld(), [{ ...BON, betaalVoor: '2026-11-22T18:00:00Z' }], false)
    const na = reducer(s, { type: 'tik', nu: NU })
    expect(na).toBe(s)
    expect(na.bestellingen[0].status).toBe('open')
  })

  it('vergeet de bonnen bij uitloggen, en het voorbeeld negeert de spiegel', () => {
    const s = metBestellingen(gespiegeld(), [BON], false)
    expect(reducer(s, { type: 'uitloggen' }).bestellingen).toEqual([])
    const voorbeeld = beginStaat()
    const na = reducer(voorbeeld, { type: 'aanbod', aanbod: aanbod(), volledig: true, nu: NU })
    expect(na.lijst).toEqual(voorbeeld.lijst)
    expect(na.feed).toEqual(voorbeeld.feed)
    expect(reducer(voorbeeld, { type: 'bestellingen', bestellingen: [BON], alles: true })).toBe(voorbeeld)
    const terug = reducer(s, { type: 'spiegel', aan: false })
    expect(terug.spiegel).toBe(false)
    expect(terug.lijst.lijstId).toBe(beginStaat().lijst.lijstId)
  })

  it('geeft letters A tot Z en daarna AA', () => {
    expect([letterOp(0), letterOp(25), letterOp(26), letterOp(27)]).toEqual(['A', 'Z', 'AA', 'AB'])
  })
})
