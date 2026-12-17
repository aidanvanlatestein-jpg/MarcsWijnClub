// De regels die ook in functions/wijnclub/domein staan, tegen dezelfde gevallen als tests/functions/test_gedeeld.py.
import { describe, expect, it } from 'vitest'
import gevallen from '../../tests/gedeeld/regels.json'
import { betaalVoor, controleerAdres, hoogsteToegestaneBod, leesEuro, leesPostcode, nieuweEindtijd, totaal, VOORWAARDEN_VERSIE, waaromNietAankondigen } from './regels'

describe('gedeelde regels', () => {
  it('elke regel in het bestand heeft een test', () => {
    const { uitleg: _, ...regels } = gevallen
    expect(Object.keys(regels).sort()).toEqual([
      'betaalVoor', 'controleerAdres', 'hoogsteToegestaneBod', 'leesEuro', 'nieuweEindtijd', 'postcode', 'totaal', 'voorwaardenVersie', 'waaromNietAankondigen',
    ])
  })

  it.each(gevallen.leesEuro)('leesEuro($invoer)', ({ invoer, centen }) => {
    expect(leesEuro(invoer)).toBe(centen)
  })

  it.each(gevallen.totaal)('totaal $centen', ({ regels, centen }) => {
    expect(totaal(regels)).toBe(centen)
  })

  it.each(gevallen.hoogsteToegestaneBod)('hoogste bod bij minimum $minimaalVolgendBod', ({ minimaalVolgendBod, hoogste }) => {
    expect(hoogsteToegestaneBod(minimaalVolgendBod)).toBe(hoogste)
  })

  it.each(gevallen.nieuweEindtijd)('eindtijd na een bod om $nu', ({ eindtijd, nu, nieuw }) => {
    expect(nieuweEindtijd(eindtijd, nu)).toBe(nieuw)
  })

  it.each(gevallen.betaalVoor)('betalen voor, soort $soort', ({ soort, aangemaakt, betaalVoor: verwacht }) => {
    expect(betaalVoor(soort as 'lijst' | 'namens' | 'bieding', aangemaakt)).toBe(verwacht)
  })

  it.each(gevallen.waaromNietAankondigen)('aankondigen: $redenen', ({ avond, andereOpen, nu, redenen }) => {
    expect(waaromNietAankondigen(avond, andereOpen, nu)).toEqual(redenen)
  })

  it('kent dezelfde versie van de voorwaarden', () => {
    expect(VOORWAARDEN_VERSIE).toBe(gevallen.voorwaardenVersie)
  })

  it.each(gevallen.postcode)('postcode $invoer', ({ invoer, postcode }) => {
    expect(leesPostcode(invoer)).toBe(postcode)
  })

  it.each(gevallen.controleerAdres)('adres %#', (geval) => {
    const uit = controleerAdres(geval.invoer)
    if ('fout' in geval && geval.fout) expect(uit.fout).toBe(true)
    else expect(uit).toEqual({ adres: 'adres' in geval ? geval.adres : null })
  })
})
