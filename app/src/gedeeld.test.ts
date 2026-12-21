// De regels die ook in functions/wijnclub/domein staan, tegen dezelfde gevallen als tests/functions/test_gedeeld.py.
import { describe, expect, it } from 'vitest'
import gevallen from '../../tests/gedeeld/regels.json'
import { geldigOver } from './bron'
import { controleerHuisregels, type Huisregels } from './huisregels'
import { controleerTelling, magKlaarzetten, naKlaarzetten, naSluiten, naWeghalen, naWijzigen, vrij, type Telling } from './voorraad'
import { drinkvenster, stelVoor, type VoorstelKaart, type VorigeAvond } from './voorstel'
import { aankondiging, controleerZin, magVanzelf, momenten, terugNaarVraag, type TerugReden, type VanzelfAvond, type VanzelfHuisregels } from './vanzelf'
import { betaalVoor, controleerAdres, hoogsteToegestaneBod, leesEuro, leesPostcode, nieuweEindtijd, totaal, verdeel, VOORWAARDEN_VERSIE, waaromNietAankondigen } from './regels'

describe('gedeelde regels', () => {
  it('elke regel in het bestand heeft een test', () => {
    const { uitleg: _, ...regels } = gevallen
    expect(Object.keys(regels).sort()).toEqual([
      'betaalVoor', 'bronAdres', 'controleerAdres', 'controleerHuisregels', 'hoogsteToegestaneBod', 'leesEuro', 'nieuweEindtijd', 'postcode', 'stelVoor', 'totaal', 'vanzelf', 'verdeel', 'voorraad', 'voorwaardenVersie', 'waaromNietAankondigen',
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

  it.each(gevallen.verdeel)('verdeel: $uitleg', ({ openVan, openTot, aantal, tijden }) => {
    expect(verdeel(openVan, openTot, aantal)).toEqual(tijden)
  })

  it('kent dezelfde versie van de voorwaarden', () => {
    expect(VOORWAARDEN_VERSIE).toBe(gevallen.voorwaardenVersie)
  })

  it.each(gevallen.postcode)('postcode $invoer', ({ invoer, postcode }) => {
    expect(leesPostcode(invoer)).toBe(postcode)
  })

  it.each(gevallen.bronAdres)('bronadres %#', ({ url, veilig }) => {
    expect(geldigOver({ tekst: 'Tekst.', bronnen: [{ titel: 'Bron', url }] }) !== undefined).toBe(veilig)
  })

  it.each(gevallen.controleerAdres)('adres %#', (geval) => {
    const verwacht = 'fout' in geval && geval.fout ? { fout: true } : { adres: 'adres' in geval ? geval.adres : null }
    expect(controleerAdres(geval.invoer)).toEqual(verwacht)
  })

  describe('voorraad', () => {
    const v = gevallen.voorraad
    const k = (kaart: object) => kaart as Telling

    it('elke voorraadregel heeft een test', () => {
      expect(Object.keys(v).sort()).toEqual(['controleerTelling', 'magKlaarzetten', 'naKlaarzetten', 'naSluiten', 'naWeghalen', 'naWijzigen', 'vrij'])
    })

    it.each(v.vrij)('vrij %#', ({ kaart, uit }) => {
      expect(vrij(k(kaart))).toBe(uit)
    })

    it.each(v.magKlaarzetten)('mag klaarzetten %#', ({ kaart, aantal, uit }) => {
      expect(magKlaarzetten(k(kaart), aantal)).toBe(uit)
    })

    it.each(v.naKlaarzetten)('na klaarzetten %#', ({ kaart, aantal, uit }) => {
      expect(naKlaarzetten(k(kaart), aantal)).toBe(uit)
    })

    it.each(v.naWijzigen)('na wijzigen %#', ({ kaart, was, wordt, uit }) => {
      expect(naWijzigen(k(kaart), was, wordt)).toBe(uit)
    })

    it.each(v.naWeghalen)('na weghalen %#', ({ kaart, aantal, uit }) => {
      expect(naWeghalen(k(kaart), aantal)).toBe(uit)
    })

    it.each(v.naSluiten)('na sluiten %#', ({ kaart, rest, uit }) => {
      expect(naSluiten(k(kaart), rest)).toBe(uit)
    })

    it.each(v.controleerTelling)('telling %#', (geval) => {
      const verwacht = 'fout' in geval && geval.fout ? { fout: true } : { telling: 'uit' in geval ? geval.uit : null }
      expect(controleerTelling(geval.invoer)).toEqual(verwacht)
    })
  })

  describe('het voorstel (onderwerp 30, stap B)', () => {
    const v = gevallen.stelVoor

    it('elke voorstelregel heeft een test', () => {
      expect(Object.keys(v).sort()).toEqual(['drinkvenster', 'voorstel'])
    })

    it.each(v.voorstel)('$naam', (geval) => {
      // Dezelfde invoer geeft hetzelfde voorstel, ook twee keer na elkaar en met de kaarten in een andere volgorde.
      const kaarten = geval.kaarten as VoorstelKaart[]
      const regels = geval.huisregels as Huisregels
      const vorige = geval.vorigeAvond as VorigeAvond | null
      const eerst = stelVoor(kaarten, regels, vorige, geval.nu)
      expect(eerst).toEqual(geval.uit)
      expect(stelVoor(kaarten, regels, vorige, geval.nu)).toEqual(eerst)
      expect(stelVoor([...kaarten].reverse(), regels, vorige, geval.nu)).toEqual(eerst)
    })

    it.each(v.drinkvenster)('drinkvenster $drinken', ({ drinken, uit }) => {
      expect(drinkvenster(drinken)).toEqual(uit)
    })

    it.each(gevallen.controleerHuisregels)('huisregels %#', (geval) => {
      const verwacht = 'fout' in geval && geval.fout ? { fout: true } : { huisregels: 'uit' in geval ? geval.uit : null }
      expect(controleerHuisregels(geval.invoer)).toEqual(verwacht)
    })
  })

  describe('vanzelf plannen (onderwerp 30, stap D)', () => {
    const v = gevallen.vanzelf

    it('elke vanzelfregel heeft een test', () => {
      expect(Object.keys(v).sort()).toEqual(['aankondiging', 'controleerZin', 'magVanzelf', 'momenten', 'terugNaarVraag'])
    })

    it.each(v.magVanzelf)('$uitleg', (geval) => {
      const uit = magVanzelf(geval.huisregels as VanzelfHuisregels, geval.avond as VanzelfAvond, geval.kaarten, {
        andereOpen: geval.andereOpen, schakelaar: geval.schakelaar, nu: geval.nu,
      })
      expect(uit).toEqual(geval.redenen)
    })

    it.each(v.momenten)('$uitleg', ({ gemaaktOp, meldingOp, kondigAanOp }) => {
      expect(momenten(gemaaktOp)).toEqual({ meldingOp, kondigAanOp })
    })

    it.each(v.aankondiging)('aankondiging %#', ({ zin, namen, uit }) => {
      expect(aankondiging(zin, namen)).toBe(uit)
    })

    it.each(v.controleerZin)('zin %#', (geval) => {
      expect(controleerZin(geval.invoer)).toBe('fout' in geval && geval.fout ? null : (geval as { uit: string }).uit)
    })

    const terug = v.terugNaarVraag as { huisregels: { stand?: string }; reden: string; nu: string; uit?: unknown; fout?: boolean }[]
    it.each(terug.filter((g) => !g.fout))('terug na $reden', (geval) => {
      expect(terugNaarVraag(geval.huisregels, geval.reden as TerugReden, geval.nu)).toEqual(geval.uit)
    })

    it.each(terug.filter((g) => g.fout))('geen terug na $reden', (geval) => {
      expect(() => terugNaarVraag(geval.huisregels, geval.reden as TerugReden, geval.nu)).toThrow()
    })
  })
})
