// De voorraad telt mee (voorraad.ts): een avond van klaarzetten tot sluiten, op één kaart. De losse gevallen staan in
// tests/gedeeld/regels.json en gelden ook voor functions/wijnclub/domein/voorraad.py (zie gedeeld.test.ts).
import { describe, expect, it } from 'vitest'
import { controleerTelling, leesTelInvoer, MAX_PRIJS, MAX_VOORRAAD, magKlaarzetten, naKlaarzetten, naSluiten, naWeghalen, naWijzigen, telRegel, vrij, type Telling } from './voorraad'

const met = (k: Telling, flessen: number | null): Telling => ({ ...k, flessen })
const euro = (c: number) => `€ ${(c / 100).toFixed(2).replace('.', ',')}`

describe('de voorraad telt mee', () => {
  it('een kaart die niet telt, mag alles en verandert niet', () => {
    const kaart: Telling = {}
    expect(vrij(kaart)).toBeNull()
    expect(magKlaarzetten(kaart, MAX_VOORRAAD)).toBe(true)
    expect([naKlaarzetten(kaart, 6), naWijzigen(kaart, 6, 12), naWeghalen(kaart, 6), naSluiten(kaart, 3)]).toEqual([null, null, null, null])
  })

  it('meer vragen dan er ligt, mag niet', () => {
    expect(magKlaarzetten({ flessen: 5 }, 5)).toBe(true)
    expect(magKlaarzetten({ flessen: 5 }, 6)).toBe(false)
    expect(naKlaarzetten({ flessen: 5 }, 6)).toBe(0)
  })

  it('een avond van klaarzetten tot sluiten', () => {
    let kaart: Telling = { flessen: 24, prijs: 1250 }
    kaart = met(kaart, naKlaarzetten(kaart, 12))
    expect(kaart.flessen).toBe(12)
    expect(magKlaarzetten(kaart, 18 - 12)).toBe(true)
    kaart = met(kaart, naWijzigen(kaart, 12, 18))
    expect(kaart.flessen).toBe(6)
    kaart = met(kaart, naWijzigen(kaart, 18, 10))
    expect(kaart.flessen).toBe(14)
    kaart = met(kaart, naSluiten(kaart, 3))
    expect(kaart).toEqual({ flessen: 17, prijs: 1250 })
  })

  it('een wijn van de avond halen geeft alles terug', () => {
    expect(naWeghalen({ flessen: naKlaarzetten({ flessen: 24 }, 12) }, 12)).toBe(24)
  })

  it('sluiten zonder rest verandert niets', () => {
    expect(naSluiten({ flessen: 0 }, 0)).toBe(0)
  })

  it.each([{ flessen: MAX_VOORRAAD + 1 }, { prijs: MAX_PRIJS + 1 }, { prijs: 0 }, [], null])('een telling buiten de grenzen is een fout %#', (inhoud) => {
    expect(controleerTelling(inhoud)).toEqual({ fout: true })
  })

  it('de regel bij een kaart', () => {
    expect(telRegel({ flessen: 12, prijs: 1250 }, euro)).toBe('12 flessen · € 12,50')
    expect(telRegel({ flessen: 1 }, euro)).toBe('1 fles')
    expect(telRegel({}, euro)).toBe('niet geteld')
  })
})

describe('wat Marc typt bij aantal en prijs', () => {
  it.each([
    ['', '', {}],
    ['12', '12,50', { flessen: 12, prijs: 1250 }],
    [' 0 ', '', { flessen: 0 }],
    ['999', '1000', { flessen: 999, prijs: 100_000 }],
  ])('%s en %s', (flessen, prijs, uit) => {
    expect(leesTelInvoer(flessen, prijs)).toEqual(uit)
  })

  it.each([['1000', ''], ['-1', ''], ['2,5', ''], ['twaalf', ''], ['', '0'], ['', '1000,01'], ['', 'abc']])('%s en %s is een fout', (flessen, prijs) => {
    expect(leesTelInvoer(flessen, prijs)).toHaveProperty('fout')
  })
})
