// De voorbeeldserver speelt na wat de server doet: bestellen, betalen, verlopen, bieden en de hamer.
// Deze gevallen stonden eerst in staat.test.ts, op de reducer; ze zijn verhuisd zonder dat een verwachting
// veranderde. Nieuw is alleen dat een weigering zegt waarom, met de foutcode uit hoofdstuk 5.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { plus } from './regels'
import * as server from './voorbeeldserver'
import { beginServer, zoekBestelling, zoekBieding, zoekWijn, type BestelInvoer, type ServerStaat } from './voorbeeldserver'

const BEGIN = '2026-11-22T18:30:00Z'
const op = (minuten: number, seconden = 0) => plus(BEGIN, (minuten * 60 + seconden) * 1000)

/** Een avond die net begonnen is, met de Verdejo (6 flessen van € 9,75) op tafel. */
function avond(): ServerStaat {
  const s = server.beginAvond(beginServer(), BEGIN).staat
  return server.zetOpTafel(s, 'wijn-f', op(1))
}

function bestel(s: ServerStaat, regels: { wijnId: string; aantal: number }[], extra: Partial<BestelInvoer> = {}) {
  return server.bestel(s, { lidId: 'lid-1', regels, levering: 'brengen', door: 'lid', nu: op(2), ...extra })
}

beforeEach(() => {
  // beginServer rekent vanaf de klok: om 18:00 begint de avond om 18:30.
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-22T18:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('de avond', () => {
  it('begint om het volgende halve uur, de veiling een half uur later', () => {
    const s = avond()
    expect(s.lijst.fase).toBe('live')
    expect(s.lijst.begin).toBe(BEGIN)
    expect(s.lijst.veilingBegin).toBe(op(30))
    expect(zoekBieding(s, 'bieding-1')?.eindtijd).toBe(op(90))
  })
})

describe('bestellen', () => {
  it('maakt een open bon en haalt flessen van de voorraad', () => {
    const uit = bestel(avond(), [{ wijnId: 'wijn-f', aantal: 2 }])
    const s = uit.staat
    const bon = s.bestellingen.at(-1)!
    expect(bon).toMatchObject({ lidId: 'lid-1', soort: 'lijst', status: 'open', totaal: 1950, levering: 'brengen' })
    expect(bon.betaalVoor).toBe(op(17))
    expect(zoekWijn(s, 'wijn-f')?.voorraad).toBe(4)
    expect(uit.antwoord).toEqual(bon)
  })

  it('namens een lid is 48 uur te betalen', () => {
    const s = bestel(avond(), [{ wijnId: 'wijn-f', aantal: 1 }], { door: 'beheer', lidId: 'lid-4' }).staat
    expect(s.bestellingen.at(-1)).toMatchObject({ soort: 'namens', betaalVoor: plus(op(2), 48 * 3_600_000) })
  })

  it.each([
    ['een wijn die nog klaarstaat', [{ wijnId: 'wijn-g', aantal: 1 }], 'niet_op_tafel'],
    ['alles of niets: één regel kan niet', [{ wijnId: 'wijn-f', aantal: 1 }, { wijnId: 'wijn-g', aantal: 1 }], 'niet_op_tafel'],
    ['meer dan de voorraad', [{ wijnId: 'wijn-f', aantal: 7 }], 'uitverkocht'],
    ['nul flessen', [{ wijnId: 'wijn-f', aantal: 0 }], 'ongeldige_regels'],
    ['een half aantal', [{ wijnId: 'wijn-f', aantal: 1.5 }], 'ongeldige_regels'],
    ['een onbekende wijn', [{ wijnId: 'wijn-x', aantal: 1 }], 'ongeldige_regels'],
    ['geen regels', [], 'ongeldige_regels'],
  ])('gaat niet door bij %s', (_, regels, code) => {
    const s = avond()
    const uit = bestel(s, regels)
    expect(uit.staat).toBe(s)
    expect(uit.fout?.fout).toBe(code)
  })

  it('gaat niet door met een levering die Marc niet aanbiedt', () => {
    const basis = avond()
    const s: ServerStaat = { ...basis, lijst: { ...basis.lijst, levering: { brengen: basis.lijst.levering.brengen } } }
    const uit = bestel(s, [{ wijnId: 'wijn-f', aantal: 1 }], { levering: 'halen' })
    expect(uit.staat).toBe(s)
    expect(uit.fout?.fout).toBe('levering_niet_aangeboden')
  })

  it('laat de voorraad nooit onder nul zakken', () => {
    let s = bestel(avond(), [{ wijnId: 'wijn-f', aantal: 6 }]).staat
    expect(zoekWijn(s, 'wijn-f')?.voorraad).toBe(0)
    expect(s.feed.some((f) => f.soort === 'gebeurtenis' && f.tekst === 'DE VERDEJO IS OP')).toBe(true)
    const uit = bestel(s, [{ wijnId: 'wijn-f', aantal: 1 }], { lidId: 'lid-2' })
    expect(uit.staat).toBe(s)
    s = uit.staat
    expect(zoekWijn(s, 'wijn-f')?.voorraad).toBe(0)
  })

  it('zegt welke wijn net op is', () => {
    const s = bestel(avond(), [{ wijnId: 'wijn-f', aantal: 6 }]).staat
    const uit = bestel(s, [{ wijnId: 'wijn-f', aantal: 1 }])
    expect(uit.fout).toMatchObject({ fout: 'uitverkocht', wijnen: ['wijn-f'] })
    expect(uit.fout?.bericht).toMatch(/^De Verdejo Rueda is net op/)
  })

  it('gaat niet door als de avond gesloten is', () => {
    const s = server.sluitLijst(avond(), op(3)).staat
    const uit = bestel(s, [{ wijnId: 'wijn-f', aantal: 1 }])
    expect(uit.staat).toBe(s)
    expect(uit.fout?.fout).toBe('avond_dicht')
  })
})

describe('betalen en verlopen', () => {
  const metBon = () => bestel(avond(), [{ wijnId: 'wijn-f', aantal: 2 }]).staat
  const betaal = (s: ServerStaat, bestellingId: string, gelukt: boolean, nu: string) => server.betaal(s, { bestellingId, gelukt, nu }).staat

  it('zet een open bon binnen de termijn op betaald', () => {
    const s = metBon()
    const id = s.bestellingen.at(-1)!.bestellingId
    const na = betaal(s, id, true, op(10))
    expect(zoekBestelling(na, id)).toMatchObject({ status: 'betaald', betaaldOp: op(10) })
  })

  it('verandert niets bij een tweede melding van dezelfde betaling', () => {
    let s = metBon()
    const id = s.bestellingen.at(-1)!.bestellingId
    s = betaal(s, id, true, op(10))
    s = betaal(s, id, true, op(11))
    expect(zoekBestelling(s, id)?.betaaldOp).toBe(op(10))
  })

  it('zet een bon niet op betaald als de betaling mislukt of te laat is', () => {
    const s = metBon()
    const id = s.bestellingen.at(-1)!.bestellingId
    expect(zoekBestelling(betaal(s, id, false, op(10)), id)?.status).toBe('open')
    expect(zoekBestelling(betaal(s, id, true, op(17)), id)?.status).toBe('open')
  })

  it('laat een onbetaalde bon na 15 minuten verlopen; de flessen komen terug', () => {
    const s = metBon()
    const id = s.bestellingen.at(-1)!.bestellingId
    const net = server.tik(s, op(16, 59)).staat
    expect(zoekBestelling(net, id)?.status).toBe('open')
    const na = server.tik(s, op(17)).staat
    expect(zoekBestelling(na, id)?.status).toBe('verlopen')
    expect(zoekWijn(na, 'wijn-f')?.voorraad).toBe(6)
  })

  it('laat een betaalde bon niet verlopen', () => {
    let s = metBon()
    const id = s.bestellingen.at(-1)!.bestellingId
    s = betaal(s, id, true, op(10))
    s = server.tik(s, op(30)).staat
    expect(zoekBestelling(s, id)?.status).toBe('betaald')
    expect(zoekWijn(s, 'wijn-f')?.voorraad).toBe(4)
  })

  it('start een betaling alleen voor een eigen open bon binnen de termijn', () => {
    const s = bestel(avond(), [{ wijnId: 'wijn-f', aantal: 2 }], { lidId: server.LID }).staat
    const id = s.bestellingen.at(-1)!.bestellingId
    expect(server.startBetaling(s, { lidId: server.LID, bestellingId: id, nu: op(10) }).antwoord).toEqual({ betaalUrl: `#/bon/${id}` })
    expect(server.startBetaling(s, { lidId: server.LID, bestellingId: id, nu: op(17) }).fout?.fout).toBe('niet_open')
    expect(server.startBetaling(s, { lidId: 'lid-2', bestellingId: id, nu: op(10) }).fout?.fout).toBe('niet_gevonden')
    const betaald = betaal(s, id, true, op(10))
    expect(server.startBetaling(betaald, { lidId: server.LID, bestellingId: id, nu: op(11) }).fout?.fout).toBe('niet_open')
  })
})

describe('de veiling', () => {
  const bied = (s: ServerStaat, bedrag: number, nu = op(40)) => server.bied(s, { wijnId: 'bieding-1', bedrag, nu })
  const geopend = () => server.openVeiling(avond(), 'bieding-1', op(30)).staat
  const veiling = (s: ServerStaat) => zoekBieding(s, 'bieding-1')!

  it('neemt geen bod aan voordat de zaal open is', () => {
    const s = avond()
    expect(bied(s, 25000).staat).toEqual(s)
    expect(bied(s, 25000).fout?.fout).toBe('bieding_gesloten')
  })

  it('neemt een bod vanaf het minimum aan en verhoogt het minimum', () => {
    const s = geopend()
    expect(veiling(bied(s, 24999).staat)).toEqual(veiling(s))
    expect(bied(s, 24999).fout).toMatchObject({ fout: 'bod_te_laag', minimaalVolgendBod: 25000, hoogstToegestaan: 75000 })
    const na = veiling(bied(s, 25000).staat)
    expect(na).toMatchObject({ hoogsteBod: 25000, mijnBod: 25000, mijnBodIsHoogste: true, minimaalVolgendBod: 26000, aantalBiedingen: 1 })
  })

  it('laat je je eigen hoogste bod niet overbieden', () => {
    const s = bied(geopend(), 25000).staat
    expect(veiling(bied(s, 30000).staat)).toEqual(veiling(s))
    expect(bied(s, 30000).fout?.fout).toBe('al_hoogste')
  })

  it('neemt hoogstens drie keer het minimum aan', () => {
    const s = geopend()
    expect(veiling(bied(s, 75001).staat).hoogsteBod).toBeUndefined()
    expect(bied(s, 75001).fout?.fout).toBe('bod_te_hoog')
    expect(veiling(bied(s, 75000).staat).hoogsteBod).toBe(75000)
  })

  it('verlengt de eindtijd bij een bod in de laatste twee minuten', () => {
    const s = geopend()
    expect(veiling(bied(s, 25000, op(80)).staat).eindtijd).toBe(op(90))
    expect(veiling(bied(s, 25000, op(89)).staat).eindtijd).toBe(op(91))
  })

  it('neemt na de eindtijd geen bod meer aan', () => {
    const s = geopend()
    expect(veiling(bied(s, 25000, op(90)).staat)).toEqual(veiling(s))
    expect(bied(s, 25000, op(90)).fout?.fout).toBe('bieding_gesloten')
  })

  it('maakt bij de hamer een bon voor de winnaar, 48 uur te betalen', () => {
    const uit = server.tik(bied(geopend(), 25000).staat, op(90))
    const s = uit.staat
    expect(veiling(s).biedingStatus).toBe('gesloten')
    const bon = s.bestellingen.at(-1)!
    expect(bon).toMatchObject({ soort: 'bieding', lidId: 'lid-1', totaal: 25000, status: 'open', betaalVoor: plus(op(90), 48 * 3_600_000) })
  })

  it('laat de winnaar na het betalen kiezen tussen brengen en halen', () => {
    let s = server.tik(bied(geopend(), 25000).staat, op(90)).staat
    const id = s.bestellingen.at(-1)!.bestellingId
    const kies = (staat: ServerStaat) => server.leveringBieding(staat, { lidId: server.LID, bestellingId: id, levering: 'halen' })
    expect(kies(s).fout?.fout).toBe('niet_betaald')
    s = server.betaal(s, { bestellingId: id, gelukt: true, nu: op(100) }).staat
    expect(kies(s).antwoord).toMatchObject({ bestellingId: id, levering: 'halen' })
    expect(server.leveringBieding(s, { lidId: 'lid-2', bestellingId: id, levering: 'halen' }).fout?.fout).toBe('niet_gevonden')
  })
})
