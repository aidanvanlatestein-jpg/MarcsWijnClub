// De maat van de verkleinde foto en de ruwe controle. Het verkleinen zelf vraagt een canvas; dat toetst de
// browsertest in tests/web.
import { describe, expect, it } from 'vitest'
import { controleerKeuze, FotoFout, GEEN_FOTO, MAX_RUW, MAX_ZIJDE, nieuweMaat } from './foto'

describe('nieuweMaat', () => {
  it.each([
    [4000, 3000, 1600, 1200],
    [3000, 4000, 1200, 1600],
    [1600, 1600, 1600, 1600],
    [6000, 1000, 1600, 267],
    [1000, 6000, 267, 1600],
    [4032, 3024, 1600, 1200],
    [100000, 1, 1600, 1],
  ])('maakt van %i x %i een foto van %i x %i', (breedte, hoogte, b, h) => {
    expect(nieuweMaat(breedte, hoogte)).toEqual({ breedte: b, hoogte: h })
  })

  it('vergroot een kleine foto niet', () => {
    expect(nieuweMaat(800, 600)).toEqual({ breedte: 800, hoogte: 600 })
  })

  it('houdt de lange kant op hoogstens 1600 px', () => {
    for (const [b, h] of [[1601, 10], [10, 1601], [12345, 6789], [5000, 4999]]) {
      const maat = nieuweMaat(b, h)
      expect(Math.max(maat.breedte, maat.hoogte)).toBe(MAX_ZIJDE)
    }
  })

  it.each([[0, 100], [100, 0], [-1, 100], [Number.NaN, 100], [Number.POSITIVE_INFINITY, 100]])('weigert %s x %s', (b, h) => {
    expect(() => nieuweMaat(b, h)).toThrow(FotoFout)
  })
})

describe('controleerKeuze', () => {
  it.each([['image/jpeg', 1000], ['image/heic', 5_000_000], ['image/png', MAX_RUW]])('laat %s van %i bytes door', (type, size) => {
    expect(controleerKeuze({ type, size })).toBeNull()
  })

  it.each([['image/svg+xml', 0], ['text/html', 100], ['application/pdf', 100], ['', 100], ['image/jpeg', MAX_RUW + 1]])('weigert %s van %i bytes', (type, size) => {
    expect(controleerKeuze({ type, size })).toBe(GEEN_FOTO)
  })
})
