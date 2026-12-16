// De voorbeeldbron tegen het contract in contract/. Elk antwoord en elke fout van voorbeeldBron moet bij
// zijn schema passen, zodat de voorbeeldserver niet ongemerkt een andere vorm geeft dan de echte API zal
// geven. pytest toetst de handlers aan dezelfde schema's (tests/contract).
import Ajv2020 from 'ajv/dist/2020'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bronNaConfig, kiesBron, maakApiBron, maakVoorbeeldBron, MAX_BERICHT, MAX_FOTO, naarAanbod, nieuweSleutel, nietGekoppeldeBron, VOORBEELD_LEESTIJD, type Bron } from './bron'
import { plus } from './regels'
import * as server from './voorbeeldserver'
import { API_FOUTCODES, beginServer, FOUTCODES, LID, type Melding, type ServerStaat } from './voorbeeldserver'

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
      const extra = code === 'uitverkocht' ? { wijnen: ['w-1'] } : ['bod_te_laag', 'bod_te_hoog', 'al_hoogste'].includes(code) ? { minimaalVolgendBod: 100, hoogstToegestaan: 300 } : {}
      past('fout.schema.json', { fout: code, bericht: 'x', ...extra })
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
    expect(uit).toEqual({ ok: false, fout: { fout: 'interne_fout', bericht: 'Er ging iets mis. Probeer het opnieuw.' } })
  })

  it('geeft voor de andere methoden een fout uit het contract tot hun route er is', async () => {
    const doeFetch = vi.fn()
    const bron = maakApiBron({ api: '/api', doeFetch })
    const uit = await bron.bied('bieding-1', 25000)
    expect(uit.ok).toBe(false)
    if (!uit.ok) past('fout.schema.json', uit.fout)
    await expect(bron.mijnBestellingen()).rejects.toThrow()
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
const ETIKET = { naam: 'Soave Classico', producent: 'Cantina Voorbeeld', jaargang: 2023, streek: 'Soave', kleur: 'wit', land: 'Italië', ontbreekt: [] }

describe('het etiket via de voorbeeldbron', () => {
  it('wacht even en geeft het voorbeeldetiket in de vorm van het contract', async () => {
    const { bron } = opzet(avond())
    const belofte = bron.leesEtiket(JPEG)
    await vi.advanceTimersByTimeAsync(VOORBEELD_LEESTIJD)
    const uit = await belofte
    expect(uit.ok).toBe(true)
    if (!uit.ok) return
    past('etiket.schema.json', uit.waarde)
    expect(uit.waarde.ontbreekt).toEqual(['naam', 'jaargang'])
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
    expect(uit).toEqual({ ok: false, fout: { fout: 'interne_fout', bericht: 'De foto kwam niet aan. Vul zelf in.' } })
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
