// Het pollen van het aanbod (hoofdstuk 3, Pollen): elke 3 seconden zolang het scherm zichtbaar is, met ?sinds= en
// zonder rijen die de app al kent. Op een nagebootste klok en een nagebootste zichtbaarheid.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Aanbod, FeedRij } from './bron'
import { maakPoller, POLL_MS, type LaadStatus } from './pollen'

const AVOND = { lijstId: 'lijst-1', titel: 'Voorbeeldavond', status: 'open', openVan: '2026-11-22T18:30:00Z', openTot: '2026-11-22T21:30:00Z', levering: {}, herinnerMij: false } as const

function rij(minuut: number, n = 1): FeedRij {
  const tijdstip = `2026-11-22T18:${String(30 + minuut).padStart(2, '0')}:00Z`
  return { tijdstipId: `${tijdstip}#f${n}`, tijdstip, soort: 'bericht', tekst: `Bericht ${minuut}.${n}` }
}

/** Een nagebootste API met een feed die de test aanvult; onthoudt elke ?sinds=. */
function api() {
  const feed: FeedRij[] = [rij(0), rij(1)]
  let avond: Aanbod['avond'] = AVOND
  const sinds: (string | undefined)[] = []
  let fout = false
  const haal = vi.fn(async (s?: string): Promise<Aanbod> => {
    sinds.push(s)
    if (fout) throw new Error('Er ging iets mis.')
    const rijen = feed.filter((r) => s === undefined || r.tijdstip >= s)
    return { avond, wijnen: [], ...(rijen.length ? { feed: rijen } : {}) }
  })
  return {
    haal, sinds, feed,
    zetAvond: (a: Aanbod['avond']) => { avond = a },
    zetFout: (ja: boolean) => { fout = ja },
  }
}

function opzet(nep = api()) {
  let zichtbaar = true
  let terug: (() => void) | null = null
  const verwerkt: { aanbod: Aanbod; volledig: boolean }[] = []
  const statussen: LaadStatus[] = []
  const poller = maakPoller({
    haal: nep.haal,
    verwerk: (aanbod, volledig) => verwerkt.push({ aanbod, volledig }),
    status: (s) => statussen.push(s),
    zichtbaar: () => zichtbaar,
    bijZichtbaar: (doe) => {
      terug = doe
      return () => { terug = null }
    },
  })
  return {
    nep, poller, verwerkt, statussen,
    verberg: () => { zichtbaar = false },
    toon: () => { zichtbaar = true; terug?.() },
    luistert: () => terug !== null,
  }
}

/** Laat de klok lopen en wacht tot de beloften van de nagebootste API klaar zijn. */
async function wacht(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('het pollen van het aanbod', () => {
  it('vraagt meteen alles en daarna elke 3 seconden met ?sinds= het tijdstip van de laatste rij', async () => {
    const o = opzet()
    o.poller.start()
    await wacht(0)
    expect(o.nep.sinds).toEqual([undefined])
    expect(o.verwerkt[0].volledig).toBe(true)
    expect(o.verwerkt[0].aanbod.feed).toHaveLength(2)
    await wacht(POLL_MS)
    expect(o.nep.sinds).toEqual([undefined, rij(1).tijdstip])
    expect(o.verwerkt[1].volledig).toBe(false)
    expect(o.statussen).toEqual(['laden', 'klaar', 'klaar'])
    o.poller.stop()
  })

  it('laat rijen vallen die het al kent: sinds telt het tijdstip zelf mee', async () => {
    const o = opzet()
    o.poller.start()
    await wacht(0)
    await wacht(POLL_MS)
    // De rij van minuut 1 kwam opnieuw mee; er is niets nieuws.
    expect(o.verwerkt[1].aanbod.feed).toBeUndefined()
    // Een nieuwe rij op hetzelfde tijdstip als de laatste komt wel mee, maar één keer.
    o.nep.feed.push(rij(1, 2), rij(2))
    await wacht(POLL_MS)
    expect(o.verwerkt[2].aanbod.feed?.map((r) => r.tijdstipId)).toEqual([rij(1, 2).tijdstipId, rij(2).tijdstipId])
    await wacht(POLL_MS)
    expect(o.nep.sinds.at(-1)).toBe(rij(2).tijdstip)
    expect(o.verwerkt[3].aanbod.feed).toBeUndefined()
    o.poller.stop()
  })

  it('stopt zolang het scherm verborgen is, en vraagt meteen bij terugkomst', async () => {
    const o = opzet()
    o.poller.start()
    await wacht(0)
    o.verberg()
    await wacht(POLL_MS * 5)
    expect(o.nep.haal).toHaveBeenCalledTimes(1)
    o.toon()
    await wacht(0)
    expect(o.nep.haal).toHaveBeenCalledTimes(2)
    expect(o.nep.sinds.at(-1)).toBe(rij(1).tijdstip)
    o.poller.stop()
  })

  it('vraagt alles opnieuw als er een andere avond is', async () => {
    const o = opzet()
    o.poller.start()
    await wacht(0)
    o.nep.zetAvond({ ...AVOND, lijstId: 'lijst-2' })
    await wacht(POLL_MS)
    // Eerst met sinds; het antwoord is een andere avond, dus meteen nog eens zonder.
    expect(o.nep.sinds.slice(1)).toEqual([rij(1).tijdstip, undefined])
    expect(o.verwerkt.at(-1)?.volledig).toBe(true)
    expect(o.verwerkt.at(-1)?.aanbod.feed).toHaveLength(2)
    o.poller.stop()
  })

  it('zonder rijen in de feed blijft het alles vragen, tot er een rij is om vanaf te vragen', async () => {
    const nep = api()
    nep.feed.length = 0
    const o = opzet(nep)
    o.poller.start()
    await wacht(0)
    await wacht(POLL_MS)
    expect(nep.sinds).toEqual([undefined, undefined])
    o.poller.stop()
  })

  it('zegt fout als het eerste antwoord niet komt, en weg als het later wegvalt', async () => {
    const nep = api()
    nep.zetFout(true)
    const o = opzet(nep)
    o.poller.start()
    await wacht(0)
    expect(o.statussen).toEqual(['laden', 'fout'])
    nep.zetFout(false)
    await wacht(POLL_MS)
    nep.zetFout(true)
    await wacht(POLL_MS)
    expect(o.statussen).toEqual(['laden', 'fout', 'klaar', 'weg'])
    o.poller.stop()
  })

  it('vraagt niet twee keer tegelijk, en na stoppen niet meer', async () => {
    const o = opzet()
    o.poller.start()
    void o.poller.nu()
    void o.poller.nu()
    await wacht(0)
    expect(o.nep.haal).toHaveBeenCalledTimes(1)
    o.poller.stop()
    expect(o.luistert()).toBe(false)
    await wacht(POLL_MS * 3)
    expect(o.nep.haal).toHaveBeenCalledTimes(1)
  })
})
