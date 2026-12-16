import { adres, type BeheerTab, type Ga } from '../route'

/** De vaste ingangen van het beheer. Nieuwe fles zit onder Voorraad, Namens een lid onder Afleveren. */
const INGANGEN: { tab: BeheerTab; woord: string }[] = [
  { tab: 'avond', woord: 'De avond' },
  { tab: 'voorraad', woord: 'Voorraad' },
  { tab: 'plannen', woord: 'Plannen' },
  { tab: 'afleveren', woord: 'Afleveren' },
]

/**
 * Het menu van het beheer. Op de telefoon een rij bovenaan; bouwplan 21 maakt er vanaf 900 px een zijmenu van.
 * Het zijn echte links, zodat een nieuw tabblad of de terugknop gewoon werkt.
 */
export function BeheerMenu({ ga, huidig }: { ga: Ga; huidig: BeheerTab }) {
  return (
    <nav className="beheer-menu" aria-label="Beheer">
      {INGANGEN.map((i) => (
        <a
          key={i.tab}
          href={adres({ scherm: 'beheer', tab: i.tab })}
          aria-current={i.tab === huidig ? 'page' : undefined}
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
