// De huisregels (onderwerp 30, stap B): de tijd van Nederland en brengen en halen. De controle zelf staat in de gedeelde
// gevallen (gedeeld.test.ts).
import { describe, expect, it } from 'vitest'
import { controleerHuisregels, leveringVoor, utcVanNederland, VOORBEELD_HUISREGELS, volgendeAvond } from './huisregels'

describe('huisregels', () => {
  it('de huisregels van het voorbeeld kloppen en staan uit', () => {
    expect(controleerHuisregels(VOORBEELD_HUISREGELS)).toEqual({ huisregels: VOORBEELD_HUISREGELS })
    expect(VOORBEELD_HUISREGELS.aan).toBe(false)
  })

  it('rekent Nederlandse tijd om naar UTC, in de winter en in de zomer', () => {
    expect(utcVanNederland(2026, 12, 24, 19, 30)).toBe('2026-12-24T18:30:00Z')
    expect(utcVanNederland(2026, 7, 2, 19, 30)).toBe('2026-07-02T17:30:00Z')
  })

  it('de volgende vaste avond is de eerstvolgende weekdag die nog moet beginnen', () => {
    const r = { weekdag: 'donderdag', begintijd: '19:30' } as const
    // Zondag 20 december: donderdag 24 december.
    expect(volgendeAvond(r, '2026-12-20T10:00:00Z')).toBe('2026-12-24T18:30:00Z')
    // Donderdag zelf, voor het begin: dezelfde dag. Na het begin: een week later.
    expect(volgendeAvond(r, '2026-12-24T12:00:00Z')).toBe('2026-12-24T18:30:00Z')
    expect(volgendeAvond(r, '2026-12-24T19:00:00Z')).toBe('2026-12-31T18:30:00Z')
    // In de zomer is het verschil met UTC twee uur.
    expect(volgendeAvond(r, '2026-07-01T10:00:00Z')).toBe('2026-07-02T17:30:00Z')
  })

  it('rond de wissel naar zomertijd en wintertijd', () => {
    // Zondag 28 maart 2027 gaat de klok vooruit, zondag 31 oktober 2027 terug.
    expect(volgendeAvond({ weekdag: 'zondag', begintijd: '19:30' }, '2027-03-27T12:00:00Z')).toBe('2027-03-28T17:30:00Z')
    expect(volgendeAvond({ weekdag: 'zondag', begintijd: '19:30' }, '2027-10-30T12:00:00Z')).toBe('2027-10-31T18:30:00Z')
    // Laat op de avond, vlak voor middernacht in Nederland.
    expect(volgendeAvond({ weekdag: 'zaterdag', begintijd: '23:30' }, '2027-03-27T12:00:00Z')).toBe('2027-03-27T22:30:00Z')
  })

  it('brengen twee dagen later, halen vier dagen later, in Nederlandse tijd', () => {
    expect(leveringVoor({ levering: { brengen: true, halen: true, waar: ' bij Marc in Roermond ' } }, '2026-12-24T18:30:00Z')).toEqual({
      brengen: { van: '2026-12-26T16:00:00Z', tot: '2026-12-26T18:00:00Z' },
      halen: { van: '2026-12-28T08:00:00Z', tot: '2026-12-28T10:00:00Z', waar: 'bij Marc in Roermond' },
    })
    expect(leveringVoor({ levering: { brengen: false, halen: true } }, '2026-12-24T18:30:00Z').halen?.waar).toBe('bij Marc')
    expect(leveringVoor({ levering: { brengen: true, halen: false } }, '2026-12-24T18:30:00Z').halen).toBeUndefined()
  })
})
