// Stap 3 van het inloggen en het formulier van uitnodigen (leden.ts).
import { describe, expect, it } from 'vitest'
import type { Profiel } from './bron'
import { LEEG_FORMULIER, leesUitnodiging, stapNaProfiel } from './leden'

const PROFIEL: Profiel = { lidId: 'lid-1', naam: 'Lid 1', email: 'lid-1@voorbeeld.nl', magBestellen: false }

describe('stap 3 na de code', () => {
  it('slaat de stap over als het lid de huidige voorwaarden al bevestigde', () => {
    expect(stapNaProfiel({ ok: true, waarde: { ...PROFIEL, magBestellen: true } })).toBe('binnen')
  })

  it('vraagt 18 of ouder als het lid nog niet bevestigde', () => {
    expect(stapNaProfiel({ ok: true, waarde: PROFIEL })).toBe('achttien')
  })

  it('zegt geen lid bij geen_lid, en toont de stap bij een andere fout', () => {
    expect(stapNaProfiel({ ok: false, fout: { fout: 'geen_lid', bericht: 'x' } })).toBe('geen-lid')
    expect(stapNaProfiel({ ok: false, fout: { fout: 'interne_fout', bericht: 'x' } })).toBe('achttien')
  })
})

describe('het formulier van uitnodigen', () => {
  const ingevuld = { ...LEEG_FORMULIER, naam: ' Lid 6 ', email: 'Lid-6@Voorbeeld.nl', volwassen: true }

  it('gaat zonder vinkje niet weg', () => {
    const uit = leesUitnodiging({ ...ingevuld, volwassen: false })
    expect(uit.ok).toBe(false)
    if (!uit.ok) expect(uit.fout).toMatch(/18 jaar/)
  })

  it('geeft de uitnodiging, zonder adres als dat leeg is', () => {
    expect(leesUitnodiging(ingevuld)).toEqual({ ok: true, uitnodiging: { naam: 'Lid 6', email: 'lid-6@voorbeeld.nl', volwassen: true } })
  })

  it('neemt een adres mee, met de postcode zoals de server hem opslaat', () => {
    const uit = leesUitnodiging({ ...ingevuld, straat: 'Voorbeeldstraat 6', postcode: '1234ab', plaats: 'Roermond' })
    expect(uit).toMatchObject({ ok: true, uitnodiging: { adres: { straat: 'Voorbeeldstraat 6', postcode: '1234 AB', plaats: 'Roermond' } } })
  })

  it.each([
    ['zonder naam', { naam: '' }],
    ['met een te lange naam', { naam: 'x'.repeat(81) }],
    ['met een fout e-mailadres', { email: 'lid-6' }],
    ['met een half adres', { straat: 'Voorbeeldstraat 6' }],
    ['met een straat zonder huisnummer', { straat: 'Voorbeeldstraat', postcode: '1234 AB', plaats: 'Roermond' }],
  ])('weigert %s', (_, anders) => {
    expect(leesUitnodiging({ ...ingevuld, ...anders }).ok).toBe(false)
  })
})
