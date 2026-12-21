// De bouwstenen van ontwerp V10 (design-v10/DESIGN.md): de kop van het gesprek, een ballon, een regel in het midden,
// de ronde knop en de grote actie onderaan. Alleen in gebruik met de schakelaar V10.
import { ChevronLeft } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { tijd } from '../opmaak'
import { useStaat } from '../staat'
import { Avatar } from './Avond'

/**
 * Bovenaan elk scherm van het gesprek: terug, Marcs portret, "Marc Kookt" en een regel over de avond. Een tik op de
 * naam opent de pagina van Marc, met de voorwaarden en privacy. Valt de verbinding weg, dan staat dat in de regel.
 */
export function GesprekKop({ sub, onTerug, onMarc }: { sub: string; onTerug?: () => void; onMarc: () => void }) {
  const [staat] = useStaat()
  return (
    <header className="g-kop">
      {onTerug && (
        <button type="button" className="g-terug" aria-label="Terug" onClick={onTerug}>
          <ChevronLeft size={24} aria-hidden />
        </button>
      )}
      <button type="button" className="g-wie" onClick={onMarc}>
        <Avatar maat={42} />
        <span className="g-wie-tekst">
          <strong>Marc Kookt</strong>
          <span>{staat.verbinding ? sub : 'verbinding herstellen…'}</span>
          <span className="sr">, over de club, voorwaarden en privacy</span>
        </span>
      </button>
    </header>
  )
}

interface BallonProps {
  /** Marc links op grijs, jij rechts op goud. `app` ziet eruit als Marc maar is geen zin van hem, zoals de bon. */
  van?: 'marc' | 'jij' | 'app'
  /** Wanneer het bericht kwam; de tijd staat rechtsonder. */
  op?: string
  /** Een foto over de volle breedte, boven de tekst. */
  foto?: string
  /** De hoogte van de foto in px. */
  fotoHoogte?: number
  breed?: boolean
  children: ReactNode
}

export function Ballon({ van = 'marc', op, foto, fotoHoogte = 150, breed = false, children }: BallonProps) {
  return (
    <div className={`g-ballon${van === 'jij' ? ' jij' : ''}${breed ? ' breed' : ''}`}>
      {foto && <img className="g-foto" src={foto} alt="" height={fotoHoogte} style={{ height: fotoHoogte }} />}
      <div className="g-binnen">
        {van !== 'app' && <span className="sr">{van === 'jij' ? 'Jij: ' : 'Marc: '}</span>}
        {children}
        {op && <span className="g-tijd">{tijd(op)}</span>}
      </div>
    </div>
  )
}

/** Een regel in het midden van het gesprek: de dag, of wat er gebeurde. Nooit namen. */
export function Chip({ children }: { children: ReactNode }) {
  return <p className="g-chip">{children}</p>
}

interface PilProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Wit: bestellen. Goud: waar geld weggaat, en het laagste bod. Lijn: al gekozen. Grijs: de tweede keuze. */
  soort?: 'wit' | 'goud' | 'lijn' | 'grijs'
}

/** De ronde knop van V10, over de volle breedte van zijn vak. */
export function Pil({ soort = 'wit', className = '', type = 'button', ...rest }: PilProps) {
  return <button type={type} className={`g-knop ${soort} ${className}`.trim()} {...rest} />
}

/** Onderaan het scherm, binnen bereik van de duim: de ene grote knop met een regel uitleg eronder. */
export function GroteActie({ children }: { children: ReactNode }) {
  return <div className="onderkant g-actie">{children}</div>
}
