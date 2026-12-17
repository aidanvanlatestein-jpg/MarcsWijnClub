// Eén aanroep naar de API, met het token. Bij een 401 één keer verversen en opnieuw proberen; blijft het 401, dan
// is het lid uitgelogd. Een fout komt terug in de vorm uit het contract (fout, bericht), zonder details van het
// netwerk. Zie hoofdstuk 5 en 6 van de bouwspecificatie.
import type { Fout } from './voorbeeldserver'

/** De enige sleutel in localStorage van het inloggen: het refresh-token (inloggen.ts). Hier, zodat de app hem
 * kan zien zonder de client van Cognito te laden. */
export const SLEUTEL = 'wijnclub-sessie'

export type Uitkomst<T> = { ok: true; waarde: T } | { ok: false; fout: Fout }

/** Wat vraag() van het inloggen nodig heeft. inloggen.ts levert het; de tests vervangen het. */
export interface Sessie {
  /** Het access-token, ververst als het bijna verloopt. Zonder inloggen: undefined, en dan geeft de API 401. */
  token(): Promise<string | undefined>
  /** Een nieuw access-token, na een 401. Nee: het lid is uitgelogd of er is geen netwerk. */
  ververs(): Promise<boolean>
  /** Na een tweede 401 met een vers token. */
  uitloggen(): Promise<void>
}

export interface VraagOpties {
  /** Het begin van elk pad, uit config.json: "/api". */
  api: string
  sessie: Sessie
  doeFetch?: typeof fetch
}

export interface Verzoek {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  /** Gaat als JSON mee. */
  inhoud?: unknown
}

export const ALGEMEEN: Fout = { fout: 'fout', bericht: 'Er ging iets mis. Probeer het opnieuw.' }
export const NIET_INGELOGD: Fout = { fout: 'niet_ingelogd', bericht: 'Log opnieuw in.' }

/** Een fout van de API in de vorm van het contract. Iets anders, zoals de 401 van API Gateway zelf, wordt algemeen. */
export function leesFout(status: number, inhoud: unknown): Fout {
  if (inhoud && typeof inhoud === 'object') {
    const { fout, bericht, wijnen, redenen, minimaalVolgendBod, hoogstToegestaan } = inhoud as Record<string, unknown>
    if (typeof fout === 'string' && typeof bericht === 'string' && bericht) {
      // Alleen de velden uit contract/fout.schema.json gaan mee: welke wijnen op zijn, waarom niet aankondigen, en de grenzen van een bod.
      const lijst = (x: unknown) => (Array.isArray(x) && x.every((y) => typeof y === 'string') ? (x as string[]) : undefined)
      const getal = (x: unknown) => (Number.isInteger(x) ? (x as number) : undefined)
      const extra = { wijnen: lijst(wijnen), redenen: lijst(redenen), minimaalVolgendBod: getal(minimaalVolgendBod), hoogstToegestaan: getal(hoogstToegestaan) }
      return { fout: fout as Fout['fout'], bericht, ...Object.fromEntries(Object.entries(extra).filter(([, w]) => w !== undefined)) }
    }
  }
  return status === 401 ? NIET_INGELOGD : ALGEMEEN
}

/** Een sessie zonder inloggen: geen token, niets te verversen. */
export const ZONDER_SESSIE: Sessie = {
  token: async () => undefined,
  ververs: async () => false,
  uitloggen: async () => undefined,
}

export type Vraag = <T>(pad: string, verzoek?: Verzoek) => Promise<Uitkomst<T>>

/**
 * vraag(pad, verzoek): een fetch naar config.api met Authorization: Bearer <access-token>. Gooit nooit: een fout
 * gaat als { ok: false, fout } naar het scherm.
 */
export function maakVraag({ api, sessie, doeFetch = (...a) => fetch(...a) }: VraagOpties): Vraag {
  const basis = api.replace(/\/+$/, '')
  async function eenKeer(pad: string, { method = 'GET', inhoud }: Verzoek): Promise<Response> {
    const sleutel = await sessie.token()
    const headers: Record<string, string> = {}
    if (inhoud !== undefined) headers['Content-Type'] = 'application/json'
    if (sleutel) headers.Authorization = `Bearer ${sleutel}`
    return doeFetch(basis + pad, { method, headers, ...(inhoud !== undefined ? { body: JSON.stringify(inhoud) } : {}) })
  }
  return async function vraag<T>(pad: string, verzoek: Verzoek = {}): Promise<Uitkomst<T>> {
    try {
      let antwoord = await eenKeer(pad, verzoek)
      if (antwoord.status === 401 && (await sessie.ververs())) {
        antwoord = await eenKeer(pad, verzoek)
        // Een vers token en toch 401: het token is ingetrokken of het lid bestaat niet meer.
        if (antwoord.status === 401) await sessie.uitloggen()
      }
      const gelezen: unknown = await antwoord.json().catch(() => null)
      if (!antwoord.ok) return { ok: false, fout: leesFout(antwoord.status, gelezen) }
      if (!gelezen || typeof gelezen !== 'object') return { ok: false, fout: ALGEMEEN }
      return { ok: true, waarde: gelezen as T }
    } catch {
      return { ok: false, fout: ALGEMEEN }
    }
  }
}
