// Inloggen via Cognito met een code per e-mail (hoofdstuk 6 van de bouwspecificatie). Alle omgang met Cognito
// en de tokens staat hier, met een client die de tests kunnen vervangen. Inloggen wordt niet zelf gebouwd: de
// officiële client van AWS praat het protocol, wij schrijven alleen de stappen van het scherm en het bewaren.
//
// Waar de tokens staan (punt C1 in docs/beveiliging.md):
// - het refresh-token in localStorage, onder één vaste sleutel, zodat een lid een jaar ingelogd blijft;
// - het access- en id-token alleen in het geheugen.
// Een strenge Content-Security-Policy (punt B6) houdt vreemde scripts weg die bij localStorage kunnen.
//
// Nooit een token, een e-mailadres of een foutcode van Cognito in de console of op het scherm.
import {
  CognitoIdentityProviderClient,
  GetTokensFromRefreshTokenCommand,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  RevokeTokenCommand,
} from '@aws-sdk/client-cognito-identity-provider'

import { SLEUTEL } from './api'

export { SLEUTEL }
/** Zo lang voor het verlopen ververst de app het access-token al. */
export const MARGE = 5 * 60 * 1000

export const MELDING = {
  code: 'Deze code klopt niet of is verlopen. Vraag een nieuwe aan.',
  wachten: 'Even wachten, probeer het over een paar minuten opnieuw.',
  algemeen: 'Er ging iets mis. Probeer het opnieuw.',
} as const

export type Uitslag = { ok: true } | { ok: false; melding: string }

/** Wat de app van Cognito vraagt. De echte client of een nagebootste in de tests. */
export interface CognitoClient {
  send(opdracht: InitiateAuthCommand | RespondToAuthChallengeCommand | GetTokensFromRefreshTokenCommand | RevokeTokenCommand): Promise<unknown>
}

/** localStorage, of een vervanger in de tests. */
export type Opslag = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface InloggenOpties {
  regio: string
  clientId: string
  client?: CognitoClient
  opslag?: Opslag | null
  /** Milliseconden sinds 1970. */
  klok?: () => number
}

export interface Inloggen {
  /** Stap 1: InitiateAuth met USER_AUTH en EMAIL_OTP. Een onbekend adres gaat ook door naar de code. */
  vraagCode(email: string): Promise<Uitslag>
  /** Stap 2: RespondToAuthChallenge met de code. Pas bij ja is het lid binnen. */
  bevestigCode(code: string): Promise<Uitslag>
  /** Nieuwe tokens met het refresh-token. Nee: uitgelogd, of geen netwerk (dan blijft het refresh-token staan). */
  ververs(): Promise<boolean>
  /** Het refresh-token intrekken en vergeten. Zonder netwerk toch lokaal uitgelogd. */
  uitloggen(): Promise<void>
  /** Het access-token voor de API, ververst als het binnen 5 minuten verloopt. */
  token(): Promise<string | undefined>
  isIngelogd(): boolean
  /** Alleen om het beheer te tonen: cognito:groups uit het id-token. De API controleert de groep zelf. */
  isBeheer(): boolean
  /** Staat er een refresh-token? Dan kan de app bij het openen meteen naar binnen. */
  heeftSessie(): boolean
  /** Wordt aangeroepen als het lid in- of uitlogt. Geeft een functie terug om te stoppen. */
  luister(fn: () => void): () => void
}

interface Tokens {
  access: string
  id: string
  /** Wanneer het access-token verloopt, in milliseconden. */
  verloopt: number
}

interface Resultaat {
  AccessToken?: string
  IdToken?: string
  RefreshToken?: string
  ExpiresIn?: number
}

/** De inhoud van een JWT, zonder controle: alleen voor het scherm. De API controleert het token. */
export function leesToken(token: string): Record<string, unknown> {
  try {
    const deel = token.split('.')[1] ?? ''
    const base64 = deel.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(deel.length / 4) * 4, '=')
    const tekst = new TextDecoder().decode(Uint8Array.from(atob(base64), (t) => t.charCodeAt(0)))
    const inhoud: unknown = JSON.parse(tekst)
    return inhoud && typeof inhoud === 'object' ? (inhoud as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const CODE_FOUT = new Set(['CodeMismatchException', 'ExpiredCodeException', 'NotAuthorizedException'])
const WACHT_FOUT = new Set(['TooManyRequestsException', 'LimitExceededException', 'TooManyFailedAttemptsException'])
/** Cognito zegt nee tegen het refresh-token: ingetrokken, verlopen of het lid bestaat niet meer. */
const AFGEWEZEN = new Set(['NotAuthorizedException', 'UserNotFoundException', 'RefreshTokenReuseException'])

function naam(fout: unknown): string {
  return fout && typeof fout === 'object' && 'name' in fout && typeof fout.name === 'string' ? fout.name : ''
}

function standaardOpslag(): Opslag | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function maakInloggen({ regio, clientId, client, opslag = standaardOpslag(), klok = Date.now }: InloggenOpties): Inloggen {
  const cognito: CognitoClient = client ?? new CognitoIdentityProviderClient({ region: regio })
  let tokens: Tokens | null = null
  let sessie: { email: string; session: string } | null = null
  let bezig: Promise<boolean> | null = null
  const luisteraars = new Set<() => void>()
  const meld = () => luisteraars.forEach((fn) => fn())

  const lees = (): string | null => {
    try {
      return opslag?.getItem(SLEUTEL) ?? null
    } catch {
      return null
    }
  }
  const bewaar = (refresh: string | null) => {
    try {
      if (refresh) opslag?.setItem(SLEUTEL, refresh)
      else opslag?.removeItem(SLEUTEL)
    } catch {
      // Geen opslag (privévenster): het lid blijft ingelogd tot de pagina sluit.
    }
  }
  const neem = (r: Resultaat | undefined): boolean => {
    if (!r?.AccessToken || !r.IdToken) return false
    const exp = leesToken(r.AccessToken).exp
    const verloopt = typeof exp === 'number' ? exp * 1000 : klok() + (r.ExpiresIn ?? 3600) * 1000
    tokens = { access: r.AccessToken, id: r.IdToken, verloopt }
    if (r.RefreshToken) bewaar(r.RefreshToken)
    meld()
    return true
  }
  const vergeet = () => {
    const was = tokens !== null || lees() !== null
    tokens = null
    sessie = null
    bewaar(null)
    if (was) meld()
  }

  async function doeVervers(): Promise<boolean> {
    const refresh = lees()
    if (!refresh) {
      if (tokens) vergeet()
      return false
    }
    try {
      const antwoord = (await cognito.send(new GetTokensFromRefreshTokenCommand({ RefreshToken: refresh, ClientId: clientId }))) as {
        AuthenticationResult?: Resultaat
      }
      if (neem(antwoord.AuthenticationResult)) return true
      vergeet()
      return false
    } catch (fout) {
      // Cognito zegt nee: uitgelogd. Geen netwerk: nu niet binnen, maar het refresh-token blijft voor de volgende keer.
      if (AFGEWEZEN.has(naam(fout))) vergeet()
      else if (tokens) {
        tokens = null
        meld()
      }
      return false
    }
  }

  function ververs(): Promise<boolean> {
    // Eén verversing tegelijk: met rotatie maakt elke verversing het vorige refresh-token ongeldig.
    bezig ??= doeVervers().finally(() => {
      bezig = null
    })
    return bezig
  }

  return {
    async vraagCode(email) {
      sessie = null
      try {
        const antwoord = (await cognito.send(
          new InitiateAuthCommand({
            AuthFlow: 'USER_AUTH',
            ClientId: clientId,
            AuthParameters: { USERNAME: email, PREFERRED_CHALLENGE: 'EMAIL_OTP' },
          }),
        )) as { ChallengeName?: string; Session?: string }
        if (antwoord.ChallengeName === 'EMAIL_OTP' && antwoord.Session) sessie = { email, session: antwoord.Session }
        return { ok: true }
      } catch (fout) {
        const n = naam(fout)
        if (WACHT_FOUT.has(n)) return { ok: false, melding: MELDING.wachten }
        // Een onbekend adres verraadt niets: het scherm gaat door naar de code, die dan niet klopt.
        if (n === 'UserNotFoundException' || n === 'NotAuthorizedException') return { ok: true }
        return { ok: false, melding: MELDING.algemeen }
      }
    },

    async bevestigCode(code) {
      if (!sessie) return { ok: false, melding: MELDING.code }
      try {
        const antwoord = (await cognito.send(
          new RespondToAuthChallengeCommand({
            ClientId: clientId,
            ChallengeName: 'EMAIL_OTP',
            Session: sessie.session,
            ChallengeResponses: { USERNAME: sessie.email, EMAIL_OTP_CODE: code },
          }),
        )) as { AuthenticationResult?: Resultaat; Session?: string }
        if (neem(antwoord.AuthenticationResult)) {
          sessie = null
          return { ok: true }
        }
        if (antwoord.Session) sessie = { ...sessie, session: antwoord.Session }
        return { ok: false, melding: MELDING.algemeen }
      } catch (fout) {
        const n = naam(fout)
        if (WACHT_FOUT.has(n)) return { ok: false, melding: MELDING.wachten }
        if (CODE_FOUT.has(n)) return { ok: false, melding: MELDING.code }
        return { ok: false, melding: MELDING.algemeen }
      }
    },

    ververs,

    async uitloggen() {
      const refresh = lees()
      vergeet()
      if (!refresh) return
      try {
        await cognito.send(new RevokeTokenCommand({ Token: refresh, ClientId: clientId }))
      } catch {
        // Zonder netwerk toch uitgelogd: het token staat nergens meer in deze browser.
      }
    },

    async token() {
      if (tokens && tokens.verloopt - klok() > MARGE) return tokens.access
      if (!lees()) return tokens && tokens.verloopt > klok() ? tokens.access : undefined
      await ververs()
      return tokens?.access
    },

    isIngelogd: () => tokens !== null,

    isBeheer() {
      if (!tokens) return false
      const groepen = leesToken(tokens.id)['cognito:groups']
      return Array.isArray(groepen) && groepen.includes('beheer')
    },

    heeftSessie: () => lees() !== null,

    luister(fn) {
      luisteraars.add(fn)
      return () => {
        luisteraars.delete(fn)
      }
    },
  }
}
