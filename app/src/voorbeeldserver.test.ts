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

describe('de voorraad en een avond plannen', () => {
  const NU = '2026-11-22T18:00:00Z'
  const kaart = { kaartId: 'kaart-soave', naam: 'Soave Classico', jaargang: 2023, kleur: 'wit', tekst: 'Fris en rond.', aangemaakt: NU }
  const volgendeWeek = { titel: 'Lijst van de week', openVan: '2026-11-29T18:30:00Z', openTot: '2026-11-29T21:00:00Z' }
  const brengen = { brengen: { van: '2026-12-01T17:00:00Z', tot: '2026-12-01T19:00:00Z' } }

  /** Een nieuw concept met de Soave erop, en de lopende avond gesloten. */
  function gepland(): ServerStaat {
    let s = server.nieuweKaart(beginServer(), kaart)
    s = server.nieuwConcept(s, { lijstId: 'lijst-49', nu: NU })
    s = server.wijzigConcept(s, 'lijst-49', { ...volgendeWeek, levering: brengen })
    return server.zetKlaar(s, { lijstId: 'lijst-49', kaartId: 'kaart-soave', wijnId: 'wijn-soave', prijs: 1050, aantal: 18 })
  }

  function gesloten(s: ServerStaat): ServerStaat {
    return server.sluitLijst(server.beginAvond(s, BEGIN).staat, op(60)).staat
  }

  it('het voorbeeld heeft de wijnen van de avond in de voorraad, een kaart die nergens op staat en een concept', () => {
    const s = beginServer()
    expect(s.lijst.wijnen.every((w) => w.kaartId && server.zoekKaart(s, w.kaartId))).toBe(true)
    expect(server.zoekKaart(s, 'kaart-bieding-1')?.naam).toBe('Barolo Cannubi')
    expect(server.waarStaatKaart(s, 'kaart-montepulciano')).toEqual([])
    expect(s.concepten).toHaveLength(1)
    expect(server.waarStaatKaart(s, 'kaart-wijn-g').map((x) => x.lijstId)).toEqual(['lijst-47', 'lijst-48'])
  })

  it('een kaart zonder naam of met een bestaand nummer komt er niet bij', () => {
    const s = beginServer()
    expect(server.nieuweKaart(s, { ...kaart, naam: ' ' })).toBe(s)
    const met = server.nieuweKaart(s, kaart)
    expect(server.nieuweKaart(met, { ...kaart, naam: 'Anders' })).toBe(met)
  })

  it('klaarzetten kopieert de kaart en voegt prijs, aantal en letter toe', () => {
    const w = server.zoekConcept(gepland(), 'lijst-49')!.wijnen[0]
    expect(w).toMatchObject({ wijnId: 'wijn-soave', kaartId: 'kaart-soave', naam: 'Soave Classico', jaargang: 2023, kleur: 'wit', prijs: 1050, voorraad: 18, partij: 18, letter: 'A', volgorde: 1 })
    expect(w.opTafelSinds).toBeUndefined()
  })

  it('een kaart wijzigen laat een wijn die al klaarstaat ongemoeid', () => {
    const s = server.wijzigKaart(gepland(), 'kaart-soave', { tekst: 'Nieuwe tekst.' })
    expect(server.zoekKaart(s, 'kaart-soave')?.tekst).toBe('Nieuwe tekst.')
    expect(server.zoekConcept(s, 'lijst-49')!.wijnen[0].tekst).toBe('Fris en rond.')
  })

  it('dezelfde kaart staat hoogstens één keer op een avond, en prijs en aantal zijn hele getallen van minstens 1', () => {
    const s = gepland()
    expect(server.zetKlaar(s, { lijstId: 'lijst-49', kaartId: 'kaart-soave', wijnId: 'wijn-x', prijs: 1050, aantal: 1 })).toBe(s)
    expect(server.zetKlaar(s, { lijstId: 'lijst-49', kaartId: 'kaart-montepulciano', wijnId: 'wijn-x', prijs: 0, aantal: 1 })).toBe(s)
    expect(server.zetKlaar(s, { lijstId: 'lijst-49', kaartId: 'kaart-montepulciano', wijnId: 'wijn-x', prijs: 900, aantal: 1.5 })).toBe(s)
    expect(server.zetKlaar(s, { lijstId: 'lijst-49', kaartId: 'kaart-onbekend', wijnId: 'wijn-x', prijs: 900, aantal: 1 })).toBe(s)
  })

  it('verschuiven en weghalen houden de letters op volgorde', () => {
    let s = server.zetKlaar(gepland(), { lijstId: 'lijst-49', kaartId: 'kaart-montepulciano', wijnId: 'wijn-mp', prijs: 900, aantal: 6 })
    s = server.zetKlaar(s, { lijstId: 'lijst-49', kaartId: 'kaart-wijn-h', wijnId: 'wijn-jn', prijs: 1350, aantal: 6 })
    const rij = (x: ServerStaat) => server.zoekConcept(x, 'lijst-49')!.wijnen.map((w) => `${w.letter}:${w.wijnId}`)
    expect(rij(s)).toEqual(['A:wijn-soave', 'B:wijn-mp', 'C:wijn-jn'])
    s = server.verschuif(s, 'lijst-49', 'wijn-jn', -1)
    expect(rij(s)).toEqual(['A:wijn-soave', 'B:wijn-jn', 'C:wijn-mp'])
    expect(server.verschuif(s, 'lijst-49', 'wijn-soave', -1)).toBe(s)
    s = server.haalVanAvond(s, 'lijst-49', 'wijn-soave')
    expect(rij(s)).toEqual(['A:wijn-jn', 'B:wijn-mp'])
  })

  it('prijs en aantal van een klaargezette wijn zijn te wijzigen, op tafel niet meer', () => {
    let s = server.wijzigKlaargezet(gepland(), 'lijst-49', 'wijn-soave', { prijs: 1100, aantal: 12 })
    expect(server.zoekConcept(s, 'lijst-49')!.wijnen[0]).toMatchObject({ prijs: 1100, voorraad: 12, partij: 12 })
    s = avond()
    expect(server.wijzigKlaargezet(s, 'lijst-47', 'wijn-f', { prijs: 100, aantal: 1 })).toBe(s)
    s = server.wijzigKlaargezet(s, 'lijst-47', 'wijn-g', { prijs: 1700, aantal: 4 })
    expect(zoekWijn(s, 'wijn-g')).toMatchObject({ prijs: 1700, voorraad: 4 })
  })

  it('op de lopende avond komt een kaart klaar te staan met de volgende letter, en zonder tweede veiling', () => {
    let s = server.nieuweKaart(avond(), kaart)
    s = server.zetKlaar(s, { lijstId: 'lijst-47', kaartId: 'kaart-soave', wijnId: 'wijn-soave', prijs: 1050, aantal: 18 })
    expect(zoekWijn(s, 'wijn-soave')).toMatchObject({ letter: 'J', volgorde: 5 })
    expect(server.heeftVeiling(s, 'lijst-47')).toBe(true)
    const veiling = { lijstId: 'lijst-47', kaartId: 'kaart-soave', wijnId: 'bieding-2', startbod: 5000, minimaleVerhoging: 500, eindtijd: op(90) }
    expect(server.zetVeilingKlaar(s, veiling)).toBe(s)
  })

  it('een concept krijgt hoogstens één veiling; een nieuwe vervangt de vorige', () => {
    const veiling = { lijstId: 'lijst-49', kaartId: 'kaart-bieding-1', wijnId: 'bieding-49', startbod: 20000, minimaleVerhoging: 1000, eindtijd: '2026-11-29T20:00:00Z', herkomst: ' Uit mijn kelder. ' }
    let s = server.zetVeilingKlaar(gepland(), veiling)
    expect(server.zoekConcept(s, 'lijst-49')!.veiling).toMatchObject({ naam: 'Barolo Cannubi', startbod: 20000, minimaalVolgendBod: 20000, herkomst: 'Uit mijn kelder.', biedingStatus: 'open' })
    s = server.zetVeilingKlaar(s, { ...veiling, kaartId: 'kaart-montepulciano', wijnId: 'bieding-49b' })
    expect(server.zoekConcept(s, 'lijst-49')!.veiling?.wijnId).toBe('bieding-49b')
    s = server.haalVanAvond(s, 'lijst-49', 'bieding-49b')
    expect(server.zoekConcept(s, 'lijst-49')!.veiling).toBeUndefined()
  })

  it('aankondigen kan niet zolang er een avond aangekondigd of open is', () => {
    const s = gepland()
    expect(server.redenenVoorConcept(s, server.zoekConcept(s, 'lijst-49')!, NU)).toEqual(['andere_avond'])
    expect(server.kondigAan(s, 'lijst-49', NU)).toBe(s)
  })

  it('een onvolledig concept zegt wat er ontbreekt', () => {
    let s = gesloten(server.nieuwConcept(beginServer(), { lijstId: 'lijst-49', nu: NU }))
    // Een nieuw concept neemt de instellingen van de vorige avond over: alleen de wijnen ontbreken nog.
    expect(server.redenenVoorConcept(s, server.zoekConcept(s, 'lijst-49')!, NU)).toEqual(['geen_wijn'])
    s = server.wijzigConcept(s, 'lijst-49', { titel: '', openVan: '', openTot: '', levering: {} })
    expect(server.redenenVoorConcept(s, server.zoekConcept(s, 'lijst-49')!, NU)).toEqual(['geen_titel', 'geen_tijd', 'geen_levering', 'geen_wijn'])
  })

  describe('een nieuwe avond begint met de instellingen van de vorige (roadmap 29, O3)', () => {
    const DAG = 86_400_000
    /** Een staat met alleen de avond van nu: zonder het voorbeeldconcept van volgende week. */
    function alleenDeAvond(): ServerStaat {
      const s = beginServer()
      return {
        ...s,
        concepten: [],
        lijst: {
          ...s.lijst, titel: ' Lijst van de week ', inleiding: 'Alleen voor deze avond.', begin: BEGIN, openTot: op(150),
          levering: {
            brengen: { van: plus(BEGIN, 2 * DAG), tot: plus(BEGIN, 2 * DAG + 7_200_000) },
            halen: { van: plus(BEGIN, 4 * DAG), tot: plus(BEGIN, 4 * DAG + 7_200_000), waar: 'bij Marc in Roermond' },
          },
        },
      }
    }

    it('titel, begin, duur, brengen en halen schuiven een week op', () => {
      const s = server.nieuwConcept(alleenDeAvond(), { lijstId: 'lijst-49', nu: NU })
      const c = server.zoekConcept(s, 'lijst-49')!
      expect(c).toMatchObject({
        titel: 'Lijst van de week',
        openVan: plus(BEGIN, 7 * DAG),
        openTot: plus(BEGIN, 7 * DAG + 150 * 60_000),
        levering: {
          brengen: { van: plus(BEGIN, 9 * DAG), tot: plus(BEGIN, 9 * DAG + 7_200_000) },
          halen: { van: plus(BEGIN, 11 * DAG), tot: plus(BEGIN, 11 * DAG + 7_200_000), waar: 'bij Marc in Roermond' },
        },
        overgenomenVan: BEGIN,
        wijnen: [],
      })
      // De inleiding en de veiling horen bij één avond.
      expect(c.inleiding).toBeUndefined()
      expect(c.veiling).toBeUndefined()
    })

    it('een vorige avond van lang geleden schuift door tot het begin in de toekomst ligt, op dezelfde weekdag', () => {
      const later = plus(BEGIN, 16 * DAG)
      const c = server.voorstelNieuweAvond(alleenDeAvond(), later)!
      expect(c.openVan).toBe(plus(BEGIN, 21 * DAG))
      expect(c.openVan! > later).toBe(true)
    })

    it('het concept met het laatste begin is de vorige avond', () => {
      let s = server.nieuwConcept(alleenDeAvond(), { lijstId: 'lijst-49', nu: NU })
      s = server.wijzigConcept(s, 'lijst-49', { titel: 'Kerstlijst', levering: { halen: { van: plus(BEGIN, 12 * DAG), tot: plus(BEGIN, 12 * DAG + 3_600_000), waar: 'in de keuken' } } })
      s = server.nieuwConcept(s, { lijstId: 'lijst-50', nu: NU })
      expect(server.zoekConcept(s, 'lijst-50')).toMatchObject({
        titel: 'Kerstlijst',
        openVan: plus(BEGIN, 14 * DAG),
        levering: { halen: { van: plus(BEGIN, 19 * DAG), tot: plus(BEGIN, 19 * DAG + 3_600_000), waar: 'in de keuken' } },
        overgenomenVan: plus(BEGIN, 7 * DAG),
      })
      expect(server.zoekConcept(s, 'lijst-50')!.levering.brengen).toBeUndefined()
    })

    it('een vorige avond zonder bruikbaar einde krijgt de gewone duur', () => {
      const s = alleenDeAvond()
      const c = server.voorstelNieuweAvond({ ...s, lijst: { ...s.lijst, openTot: plus(BEGIN, -DAG) } }, NU)!
      expect(c.openTot).toBe(plus(c.openVan!, 150 * 60_000))
    })
  })

  it('aankondigen maakt van het concept de avond die leden zien, met een lege feed en de veiling', () => {
    let s = gesloten(gepland())
    s = server.zetVeilingKlaar(s, { lijstId: 'lijst-49', kaartId: 'kaart-bieding-1', wijnId: 'bieding-49', startbod: 20000, minimaleVerhoging: 1000, eindtijd: '2026-11-29T20:00:00Z' })
    s = server.kondigAan(s, 'lijst-49', NU)
    expect(s.lijst).toMatchObject({ lijstId: 'lijst-49', titel: 'Lijst van de week', status: 'open', fase: 'aangekondigd', begin: '2026-11-29T18:30:00Z', veilingBegin: '2026-11-29T19:00:00Z', aankondigingOp: NU })
    expect(s.lijst.wijnen.map((w) => w.wijnId)).toEqual(['wijn-soave'])
    expect(server.zoekConcept(s, 'lijst-49')).toBeUndefined()
    expect(s.feed).toEqual([])
    expect(server.veilingVanAvond(s)?.wijnId).toBe('bieding-49')
    // Het andere concept blijft staan.
    expect(s.concepten.map((c) => c.lijstId)).toEqual(['lijst-48'])
  })

  it('op de aangekondigde avond verloopt de avond zoals altijd: beginnen, op tafel, bestellen', () => {
    let s = server.kondigAan(gesloten(gepland()), 'lijst-49', NU)
    s = server.beginAvond(s, '2026-11-29T18:30:00Z').staat
    s = server.zetOpTafel(s, 'wijn-soave', '2026-11-29T18:31:00Z')
    const uit = server.bestel(s, { lidId: 'lid-1', regels: [{ wijnId: 'wijn-soave', aantal: 2 }], levering: 'brengen', door: 'lid', nu: '2026-11-29T18:32:00Z' })
    expect(uit.fout).toBeUndefined()
    expect(uit.antwoord).toMatchObject({ lijstId: 'lijst-49', totaal: 2100 })
    expect(zoekWijn(uit.staat, 'wijn-soave')?.voorraad).toBe(16)
  })

  it('een concept weggooien laat de kaarten in de voorraad', () => {
    const s = server.verwijderConcept(gepland(), 'lijst-49')
    expect(server.zoekConcept(s, 'lijst-49')).toBeUndefined()
    expect(server.zoekKaart(s, 'kaart-soave')).toBeDefined()
  })
})

describe('de voorraad telt mee (onderwerp 30, stap A)', () => {
  const AANGEMAAKT = '2026-11-19T18:00:00Z'
  /** De voorbeeldserver zoals met VITE_VOORRAAD_TELT=aan: de kaarten tellen, behalve de Janasse. */
  const telt = (s: ServerStaat = beginServer()): ServerStaat => ({ ...s, voorraad: server.voorbeeldVoorraad(AANGEMAAKT, true) })
  const flessen = (s: ServerStaat, kaartId: string) => server.zoekKaart(s, kaartId)?.flessen
  const concept = (s: ServerStaat) => server.nieuwConcept(s, { lijstId: 'lijst-49', nu: op(0) })
  const zet = (s: ServerStaat, kaartId: string, aantal: number, lijstId = 'lijst-49') =>
    server.zetKlaar(s, { lijstId, kaartId, wijnId: `wijn-${kaartId}`, prijs: 1250, aantal })

  it('zonder de schakelaar tellen de voorbeeldkaarten niet', () => {
    expect(beginServer().voorraad.some((k) => k.flessen !== undefined || k.prijs !== undefined)).toBe(false)
    expect(server.voorbeeldVoorraad(AANGEMAAKT, false)).toEqual(beginServer().voorraad.map((k) => ({ ...k, aangemaakt: AANGEMAAKT })))
  })

  it('met de schakelaar telt elke voorbeeldkaart behalve één, en de veilingfles niet', () => {
    const s = telt()
    expect(s.voorraad.filter((k) => k.flessen === undefined).map((k) => k.kaartId)).toEqual(['kaart-wijn-h', 'kaart-bieding-1'])
    expect(server.zoekKaart(s, 'kaart-montepulciano')).toMatchObject({ flessen: 24, prijs: 1250, geteldOp: AANGEMAAKT })
    // Zes kaarten met een aantal en een prijs: genoeg om zes wijnen klaar te zetten zonder te typen.
    expect(s.voorraad.filter((k) => k.flessen && k.prijs)).toHaveLength(6)
  })

  it('klaarzetten haalt het aantal van de kaart en weigert meer dan er ligt', () => {
    let s = concept(telt())
    s = zet(s, 'kaart-montepulciano', 12)
    expect(flessen(s, 'kaart-montepulciano')).toBe(12)
    expect(server.zoekConcept(s, 'lijst-49')?.wijnen).toHaveLength(1)
    // 25 is meer dan er ligt: er verandert niets.
    const voor = concept(telt())
    expect(zet(voor, 'kaart-montepulciano', 25)).toBe(voor)
    // Alles wat er ligt mag, en dan is de kaart leeg.
    expect(flessen(zet(voor, 'kaart-montepulciano', 24), 'kaart-montepulciano')).toBe(0)
  })

  it('een kaart die niet telt, mag elk aantal en blijft zoals hij is', () => {
    const s = zet(concept(telt()), 'kaart-wijn-h', 500)
    expect(server.zoekConcept(s, 'lijst-49')?.wijnen[0].voorraad).toBe(500)
    expect(server.zoekKaart(s, 'kaart-wijn-h')?.flessen).toBeUndefined()
  })

  it('het aantal van een klaargezette wijn verhogen en verlagen boekt het verschil', () => {
    let s = zet(concept(telt()), 'kaart-montepulciano', 12)
    s = server.wijzigKlaargezet(s, 'lijst-49', 'wijn-kaart-montepulciano', { prijs: 1250, aantal: 20 })
    expect(flessen(s, 'kaart-montepulciano')).toBe(4)
    // Hoger dan wat klaarstaat plus wat er ligt: er verandert niets.
    expect(server.wijzigKlaargezet(s, 'lijst-49', 'wijn-kaart-montepulciano', { prijs: 1250, aantal: 25 })).toBe(s)
    s = server.wijzigKlaargezet(s, 'lijst-49', 'wijn-kaart-montepulciano', { prijs: 1250, aantal: 6 })
    expect(flessen(s, 'kaart-montepulciano')).toBe(18)
  })

  it('op de avond van nu telt klaarzetten en wijzigen ook', () => {
    let s = zet(telt(), 'kaart-montepulciano', 12, 'lijst-47')
    expect(flessen(s, 'kaart-montepulciano')).toBe(12)
    s = server.wijzigKlaargezet(s, 'lijst-47', 'wijn-kaart-montepulciano', { prijs: 1250, aantal: 24 })
    expect(flessen(s, 'kaart-montepulciano')).toBe(0)
  })

  it('een wijn van de avond halen of het concept weggooien zet de flessen terug', () => {
    let s = zet(zet(concept(telt()), 'kaart-montepulciano', 12), 'kaart-wijn-g', 6)
    expect([flessen(s, 'kaart-montepulciano'), flessen(s, 'kaart-wijn-g')]).toEqual([12, 0])
    s = server.haalVanAvond(s, 'lijst-49', 'wijn-kaart-montepulciano')
    expect(flessen(s, 'kaart-montepulciano')).toBe(24)
    s = server.verwijderConcept(s, 'lijst-49')
    expect(flessen(s, 'kaart-wijn-g')).toBe(6)
    // Op de avond van nu ook, zolang de wijn niet op tafel staat.
    s = zet(telt(), 'kaart-montepulciano', 10, 'lijst-47')
    expect(flessen(server.haalVanAvond(s, 'lijst-47', 'wijn-kaart-montepulciano'), 'kaart-montepulciano')).toBe(24)
  })

  it('sluiten geeft de rest terug aan elke kaart die telt', () => {
    let s = server.zetOpTafel(server.beginAvond(telt(), BEGIN).staat, 'wijn-f', op(1))
    s = bestel(s, [{ wijnId: 'wijn-f', aantal: 2 }]).staat
    const gesloten = server.sluitLijst(s, op(5)).staat
    // Verdejo: 4 van de 6 over; Chianti en Cándido kwamen niet op tafel en gaan helemaal terug. De Janasse telt niet.
    expect(flessen(gesloten, 'kaart-wijn-f')).toBe(28)
    expect(flessen(gesloten, 'kaart-wijn-g')).toBe(12)
    expect(flessen(gesloten, 'kaart-wijn-i')).toBe(24)
    expect(server.zoekKaart(gesloten, 'kaart-wijn-h')?.flessen).toBeUndefined()
    expect(gesloten.lijst.terugInVoorraad).toEqual([
      { wijnId: 'wijn-f', kaartId: 'kaart-wijn-f', flessen: 4 },
      { wijnId: 'wijn-g', kaartId: 'kaart-wijn-g', flessen: 6 },
      { wijnId: 'wijn-i', kaartId: 'kaart-wijn-i', flessen: 12 },
    ])
    // Nog een keer sluiten doet niets.
    expect(server.sluitLijst(gesloten, op(6)).staat).toBe(gesloten)
  })

  it('sluiten zonder rest of zonder kaart die telt, verandert de voorraad niet', () => {
    const s = server.beginAvond(beginServer(), BEGIN).staat
    const gesloten = server.sluitLijst(s, op(5)).staat
    expect(gesloten.voorraad).toEqual(s.voorraad)
    expect(gesloten.lijst.terugInVoorraad).toBeUndefined()
  })

  it('een bon die na het sluiten vervalt, geeft zijn flessen aan de kaart', () => {
    let s = server.zetOpTafel(server.beginAvond(telt(), BEGIN).staat, 'wijn-f', op(1))
    s = bestel(s, [{ wijnId: 'wijn-f', aantal: 2 }]).staat
    s = server.sluitLijst(s, op(5)).staat
    s = server.tik(s, op(20)).staat
    expect(flessen(s, 'kaart-wijn-f')).toBe(30)
    expect(zoekWijn(s, 'wijn-f')?.voorraad).toBe(4)
    expect(s.lijst.terugInVoorraad?.[0]).toEqual({ wijnId: 'wijn-f', kaartId: 'kaart-wijn-f', flessen: 6 })
  })

  it('wijzigKaart zet aantal en prijs, en geteldOp alleen als het aantal verandert', () => {
    let s = telt()
    s = server.wijzigKaart(s, 'kaart-montepulciano', { flessen: 20, prijs: 1300 }, op(3))
    expect(server.zoekKaart(s, 'kaart-montepulciano')).toMatchObject({ flessen: 20, prijs: 1300, geteldOp: op(3) })
    s = server.wijzigKaart(s, 'kaart-montepulciano', { flessen: 20, prijs: 1400 }, op(4))
    expect(server.zoekKaart(s, 'kaart-montepulciano')?.geteldOp).toBe(op(3))
    // Leeg: de kaart telt niet meer.
    s = server.wijzigKaart(s, 'kaart-montepulciano', { flessen: undefined }, op(5))
    expect('flessen' in server.zoekKaart(s, 'kaart-montepulciano')!).toBe(false)
    // Buiten de grenzen verandert er niets.
    for (const fout of [{ flessen: 1000 }, { flessen: -1 }, { prijs: 0 }, { prijs: 100_001 }, { flessen: 2.5 }]) {
      expect(server.wijzigKaart(s, 'kaart-montepulciano', fout, op(6))).toBe(s)
    }
  })

  it('een nieuwe kaart mag een aantal en een prijs hebben, binnen de grenzen', () => {
    const s = telt()
    const kaart = { kaartId: 'kaart-soave', naam: 'Soave Classico', tekst: '', aangemaakt: op(0) }
    expect(server.zoekKaart(server.nieuweKaart(s, { ...kaart, flessen: 18, prijs: 1050, geteldOp: op(0) }), 'kaart-soave')).toMatchObject({ flessen: 18, prijs: 1050 })
    expect(server.nieuweKaart(s, { ...kaart, flessen: 1000 })).toBe(s)
    expect(server.zoekKaart(server.nieuweKaart(s, { ...kaart, flessen: undefined, prijs: undefined }), 'kaart-soave')).toEqual(kaart)
  })
})

describe('het voorstel (onderwerp 30, stap B)', () => {
  const AANGEMAAKT = '2026-11-19T18:00:00Z'
  const NU = '2026-11-22T18:00:00Z'
  /** De voorbeeldserver met de telling aan en de huisregels aan. */
  const klaar = (aan = true): ServerStaat => {
    const s = beginServer()
    return server.zetHuisregels({ ...s, voorraad: server.voorbeeldVoorraad(AANGEMAAKT, true) }, { ...server.huisregelsVan(s), aan })
  }
  const flessen = (s: ServerStaat, kaartId: string) => server.zoekKaart(s, kaartId)?.flessen

  it('zonder huisregels in de staat gelden die van het voorbeeld, en die staan uit', () => {
    const { huisregels: _, ...oud } = beginServer()
    expect(server.huisregelsVan(oud as ServerStaat).aan).toBe(false)
    const s = { ...klaar(false) }
    const uit = server.stelVoor(s, { lijstId: 'lijst-v', nu: NU })
    expect(uit).toEqual({ staat: s, tekort: null, uit: true })
  })

  it('maakt een concept met de huisregels, de volgende vaste avond en de wijnen, en telt de kaarten af', () => {
    const uit = server.stelVoor(klaar(), { lijstId: 'lijst-v', nu: NU })
    expect(uit.lijstId).toBe('lijst-v')
    expect(uit.tekort).toBeNull()
    const c = server.zoekConcept(uit.staat, 'lijst-v')!
    // De avond van nu begint zondag om 19:30; de vaste avond is donderdag 26 november om 19:30 in Nederland.
    expect(c).toMatchObject({ titel: 'Lijst van de week', openVan: '2026-11-26T18:30:00Z', openTot: '2026-11-26T21:00:00Z' })
    expect(c.levering.brengen && c.levering.halen).toBeTruthy()
    expect(server.herletter(c.wijnen).map((w) => [w.letter, w.kaartId, w.prijs, w.voorraad])).toEqual([
      ['A', 'kaart-albarino', 1450, 18],
      ['B', 'kaart-cotes-de-provence', 1300, 12],
      ['C', 'kaart-primitivo', 1100, 12],
      ['D', 'kaart-montepulciano', 1250, 24],
      ['E', 'kaart-wijn-g', 1600, 6],
    ])
    // De Chianti stond op de avond van nu en raakte niet op: hij komt pas na de rest, om de mix te vullen.
    expect(c.voorstel).toEqual({
      gemaaktOp: NU,
      kaartIds: ['kaart-albarino', 'kaart-cotes-de-provence', 'kaart-primitivo', 'kaart-montepulciano', 'kaart-wijn-g'],
      redenen: {
        'kaart-albarino': 'ligt_het_langst', 'kaart-cotes-de-provence': 'ligt_het_langst', 'kaart-primitivo': 'ligt_het_langst',
        'kaart-montepulciano': 'ligt_het_langst', 'kaart-wijn-g': 'vult_de_mix',
      },
    })
    expect(server.nogHetVoorstel(c)).toBe(true)
    // De instellingen komen uit de huisregels, niet van de vorige avond (roadmap 29, O3).
    expect(c.overgenomenVan).toBeUndefined()
    expect(flessen(uit.staat, 'kaart-montepulciano')).toBe(0)
    expect(flessen(uit.staat, 'kaart-wijn-g')).toBe(0)
  })

  it('Nieuwe avond met het voorstel aan: de huisregels gaan voor de vorige avond, zonder wijnen', () => {
    const s = server.nieuwConcept(klaar(), { lijstId: 'lijst-n', nu: NU, huisregels: true })
    const c = server.zoekConcept(s, 'lijst-n')!
    expect(c).toMatchObject({ titel: 'Lijst van de week', openVan: '2026-11-26T18:30:00Z', openTot: '2026-11-26T21:00:00Z', wijnen: [] })
    expect(c.levering).toEqual(server.instellingenUitHuisregels(klaar(), NU).levering)
    expect(c.overgenomenVan).toBeUndefined()
    expect(c.voorstel).toBeUndefined()
  })

  it('Nieuwe avond met de huisregels uit, of zonder de schakelaar: de vorige avond (O3)', () => {
    for (const [s, huisregels] of [[klaar(false), true], [klaar(), false]] as const) {
      const c = server.zoekConcept(server.nieuwConcept(s, { lijstId: 'lijst-n', nu: NU, huisregels }), 'lijst-n')!
      expect(c.overgenomenVan).toBeDefined()
      expect(c).toEqual(expect.objectContaining(server.voorstelNieuweAvond(s, NU)))
    }
  })

  it('dezelfde staat geeft hetzelfde voorstel', () => {
    const s = klaar()
    expect(server.stelVoor(s, { lijstId: 'lijst-v', nu: NU })).toEqual(server.stelVoor(s, { lijstId: 'lijst-v', nu: NU }))
  })

  it('bij te weinig geen concept, alleen het tekort; een tweede voorstel vindt niets meer', () => {
    const eerst = server.stelVoor(klaar(), { lijstId: 'lijst-v', nu: NU }).staat
    const uit = server.stelVoor(eerst, { lijstId: 'lijst-w', nu: NU })
    expect(uit.lijstId).toBeUndefined()
    expect(uit.staat).toBe(eerst)
    expect(uit.tekort).toEqual({ nodig: 5, gevonden: 1, kleuren: { wit: 1, 'rosé': 1, rood: 2 } })
  })

  it('Deze wil ik erop gaat voor, en gaat uit bij het aankondigen; gewisseld telt wat Marc veranderde', () => {
    // De avond van nu dicht, zodat het voorstel aangekondigd kan worden.
    let s = server.sluitLijst(klaar(), NU).staat
    s = server.zetVoorkeur(s, 'kaart-wijn-i', true)
    expect(server.zoekKaart(s, 'kaart-wijn-i')?.voorkeur).toBe(true)
    s = server.stelVoor(s, { lijstId: 'lijst-v', nu: NU }).staat
    const c = server.zoekConcept(s, 'lijst-v')!
    expect(c.voorstel?.redenen['kaart-wijn-i']).toBe('voorkeur')
    // Marc wisselt de Cándido voor de Verdejo.
    const candido = c.wijnen.find((w) => w.kaartId === 'kaart-wijn-i')!
    s = server.haalVanAvond(s, 'lijst-v', candido.wijnId)
    s = server.zetKlaar(s, { lijstId: 'lijst-v', kaartId: 'kaart-wijn-f', wijnId: 'wijn-verdejo', prijs: 975, aantal: 6 })
    expect(server.nogHetVoorstel(server.zoekConcept(s, 'lijst-v')!)).toBe(false)
    s = server.kondigAan(s, 'lijst-v', NU)
    expect(s.lijst.lijstId).toBe('lijst-v')
    expect(s.lijst.gewisseld).toBe(1)
    expect(s.lijst.voorstel?.kaartIds).toContain('kaart-wijn-i')
    // De Cándido staat niet op de avond: zijn vinkje blijft. Een kaart die wel op de avond staat, verliest het.
    expect(server.zoekKaart(s, 'kaart-wijn-i')?.voorkeur).toBe(true)
    let t = server.sluitLijst(klaar(), NU).staat
    t = server.zetVoorkeur(t, 'kaart-primitivo', true)
    t = server.kondigAan(server.stelVoor(t, { lijstId: 'lijst-x', nu: NU }).staat, 'lijst-x', NU)
    expect(t.lijst.gewisseld).toBe(0)
    expect(server.zoekKaart(t, 'kaart-primitivo')).not.toHaveProperty('voorkeur')
  })

  it('zonder voorstel blijft aankondigen zoals het was', () => {
    let s = server.sluitLijst(klaar(), NU).staat
    s = server.zoekConcept(s, 'lijst-48') ? server.kondigAan(s, 'lijst-48', NU) : s
    expect(s.lijst.lijstId).toBe('lijst-48')
    expect(s.lijst).not.toHaveProperty('voorstel')
    expect(s.lijst).not.toHaveProperty('gewisseld')
  })
})

describe('de avond loopt vanzelf (roadmap 30, stap C)', () => {
  const NU = '2026-11-22T18:00:00Z'
  const VAN = '2026-11-29T18:30:00Z'
  const TOT = '2026-11-29T21:00:00Z'
  const brengen = { brengen: { van: '2026-12-01T17:00:00Z', tot: '2026-12-01T19:00:00Z' } }

  /** Een concept met drie wijnen dat vanzelf loopt, en de lopende avond gesloten. */
  function vanzelf(): ServerStaat {
    let s = server.nieuwConcept(beginServer(), { lijstId: 'lijst-49', nu: NU })
    s = server.wijzigConcept(s, 'lijst-49', { titel: 'Vanzelf', openVan: VAN, openTot: TOT, levering: brengen, vanzelf: true })
    for (const [i, kaartId] of ['kaart-montepulciano', 'kaart-wijn-g', 'kaart-wijn-h'].entries()) {
      s = server.zetKlaar(s, { lijstId: 'lijst-49', kaartId, wijnId: `wijn-${i + 1}`, prijs: 1000, aantal: 6 })
    }
    return server.sluitLijst(server.beginAvond(s, BEGIN).staat, op(60)).staat
  }
  const plan = (s: ServerStaat) => server.zoekConcept(s, 'lijst-49')!

  it('elke wijn krijgt een tijd uit verdeel; wat Marc kiest, blijft', () => {
    let s = vanzelf()
    expect([...server.geplandeTijden(plan(s)).values()]).toEqual([VAN, '2026-11-29T19:30:00Z', '2026-11-29T20:30:00Z'])
    s = server.planWijn(s, 'lijst-49', 'wijn-2', { opTafelGepland: '2026-11-29T19:00:00Z', zin: 'Proef maar.' })
    expect(server.geplandeTijden(plan(s)).get('wijn-2')).toBe('2026-11-29T19:00:00Z')
    s = server.planWijn(s, 'lijst-49', 'wijn-2', { opTafelGepland: null })
    expect(server.geplandeTijden(plan(s)).get('wijn-2')).toBe('2026-11-29T19:30:00Z')
  })

  it('zonder vanzelf heeft een wijn geen tijd, en "Ik zet ze zelf" wist de gekozen tijden', () => {
    let s = server.planWijn(vanzelf(), 'lijst-49', 'wijn-2', { opTafelGepland: '2026-11-29T19:00:00Z' })
    s = server.wijzigConcept(s, 'lijst-49', { vanzelf: false })
    expect(plan(s).vanzelf).toBeUndefined()
    expect(server.geplandeTijden(plan(s)).size).toBe(0)
    expect(plan(s).wijnen.every((w) => !w.opTafelGepland)).toBe(true)
  })

  it('een tijd buiten de avond houdt aankondigen tegen', () => {
    const s = server.planWijn(vanzelf(), 'lijst-49', 'wijn-3', { opTafelGepland: '2026-11-29T21:30:00Z' })
    expect(server.tijdenBuitenAvond(plan(s))).toEqual(['wijn-3'])
    expect(server.kondigAan(s, 'lijst-49', NU)).toBe(s)
  })

  it('de klok opent de avond op het begin en zet elke wijn op zijn tijd op tafel, met de zin', () => {
    let s = server.planWijn(vanzelf(), 'lijst-49', 'wijn-1', { zin: '  Hier begint het.  ' })
    s = server.kondigAan(s, 'lijst-49', NU)
    expect(s.lijst.vanzelf).toBe(true)
    expect(server.teDoen(s, '2026-11-29T18:29:00Z')).toBe(false)
    expect(server.teDoen(s, VAN)).toBe(true)
    s = server.tik(s, '2026-11-29T18:30:05Z').staat
    expect(s.lijst.fase).toBe('live')
    expect(zoekWijn(s, 'wijn-1')?.opTafelSinds).toBe(VAN)
    expect(zoekWijn(s, 'wijn-2')?.opTafelSinds).toBeUndefined()
    expect(s.feed.map((f) => (f.soort === 'wijn' ? f.wijnId : f.tekst))).toEqual(['wijn-1', 'Hier begint het.'])
    s = server.tik(s, '2026-11-29T19:30:00Z').staat
    expect(zoekWijn(s, 'wijn-2')?.opTafelSinds).toBe('2026-11-29T19:30:00Z')
  })

  it('een wijn die Marc eerder neerzette, komt op zijn tijd niet nog eens', () => {
    let s = server.kondigAan(vanzelf(), 'lijst-49', NU)
    s = server.tik(s, VAN).staat
    s = server.zetOpTafel(s, 'wijn-2', '2026-11-29T18:45:00Z')
    s = server.tik(s, '2026-11-29T19:30:00Z').staat
    expect(s.feed.filter((f) => f.soort === 'wijn' && f.wijnId === 'wijn-2')).toHaveLength(1)
    expect(zoekWijn(s, 'wijn-2')?.opTafelSinds).toBe('2026-11-29T18:45:00Z')
  })

  it('na "Ik doe het zelf" gebeurt er niets meer vanzelf', () => {
    let s = server.kondigAan(vanzelf(), 'lijst-49', NU)
    s = server.tik(s, VAN).staat
    s = server.doeHetZelf(s)
    expect(s.lijst.vanzelf).toBeUndefined()
    expect(zoekWijn(s, 'wijn-1')?.opTafelGepland).toBe(VAN)
    expect(zoekWijn(s, 'wijn-2')?.opTafelGepland).toBeUndefined()
    // Voor het einde: op openTot sluit de klok de avond, zoals altijd. (teDoen kan hier waar zijn door de veiling.)
    const laat = '2026-11-29T20:45:00Z'
    expect(server.tik(s, laat).staat.lijst.wijnen.filter((w) => w.opTafelSinds)).toHaveLength(1)
  })

  it('een wijn zonder flessen komt niet vanzelf op tafel', () => {
    let s = server.kondigAan(vanzelf(), 'lijst-49', NU)
    s = { ...s, lijst: { ...s.lijst, wijnen: s.lijst.wijnen.map((w) => (w.wijnId === 'wijn-1' ? { ...w, voorraad: 0 } : w)) } }
    s = server.tik(s, VAN).staat
    expect(zoekWijn(s, 'wijn-1')?.opTafelSinds).toBeUndefined()
  })

  it('een avond zonder vanzelf opent niet vanzelf en zet niets neer', () => {
    let s = server.wijzigConcept(vanzelf(), 'lijst-49', { vanzelf: false })
    s = server.kondigAan(s, 'lijst-49', NU)
    expect(s.lijst.vanzelf).toBeUndefined()
    expect(server.teDoen(s, '2026-11-29T20:45:00Z')).toBe(false)
    expect(server.tik(s, '2026-11-29T20:45:00Z').staat.lijst.fase).toBe('aangekondigd')
  })
})

describe('vanzelf plannen (roadmap 30, stap D)', () => {
  const AANGEMAAKT = '2026-11-19T18:00:00Z'
  // Zondag 22 november, 19:00 in Nederland. Het voorstel is voor donderdag 26 november.
  const NU = '2026-11-22T18:00:00Z'
  const MORGEN = '2026-11-23T18:00:00Z'
  const ZIN = 'Voorbeeldzin: donderdag {wijnen}.'
  /** De telling en de huisregels aan, op Doe maar met een zin, en de avond van nu gesloten. */
  function doeMaar(stand: 'doe-maar' | 'vraag' = 'doe-maar'): ServerStaat {
    let s: ServerStaat = { ...beginServer(), voorraad: server.voorbeeldVoorraad(AANGEMAAKT, true) }
    s = server.zetHuisregels(s, { ...server.huisregelsVan(s), aan: true, stand, aankondiging: ZIN })
    return server.sluitLijst(s, NU).staat
  }
  const voorstel = (s: ServerStaat, vanzelf = true) => server.stelVoor(s, { lijstId: 'lijst-v', nu: NU, vanzelf }).staat
  const concept = (s: ServerStaat) => server.zoekConcept(s, 'lijst-v')!

  it('zonder de schakelaar plant het voorstel geen aankondiging, en doet de klok niets', () => {
    const s = server.stelVoor(doeMaar(), { lijstId: 'lijst-v', nu: NU }).staat
    expect(concept(s).kondigAanOp).toBeUndefined()
    expect(server.teDoen(s, '2026-11-30T12:00:00Z')).toBe(false)
    expect(server.tik(s, MORGEN).staat.lijst.lijstId).not.toBe('lijst-v')
  })

  it('met Vraag mij eerst plant het voorstel niets', () => {
    expect(concept(voorstel(doeMaar('vraag'))).kondigAanOp).toBeUndefined()
  })

  it('met Doe maar: de melding nu, een dag later kondigt de klok aan met de zin en de namen', () => {
    const s = voorstel(doeMaar())
    expect(concept(s)).toMatchObject({ meldingOp: NU, kondigAanOp: MORGEN })
    expect(server.redenenVoorVanzelf(s, concept(s), MORGEN, true)).toEqual([])
    // Een minuut te vroeg: niets.
    expect(server.kondigVanzelf(s, '2026-11-23T17:59:00Z', true)[0]).toBe(s)
    const [na, melding] = server.kondigVanzelf(s, MORGEN, true)
    expect(na.lijst).toMatchObject({ lijstId: 'lijst-v', fase: 'aangekondigd', aangekondigdDoor: 'taak', meldingOp: NU, aankondigingOp: MORGEN })
    expect(na.lijst.inleiding).toMatch(/^Voorbeeldzin: donderdag Albariño, .+ en .+\.$/)
    expect(na.lijst.inleiding).not.toContain('{wijnen}')
    expect(server.zoekConcept(na, 'lijst-v')).toBeUndefined()
    expect(melding?.kop).toBe('Aangekondigd')
    // Nog een keer doet niets: het concept is er niet meer.
    expect(server.kondigVanzelf(na, MORGEN, true)[0]).toBe(na)
  })

  it('een inleiding die Marc zelf schreef, blijft', () => {
    let s = voorstel(doeMaar())
    s = server.wijzigConcept(s, 'lijst-v', { inleiding: 'Eigen woorden.' })
    expect(server.kondigVanzelf(s, MORGEN, true)[0].lijst.inleiding).toBe('Eigen woorden.')
  })

  it('Houd tegen: het concept blijft, de klok doet niets, de stand gaat terug naar Vraag mij eerst', () => {
    let s = server.houdTegen(voorstel(doeMaar()), 'lijst-v', '2026-11-23T09:00:00Z')
    expect(concept(s).tegengehouden).toBe('2026-11-23T09:00:00Z')
    expect(concept(s).kondigAanOp).toBeUndefined()
    expect(server.huisregelsVan(s)).toMatchObject({ stand: 'vraag', terugGezet: { reden: 'tegengehouden', op: '2026-11-23T09:00:00Z' } })
    expect(server.kondigVanzelf(s, MORGEN, true)[0]).toBe(s)
    // Nog een keer tegenhouden doet niets; zelf aankondigen kan.
    expect(server.houdTegen(s, 'lijst-v', MORGEN)).toBe(s)
    s = server.kondigAan(s, 'lijst-v', MORGEN)
    expect(s.lijst).toMatchObject({ lijstId: 'lijst-v', aangekondigdDoor: 'marc' })
  })

  it('een kaart die na het voorstel opnieuw geteld is: niet aankondigen, de reden, en terug naar Vraag mij eerst', () => {
    let s = voorstel(doeMaar())
    s = server.wijzigKaart(s, 'kaart-montepulciano', { flessen: 3 }, '2026-11-23T10:00:00Z')
    const [na, melding] = server.kondigVanzelf(s, MORGEN, true)
    expect(na.lijst.lijstId).not.toBe('lijst-v')
    expect(concept(na)).toMatchObject({ nietVanzelf: { op: MORGEN, redenen: ['kaart_veranderd'] } })
    expect(concept(na).kondigAanOp).toBeUndefined()
    expect(server.huisregelsVan(na)).toMatchObject({ stand: 'vraag', terugGezet: { reden: 'kaart_veranderd' } })
    expect(melding?.kop).toBe('Niet aangekondigd')
  })

  it('een andere avond die open is: niet aankondigen, maar de stand blijft', () => {
    let s: ServerStaat = { ...beginServer(), voorraad: server.voorbeeldVoorraad(AANGEMAAKT, true) }
    s = server.zetHuisregels(s, { ...server.huisregelsVan(s), aan: true, stand: 'doe-maar', aankondiging: ZIN })
    s = voorstel(s)
    // De avond van nu is nog aangekondigd: zet hem een dag later, zodat hij nog niet gesloten is.
    s = { ...s, lijst: { ...s.lijst, status: 'open', fase: 'aangekondigd' } }
    const [na] = server.kondigVanzelf(s, MORGEN, true)
    expect(concept(na).nietVanzelf?.redenen).toEqual(['andere_avond'])
    expect(server.huisregelsVan(na).stand).toBe('doe-maar')
  })

  it('in de rust schuift de klok de aankondiging op naar 9:00', () => {
    const s = voorstel(doeMaar())
    // Maandag 23 november, 22:00 in Nederland: de browser was dicht toen het moment kwam.
    const [na] = server.kondigVanzelf(s, '2026-11-23T21:00:00Z', true)
    expect(concept(na).kondigAanOp).toBe('2026-11-24T08:00:00Z')
    expect(na.lijst.lijstId).not.toBe('lijst-v')
  })

  it('een korter voorstel gaat nooit vanzelf', () => {
    let s = doeMaar()
    s = server.zetHuisregels(s, { ...server.huisregelsVan(s), aantalWijnen: 9, minimumWijnen: 4, mix: { wit: 1, 'rosé': 1, rood: 7 } })
    const c = concept(voorstel(s))
    expect(c.voorstel?.tekort).toBeDefined()
    expect(c.kondigAanOp).toBeUndefined()
  })

  it('opnieuw tellen na een avond, op een kaart van die avond: terug naar Vraag mij eerst', () => {
    const s = server.kondigVanzelf(voorstel(doeMaar()), MORGEN, true)[0]
    const dicht = server.sluitLijst(s, '2026-11-26T21:00:00Z').staat
    expect(server.huisregelsVan(dicht).stand).toBe('doe-maar')
    const na = server.wijzigKaart(dicht, 'kaart-montepulciano', { flessen: 20 }, '2026-11-27T10:00:00Z')
    expect(server.huisregelsVan(na)).toMatchObject({ stand: 'vraag', terugGezet: { reden: 'telling_klopte_niet', op: '2026-11-27T10:00:00Z' } })
    // Een kaart die niet op de avond stond, verandert de stand niet.
    expect(server.huisregelsVan(server.wijzigKaart(dicht, 'kaart-wijn-f', { flessen: 20 }, '2026-11-27T10:00:00Z')).stand).toBe('doe-maar')
  })
})
