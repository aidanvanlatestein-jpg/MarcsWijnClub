// De voorbeeldbron tegen het contract in contract/. Elk antwoord en elke fout van voorbeeldBron moet bij
// zijn schema passen, zodat de voorbeeldserver niet ongemerkt een andere vorm geeft dan de echte API zal
// geven. pytest toetst de handlers aan dezelfde schema's (tests/contract).
import Ajv2020 from 'ajv/dist/2020'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  betaalpagina, bronNaConfig, FOUTTEKSTEN, geldigOver, huidigeAvond, kiesBron, maakApiBron, maakVoorbeeldBron, MAX_BERICHT, MAX_FOTO, meldingVoor, naarAanbod, naarBeheerLijst,
  geldigeVoorstellen, markeerNieuw, naarBeheerWijn, naarBestelling, nieuweSleutel, nietGekoppeldeBron, overAanvraag, tekstenAanvraag, VOORBEELD_LEESTIJD, wijnAanvraag, type BeheerLijst, type Bron, type Spiegel,
} from './bron'
import { plus } from './regels'
import { voorbeeldOver } from './voorbeeld'
import * as server from './voorbeeldserver'
import { API_FOUTCODES, beginServer, FOUTCODES, geplandeTijden, LID, type Melding, type ServerStaat } from './voorbeeldserver'

const SCHEMAS = import.meta.glob<Record<string, unknown>>('../../contract/*.schema.json', { eager: true, import: 'default' })
const BASIS = 'https://contract.wijnclub.invalid/'

function validator() {
  // Streng op onbekende woorden in een schema; de vorm van if, then en not mag zonder herhaald type.
  const ajv = new Ajv2020({ allErrors: true, strictSchema: true, strictTypes: false, strictRequired: false })
  for (const schema of Object.values(SCHEMAS)) ajv.addSchema(schema)
  return ajv
}

const ajv = validator()

/** Wat er niet klopt, met het pad naar het veld. Leeg als alles past. */
function fouten(naam: string, inhoud: unknown): string[] {
  const valideer = ajv.getSchema(BASIS + naam)
  if (!valideer) throw new Error(`geen schema ${naam}`)
  return valideer(inhoud) ? [] : (valideer.errors ?? []).map((f) => `${f.instancePath || '(geheel)'}: ${f.message}`)
}

function past(naam: string, inhoud: unknown) {
  expect(fouten(naam, inhoud), `past niet bij ${naam}`).toEqual([])
}

/** Wat een fout uit het contract naast fout en bericht nodig heeft. */
function extraVoor(code: string): Record<string, unknown> {
  if (code === 'uitverkocht') return { wijnen: ['w-1'] }
  if (code === 'niet_aan_te_kondigen') return { redenen: ['geen_wijn'] }
  if (['bod_te_laag', 'bod_te_hoog', 'al_hoogste'].includes(code)) return { minimaalVolgendBod: 100, hoogstToegestaan: 300 }
  return {}
}

const BEGIN = '2026-11-22T18:30:00Z'
const op = (minuten: number) => plus(BEGIN, minuten * 60_000)

/** Een voorbeeldbron op een eigen staat, met een klok die het test zet. */
function opzet(begin: ServerStaat) {
  const winkel = { staat: begin, meldingen: [] as Melding[] }
  let nu = op(2)
  const bron: Bron = maakVoorbeeldBron(
    {
      lees: () => winkel.staat,
      schrijf: (staat, melding) => {
        winkel.staat = staat
        if (melding) winkel.meldingen.push(melding)
      },
    },
    () => nu,
  )
  return { winkel, bron, zetKlok: (minuten: number) => { nu = op(minuten) } }
}

function avond(): ServerStaat {
  const s = server.beginAvond(beginServer(), BEGIN).staat
  return server.zetOpTafel(server.zetOpTafel(s, 'wijn-f', op(1)), 'wijn-h', op(1))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-22T18:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('het contract', () => {
  it('laadt alle schema\'s', () => {
    expect(Object.keys(SCHEMAS).length).toBeGreaterThanOrEqual(10)
  })

  it('kent elke foutcode van de voorbeeldserver en de API', () => {
    for (const code of [...FOUTCODES, ...API_FOUTCODES]) {
      past('fout.schema.json', { fout: code, bericht: 'x', ...extraVoor(code) })
    }
  })

  it('kent precies de foutcodes uit fout.schema.json, en elke code heeft een tekst voor het lid', () => {
    const schema = SCHEMAS['../../contract/fout.schema.json'] as { properties: { fout: { enum: string[] } } }
    expect([...FOUTCODES, ...API_FOUTCODES].sort()).toEqual([...schema.properties.fout.enum].sort())
    for (const code of schema.properties.fout.enum) {
      const melding = meldingVoor({ fout: code as never, bericht: 'Bericht van de handler.' })
      expect({ code, kop: melding.kop.length > 0, tekst: melding.tekst.length > 0, bekend: code in FOUTTEKSTEN }).toEqual({ code, kop: true, tekst: true, bekend: true })
    }
  })

  it.each([
    ['een onbekende foutcode', { fout: 'bestaat_niet', bericht: 'x' }],
    ['een extra veld', { fout: 'niet_gevonden', bericht: 'x', spoor: 'Error at ...' }],
    ['uitverkocht zonder wijnen', { fout: 'uitverkocht', bericht: 'x' }],
    ['wijnen bij een andere fout', { fout: 'niet_open', bericht: 'x', wijnen: ['w-1'] }],
  ])('weigert %s', (_, inhoud) => {
    expect(fouten('fout.schema.json', inhoud)).not.toEqual([])
  })
})

describe('het aanbod van de voorbeeldbron', () => {
  it('past bij een aangekondigde avond', async () => {
    const { bron } = opzet(beginServer())
    const aanbod = await bron.aanbod()
    past('aanbod.schema.json', aanbod)
    expect(aanbod.avond?.status).toBe('aangekondigd')
    expect(aanbod.feed).toBeUndefined()
  })

  it('past bij een lopende avond met feed, bestellingen en een veiling met biedingen', async () => {
    let s = server.openVeiling(avond(), 'bieding-1', op(30)).staat
    s = server.bestel(s, { lidId: 'lid-2', regels: [{ wijnId: 'wijn-f', aantal: 6 }], levering: 'brengen', door: 'lid', nu: op(5) }).staat
    s = server.bericht(s, 'De Barolo komt eraan.', op(31))
    s = server.bied(s, { wijnId: 'bieding-1', bedrag: 25000, nu: op(40) }).staat
    const b = server.zoekBieding(s, 'bieding-1')!
    s = { ...s, biedingen: s.biedingen.map((x) => (x === b ? { ...b, biedlog: [...b.biedlog, { soort: 'bod' as const, op: op(41), bedrag: 26000, bieder: 7 }] } : x)) }
    const aanbod = naarAanbod(s)
    past('aanbod.schema.json', aanbod)
    expect(aanbod.avond?.status).toBe('open')
    expect(aanbod.wijnen.map((w) => w.wijnId)).toEqual(['wijn-f', 'wijn-h'])
    expect(aanbod.veiling).toMatchObject({ biedingStatus: 'open', hoogstToegestaan: 78000, mijnBodIsHoogste: true })
    expect(aanbod.veiling?.biedlog).toEqual([
      { tijdstip: op(40), bedrag: 25000, jij: true },
      { tijdstip: op(41), bedrag: 26000, bieder: 7, jij: false },
    ])
  })

  it('past bij een gesloten avond', async () => {
    const s = server.sluitLijst(avond(), op(60)).staat
    past('aanbod.schema.json', naarAanbod(s))
  })

  it('geeft nooit wie het hoogste bod deed', () => {
    const aanbod = naarAanbod(server.openVeiling(avond(), 'bieding-1', op(30)).staat)
    expect(fouten('aanbod.schema.json', { ...aanbod, veiling: { ...aanbod.veiling, hoogsteBieder: 'lid-7' } })).not.toEqual([])
  })

  it('faalt als een verplicht veld ontbreekt', () => {
    const aanbod = naarAanbod(avond())
    const [eerste, ...rest] = aanbod.wijnen
    const { prijs: _, ...zonderPrijs } = eerste
    expect(fouten('aanbod.schema.json', { ...aanbod, wijnen: [zonderPrijs, ...rest] })).toEqual(['/wijnen/0: must have required property \'prijs\''])
  })
})

describe('bestellen via de voorbeeldbron', () => {
  const aanvraag = (regels: { wijnId: string; aantal: number }[], sleutel = nieuweSleutel()) => ({ regels, levering: 'brengen' as const, sleutel })

  it('stuurt een aanvraag en geeft een bestelling met betaalUrl, in de vorm van het contract', async () => {
    const { bron, winkel } = opzet(avond())
    const vraag = aanvraag([{ wijnId: 'wijn-f', aantal: 2 }])
    past('bestelling-aanvraag.schema.json', vraag)
    const uit = await bron.bestel(vraag)
    expect(uit.ok).toBe(true)
    if (!uit.ok) return
    past('bestelling.schema.json', uit.waarde)
    expect(uit.waarde).toMatchObject({ soort: 'lijst', status: 'open', totaal: 1950, betaalUrl: `#/bon/${uit.waarde.bestellingId}` })
    expect(server.zoekWijn(winkel.staat, 'wijn-f')?.voorraad).toBe(4)
  })

  it('geeft met dezelfde sleutel dezelfde bestelling terug', async () => {
    const { bron, winkel } = opzet(avond())
    const vraag = aanvraag([{ wijnId: 'wijn-f', aantal: 2 }])
    const eerste = await bron.bestel(vraag)
    const tweede = await bron.bestel(vraag)
    expect(tweede).toEqual(eerste)
    expect(winkel.staat.bestellingen).toHaveLength(1)
  })

  it.each([
    ['uitverkocht', avond(), [{ wijnId: 'wijn-f', aantal: 7 }]],
    ['niet_op_tafel', avond(), [{ wijnId: 'wijn-g', aantal: 1 }]],
    ['ongeldige_regels', avond(), [{ wijnId: 'wijn-x', aantal: 1 }]],
    ['avond_dicht', server.sluitLijst(avond(), op(1)).staat, [{ wijnId: 'wijn-f', aantal: 1 }]],
  ])('geeft %s als fout uit het contract, zonder iets te veranderen', async (code, begin, regels) => {
    const { bron, winkel } = opzet(begin)
    const uit = await bron.bestel(aanvraag(regels))
    expect(uit.ok).toBe(false)
    if (uit.ok) return
    expect(uit.fout.fout).toBe(code)
    past('fout.schema.json', uit.fout)
    expect(winkel.staat).toBe(begin)
  })

  it('geeft levering_niet_aangeboden als fout uit het contract', async () => {
    const basis = avond()
    const { bron } = opzet({ ...basis, lijst: { ...basis.lijst, levering: { halen: basis.lijst.levering.halen } } })
    const uit = await bron.bestel(aanvraag([{ wijnId: 'wijn-f', aantal: 1 }]))
    expect(uit.ok ? null : uit.fout.fout).toBe('levering_niet_aangeboden')
    if (!uit.ok) past('fout.schema.json', uit.fout)
  })

  it('start een betaling voor een open bon, en weigert een vervallen bon', async () => {
    const { bron, zetKlok } = opzet(avond())
    const besteld = await bron.bestel(aanvraag([{ wijnId: 'wijn-f', aantal: 1 }]))
    if (!besteld.ok) throw new Error('bestellen mislukte')
    past('betaling-aanvraag.schema.json', { bestellingId: besteld.waarde.bestellingId })
    const start = await bron.startBetaling(besteld.waarde.bestellingId)
    expect(start.ok).toBe(true)
    if (start.ok) past('betaling.schema.json', start.waarde)
    zetKlok(30)
    const laat = await bron.startBetaling(besteld.waarde.bestellingId)
    expect(laat.ok ? null : laat.fout.fout).toBe('niet_open')
    if (!laat.ok) past('fout.schema.json', laat.fout)
    const onbekend = await bron.startBetaling('b-9999')
    expect(onbekend.ok ? null : onbekend.fout.fout).toBe('niet_gevonden')
    if (!onbekend.ok) past('fout.schema.json', onbekend.fout)
  })

  it('geeft je bestellingen in de vorm van het contract', async () => {
    const { bron } = opzet(avond())
    await bron.bestel(aanvraag([{ wijnId: 'wijn-f', aantal: 1 }]))
    await bron.bestel(aanvraag([{ wijnId: 'wijn-h', aantal: 1 }]))
    const mijn = await bron.mijnBestellingen()
    expect(mijn).toHaveLength(2)
    past('mijn-bestellingen.schema.json', { bestellingen: mijn })
  })
})

describe('bieden via de voorbeeldbron', () => {
  const geopend = () => server.openVeiling(avond(), 'bieding-1', op(30)).staat

  it('neemt een bod aan', async () => {
    const { bron, winkel, zetKlok } = opzet(geopend())
    zetKlok(40)
    past('bod-aanvraag.schema.json', { bedrag: 25000 })
    expect(await bron.bied('bieding-1', 25000)).toEqual({ ok: true, waarde: undefined })
    expect(server.zoekBieding(winkel.staat, 'bieding-1')?.hoogsteBod).toBe(25000)
  })

  it.each([
    ['bod_te_laag', 24000],
    ['bod_te_hoog', 80000],
  ])('geeft %s met het minimum en het hoogste toegestane bod', async (code, bedrag) => {
    const { bron, zetKlok } = opzet(geopend())
    zetKlok(40)
    const uit = await bron.bied('bieding-1', bedrag)
    expect(uit.ok ? null : uit.fout).toMatchObject({ fout: code, minimaalVolgendBod: 25000, hoogstToegestaan: 75000 })
    if (!uit.ok) past('fout.schema.json', uit.fout)
  })

  it('geeft al_hoogste en bieding_gesloten als fout uit het contract', async () => {
    const { bron, zetKlok } = opzet(geopend())
    zetKlok(40)
    await bron.bied('bieding-1', 25000)
    const nogEens = await bron.bied('bieding-1', 26000)
    expect(nogEens.ok ? null : nogEens.fout.fout).toBe('al_hoogste')
    if (!nogEens.ok) past('fout.schema.json', nogEens.fout)
    zetKlok(95)
    const teLaat = await bron.bied('bieding-1', 26000)
    expect(teLaat.ok ? null : teLaat.fout.fout).toBe('bieding_gesloten')
    if (!teLaat.ok) past('fout.schema.json', teLaat.fout)
  })

  it('laat de winnaar brengen of halen kiezen, in de vorm van het contract', async () => {
    let s = server.bied(geopend(), { wijnId: 'bieding-1', bedrag: 25000, nu: op(40) }).staat
    s = server.tik(s, op(90)).staat
    const bon = s.bestellingen.find((b) => b.soort === 'bieding' && b.lidId === LID)!
    const { bron, winkel } = opzet(s)
    const teVroeg = await bron.kiesLevering(bon.bestellingId, 'halen')
    expect(teVroeg.ok ? null : teVroeg.fout.fout).toBe('niet_betaald')
    if (!teVroeg.ok) past('fout.schema.json', teVroeg.fout)
    winkel.staat = server.betaal(winkel.staat, { bestellingId: bon.bestellingId, gelukt: true, nu: op(95) }).staat
    past('levering-aanvraag.schema.json', { levering: 'halen' })
    const gekozen = await bron.kiesLevering(bon.bestellingId, 'halen')
    expect(gekozen.ok).toBe(true)
    if (gekozen.ok) past('bestelling.schema.json', gekozen.waarde)
    past('mijn-bestellingen.schema.json', { bestellingen: await bron.mijnBestellingen() })
  })
})

describe('welke bron', () => {
  it.each([
    [undefined, 'voorbeeld'],
    [{}, 'voorbeeld'],
    [{ api: '/api' }, 'voorbeeld'],
    [{ api: '/api', apiAan: false }, 'voorbeeld'],
    [{ apiAan: true }, 'voorbeeld'],
    [{ api: '', apiAan: true }, 'voorbeeld'],
    [{ api: '/api', apiAan: true }, 'api'],
  ])('kiest bij %j de %s', (config, soort) => {
    expect(kiesBron(config)).toBe(soort)
  })

  it('leest config.json één keer', async () => {
    const laad = vi.fn(async () => ({ api: '/api' }))
    const { bron: voorbeeld } = opzet(avond())
    const bron = bronNaConfig(laad, (soort) => (soort === 'api' ? nietGekoppeldeBron() : voorbeeld))
    expect((await bron.aanbod()).avond?.status).toBe('open')
    await bron.mijnBestellingen()
    expect(laad).toHaveBeenCalledTimes(1)
  })

  it('geeft met de vlag aan een fout uit het contract zolang er geen API-bron is', async () => {
    const bron = bronNaConfig(async () => ({ api: '/api', apiAan: true }), (soort) => (soort === 'api' ? nietGekoppeldeBron() : opzet(avond()).bron))
    const uit = await bron.bied('bieding-1', 25000)
    expect(uit.ok).toBe(false)
    if (!uit.ok) past('fout.schema.json', uit.fout)
    await expect(bron.aanbod()).rejects.toThrow()
  })

  it('kiest met de vlag aan de API-bron, met het pad uit config.json', async () => {
    const doeFetch = vi.fn(async () => new Response(JSON.stringify(HERKEND), { status: 200 }))
    const bron = bronNaConfig(async () => ({ api: '/api', apiAan: true }), (soort, config) =>
      soort === 'api' ? maakApiBron({ api: config.api ?? '', doeFetch }) : opzet(avond()).bron,
    )
    expect(await bron.herken('Wijn J Soave')).toEqual({ ok: true, waarde: HERKEND })
    expect((doeFetch.mock.calls[0] as unknown as [string])[0]).toBe('/api/beheer/herken')
  })

  it('maakt sleutels die het contract aanneemt', () => {
    past('bestelling-aanvraag.schema.json', { regels: [{ wijnId: 'w', aantal: 1 }], levering: 'halen', sleutel: nieuweSleutel() })
  })
})

// ---- Herkennen ----

/** Een antwoord zoals de handler het geeft; verzonnen. */
const HERKEND = { naam: 'Soave Classico', producent: null, jaargang: 2023, aantal: 18, prijs: 1050, tekst: null, ontbreekt: ['producent', 'tekst'] }

describe('herkennen via de voorbeeldbron', () => {
  it('geeft de velden in de vorm van het contract', async () => {
    const { bron } = opzet(avond())
    const uit = await bron.herken('*Wijn J Soave Classico 2023*\nFris en strak, met amandel.\n18 flessen, € 10,50')
    expect(uit).toEqual({
      ok: true,
      waarde: { naam: 'Soave Classico', producent: null, jaargang: 2023, aantal: 18, prijs: 1050, tekst: 'Fris en strak, met amandel.', ontbreekt: ['producent'] },
    })
    if (uit.ok) past('herkend.schema.json', uit.waarde)
  })

  it('zet wat niet in het bericht staat op null en in ontbreekt', async () => {
    const uit = await opzet(avond()).bron.herken('Iets lekkers')
    expect(uit.ok).toBe(true)
    if (!uit.ok) return
    past('herkend.schema.json', uit.waarde)
    expect(uit.waarde.ontbreekt).toEqual(['producent', 'jaargang', 'aantal', 'prijs', 'tekst'])
  })

  it.each([['een leeg bericht', '  '], ['een te lang bericht', 'x'.repeat(MAX_BERICHT + 1)]])('weigert %s zoals de handler', async (_, bericht) => {
    const uit = await opzet(avond()).bron.herken(bericht)
    expect(uit).toEqual({ ok: false, fout: { fout: 'ongeldig_bericht', bericht: 'De invoer klopt niet.' } })
    if (!uit.ok) past('fout.schema.json', uit.fout)
  })

  it('kent het voorbeeldbericht en de aanvraag uit het contract', () => {
    past('herken-aanvraag.schema.json', { bericht: 'Wijn J Soave' })
    expect(fouten('herken-aanvraag.schema.json', { bericht: '' })).not.toEqual([])
    expect(fouten('herkend.schema.json', { ...HERKEND, prijs: 10.5 })).not.toEqual([])
  })
})

describe('herkennen via de API-bron', () => {
  const antwoord = (status: number, inhoud: unknown) => new Response(inhoud === undefined ? '' : JSON.stringify(inhoud), { status })

  it('stuurt het bericht met het token naar POST /api/beheer/herken', async () => {
    past('herkend.schema.json', HERKEND)
    const doeFetch = vi.fn(async () => antwoord(200, HERKEND))
    const bron = maakApiBron({ api: '/api/', token: async () => 'token-1', doeFetch })
    expect(await bron.herken('Wijn J Soave')).toEqual({ ok: true, waarde: HERKEND })
    const [pad, opties] = doeFetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(pad).toBe('/api/beheer/herken')
    expect(opties.method).toBe('POST')
    expect(opties.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer token-1' })
    const verstuurd: unknown = JSON.parse(String(opties.body))
    expect(verstuurd).toEqual({ bericht: 'Wijn J Soave' })
    past('herken-aanvraag.schema.json', verstuurd)
  })

  it('stuurt zonder token geen Authorization mee', async () => {
    const doeFetch = vi.fn(async () => antwoord(200, HERKEND))
    await maakApiBron({ api: '/api', doeFetch }).herken('Wijn J Soave')
    const [, opties] = doeFetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(opties.headers).toEqual({ 'Content-Type': 'application/json' })
  })

  it.each([
    [400, { fout: 'ongeldig_bericht', bericht: 'De invoer klopt niet.' }],
    [403, { fout: 'geen_toegang', bericht: 'Dit kan alleen Marc.' }],
    [429, { fout: 'te_veel', bericht: 'Het model is vandaag genoeg gevraagd. Vul zelf in.' }],
    [503, { fout: 'model_niet_beschikbaar', bericht: 'Het model geeft nu geen antwoord. Vul zelf in.' }],
  ])('geeft de fout %i van de handler door', async (status, fout) => {
    past('fout.schema.json', fout)
    const bron = maakApiBron({ api: '/api', doeFetch: async () => antwoord(status, fout) })
    expect(await bron.herken('Wijn J Soave')).toEqual({ ok: false, fout })
  })

  it('maakt van de 401 van API Gateway zelf een fout uit het contract', async () => {
    const bron = maakApiBron({ api: '/api', doeFetch: async () => antwoord(401, { message: 'Unauthorized' }) })
    const uit = await bron.herken('Wijn J Soave')
    expect(uit).toEqual({ ok: false, fout: { fout: 'niet_ingelogd', bericht: 'Log opnieuw in.' } })
    if (!uit.ok) past('fout.schema.json', uit.fout)
  })

  it.each([
    ['geen netwerk', async () => { throw new TypeError('Failed to fetch') }],
    ['een 502 zonder JSON', async () => new Response('<html>Bad Gateway</html>', { status: 502 })],
    ['een 200 zonder JSON', async () => new Response('', { status: 200 })],
  ])('geeft bij %s een algemene fout zonder details', async (_, doeFetch) => {
    const uit = await maakApiBron({ api: '/api', doeFetch: doeFetch as typeof fetch }).herken('Wijn J Soave')
    expect(uit).toEqual({ ok: false, fout: { fout: 'fout', bericht: 'Er ging iets mis. Probeer het opnieuw.' } })
  })

  it('geeft voor bieden en de levering van een gewonnen fles een fout uit het contract tot de veiling er is', async () => {
    const doeFetch = vi.fn()
    const bron = maakApiBron({ api: '/api', doeFetch })
    const uit = await bron.bied('bieding-1', 25000)
    expect(uit.ok).toBe(false)
    if (!uit.ok) past('fout.schema.json', uit.fout)
    const levering = await bron.kiesLevering('b-1', 'halen')
    expect(levering.ok).toBe(false)
    expect(doeFetch).not.toHaveBeenCalled()
  })
})

describe('het aanbod via de API-bron', () => {
  const antwoord = (status: number, inhoud: unknown) => new Response(JSON.stringify(inhoud), { status })

  it('vraagt GET /api/aanbod met het token en geeft de vorm uit het contract', async () => {
    const aanbod = naarAanbod(avond())
    past('aanbod.schema.json', aanbod)
    const doeFetch = vi.fn(async () => antwoord(200, aanbod))
    const bron = maakApiBron({ api: '/api', token: async () => 'token-1', doeFetch })
    expect(await bron.aanbod()).toEqual(aanbod)
    const [pad, opties] = doeFetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(pad).toBe('/api/aanbod')
    expect(opties.method).toBe('GET')
    expect(opties.body).toBeUndefined()
    expect(opties.headers).toEqual({ Authorization: 'Bearer token-1' })
  })

  it('ververst bij een 401 één keer het token en probeert opnieuw', async () => {
    const aanbod = naarAanbod(avond())
    let token = 'oud'
    const sessie = { token: async () => token, ververs: vi.fn(async () => { token = 'nieuw'; return true }), uitloggen: vi.fn(async () => undefined) }
    const doeFetch = vi.fn(async (_: unknown, opties?: RequestInit) =>
      (opties?.headers as Record<string, string> | undefined)?.Authorization === 'Bearer nieuw' ? antwoord(200, aanbod) : antwoord(401, { message: 'Unauthorized' }),
    )
    expect(await maakApiBron({ api: '/api', sessie, doeFetch: doeFetch as typeof fetch }).aanbod()).toEqual(aanbod)
    expect(sessie.ververs).toHaveBeenCalledTimes(1)
    expect(sessie.uitloggen).not.toHaveBeenCalled()
    expect(doeFetch).toHaveBeenCalledTimes(2)
  })

  it('weigert zonder token, met een fout zonder details', async () => {
    const bron = maakApiBron({ api: '/api', doeFetch: async () => antwoord(401, { message: 'Unauthorized' }) })
    await expect(bron.aanbod()).rejects.toThrow('Log opnieuw in.')
  })
})

// ---- Het etiket ----

const JPEG = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: 'image/jpeg' })
const UPLOAD_ID = '0b5c8c1e-6a43-4b8e-9d1a-2f0a8f6c1e2d'
/** Antwoorden zoals de handlers ze geven; verzonnen. */
const UPLOAD = {
  uploadId: UPLOAD_ID,
  url: 'https://wijnclub-test-uploads-123456789012-eu-west-1.s3.eu-west-1.amazonaws.com/',
  velden: { key: `uploads/${UPLOAD_ID}`, 'Content-Type': 'image/jpeg', policy: 'cG9saWN5', 'x-amz-signature': 'abc' },
}
const ETIKET = { naam: 'Soave Classico', producent: 'Cantina Voorbeeld', jaargang: 2023, druif: 'Garganega', streek: 'Soave', kleur: 'wit', land: 'Italië', ontbreekt: [] }

describe('het etiket via de voorbeeldbron', () => {
  it('wacht even en geeft het voorbeeldetiket in de vorm van het contract', async () => {
    const { bron } = opzet(avond())
    const belofte = bron.leesEtiket(JPEG)
    await vi.advanceTimersByTimeAsync(VOORBEELD_LEESTIJD)
    const uit = await belofte
    expect(uit.ok).toBe(true)
    if (!uit.ok) return
    past('etiket.schema.json', uit.waarde)
    expect(uit.waarde).toMatchObject({ naam: 'Soave Classico', jaargang: 2023, ontbreekt: [] })
  })

  it.each([
    ['een SVG', new Blob(['<svg/>'], { type: 'image/svg+xml' })],
    ['een leeg bestand', new Blob([], { type: 'image/jpeg' })],
    ['een te groot bestand', new Blob([new Uint8Array(MAX_FOTO + 1)], { type: 'image/jpeg' })],
  ])('weigert %s zoals de handler', async (_, foto) => {
    const uit = await opzet(avond()).bron.leesEtiket(foto)
    expect(uit).toEqual({ ok: false, fout: { fout: 'ongeldig_bestand', bericht: expect.stringContaining('Vul zelf in') } })
    if (!uit.ok) past('fout.schema.json', uit.fout)
  })

  it('kent de aanvragen en antwoorden uit het contract', () => {
    past('upload-aanvraag.schema.json', { soort: 'foto', type: 'image/jpeg' })
    past('upload.schema.json', UPLOAD)
    past('etiket-aanvraag.schema.json', { uploadId: UPLOAD_ID })
    past('etiket.schema.json', ETIKET)
    expect(fouten('upload-aanvraag.schema.json', { soort: 'foto', type: 'image/svg+xml' })).not.toEqual([])
    expect(fouten('etiket-aanvraag.schema.json', { uploadId: '../web/index.html' })).not.toEqual([])
    expect(fouten('etiket.schema.json', { ...ETIKET, kleur: 'oranje' })).not.toEqual([])
    expect(fouten('etiket.schema.json', { ...ETIKET, prijs: 1050 })).not.toEqual([])
    expect(fouten('upload.schema.json', { ...UPLOAD, url: 'https://voorbeeld.nl/' })).not.toEqual([])
  })
})

describe('het etiket via de API-bron', () => {
  const json = (status: number, inhoud: unknown) => new Response(JSON.stringify(inhoud), { status })

  /** Een fetch die de drie stappen naspeelt en onthoudt wat hij kreeg. */
  function nagebootst({ upload = json(200, UPLOAD), s3 = new Response(null, { status: 204 }) as Response | 'geen netwerk', etiket = json(200, ETIKET) } = {}) {
    return vi.fn(async (pad: string, _opties?: RequestInit) => {
      if (pad === '/api/beheer/uploads') return upload
      if (pad === UPLOAD.url && s3 === 'geen netwerk') throw new TypeError('Failed to fetch')
      if (pad === UPLOAD.url) return s3
      if (pad === '/api/beheer/etiket') return etiket
      throw new Error(`onverwacht: ${pad}`)
    })
  }

  it('vraagt een link, stuurt de foto naar S3 zonder token en leest dan het etiket', async () => {
    const doeFetch = nagebootst()
    const bron = maakApiBron({ api: '/api', token: async () => 'token-1', doeFetch: doeFetch as unknown as typeof fetch })
    expect(await bron.leesEtiket(JPEG)).toEqual({ ok: true, waarde: ETIKET })

    const [[pad1, opties1], [pad2, opties2], [pad3, opties3]] = doeFetch.mock.calls as unknown as [string, RequestInit][]
    expect(pad1).toBe('/api/beheer/uploads')
    const aanvraag1: unknown = JSON.parse(String(opties1.body))
    expect(aanvraag1).toEqual({ soort: 'foto', type: 'image/jpeg' })
    past('upload-aanvraag.schema.json', aanvraag1)

    expect(pad2).toBe(UPLOAD.url)
    expect(opties2.method).toBe('POST')
    expect(opties2.headers).toBeUndefined()
    const formulier = opties2.body as FormData
    expect([...formulier.keys()]).toEqual([...Object.keys(UPLOAD.velden), 'file'])
    expect(formulier.get('key')).toBe(`uploads/${UPLOAD_ID}`)
    expect((formulier.get('file') as Blob).size).toBe(JPEG.size)

    expect(pad3).toBe('/api/beheer/etiket')
    expect(opties3.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer token-1' })
    const aanvraag3: unknown = JSON.parse(String(opties3.body))
    expect(aanvraag3).toEqual({ uploadId: UPLOAD_ID })
    past('etiket-aanvraag.schema.json', aanvraag3)
  })

  it('stuurt een foto nooit naar een ander adres dan S3', async () => {
    const doeFetch = nagebootst({ upload: json(200, { ...UPLOAD, url: 'https://voorbeeld.nl/' }) })
    const uit = await maakApiBron({ api: '/api', doeFetch: doeFetch as unknown as typeof fetch }).leesEtiket(JPEG)
    expect(uit.ok).toBe(false)
    expect(doeFetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['een te groot bestand bij S3', { s3: new Response('<Error><Code>EntityTooLarge</Code></Error>', { status: 400 }) }],
    ['geen netwerk naar S3', { s3: 'geen netwerk' as const }],
  ])('geeft bij %s een fout uit het contract en leest niet', async (_, anders) => {
    const doeFetch = nagebootst(anders)
    const uit = await maakApiBron({ api: '/api', doeFetch: doeFetch as unknown as typeof fetch }).leesEtiket(JPEG)
    expect(uit).toEqual({ ok: false, fout: { fout: 'fout', bericht: 'De foto kwam niet aan. Vul zelf in.' } })
    if (!uit.ok) past('fout.schema.json', uit.fout)
    expect(doeFetch.mock.calls.map(([pad]) => pad)).not.toContain('/api/beheer/etiket')
  })

  it.each([
    [403, { fout: 'geen_toegang', bericht: 'Dit kan alleen Marc.' }],
    [400, { fout: 'ongeldig_bestand', bericht: 'Kies een JPEG, PNG of WebP.' }],
  ])('geeft de fout %i van de uploadlink door', async (status, fout) => {
    past('fout.schema.json', fout)
    const doeFetch = nagebootst({ upload: json(status, fout) })
    expect(await maakApiBron({ api: '/api', doeFetch: doeFetch as unknown as typeof fetch }).leesEtiket(JPEG)).toEqual({ ok: false, fout })
  })

  it.each([
    [400, { fout: 'ongeldig_bestand', bericht: 'Deze foto kan de app niet lezen. Vul zelf in.' }],
    [429, { fout: 'te_veel', bericht: 'Het model is vandaag genoeg gevraagd. Vul zelf in.' }],
    [503, { fout: 'model_niet_beschikbaar', bericht: 'Het model geeft nu geen antwoord. Vul zelf in.' }],
  ])('geeft de fout %i van het etiket door', async (status, fout) => {
    past('fout.schema.json', fout)
    const doeFetch = nagebootst({ etiket: json(status, fout) })
    expect(await maakApiBron({ api: '/api', doeFetch: doeFetch as unknown as typeof fetch }).leesEtiket(JPEG)).toEqual({ ok: false, fout })
  })

  it('vraagt geen link voor iets anders dan een foto', async () => {
    const doeFetch = nagebootst()
    const uit = await maakApiBron({ api: '/api', doeFetch: doeFetch as unknown as typeof fetch }).leesEtiket(new Blob(['<svg/>'], { type: 'image/svg+xml' }))
    expect(uit.ok).toBe(false)
    expect(doeFetch).not.toHaveBeenCalled()
  })
})

// ---- Over deze wijn ----

/** Verzonnen: een wijn, een antwoord zoals de handler het geeft, en dezelfde tekst bij een wijn. */
const OVER_WIJN = { naam: 'Domaine Voorbeeld Rouge Tradition', producent: 'Domaine Voorbeeld', jaargang: 2023, streek: 'Rhône', land: 'Frankrijk' }
const OVER = {
  tekst: 'Een blend van grenache en syrah uit de Rhône.\nSmaak: Proevers noemen donker fruit en kruiden.',
  bronnen: [
    { titel: 'Domaine Voorbeeld', url: 'https://domaine-voorbeeld.example/wijnen?x=1' },
    { titel: 'Proefnotitie', url: 'https://wijnblad.example/proef' },
  ],
}
const OVER_DEF = 'gedeeld.schema.json#/$defs/over'

describe('over deze wijn via de voorbeeldbron', () => {
  it('wacht even en geeft de voorbeeldtekst met bronnen in de vorm van het contract', async () => {
    const { bron } = opzet(avond())
    const belofte = bron.zoekOver(OVER_WIJN)
    await vi.advanceTimersByTimeAsync(VOORBEELD_LEESTIJD)
    const uit = await belofte
    expect(uit.ok).toBe(true)
    if (!uit.ok) return
    past('over.schema.json', uit.waarde)
    // Elke alinea is als voorbeeld gemarkeerd, en de bronnen zijn voorbeeldadressen.
    expect(uit.waarde.tekst?.split('\n').every((alinea) => alinea.includes('Voorbeeld:'))).toBe(true)
    expect(uit.waarde.bronnen.every((b) => /^https:\/\/example\.(com|org)\//.test(b.url))).toBe(true)
    // De uitkomst is een kopie: wat Marc aanpast, verandert het voorbeeld niet.
    expect(uit.waarde.bronnen[0]).not.toBe(voorbeeldOver.bronnen[0])
  })

  it('weigert een wijn zonder naam zoals de handler', async () => {
    const uit = await opzet(avond()).bron.zoekOver({ naam: '  ' })
    expect(uit).toEqual({ ok: false, fout: { fout: 'ongeldige_wijn', bericht: 'De invoer klopt niet.' } })
    if (!uit.ok) past('fout.schema.json', uit.fout)
  })

  it('kent de aanvraag en de antwoorden uit het contract', () => {
    past('over-aanvraag.schema.json', OVER_WIJN)
    past('over-aanvraag.schema.json', { naam: 'Rouge' })
    past('over.schema.json', OVER)
    past('over.schema.json', { tekst: null, bronnen: [] })
    past(OVER_DEF, OVER)
    past('fout.schema.json', { fout: 'zoeken_niet_beschikbaar', bericht: 'Opzoeken lukt nu niet. Schrijf zelf.' })
    expect(fouten('over-aanvraag.schema.json', { producent: 'Domaine Voorbeeld' })).not.toEqual([])
    expect(fouten('over-aanvraag.schema.json', { ...OVER_WIJN, prijs: 1250 })).not.toEqual([])
    expect(fouten('over-aanvraag.schema.json', { ...OVER_WIJN, tekst: 'Marcs tekst' })).not.toEqual([])
    expect(fouten('over.schema.json', { tekst: null, bronnen: OVER.bronnen })).not.toEqual([])
    expect(fouten('over.schema.json', { tekst: 'Zonder bronnen.', bronnen: [] })).not.toEqual([])
    expect(fouten('over.schema.json', { ...OVER, score: 94 })).not.toEqual([])
  })

  it.each([
    'http://voorbeeld.example/', 'javascript:alert(1)', 'https://gebruiker:geheim@voorbeeld.example/', 'https://voorbeeld.example:8443/',
    'https://voorbeeld.example/a b', 'https://localhost/', 'https://Voorbeeld.example/', 'https://voorbeeld.example/"onclick="x', '//voorbeeld.example/',
  ])('weigert het bronadres %s, in het contract en in de app', (url) => {
    const over = { tekst: 'Tekst.', bronnen: [{ titel: 'Bron', url }] }
    expect(fouten(OVER_DEF, over)).not.toEqual([])
    expect(geldigOver(over)).toBeUndefined()
  })

  it('houdt alleen een tekst met bronnen over, opgeschoond en binnen de grenzen van het contract', () => {
    expect(geldigOver(OVER)).toEqual(OVER)
    expect(geldigOver({ tekst: '  Een  blend. \n\n Smaak:  fruit. ', bronnen: OVER.bronnen })?.tekst).toBe('Een blend.\nSmaak: fruit.')
    // Een onveilige of dubbele bron valt weg; blijft er geen over, dan is er niets te tonen.
    const gemengd = geldigOver({ tekst: 'Tekst.', bronnen: [{ titel: 'Slecht', url: 'http://voorbeeld.example/' }, OVER.bronnen[0], OVER.bronnen[0], { titel: ' ', url: 'https://leeg.example/' }, 'geen object'] })
    expect(gemengd?.bronnen).toEqual([OVER.bronnen[0]])
    const veel = geldigOver({ tekst: 'Tekst.', bronnen: Array.from({ length: 8 }, (_, i) => ({ titel: 't'.repeat(200), url: `https://voorbeeld.example/${i}` })) })
    expect(veel?.bronnen).toHaveLength(5)
    past(OVER_DEF, veel)
    for (const niets of [undefined, null, {}, { tekst: 'Alleen tekst.' }, { tekst: '', bronnen: OVER.bronnen }, { tekst: 'x'.repeat(1501), bronnen: OVER.bronnen }, { tekst: 'Tekst.', bronnen: [] }, { tekst: 3, bronnen: OVER.bronnen }]) {
      expect(geldigOver(niets as never)).toBeUndefined()
    }
  })

  it('zet de velden van een fles om naar de aanvraag, zonder lege velden', () => {
    const aanvraag = overAanvraag({ naam: ` ${'n'.repeat(200)} `, producent: '  ', jaargang: 1800, streek: 'Rhône', druif: '', kleur: 'rood', land: 'Frankrijk' })
    expect(aanvraag).toEqual({ naam: 'n'.repeat(120), streek: 'Rhône', kleur: 'rood', land: 'Frankrijk' })
    past('over-aanvraag.schema.json', aanvraag)
    past('over-aanvraag.schema.json', overAanvraag(OVER_WIJN))
  })

  it('gaat van de kaart mee naar de wijn op de avond, naar Marc en naar het lid', () => {
    const begin = server.nieuweKaart(server.beginAvond(beginServer(), BEGIN).staat, { kaartId: 'kaart-over', naam: 'Domaine Voorbeeld Rouge', tekst: 'Voorbeeld.', over: OVER, aangemaakt: BEGIN })
    const kaart = server.zoekKaart(begin, 'kaart-over')!
    past('wijn-aanvraag.schema.json', wijnAanvraag('lijst-1', kaart, 1250, 6))
    expect(wijnAanvraag('lijst-1', kaart, 1250, 6).over).toEqual(OVER)
    // Zonder geldige bronnen gaat de tekst niet mee.
    expect(wijnAanvraag('lijst-1', { ...kaart, over: { tekst: 'Tekst.', bronnen: [] } }, 1250, 6)).not.toHaveProperty('over')

    const klaar = server.zetKlaar(begin, { lijstId: begin.lijst.lijstId, kaartId: 'kaart-over', wijnId: 'wijn-over', prijs: 1250, aantal: 6 })
    const wijn = klaar.lijst.wijnen.find((w) => w.wijnId === 'wijn-over')!
    expect(wijn.over).toEqual(OVER)
    const beheer = naarBeheerWijn(wijn, klaar.lijst.lijstId)
    expect(beheer.over).toEqual(OVER)
    past('beheer-wijn.schema.json', beheer)

    const aanbod = naarAanbod(server.zetOpTafel(klaar, 'wijn-over', op(1)))
    past('aanbod.schema.json', aanbod)
    expect(aanbod.wijnen.find((w) => w.wijnId === 'wijn-over')?.over).toEqual(OVER)
    // Een wijn zonder zo'n tekst heeft het veld niet.
    expect(aanbod.wijnen.filter((w) => 'over' in w)).toHaveLength(1)
  })
})

describe('over deze wijn via de API-bron', () => {
  const json = (status: number, inhoud: unknown) => new Response(JSON.stringify(inhoud), { status })
  const nagebootst = (antwoord: Response) => vi.fn(async (_pad: string, _opties?: RequestInit) => antwoord)

  it('stuurt de velden van de fles met het token en geeft de tekst met bronnen', async () => {
    const doeFetch = nagebootst(json(200, OVER))
    const bron = maakApiBron({ api: '/api', token: async () => 'token-1', doeFetch: doeFetch as unknown as typeof fetch })
    expect(await bron.zoekOver({ ...OVER_WIJN, druif: ' ' })).toEqual({ ok: true, waarde: OVER })

    const [[pad, opties]] = doeFetch.mock.calls as unknown as [string, RequestInit][]
    expect(pad).toBe('/api/beheer/over')
    expect(opties.method).toBe('POST')
    expect(opties.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer token-1' })
    const aanvraag: unknown = JSON.parse(String(opties.body))
    expect(aanvraag).toEqual(OVER_WIJN)
    past('over-aanvraag.schema.json', aanvraag)
  })

  it.each([
    ['niets gevonden', { tekst: null, bronnen: [] }],
    ['een tekst zonder bronnen', { tekst: 'Tekst.', bronnen: [] }],
    ['alleen een onveilige bron', { tekst: 'Tekst.', bronnen: [{ titel: 'Slecht', url: 'javascript:alert(1)' }] }],
    ['een vreemd antwoord', { voorstellen: [] }],
  ])('toont niets bij %s', async (_, antwoord) => {
    const bron = maakApiBron({ api: '/api', doeFetch: nagebootst(json(200, antwoord)) as unknown as typeof fetch })
    expect(await bron.zoekOver(OVER_WIJN)).toEqual({ ok: true, waarde: { tekst: null, bronnen: [] } })
  })

  it.each([
    [400, { fout: 'ongeldige_wijn', bericht: 'De invoer klopt niet.' }],
    [429, { fout: 'te_veel', bericht: 'Het model is vandaag genoeg gevraagd. Vul zelf in.' }],
    [503, { fout: 'zoeken_niet_beschikbaar', bericht: 'Opzoeken lukt nu niet. Schrijf zelf.' }],
    [503, { fout: 'model_niet_beschikbaar', bericht: 'Het model geeft nu geen antwoord. Vul zelf in.' }],
  ])('geeft de fout %i door', async (status, fout) => {
    past('fout.schema.json', fout)
    const bron = maakApiBron({ api: '/api', doeFetch: nagebootst(json(status, fout)) as unknown as typeof fetch })
    expect(await bron.zoekOver(OVER_WIJN)).toEqual({ ok: false, fout })
  })
})

// ---- Leden en het profiel ----

const ADRES = { straat: 'Voorbeeldstraat 1', postcode: '1234 AB', plaats: 'Roermond' }

describe('leden via de voorbeeldbron', () => {
  it('geeft de lijst zonder adressen, in de vorm van het contract', async () => {
    const uit = await opzet(beginServer()).bron.leden()
    expect(uit.ok).toBe(true)
    if (!uit.ok) return
    past('leden.schema.json', { leden: uit.waarde })
    expect(JSON.stringify(uit.waarde)).not.toContain('Voorbeeldstraat')
    expect(uit.waarde.find((l) => l.lidId === 'lid-4')?.ingelogd).toBe(false)
  })

  it('nodigt uit, opnieuw, zet het adres en verwijdert, alles in de vorm van het contract', async () => {
    const { bron, winkel } = opzet(beginServer())
    const aanvraag = { naam: 'Lid 6', email: 'Lid-6@Voorbeeld.nl', volwassen: true as const, adres: { ...ADRES, postcode: '1234ab' } }
    past('lid-uitnodiging.schema.json', aanvraag)
    const uit = await bron.nodigUit(aanvraag)
    expect(uit.ok).toBe(true)
    if (!uit.ok) return
    past('leden.schema.json#/$defs/uitgenodigd', uit.waarde)
    expect(server.zoekLid(winkel.staat, uit.waarde.lidId)).toMatchObject({ email: 'lid-6@voorbeeld.nl', adres: ADRES, volwassenVolgensMarc: true })

    const opnieuw = await bron.nodigOpnieuwUit(uit.waarde.lidId)
    if (opnieuw.ok) past('leden.schema.json#/$defs/uitgenodigd', opnieuw.waarde)

    past('adres-aanvraag.schema.json', { adres: null })
    const gewist = await bron.zetAdres(uit.waarde.lidId, null)
    expect(gewist).toMatchObject({ ok: true, waarde: { heeftAdres: false } })
    if (gewist.ok) past('leden.schema.json#/$defs/lid', gewist.waarde)

    const weg = await bron.verwijderLid(uit.waarde.lidId)
    expect(weg).toEqual({ ok: true, waarde: { lidId: uit.waarde.lidId } })
    if (weg.ok) past('lid-verwijderd.schema.json', weg.waarde)
    expect(server.zoekLid(winkel.staat, uit.waarde.lidId)).toBeUndefined()
  })

  it.each([
    ['al_lid', { naam: 'Lid 2', email: 'lid-2@voorbeeld.nl', volwassen: true as const }],
    ['ongeldig_lid', { naam: 'Lid 6', email: 'lid-6', volwassen: true as const }],
    ['ongeldig_lid', { naam: 'Lid 6', email: 'lid-6@voorbeeld.nl', volwassen: false as unknown as true }],
  ])('geeft %s als fout uit het contract', async (code, aanvraag) => {
    const uit = await opzet(beginServer()).bron.nodigUit(aanvraag)
    expect(uit.ok).toBe(false)
    if (uit.ok) return
    expect(uit.fout.fout).toBe(code)
    past('fout.schema.json', uit.fout)
  })

  it('geeft ongeldig_adres en lid_is_beheer als fout uit het contract', async () => {
    const begin = beginServer()
    const { bron } = opzet({ ...begin, leden: [...begin.leden, { lidId: 'beheer-1', naam: 'Beheer 1', email: 'beheer-1@voorbeeld.nl', uitgenodigdOp: BEGIN, volwassenVolgensMarc: true, beheer: true }] })
    const adres = await bron.zetAdres('lid-2', { ...ADRES, postcode: '12' })
    expect(adres.ok ? null : adres.fout.fout).toBe('ongeldig_adres')
    const weg = await bron.verwijderLid('beheer-1')
    expect(weg.ok ? null : weg.fout.fout).toBe('lid_is_beheer')
    if (!weg.ok) past('fout.schema.json', weg.fout)
  })
})

describe('het profiel via de voorbeeldbron', () => {
  it('zet eersteLoginOp één keer en geeft het profiel met adres', async () => {
    const { bron, winkel } = opzet(beginServer())
    const eerste = await bron.profiel()
    expect(eerste.ok).toBe(true)
    if (!eerste.ok) return
    past('profiel.schema.json', eerste.waarde)
    expect(eerste.waarde).toMatchObject({ lidId: LID, magBestellen: false })
    const gezet = server.zoekLid(winkel.staat, LID)?.eersteLoginOp
    expect(gezet).toBe(op(2))
    await bron.profiel()
    expect(server.zoekLid(winkel.staat, LID)?.eersteLoginOp).toBe(gezet)
  })

  it('bevestigt 18 jaar met de huidige voorwaarden, en nee verandert niets', async () => {
    const { bron, winkel } = opzet(beginServer())
    const nee = await bron.bevestigVolwassen(false)
    expect(nee).toMatchObject({ ok: true, waarde: { magBestellen: false } })
    const ja = await bron.bevestigVolwassen(true)
    expect(ja).toMatchObject({ ok: true, waarde: { magBestellen: true } })
    if (ja.ok) past('profiel.schema.json', ja.waarde)
    expect(server.magBestellen(server.zoekLid(winkel.staat, LID))).toBe(true)
  })

  it('geeft geen_lid voor een verwijderd lid', async () => {
    const begin = beginServer()
    const { bron } = opzet({ ...begin, leden: begin.leden.filter((l) => l.lidId !== LID) })
    const uit = await bron.profiel()
    expect(uit.ok ? null : uit.fout.fout).toBe('geen_lid')
    if (!uit.ok) past('fout.schema.json', uit.fout)
    expect(await bron.bevestigVolwassen(true)).toMatchObject({ ok: false, fout: { fout: 'geen_lid' } })
  })
})

describe('leden en het profiel via de API-bron', () => {
  const json = (status: number, inhoud: unknown) => new Response(JSON.stringify(inhoud), { status })
  const LID_OVERZICHT = { lidId: 'lid-1', naam: 'Lid 1', email: 'lid-1@voorbeeld.nl', heeftAdres: true, ingelogd: false, uitgenodigdOp: BEGIN }

  function bron(antwoord: Response) {
    const doeFetch = vi.fn(async (_pad: string, _opties?: RequestInit) => antwoord.clone())
    return { doeFetch, bron: maakApiBron({ api: '/api', token: async () => 'token-1', doeFetch: doeFetch as unknown as typeof fetch }) }
  }

  function verzoek(doeFetch: ReturnType<typeof bron>['doeFetch']) {
    const [pad, opties] = doeFetch.mock.calls[0] as unknown as [string, RequestInit]
    return { pad, method: opties.method, inhoud: opties.body === undefined ? undefined : (JSON.parse(String(opties.body)) as unknown) }
  }

  it('vraagt het profiel en bevestigt met de huidige voorwaarden', async () => {
    const profiel = { lidId: 'lid-1', naam: 'Lid 1', email: 'lid-1@voorbeeld.nl', magBestellen: false }
    const a = bron(json(200, profiel))
    expect(await a.bron.profiel()).toEqual({ ok: true, waarde: profiel })
    expect(verzoek(a.doeFetch)).toEqual({ pad: '/api/mijn/profiel', method: 'GET', inhoud: undefined })

    const b = bron(json(200, { ...profiel, magBestellen: true }))
    await b.bron.bevestigVolwassen(true)
    const aanvraag = verzoek(b.doeFetch)
    expect(aanvraag).toMatchObject({ pad: '/api/mijn/profiel', method: 'PUT', inhoud: { volwassen: true } })
    past('profiel-aanvraag.schema.json', aanvraag.inhoud)

    const c = bron(json(403, { fout: 'geen_lid', bericht: 'Je bent geen lid (meer) van de wijnclub.' }))
    expect(await c.bron.profiel()).toMatchObject({ ok: false, fout: { fout: 'geen_lid' } })
  })

  it('stuurt de aanroepen van het beheer naar de juiste paden', async () => {
    const lijst = bron(json(200, { leden: [LID_OVERZICHT] }))
    expect(await lijst.bron.leden()).toEqual({ ok: true, waarde: [LID_OVERZICHT] })
    expect(verzoek(lijst.doeFetch)).toMatchObject({ pad: '/api/beheer/leden', method: 'GET' })

    const uit = bron(json(201, { ...LID_OVERZICHT, uitnodigingVerstuurd: false }))
    const aanvraag = { naam: 'Lid 1', email: 'lid-1@voorbeeld.nl', volwassen: true as const }
    expect(await uit.bron.nodigUit(aanvraag)).toMatchObject({ ok: true, waarde: { uitnodigingVerstuurd: false } })
    expect(verzoek(uit.doeFetch)).toEqual({ pad: '/api/beheer/leden', method: 'POST', inhoud: aanvraag })

    const opnieuw = bron(json(200, { ...LID_OVERZICHT, uitnodigingVerstuurd: true }))
    await opnieuw.bron.nodigOpnieuwUit('lid 1/x')
    expect(verzoek(opnieuw.doeFetch)).toMatchObject({ pad: '/api/beheer/leden/lid%201%2Fx/uitnodiging', method: 'POST' })

    const adres = bron(json(200, LID_OVERZICHT))
    await adres.bron.zetAdres('lid-1', ADRES)
    const adresVerzoek = verzoek(adres.doeFetch)
    expect(adresVerzoek).toEqual({ pad: '/api/beheer/leden/lid-1/adres', method: 'PUT', inhoud: { adres: ADRES } })
    past('adres-aanvraag.schema.json', adresVerzoek.inhoud)

    const weg = bron(json(200, { lidId: 'lid-1' }))
    expect(await weg.bron.verwijderLid('lid-1')).toEqual({ ok: true, waarde: { lidId: 'lid-1' } })
    expect(verzoek(weg.doeFetch)).toMatchObject({ pad: '/api/beheer/leden/lid-1', method: 'DELETE' })
  })

  it('geeft een lijst zonder leden als algemene fout', async () => {
    expect(await bron(json(200, { iets: 'anders' })).bron.leden()).toMatchObject({ ok: false, fout: { fout: 'fout' } })
  })
})

// ---- De avond: bestellen, betalen, de bon en Marcs knoppen ----

/** Een bon zoals handlers/bestellingen.py hem geeft (voor_lid): zonder lidId, met levering. Verzonnen. */
const API_BESTELLING = {
  bestellingId: `b-${'0123456789abcdef'.repeat(2)}`,
  soort: 'lijst',
  lijstId: 'lijst-1',
  regels: [{ wijnId: 'wijn-1', naam: 'Rood', jaargang: 2022, aantal: 2, prijs: 1450 }],
  totaal: 2900,
  status: 'open',
  betaalVoor: '2026-11-22T18:47:00Z',
  levering: 'halen',
  ingevoerdDoor: 'lid',
  aangemaakt: '2026-11-22T18:32:00Z',
} as const
const BETAAL_URL = 'https://www.mollie.com/checkout/test-mode?token=nep'

/** Een avond in beheer zoals GET /api/beheer/lijsten hem geeft. Verzonnen. */
function beheerLijst(lijstId: string, status: BeheerLijst['status']): BeheerLijst {
  return {
    lijstId, titel: 'Voorbeeldavond', status, openVan: '2026-11-22T18:30:00Z', openTot: '2026-11-22T21:30:00Z',
    levering: { halen: { van: '2026-11-24T10:00:00Z', tot: '2026-11-24T12:00:00Z', waar: 'Voorbeeldstraat 1' } },
    wijnen: [{ wijnId: 'wijn-1', lijstId, soort: 'vast', naam: 'Voorbeeldwijn', prijs: 1450, voorraad: 6, letter: 'A', volgorde: 1 }],
    tellers: { flessen: 2, bonnen: 1, betaald: 2900 },
  }
}

interface Aanroep {
  pad: string
  methode: string
  inhoud: unknown
}

/** Een API-bron op een nagebootste fetch: antwoord kiest per aanroep; aanroepen en de spiegel worden onthouden. */
function apiOpzet(antwoord: (a: Aanroep) => [number, unknown]) {
  const aanroepen: Aanroep[] = []
  const doeFetch = vi.fn(async (pad: string, opties?: RequestInit) => {
    const a = { pad, methode: opties?.method ?? 'GET', inhoud: opties?.body === undefined ? undefined : JSON.parse(String(opties.body)) as unknown }
    aanroepen.push(a)
    const [status, inhoud] = antwoord(a)
    return new Response(inhoud === undefined ? '' : JSON.stringify(inhoud), { status })
  })
  const spiegel = { aanbod: vi.fn(), bestellingen: vi.fn(), beheerLijst: vi.fn() } satisfies Spiegel
  const bron = maakApiBron({ api: '/api', token: async () => 'token-1', doeFetch: doeFetch as unknown as typeof fetch, spiegel })
  return { bron, aanroepen, spiegel }
}

/** De standaardantwoorden van de nagebootste API. */
function standaard(a: Aanroep): [number, unknown] {
  if (a.pad.startsWith('/api/aanbod')) return [200, naarAanbod(avond())]
  if (a.pad === '/api/beheer/lijsten' && a.methode === 'GET') return [200, { lijsten: [beheerLijst('lijst-oud', 'gesloten'), beheerLijst('lijst-1', 'open')] }]
  if (a.pad === '/api/mijn/bestellingen') return [200, { bestellingen: [API_BESTELLING] }]
  return [404, { fout: 'niet_gevonden', bericht: 'Niet gevonden.' }]
}

describe('de avond via de API-bron', () => {
  it('vraagt het aanbod met ?sinds= het tijdstip van de laatste rij', async () => {
    const { bron, aanroepen } = apiOpzet(standaard)
    const aanbod = await bron.aanbod('2026-11-22T18:31:00Z')
    past('aanbod.schema.json', aanbod)
    expect(aanroepen[0]).toEqual({ pad: '/api/aanbod?sinds=2026-11-22T18%3A31%3A00Z', methode: 'GET', inhoud: undefined })
  })

  it('weigert een aanbod zonder wijnen, met een fout zonder details', async () => {
    const { bron } = apiOpzet(() => [200, { avond: null }])
    await expect(bron.aanbod()).rejects.toThrow('Er ging iets mis. Probeer het opnieuw.')
  })

  it('bestelt met POST /api/bestellingen, geeft de betaalUrl en zet de bon in de staat', async () => {
    const { bron, aanroepen, spiegel } = apiOpzet((a) => (a.pad === '/api/bestellingen' ? [201, { ...API_BESTELLING, betaalUrl: BETAAL_URL }] : standaard(a)))
    const aanvraag = { regels: [{ wijnId: 'wijn-1', aantal: 2 }], levering: 'halen' as const, sleutel: nieuweSleutel(), bestelduur: 42 }
    const uit = await bron.bestel(aanvraag)
    expect(aanroepen[0].pad).toBe('/api/bestellingen')
    expect(aanroepen[0].methode).toBe('POST')
    past('bestelling-aanvraag.schema.json', aanroepen[0].inhoud)
    expect(uit).toEqual({ ok: true, waarde: { ...API_BESTELLING, betaalUrl: BETAAL_URL } })
    if (uit.ok) past('bestelling.schema.json', uit.waarde)
    expect(spiegel.bestellingen).toHaveBeenCalledWith([API_BESTELLING], false)
  })

  it('haalt bij uitverkocht meteen het aanbod opnieuw, zodat Net op de juiste wijn noemt', async () => {
    const fout = { fout: 'uitverkocht', bericht: 'De Rood is net op. Er is niets besteld.', wijnen: ['wijn-1'] }
    past('fout.schema.json', fout)
    const { bron, aanroepen, spiegel } = apiOpzet((a) => (a.pad === '/api/bestellingen' ? [409, fout] : standaard(a)))
    const uit = await bron.bestel({ regels: [{ wijnId: 'wijn-1', aantal: 2 }], levering: 'halen', sleutel: nieuweSleutel() })
    expect(uit).toEqual({ ok: false, fout })
    expect(aanroepen.map((a) => a.pad)).toEqual(['/api/bestellingen', '/api/aanbod'])
    expect(spiegel.aanbod).toHaveBeenCalledTimes(1)
    expect(spiegel.bestellingen).not.toHaveBeenCalled()
  })

  it('geeft elke foutcode uit het contract ongewijzigd door aan het scherm', async () => {
    const schema = SCHEMAS['../../contract/fout.schema.json'] as { properties: { fout: { enum: string[] } } }
    for (const code of schema.properties.fout.enum) {
      const fout = { fout: code, bericht: 'Bericht van de handler.', ...extraVoor(code) }
      past('fout.schema.json', fout)
      const { bron } = apiOpzet((a) => (a.pad === '/api/bestellingen' ? [code === 'niet_ingelogd' ? 400 : 409, fout] : standaard(a)))
      const uit = await bron.bestel({ regels: [{ wijnId: 'wijn-1', aantal: 1 }], levering: 'halen', sleutel: nieuweSleutel() })
      expect({ code, uit }).toEqual({ code, uit: { ok: false, fout } })
    }
  })

  it('start een nieuwe betaling met POST /api/mijn/betalingen', async () => {
    const { bron, aanroepen } = apiOpzet((a) => (a.pad === '/api/mijn/betalingen' ? [201, { betaalUrl: BETAAL_URL }] : standaard(a)))
    const uit = await bron.startBetaling(API_BESTELLING.bestellingId)
    expect(aanroepen[0]).toMatchObject({ pad: '/api/mijn/betalingen', methode: 'POST' })
    past('betaling-aanvraag.schema.json', aanroepen[0].inhoud)
    expect(uit).toEqual({ ok: true, waarde: { betaalUrl: BETAAL_URL } })
    if (uit.ok) past('betaling.schema.json', uit.waarde)
  })

  it('vraagt de status van een bon en meldt de terugkomst van de betaalpagina', async () => {
    const id = API_BESTELLING.bestellingId
    const { bron, aanroepen, spiegel } = apiOpzet((a) => (a.pad.startsWith('/api/bestellingen/') ? [200, { ...API_BESTELLING, status: 'betaald', betaaldOp: '2026-11-22T18:34:00Z' }] : standaard(a)))
    const terug = await bron.terugVanBetalen(id)
    const status = await bron.bestelling(id)
    expect(aanroepen.map((a) => `${a.methode} ${a.pad}`)).toEqual([`POST /api/bestellingen/${id}/terug`, `GET /api/bestellingen/${id}`])
    expect(aanroepen[0].inhoud).toBeUndefined()
    for (const uit of [terug, status]) {
      expect(uit.ok).toBe(true)
      if (uit.ok) past('bestelling.schema.json', uit.waarde)
    }
    expect(spiegel.bestellingen).toHaveBeenCalledTimes(2)
    expect(spiegel.bestellingen.mock.calls[0][1]).toBe(false)
  })

  it('codeert het id van een bon in het pad', async () => {
    const { bron, aanroepen } = apiOpzet(standaard)
    await bron.bestelling('b-1/../beheer')
    expect(aanroepen[0].pad).toBe('/api/bestellingen/b-1%2F..%2Fbeheer')
  })

  it('geeft niet_gevonden voor een bon van een ander lid door', async () => {
    const { bron, spiegel } = apiOpzet(standaard)
    expect(await bron.bestelling('b-onbekend')).toEqual({ ok: false, fout: { fout: 'niet_gevonden', bericht: 'Niet gevonden.' } })
    expect(spiegel.bestellingen).not.toHaveBeenCalled()
  })

  it('vraagt je bestellingen met GET /api/mijn/bestellingen en vervangt ze in de staat', async () => {
    past('mijn-bestellingen.schema.json', { bestellingen: [API_BESTELLING] })
    const { bron, aanroepen, spiegel } = apiOpzet(standaard)
    expect(await bron.mijnBestellingen()).toEqual([API_BESTELLING])
    expect(aanroepen[0]).toEqual({ pad: '/api/mijn/bestellingen', methode: 'GET', inhoud: undefined })
    expect(spiegel.bestellingen).toHaveBeenCalledWith([API_BESTELLING], true)
  })

  it('weigert je bestellingen bij een fout of een andere vorm', async () => {
    await expect(apiOpzet(() => [503, { fout: 'fout', bericht: 'Er ging iets mis.' }]).bron.mijnBestellingen()).rejects.toThrow()
    await expect(apiOpzet(() => [200, { iets: [] }]).bron.mijnBestellingen()).rejects.toThrow()
  })

  it('kiest in beheer de avond die open is, anders aangekondigd, anders de laatst gesloten', async () => {
    past('beheer-lijsten.schema.json', { lijsten: [beheerLijst('lijst-oud', 'gesloten'), beheerLijst('lijst-1', 'open')] })
    const { bron, spiegel } = apiOpzet(standaard)
    const uit = await bron.beheerAvond()
    expect(uit.ok && uit.waarde?.lijstId).toBe('lijst-1')
    expect(spiegel.beheerLijst).toHaveBeenCalledWith(expect.objectContaining({ lijstId: 'lijst-1' }))
    expect(huidigeAvond([beheerLijst('a', 'gesloten'), beheerLijst('b', 'aangekondigd'), beheerLijst('c', 'concept')])?.lijstId).toBe('b')
    expect(huidigeAvond([beheerLijst('c', 'concept')])).toBeNull()
  })

  it.each([
    ['beginAvond', 'open'],
    ['sluitAvond', 'gesloten'],
  ] as const)('%s zet de status met PUT /api/beheer/lijsten/{lijstId} en haalt daarna de avond en het aanbod opnieuw', async (methode, status) => {
    const { bron, aanroepen, spiegel } = apiOpzet((a) => (a.methode === 'PUT' ? [200, beheerLijst('lijst-1', status)] : standaard(a)))
    const uit = await bron[methode]('lijst-1')
    expect(uit.ok).toBe(true)
    if (uit.ok) past('beheer-lijst.schema.json', uit.waarde)
    expect(aanroepen[0]).toEqual({ pad: '/api/beheer/lijsten/lijst-1', methode: 'PUT', inhoud: { status } })
    past('lijst-aanvraag.schema.json', aanroepen[0].inhoud)
    expect(aanroepen.slice(1).map((a) => a.pad).sort()).toEqual(['/api/aanbod', '/api/beheer/lijsten'])
    expect(spiegel.aanbod).toHaveBeenCalledTimes(1)
  })

  it('haalt na een fout van Marcs knop niets opnieuw', async () => {
    const fout = { fout: 'ongeldige_overgang', bericht: 'Dat kan nu niet.' }
    const { bron, aanroepen } = apiOpzet((a) => (a.methode === 'PUT' ? [409, fout] : standaard(a)))
    expect(await bron.beginAvond('lijst-1')).toEqual({ ok: false, fout })
    expect(aanroepen).toHaveLength(1)
  })

  it('zet een wijn op tafel met POST /api/beheer/wijnen/{wijnId}/op-tafel', async () => {
    const wijn = { wijnId: 'wijn-2', lijstId: 'lijst-1', soort: 'vast', naam: 'Voorbeeldwijn', opTafelSinds: '2026-11-22T18:40:00Z' }
    past('beheer-wijn.schema.json', wijn)
    const { bron, aanroepen } = apiOpzet((a) => (a.pad.endsWith('/op-tafel') ? [200, wijn] : standaard(a)))
    expect(await bron.zetOpTafel('wijn-2')).toEqual({ ok: true, waarde: wijn })
    expect(aanroepen[0]).toEqual({ pad: '/api/beheer/wijnen/wijn-2/op-tafel', methode: 'POST', inhoud: undefined })
  })

  it('zegt iets tegen de tafel met POST /api/beheer/lijsten/{lijstId}/feed', async () => {
    const rij = { tijdstipId: '2026-11-22T18:41:00Z#f3', tijdstip: '2026-11-22T18:41:00Z', soort: 'bericht', tekst: 'De witte staat koud.' }
    const { bron, aanroepen } = apiOpzet((a) => (a.pad.endsWith('/feed') ? [201, rij] : standaard(a)))
    const uit = await bron.zegTegenTafel('lijst-1', '  De witte staat koud. ')
    expect(uit).toEqual({ ok: true, waarde: rij })
    expect(aanroepen[0]).toMatchObject({ pad: '/api/beheer/lijsten/lijst-1/feed', methode: 'POST', inhoud: { tekst: 'De witte staat koud.' } })
    past('feed-aanvraag.schema.json', aanroepen[0].inhoud)
    past('aanbod.schema.json#/$defs/feedItem', rij)
  })

  it('zet een kaart klaar met POST /api/beheer/wijnen en wijzigt prijs en aantal met PUT', async () => {
    const kaart = beginServer().voorraad[0]
    const wijn = { wijnId: 'wijn-9', lijstId: 'lijst-1', soort: 'vast', naam: kaart.naam, prijs: 1450, voorraad: 6 }
    const { bron, aanroepen } = apiOpzet((a) => (a.pad.startsWith('/api/beheer/wijnen') ? [a.methode === 'POST' ? 201 : 200, wijn] : standaard(a)))
    expect((await bron.zetKlaar('lijst-1', kaart, 1450, 6)).ok).toBe(true)
    expect(aanroepen[0]).toMatchObject({ pad: '/api/beheer/wijnen', methode: 'POST' })
    past('wijn-aanvraag.schema.json', aanroepen[0].inhoud)
    expect(aanroepen[0].inhoud).toMatchObject({ lijstId: 'lijst-1', naam: kaart.naam, prijs: 1450, voorraad: 6 })
    aanroepen.length = 0
    expect((await bron.wijzigKlaargezet('wijn-9', 1500, 4)).ok).toBe(true)
    expect(aanroepen[0]).toEqual({ pad: '/api/beheer/wijnen/wijn-9', methode: 'PUT', inhoud: { prijs: 1500, voorraad: 4 } })
    past('wijn-aanvraag.schema.json#/$defs/wijziging', aanroepen[0].inhoud)
  })

  it('maakt van elke kaart in de voorraad een aanvraag die het contract aanneemt', () => {
    for (const kaart of beginServer().voorraad) past('wijn-aanvraag.schema.json', wijnAanvraag('lijst-1', kaart, 1450, 6))
  })

  it('kondigt een concept aan: de avond, de wijnen en dan de status; opnieuw gaat verder waar het stopte', async () => {
    const concept = { ...beginServer().concepten[0], veiling: undefined }
    expect(concept.wijnen.length).toBeGreaterThan(1)
    let wijnFout = true
    const { bron, aanroepen } = apiOpzet((a) => {
      if (a.pad === '/api/beheer/lijsten' && a.methode === 'POST') return [201, beheerLijst('lijst-9', 'concept')]
      if (a.pad === '/api/beheer/wijnen') {
        // De tweede wijn mislukt de eerste keer.
        if (aanroepen.filter((x) => x.pad === '/api/beheer/wijnen').length === 2 && wijnFout) {
          wijnFout = false
          return [503, { fout: 'fout', bericht: 'Er ging iets mis.' }]
        }
        return [201, { wijnId: `w-${aanroepen.length}`, lijstId: 'lijst-9', soort: 'vast', naam: 'x' }]
      }
      if (a.methode === 'PUT') return [200, beheerLijst('lijst-9', 'aangekondigd')]
      return standaard(a)
    })
    expect((await bron.kondigAan(concept)).ok).toBe(false)
    const uit = await bron.kondigAan(concept)
    expect(uit.ok).toBe(true)
    const lijsten = aanroepen.filter((a) => a.pad === '/api/beheer/lijsten' && a.methode === 'POST')
    expect(lijsten).toHaveLength(1)
    past('lijst-aanvraag.schema.json', lijsten[0].inhoud)
    const wijnen = aanroepen.filter((a) => a.pad === '/api/beheer/wijnen')
    expect(wijnen).toHaveLength(concept.wijnen.length + 1)
    for (const w of wijnen) past('wijn-aanvraag.schema.json', w.inhoud)
    const put = aanroepen.find((a) => a.methode === 'PUT')
    expect(put).toEqual({ pad: '/api/beheer/lijsten/lijst-9', methode: 'PUT', inhoud: { status: 'aangekondigd' } })
  })

  it('kondigt een avond aan die vanzelf loopt: vanzelf bij de avond, en elke wijn met zijn tijd en zin', async () => {
    const begin = beginServer().concepten[0]
    const concept = {
      ...begin, veiling: undefined, vanzelf: true,
      wijnen: begin.wijnen.map((w, i) => (i === 0 ? { ...w, zin: 'Proef deze eerst.' } : w)),
    }
    const tijden = geplandeTijden(concept)
    expect(tijden.size).toBe(concept.wijnen.length)
    const { bron, aanroepen } = apiOpzet((a) => {
      if (a.pad === '/api/beheer/lijsten' && a.methode === 'POST') return [201, { ...beheerLijst('lijst-9', 'concept'), vanzelf: true }]
      if (a.pad === '/api/beheer/wijnen') return [201, { wijnId: `w-${aanroepen.length}`, lijstId: 'lijst-9', soort: 'vast', naam: 'x' }]
      if (a.methode === 'PUT') return [200, { ...beheerLijst('lijst-9', 'aangekondigd'), vanzelf: true }]
      return standaard(a)
    })
    expect((await bron.kondigAan(concept)).ok).toBe(true)
    const lijst = aanroepen.find((a) => a.pad === '/api/beheer/lijsten' && a.methode === 'POST')!
    expect(lijst.inhoud).toMatchObject({ vanzelf: true })
    past('lijst-aanvraag.schema.json', lijst.inhoud)
    const wijnen = aanroepen.filter((a) => a.pad === '/api/beheer/wijnen')
    for (const w of wijnen) {
      past('wijn-aanvraag.schema.json', w.inhoud)
      expect((w.inhoud as { opTafelGepland?: string }).opTafelGepland).toBeDefined()
    }
    expect(wijnen[0].inhoud).toMatchObject({ zin: 'Proef deze eerst.' })
  })

  it('zonder vanzelf gaat er geen tijd en geen zin mee', () => {
    const w = beginServer().concepten[0].wijnen[0]
    const aanvraag = wijnAanvraag('lijst-1', { ...w, zin: 'Niet meesturen.' }, 1450, 6)
    expect(aanvraag).not.toHaveProperty('opTafelGepland')
    expect(aanvraag).not.toHaveProperty('zin')
  })

  it('"Ik doe het zelf" is PUT /api/beheer/lijsten/{lijstId} met vanzelf false', async () => {
    const { bron, aanroepen } = apiOpzet((a) => (a.methode === 'PUT' ? [200, beheerLijst('lijst-1', 'open')] : standaard(a)))
    expect((await bron.doeHetZelf('lijst-1')).ok).toBe(true)
    expect(aanroepen[0]).toEqual({ pad: '/api/beheer/lijsten/lijst-1', methode: 'PUT', inhoud: { vanzelf: false } })
    past('lijst-aanvraag.schema.json', aanroepen[0].inhoud)
  })

  it('een avond die vanzelf loopt, en een wijn met tijd en zin, passen bij beheer-lijst en beheer-wijn', () => {
    const wijn = { wijnId: 'wijn-2', lijstId: 'lijst-1', soort: 'vast', naam: 'Voorbeeldwijn', opTafelGepland: '2026-11-22T19:00:00Z', zin: 'Proef maar.' }
    past('beheer-wijn.schema.json', wijn)
    past('beheer-lijst.schema.json', { ...beheerLijst('lijst-1', 'open'), vanzelf: true, wijnen: [wijn] })
  })

  it('kondigt geen avond met een veiling aan zolang de veiling niet aan de API hangt', async () => {
    const s = beginServer()
    const concept = { ...s.concepten[0], veiling: s.biedingen[0] }
    expect(concept.veiling).toBeDefined()
    const { bron, aanroepen } = apiOpzet(standaard)
    const uit = await bron.kondigAan(concept)
    expect(uit.ok).toBe(false)
    if (!uit.ok) past('fout.schema.json', uit.fout)
    expect(aanroepen).toEqual([])
  })
})

describe('de betaalpagina', () => {
  it.each([
    ['#/bon/b-1', 'app'],
    ['https://www.mollie.com/checkout/test-mode?token=x', 'mollie'],
    ['https://mollie.com/p/x', 'mollie'],
    ['http://www.mollie.com/checkout', 'geen'],
    ['https://www.mollie.com.voorbeeld.invalid/checkout', 'geen'],
    ['https://voorbeeld.invalid/?naar=mollie.com', 'geen'],
    ['javascript:alert(1)', 'geen'],
    ['geen adres', 'geen'],
    [undefined, 'geen'],
  ])('volgt %s als %s', (url, soort) => {
    expect(betaalpagina(url, 'b-1').soort).toBe(soort)
  })
})

describe('de avond via de voorbeeldbron', () => {
  it('geeft de avond in beheer en de wijnen in de vorm van het contract', async () => {
    const { bron } = opzet(avond())
    const uit = await bron.beheerAvond()
    expect(uit.ok).toBe(true)
    if (uit.ok) past('beheer-lijst.schema.json', uit.waarde)
    past('beheer-lijst.schema.json', naarBeheerLijst(beginServer()))
  })

  it('zet een wijn op tafel, en dezelfde wijn een tweede keer niet', async () => {
    const { bron, winkel } = opzet(avond())
    const wijnId = winkel.staat.lijst.wijnen.find((w) => !w.opTafelSinds)!.wijnId
    const uit = await bron.zetOpTafel(wijnId)
    expect(uit.ok).toBe(true)
    if (uit.ok) past('beheer-wijn.schema.json', uit.waarde)
    const weer = await bron.zetOpTafel(wijnId)
    expect(weer).toMatchObject({ ok: false, fout: { fout: 'al_op_tafel' } })
    if (!weer.ok) past('fout.schema.json', weer.fout)
  })

  it('zegt iets tegen de tafel, maar geen lege regel of een link', async () => {
    const { bron, winkel } = opzet(avond())
    const uit = await bron.zegTegenTafel(winkel.staat.lijst.lijstId, 'Nog tien minuten.')
    expect(uit.ok).toBe(true)
    if (uit.ok) past('aanbod.schema.json#/$defs/feedItem', uit.waarde)
    for (const tekst of ['  ', 'Kijk op https://voorbeeld.invalid', 'twee\nregels', 'x'.repeat(281)]) {
      const fout = await bron.zegTegenTafel(winkel.staat.lijst.lijstId, tekst)
      expect(fout).toMatchObject({ ok: false, fout: { fout: 'ongeldig_bericht' } })
    }
  })

  it('begint een aangekondigde avond en sluit een lopende, en weigert de verkeerde overgang', async () => {
    const { bron, winkel } = opzet(beginServer())
    const lijstId = winkel.staat.lijst.lijstId
    expect(await bron.sluitAvond(lijstId)).toMatchObject({ ok: false, fout: { fout: 'ongeldige_overgang' } })
    const begin = await bron.beginAvond(lijstId)
    expect(begin).toMatchObject({ ok: true, waarde: { status: 'open' } })
    expect(await bron.beginAvond(lijstId)).toMatchObject({ ok: false, fout: { fout: 'ongeldige_overgang' } })
    const dicht = await bron.sluitAvond(lijstId)
    expect(dicht).toMatchObject({ ok: true, waarde: { status: 'gesloten' } })
    if (dicht.ok) past('beheer-lijst.schema.json', dicht.waarde)
    expect(winkel.meldingen.at(-1)?.kop).toBe('De avond is gesloten')
    expect(await bron.zetOpTafel(winkel.staat.lijst.wijnen[0].wijnId)).toMatchObject({ ok: false })
  })

  it('kondigt een concept aan, of zegt waarom niet', async () => {
    const s = beginServer()
    const { bron, winkel } = opzet({ ...s, lijst: { ...s.lijst, status: 'gesloten', fase: 'gesloten' } })
    const leeg = { ...winkel.staat.concepten[0], wijnen: [] }
    const { bron: leegBron } = opzet({ ...winkel.staat, concepten: [leeg] })
    const nee = await leegBron.kondigAan(leeg)
    expect(nee).toMatchObject({ ok: false, fout: { fout: 'niet_aan_te_kondigen' } })
    if (!nee.ok) past('fout.schema.json', nee.fout)
    const uit = await bron.kondigAan(winkel.staat.concepten[0])
    expect(uit).toMatchObject({ ok: true, waarde: { status: 'aangekondigd' } })
    if (uit.ok) past('beheer-lijst.schema.json', uit.waarde)
  })

  it('geeft de eigen bon, ook na terugkomst, en niet die van een ander lid', async () => {
    const s = avond()
    const vanAnder = server.bestel(s, { lidId: 'lid-3', door: 'lid', levering: server.levermomenten(s)[0].soort, regels: [{ wijnId: 'wijn-h', aantal: 1 }], nu: op(2) })
    const { bron, winkel } = opzet(vanAnder.staat)
    const ander = vanAnder.antwoord!
    const besteld = await bron.bestel({ regels: [{ wijnId: 'wijn-f', aantal: 1 }], levering: server.levermomenten(s)[0].soort, sleutel: nieuweSleutel() })
    expect(besteld.ok).toBe(true)
    if (!besteld.ok) return
    for (const uit of [await bron.bestelling(besteld.waarde.bestellingId), await bron.terugVanBetalen(besteld.waarde.bestellingId)]) {
      expect(uit).toEqual({ ok: true, waarde: naarBestelling(server.zoekBestelling(winkel.staat, besteld.waarde.bestellingId)!) })
      if (uit.ok) past('bestelling.schema.json', uit.waarde)
    }
    expect(await bron.bestelling(ander.bestellingId)).toMatchObject({ ok: false, fout: { fout: 'niet_gevonden' } })
    expect(await bron.bestelling('b-onbekend')).toMatchObject({ ok: false, fout: { fout: 'niet_gevonden' } })
  })

  it('geeft met ?sinds= alleen de rijen vanaf dat tijdstip', async () => {
    const { bron } = opzet(avond())
    const alles = await bron.aanbod()
    expect(alles.feed!.length).toBeGreaterThan(1)
    const laatste = alles.feed!.at(-1)!
    const sinds = await bron.aanbod(laatste.tijdstip)
    past('aanbod.schema.json', sinds)
    expect(sinds.feed).toEqual(alles.feed!.filter((r) => r.tijdstip >= laatste.tijdstip))
    expect((await bron.aanbod('2099-01-01T00:00:00Z')).feed).toBeUndefined()
  })
})

describe('tekstvoorstellen via de voorbeeldbron', () => {
  const AANVRAAG = { notitie: 'kers, roos, stoof van rund', naam: 'Barolo', producent: 'Cantina Voorbeeld', jaargang: 2020 }

  it.each([false, true])('wacht even en geeft drie voorbeeldvoorstellen in de vorm van het contract (met over: %s)', async (metOver) => {
    const { bron } = opzet(avond())
    const aanvraag = metOver ? { ...AANVRAAG, overTekst: 'Cantina Voorbeeld begon in 1962.' } : AANVRAAG
    past('teksten-aanvraag.schema.json', tekstenAanvraag(aanvraag))
    const belofte = bron.stelTekstenVoor(aanvraag)
    await vi.advanceTimersByTimeAsync(VOORBEELD_LEESTIJD)
    const uit = await belofte
    expect(uit.ok).toBe(true)
    if (!uit.ok) return
    past('teksten.schema.json', { voorstellen: uit.waarde })
    expect(uit.waarde).toHaveLength(3)
    // Geen tekst in Marcs stem zonder dat ze als voorbeeld gemarkeerd is.
    expect(uit.waarde.every((v) => v.tekst.startsWith('Voorbeeld:'))).toBe(true)
    expect(uit.waarde[1].tekst.includes('Over deze wijn')).toBe(metOver)
  })

  it.each([{ notitie: '  ' }, { notitie: 'x'.repeat(501) }, { notitie: 'kers', overTekst: ' ' }, { notitie: 'kers', overTekst: 'x'.repeat(1501) }])(
    'weigert %j zoals de handler', async (aanvraag) => {
      expect(fouten('teksten-aanvraag.schema.json', aanvraag)).not.toEqual([])
      const uit = await opzet(avond()).bron.stelTekstenVoor(aanvraag)
      expect(uit).toEqual({ ok: false, fout: { fout: 'ongeldige_notitie', bericht: 'De invoer klopt niet.' } })
      if (!uit.ok) past('fout.schema.json', uit.fout)
    },
  )

  it('zet de velden om naar de aanvraag, zonder lege velden en zonder prijs', () => {
    const aanvraag = tekstenAanvraag({ notitie: ' kers ', overTekst: '  ', naam: 'Barolo', producent: '', jaargang: 1800, streek: 'Piemonte' })
    expect(aanvraag).toEqual({ notitie: 'kers', naam: 'Barolo', streek: 'Piemonte' })
    past('teksten-aanvraag.schema.json', aanvraag)
    expect(fouten('teksten-aanvraag.schema.json', { ...aanvraag, prijs: 2450 })).not.toEqual([])
  })

  it('houdt alleen voorstellen in de vorm van het contract over', () => {
    const goed = { tekst: 'Kers en roos.', nieuw: ['roos'] }
    expect(geldigeVoorstellen({ voorstellen: [goed, { tekst: '' }, { tekst: 'x'.repeat(601), nieuw: [] }, 'los', { tekst: 'Zonder lijst.' }, goed, goed] }))
      .toEqual([goed, { tekst: 'Zonder lijst.', nieuw: [] }, goed])
    for (const niets of [undefined, null, {}, { voorstellen: 'los' }]) expect(geldigeVoorstellen(niets as never)).toEqual([])
  })

  it('markeert de nieuwe woorden zoals de server ze telt', () => {
    expect(markeerNieuw('Karaktervolle Barolo, met KERS.', ['karaktervolle', 'kers'])).toEqual([
      { tekst: 'Karaktervolle', nieuw: true }, { tekst: ' Barolo, met ', nieuw: false }, { tekst: 'KERS', nieuw: true }, { tekst: '.', nieuw: false },
    ])
    expect(markeerNieuw('Rosé uit de Rhône', ['rhône']).filter((s) => s.nieuw).map((s) => s.tekst)).toEqual(['Rhône'])
    expect(markeerNieuw('Geen nieuwe woorden.', []).map((s) => s.tekst).join('')).toBe('Geen nieuwe woorden.')
  })
})
