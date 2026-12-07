// vraag() in api.ts: het token mee, bij een 401 één keer verversen, en fouten in de vorm uit het contract.
import { describe, expect, it, vi } from 'vitest'
import { maakVraag, type Sessie } from './api'

const json = (status: number, inhoud: unknown) => new Response(JSON.stringify(inhoud), { status })

function sessie(begin = 'oud', { ververst = true } = {}) {
  let token: string | undefined = begin
  return {
    token: vi.fn(async () => token),
    ververs: vi.fn(async () => {
      if (!ververst) return false
      token = 'nieuw'
      return true
    }),
    uitloggen: vi.fn(async () => {
      token = undefined
    }),
  } satisfies Sessie
}

const headers = (f: ReturnType<typeof vi.fn>, i: number) => (f.mock.calls[i] as [string, RequestInit])[1].headers as Record<string, string>

describe('vraag', () => {
  it('stuurt het access-token mee en de inhoud als JSON', async () => {
    const doeFetch = vi.fn(async () => json(200, { ok: 1 }))
    const vraag = maakVraag({ api: '/api/', sessie: sessie(), doeFetch })
    expect(await vraag('/beheer/herken', { method: 'POST', inhoud: { bericht: 'x' } })).toEqual({ ok: true, waarde: { ok: 1 } })
    const [pad, opties] = doeFetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(pad).toBe('/api/beheer/herken')
    expect(opties).toEqual({ method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer oud' }, body: '{"bericht":"x"}' })
  })

  it('ververst bij een 401 één keer en probeert opnieuw met het nieuwe token', async () => {
    const s = sessie()
    const doeFetch = vi.fn(async (_: unknown, o?: RequestInit) =>
      (o?.headers as Record<string, string> | undefined)?.Authorization === 'Bearer nieuw' ? json(200, { ok: 1 }) : json(401, { message: 'Unauthorized' }),
    )
    expect(await maakVraag({ api: '/api', sessie: s, doeFetch: doeFetch as typeof fetch })('/aanbod')).toEqual({ ok: true, waarde: { ok: 1 } })
    expect(s.ververs).toHaveBeenCalledTimes(1)
    expect(headers(doeFetch, 1).Authorization).toBe('Bearer nieuw')
    expect(s.uitloggen).not.toHaveBeenCalled()
  })

  it('logt uit als het na het verversen nog 401 is, en probeert niet een derde keer', async () => {
    const s = sessie()
    const doeFetch = vi.fn(async () => json(401, { message: 'Unauthorized' }))
    const uit = await maakVraag({ api: '/api', sessie: s, doeFetch })('/aanbod')
    expect(uit).toEqual({ ok: false, fout: { fout: 'niet_ingelogd', bericht: 'Log opnieuw in.' } })
    expect(doeFetch).toHaveBeenCalledTimes(2)
    expect(s.ververs).toHaveBeenCalledTimes(1)
    expect(s.uitloggen).toHaveBeenCalledTimes(1)
  })

  it('probeert niet opnieuw als verversen niet lukt', async () => {
    const s = sessie('oud', { ververst: false })
    const doeFetch = vi.fn(async () => json(401, { message: 'Unauthorized' }))
    const uit = await maakVraag({ api: '/api', sessie: s, doeFetch })('/aanbod')
    expect(uit.ok).toBe(false)
    expect(doeFetch).toHaveBeenCalledTimes(1)
  })

  it('ververst niet bij een andere fout, en geeft de fout van de handler door', async () => {
    const s = sessie()
    const fout = { fout: 'geen_toegang', bericht: 'Dit kan alleen Marc.' }
    const uit = await maakVraag({ api: '/api', sessie: s, doeFetch: async () => json(403, fout) })('/beheer/herken', { method: 'POST', inhoud: {} })
    expect(uit).toEqual({ ok: false, fout })
    expect(s.ververs).not.toHaveBeenCalled()
  })

  it('gooit nooit: zonder netwerk een algemene fout', async () => {
    const uit = await maakVraag({ api: '/api', sessie: sessie(), doeFetch: async () => { throw new TypeError('Failed to fetch') } })('/aanbod')
    expect(uit).toEqual({ ok: false, fout: { fout: 'interne_fout', bericht: 'Er ging iets mis. Probeer het opnieuw.' } })
  })
})
