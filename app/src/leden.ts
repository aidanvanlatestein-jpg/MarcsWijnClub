// Wat de schermen voor leden en het profiel beslissen, zonder React: stap 3 van het inloggen overslaan of niet, en
// het formulier van uitnodigen lezen. Zie docs/bouwspecificatie.md, hoofdstuk 5 en 6. Getoetst in leden.test.ts.
import type { LidUitnodiging, Profiel, Uitkomst } from './bron'
import { controleerAdres, leesEmail, leesNaam, MAX_NAAM } from './regels'

/** Na de code: binnen (de huidige voorwaarden zijn al bevestigd), de stap 18 of ouder, of geen lid (meer). */
export type NaProfiel = 'binnen' | 'achttien' | 'geen-lid'

export function stapNaProfiel(uit: Uitkomst<Profiel>): NaProfiel {
  if (uit.ok) return uit.waarde.magBestellen ? 'binnen' : 'achttien'
  // Zonder rij in leden: verwijderd, of buiten de app om aangemaakt. Een andere fout: de stap toch tonen; Ja probeert
  // het dan opnieuw en zegt het als het niet lukt.
  return uit.fout.fout === 'geen_lid' ? 'geen-lid' : 'achttien'
}

export interface UitnodigFormulier {
  naam: string
  email: string
  /** Het verplichte vinkje: Marc bevestigt dat het lid 18 jaar of ouder is. */
  volwassen: boolean
  straat: string
  postcode: string
  plaats: string
}

export const LEEG_FORMULIER: UitnodigFormulier = { naam: '', email: '', volwassen: false, straat: '', postcode: '', plaats: '' }

/** Het formulier als uitnodiging, of wat er nog mist. Zonder vinkje gaat er niets weg. */
export function leesUitnodiging(f: UitnodigFormulier): { ok: true; uitnodiging: LidUitnodiging } | { ok: false; fout: string } {
  const naam = leesNaam(f.naam)
  if (!naam) return { ok: false, fout: `Vul een naam in van hoogstens ${MAX_NAAM} tekens.` }
  const email = leesEmail(f.email)
  if (!email) return { ok: false, fout: 'Vul een geldig e-mailadres in.' }
  if (!f.volwassen) return { ok: false, fout: 'Vink aan dat het lid 18 jaar of ouder is.' }
  const adres = controleerAdres({ straat: f.straat, postcode: f.postcode, plaats: f.plaats })
  if (adres.fout) return { ok: false, fout: 'Het adres klopt niet: straat met huisnummer, postcode en plaats, of laat het leeg.' }
  return { ok: true, uitnodiging: { naam, email, volwassen: true, ...(adres.adres ? { adres: adres.adres } : {}) } }
}
