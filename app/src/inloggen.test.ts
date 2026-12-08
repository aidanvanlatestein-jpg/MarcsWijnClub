// Het inloggen via Cognito met een nagebootste client: geen AWS, geen echte adressen. Zie inloggen.ts.
import {
  GetTokensFromRefreshTokenCommand,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  RevokeTokenCommand,
} from '@aws-sdk/client-cognito-identity-provider'
import { describe, expect, it, vi } from 'vitest'
import { leesToken, maakInloggen, MARGE, MELDING, SLEUTEL, type CognitoClient, type Opslag } from './inloggen'

const NU = Date.UTC(2026, 10, 30, 19, 0, 0)
const EMAIL = 'lid-1@voorbeeld.nl'

/** Een JWT zoals Cognito hem geeft, met een verzonnen inhoud en zonder echte handtekening. */
function jwt(inhoud: Record<string, unknown>): string {
  const deel = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${deel({ alg: 'RS256', kid: 'test' })}.${deel(inhoud)}.handtekening`
}

function resultaat(n: number, { groepen = [] as string[], refresh = true, verlooptOver = 3600 } = {}) {
  const exp = Math.floor(NU / 1000) + verlooptOver
  return {
    AccessToken: jwt({ sub: 'lid-1', token_use: 'access', exp, n }),
    IdToken: jwt({ sub: 'lid-1', token_use: 'id', exp, 'cognito:groups': groepen, n }),
    ...(refresh ? { RefreshToken: `refresh-${n}` } : {}),
    ExpiresIn: verlooptOver,
    TokenType: 'Bearer',
  }
}

class Opslagje implements Opslag {
  waarden = new Map<string, string>()
  getItem(k: string) {
    return this.waarden.get(k) ?? null
  }
  setItem(k: string, w: string) {
    this.waarden.set(k, w)
  }
  removeItem(k: string) {
    this.waarden.delete(k)
  }
}

function fout(name: string): Error {
  const f = new Error('van Cognito')
  f.name = name
  return f
}

type Antwoord = (opdracht: unknown) => unknown

/** Een client die per soort opdracht antwoordt, en onthoudt wat hij kreeg. */
function nagebootst(antwoorden: Partial<Record<'start' | 'code' | 'ververs' | 'intrekken', Antwoord>>) {
  const verzonden: unknown[] = []
  const client: CognitoClient = {
    send: vi.fn(async (opdracht: unknown) => {
      verzonden.push(opdracht)
      const soort =
        opdracht instanceof InitiateAuthCommand ? 'start'
        : opdracht instanceof RespondToAuthChallengeCommand ? 'code'
        : opdracht instanceof GetTokensFromRefreshTokenCommand ? 'ververs'
        : opdracht instanceof RevokeTokenCommand ? 'intrekken'
        : 'onbekend'
      const antwoord = antwoorden[soort as keyof typeof antwoorden]
      if (!antwoord) throw new Error(`niet verwacht: ${soort}`)
      return antwoord(opdracht)
    }) as CognitoClient['send'],
  }
  return { client, verzonden }
}

function opzet(antwoorden: Parameters<typeof nagebootst>[0], { opslag = new Opslagje(), nu = () => NU } = {}) {
  const { client, verzonden } = nagebootst(antwoorden)
  const inloggen = maakInloggen({ regio: 'eu-west-1', clientId: 'client-1', client, opslag, klok: nu })
  return { inloggen, opslag, verzonden, client }
}

const CHALLENGE = { ChallengeName: 'EMAIL_OTP', Session: 'sessie-1' }

describe('code vragen', () => {
  it('start USER_AUTH met EMAIL_OTP als voorkeur', async () => {
    const { inloggen, verzonden } = opzet({ start: () => CHALLENGE })
    expect(await inloggen.vraagCode(EMAIL)).toEqual({ ok: true })
    const opdracht = verzonden[0] as InitiateAuthCommand
    expect(opdracht.input).toEqual({
      AuthFlow: 'USER_AUTH',
      ClientId: 'client-1',
      AuthParameters: { USERNAME: EMAIL, PREFERRED_CHALLENGE: 'EMAIL_OTP' },
    })
  })

  it('gaat bij een onbekend adres toch door naar de code: de app verraadt niet wie lid is', async () => {
    const { inloggen } = opzet({ start: () => { throw fout('UserNotFoundException') } })
    expect(await inloggen.vraagCode(EMAIL)).toEqual({ ok: true })
    expect(await inloggen.bevestigCode('123456')).toEqual({ ok: false, melding: MELDING.code })
  })

  it.each(['TooManyRequestsException', 'LimitExceededException'])('vraagt te wachten bij %s', async (naam) => {
    const { inloggen } = opzet({ start: () => { throw fout(naam) } })
    expect(await inloggen.vraagCode(EMAIL)).toEqual({ ok: false, melding: MELDING.wachten })
  })

  it('geeft bij een andere fout een algemene melding, zonder de foutcode van Cognito', async () => {
    const { inloggen } = opzet({ start: () => { throw new TypeError('Failed to fetch') } })
    const uit = await inloggen.vraagCode(EMAIL)
    expect(uit).toEqual({ ok: false, melding: MELDING.algemeen })
  })
})

describe('de code bevestigen', () => {
  it('logt in met een goede code: het refresh-token in localStorage, de andere tokens alleen in het geheugen', async () => {
    const r = resultaat(1)
    const { inloggen, opslag, verzonden } = opzet({ start: () => CHALLENGE, code: () => ({ AuthenticationResult: r }) })
    const gemeld = vi.fn()
    inloggen.luister(gemeld)
    await inloggen.vraagCode(EMAIL)
    expect(await inloggen.bevestigCode('48291736')).toEqual({ ok: true })
    expect((verzonden[1] as RespondToAuthChallengeCommand).input).toEqual({
      ClientId: 'client-1',
      ChallengeName: 'EMAIL_OTP',
      Session: 'sessie-1',
      ChallengeResponses: { USERNAME: EMAIL, EMAIL_OTP_CODE: '48291736' },
    })
    expect(inloggen.isIngelogd()).toBe(true)
    expect(gemeld).toHaveBeenCalled()
    expect(await inloggen.token()).toBe(r.AccessToken)
    // Alleen het refresh-token, onder één sleutel. Geen access- of id-token, geen e-mailadres.
    expect([...opslag.waarden.entries()]).toEqual([[SLEUTEL, 'refresh-1']])
  })

  it.each(['CodeMismatchException', 'ExpiredCodeException', 'NotAuthorizedException'])('zegt bij %s dat de code niet klopt', async (naam) => {
    const { inloggen, opslag } = opzet({ start: () => CHALLENGE, code: () => { throw fout(naam) } })
    await inloggen.vraagCode(EMAIL)
    expect(await inloggen.bevestigCode('000000')).toEqual({ ok: false, melding: MELDING.code })
    expect(inloggen.isIngelogd()).toBe(false)
    expect(opslag.waarden.size).toBe(0)
  })

  it('laat na een verkeerde code een tweede poging toe met dezelfde sessie', async () => {
    let poging = 0
    const { inloggen, verzonden } = opzet({
      start: () => CHALLENGE,
      code: () => {
        poging += 1
        if (poging === 1) throw fout('CodeMismatchException')
        return { AuthenticationResult: resultaat(1) }
      },
    })
    await inloggen.vraagCode(EMAIL)
    await inloggen.bevestigCode('000000')
    expect(await inloggen.bevestigCode('48291736')).toEqual({ ok: true })
    expect((verzonden[2] as RespondToAuthChallengeCommand).input.Session).toBe('sessie-1')
  })

  it('vraagt te wachten bij te veel pogingen', async () => {
    const { inloggen } = opzet({ start: () => CHALLENGE, code: () => { throw fout('TooManyFailedAttemptsException') } })
    await inloggen.vraagCode(EMAIL)
    expect(await inloggen.bevestigCode('000000')).toEqual({ ok: false, melding: MELDING.wachten })
  })

  it('zonder eerst een code te vragen klopt geen enkele code', async () => {
    const { inloggen, client } = opzet({})
    expect(await inloggen.bevestigCode('123456')).toEqual({ ok: false, melding: MELDING.code })
    expect(client.send).not.toHaveBeenCalled()
  })
})

describe('verversen', () => {
  it('ververst bij het openen met het refresh-token, en bewaart het nieuwe na rotatie', async () => {
    const opslag = new Opslagje()
    opslag.setItem(SLEUTEL, 'refresh-0')
    const { inloggen, verzonden } = opzet({ ververs: () => ({ AuthenticationResult: resultaat(1) }) }, { opslag })
    expect(inloggen.heeftSessie()).toBe(true)
    expect(inloggen.isIngelogd()).toBe(false)
    expect(await inloggen.ververs()).toBe(true)
    expect((verzonden[0] as GetTokensFromRefreshTokenCommand).input).toEqual({ RefreshToken: 'refresh-0', ClientId: 'client-1' })
    expect(inloggen.isIngelogd()).toBe(true)
    expect([...opslag.waarden.entries()]).toEqual([[SLEUTEL, 'refresh-1']])
  })

  it('houdt het refresh-token als Cognito geen nieuw geeft', async () => {
    const opslag = new Opslagje()
    opslag.setItem(SLEUTEL, 'refresh-0')
    const { inloggen } = opzet({ ververs: () => ({ AuthenticationResult: resultaat(1, { refresh: false }) }) }, { opslag })
    expect(await inloggen.ververs()).toBe(true)
    expect(opslag.getItem(SLEUTEL)).toBe('refresh-0')
  })

  it('ververst één keer tegelijk', async () => {
    const opslag = new Opslagje()
    opslag.setItem(SLEUTEL, 'refresh-0')
    const { inloggen, client } = opzet({ ververs: () => ({ AuthenticationResult: resultaat(1) }) }, { opslag })
    expect(await Promise.all([inloggen.ververs(), inloggen.ververs(), inloggen.token()])).toEqual([true, true, expect.any(String)])
    expect(client.send).toHaveBeenCalledTimes(1)
  })

  it('ververst als het access-token binnen 5 minuten verloopt', async () => {
    let nu = NU
    const opslag = new Opslagje()
    let n = 0
    const { inloggen, client } = opzet(
      { start: () => CHALLENGE, code: () => ({ AuthenticationResult: resultaat(1) }), ververs: () => ({ AuthenticationResult: resultaat((n += 1) + 1, { verlooptOver: 7200 }) }) },
      { opslag, nu: () => nu },
    )
    await inloggen.vraagCode(EMAIL)
    await inloggen.bevestigCode('48291736')
    const eerste = await inloggen.token()
    nu = NU + 3600 * 1000 - MARGE - 1000
    expect(await inloggen.token()).toBe(eerste)
    expect(client.send).toHaveBeenCalledTimes(2)
    nu = NU + 3600 * 1000 - MARGE + 1000
    const tweede = await inloggen.token()
    expect(tweede).not.toBe(eerste)
    expect(leesToken(tweede!).n).toBe(2)
    expect(client.send).toHaveBeenCalledTimes(3)
  })

  it.each(['NotAuthorizedException', 'RefreshTokenReuseException'])('logt uit als Cognito het refresh-token afwijst (%s)', async (naam) => {
    const opslag = new Opslagje()
    opslag.setItem(SLEUTEL, 'refresh-0')
    const { inloggen } = opzet({ ververs: () => { throw fout(naam) } }, { opslag })
    expect(await inloggen.ververs()).toBe(false)
    expect(inloggen.isIngelogd()).toBe(false)
    expect(inloggen.heeftSessie()).toBe(false)
    expect(opslag.waarden.size).toBe(0)
  })

  it('houdt zonder netwerk het refresh-token voor de volgende keer', async () => {
    const opslag = new Opslagje()
    opslag.setItem(SLEUTEL, 'refresh-0')
    const { inloggen } = opzet({ ververs: () => { throw new TypeError('Failed to fetch') } }, { opslag })
    expect(await inloggen.ververs()).toBe(false)
    expect(inloggen.isIngelogd()).toBe(false)
    expect(opslag.getItem(SLEUTEL)).toBe('refresh-0')
  })

  it('zonder refresh-token is er niets te verversen', async () => {
    const { inloggen, client } = opzet({})
    expect(await inloggen.ververs()).toBe(false)
    expect(await inloggen.token()).toBeUndefined()
    expect(client.send).not.toHaveBeenCalled()
  })
})

describe('uitloggen', () => {
  async function ingelogd(intrekken: Antwoord) {
    const o = opzet({ start: () => CHALLENGE, code: () => ({ AuthenticationResult: resultaat(1) }), intrekken })
    await o.inloggen.vraagCode(EMAIL)
    await o.inloggen.bevestigCode('48291736')
    return o
  }

  it('trekt het refresh-token in en vergeet het', async () => {
    const { inloggen, opslag, verzonden } = await ingelogd(() => ({}))
    await inloggen.uitloggen()
    expect((verzonden[2] as RevokeTokenCommand).input).toEqual({ Token: 'refresh-1', ClientId: 'client-1' })
    expect(inloggen.isIngelogd()).toBe(false)
    expect(await inloggen.token()).toBeUndefined()
    expect(opslag.waarden.size).toBe(0)
  })

  it('logt zonder netwerk toch lokaal uit', async () => {
    const { inloggen, opslag } = await ingelogd(() => { throw new TypeError('Failed to fetch') })
    await expect(inloggen.uitloggen()).resolves.toBeUndefined()
    expect(inloggen.isIngelogd()).toBe(false)
    expect(opslag.waarden.size).toBe(0)
  })
})

describe('isBeheer', () => {
  it.each([
    [['beheer'], true],
    [['leden', 'beheer'], true],
    [[], false],
    [['beheerders'], false],
  ])('leest cognito:groups %j uit het id-token', async (groepen, verwacht) => {
    const { inloggen } = opzet({ start: () => CHALLENGE, code: () => ({ AuthenticationResult: resultaat(1, { groepen }) }) })
    expect(inloggen.isBeheer()).toBe(false)
    await inloggen.vraagCode(EMAIL)
    await inloggen.bevestigCode('48291736')
    expect(inloggen.isBeheer()).toBe(verwacht)
  })

  it('leest een kapot token als geen inhoud', () => {
    expect(leesToken('kapot')).toEqual({})
  })
})

describe('de console', () => {
  it('schrijft nooit iets naar de console, ook niet bij fouten', async () => {
    const spionnen = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    const { inloggen } = opzet({
      start: () => CHALLENGE,
      code: () => { throw fout('CodeMismatchException') },
      ververs: () => { throw new TypeError('Failed to fetch') },
      intrekken: () => { throw new TypeError('Failed to fetch') },
    })
    await inloggen.vraagCode(EMAIL)
    await inloggen.bevestigCode('000000')
    await inloggen.ververs()
    await inloggen.uitloggen()
    for (const spion of spionnen) {
      expect(spion).not.toHaveBeenCalled()
      spion.mockRestore()
    }
  })
})
