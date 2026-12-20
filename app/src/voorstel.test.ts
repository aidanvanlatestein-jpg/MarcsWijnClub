// Het voorstel (onderwerp 30, stap B). De regel zelf staat in de gedeelde gevallen (gedeeld.test.ts); hier de teksten
// voor Marc en wat alleen de web-app doet.
import { describe, expect, it } from 'vitest'
import { VOORBEELD_HUISREGELS } from './huisregels'
import { magMee, REDEN_TEKST, stelVoor, tekortTekst } from './voorstel'

describe('het voorstel', () => {
  it('elke reden heeft een zin voor Marc', () => {
    expect(Object.keys(REDEN_TEKST).sort()).toEqual(['ligt_het_langst', 'restant', 'voorkeur', 'vult_de_mix'])
    expect(REDEN_TEKST.ligt_het_langst).toBe('Ligt er het langst')
    expect(REDEN_TEKST.voorkeur).toBe('Jij wilde deze erop')
  })

  it('het tekort in gewone taal', () => {
    expect(tekortTekst({ nodig: 6, gevonden: 3, kleuren: { wit: 1, rood: 2 } }, true)).toEqual([
      'Er liggen maar drie wijnen klaar die mee kunnen. Je wilde er zes.',
      'Er mist één wit en twee rood.',
      'Dat is te weinig voor een voorstel. Vul de voorraad aan, of plan de avond zelf.',
    ])
    expect(tekortTekst({ nodig: 5, gevonden: 1, kleuren: { bubbels: 1, wit: 1, rood: 2 } }, false)).toEqual([
      'Er ligt maar één wijn klaar die mee kan. Je wilde er vijf.',
      'Er mist één bubbels, één wit en twee rood.',
    ])
    expect(tekortTekst({ nodig: 5, gevonden: 0, kleuren: {} }, true)[0]).toBe('Er ligt geen wijn klaar die mee kan. Je wilde er vijf.')
  })

  it('een kaart die niet telt, kan niet mee', () => {
    const k = { kaartId: 'k', aangemaakt: '2026-10-01T09:00:00Z', kleur: 'rood', prijs: 1200, foto: '/x.jpg', tekst: 'Voorbeeld.' }
    expect(magMee(k, VOORBEELD_HUISREGELS, '2026-12-20T10:00:00Z')).toBe(false)
    expect(magMee({ ...k, flessen: 6 }, VOORBEELD_HUISREGELS, '2026-12-20T10:00:00Z')).toBe(true)
    expect(stelVoor([k], VOORBEELD_HUISREGELS, null, '2026-12-20T10:00:00Z').wijnen).toEqual([])
  })
})
