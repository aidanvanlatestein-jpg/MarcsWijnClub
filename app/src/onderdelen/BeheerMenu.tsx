import { adres, type BeheerTab, type Ga } from '../route'
import { VOORSTEL } from '../schakelaars'
import { Woordmerk } from './Kop'

/** De vaste ingangen van het beheer. Nieuwe fles zit onder Voorraad, Namens een lid onder Afleveren. */
const INGANGEN: { tab: BeheerTab; woord: string; alleenBreed?: boolean }[] = [
  { tab: 'avond', woord: 'De avond' },
  { tab: 'voorraad', woord: 'Voorraad' },
  { tab: 'plannen', woord: 'Plannen' },
  { tab: 'afleveren', woord: 'Afleveren' },
  // Op de telefoon past een vijfde ingang niet in de rij; daar opent Leden vanuit Afleveren.
  { tab: 'leden', woord: 'Leden', alleenBreed: true },
  // Het voorstel (onderwerp 30, stap B): op de telefoon opent Huisregels vanuit Plannen.
  ...(VOORSTEL ? [{ tab: 'huisregels' as const, woord: 'Huisregels', alleenBreed: true }] : []),
]

/**
 * Het menu van het beheer. Op de telefoon een rij bovenaan; vanaf 900 px een zijmenu links met het woordmerk
 * (app.css, "Beheer, breed"). Het zijn echte links, zodat een nieuw tabblad of de terugknop gewoon werkt.
 * Een nieuw beheerscherm voegt hier één regel toe.
 *
 * alleenBreed: op schermen die op de telefoon het hele scherm nodig hebben, zoals de camera, staat het menu
 * alleen in de brede indeling.
 */
export function BeheerMenu({ ga, huidig, alleenBreed = false }: { ga: Ga; huidig: BeheerTab; alleenBreed?: boolean }) {
  return (
    <nav className={alleenBreed ? 'beheer-menu alleen-breed' : 'beheer-menu'} aria-label="Beheer">
      <span className="beheer-menu-merk"><Woordmerk sub="Beheer" /></span>
      {INGANGEN.map((i) => (
        <a
          key={i.tab}
          href={adres({ scherm: 'beheer', tab: i.tab })}
          aria-current={i.tab === huidig ? 'page' : undefined}
          className={i.alleenBreed ? 'alleen-breed' : undefined}
          onClick={(e) => {
            e.preventDefault()
            ga({ scherm: 'beheer', tab: i.tab })
          }}
        >
          {i.woord}
        </a>
      ))}
    </nav>
  )
}
