import { Pencil } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

// Velden en blokken van het beheer, gedeeld door Nieuwe fles, De avond, Voorraad, Plannen en Namens een lid.

/** Een herkend veld op wit papier: label links, de waarde rechts, met een potlood. */
export function Veld({ label, waarde, onWijzig, invoer, voor, na, twijfel = false }: {
  label: string
  waarde: string
  onWijzig: (w: string) => void
  invoer?: 'numeric' | 'decimal'
  voor?: string
  na?: string
  twijfel?: boolean
}) {
  return (
    <div className={twijfel ? 'veld twijfel' : 'veld'}>
      <span>{label}{twijfel && <small>Klopt dit?</small>}</span>
      <label>
        {voor && <b>{voor}</b>}
        <input aria-label={label} value={waarde} inputMode={invoer} enterKeyHint="done" onChange={(e) => onWijzig(e.target.value)} />
        {na && waarde && <b>{na}</b>}
        <Pencil size={16} aria-hidden />
      </label>
    </div>
  )
}

/**
 * Een keuze uit een paar woorden op het nakijkscherm, zoals de kleur of licht tot vol. Werkt als een
 * radiogroep: tikken, of de pijltjestoetsen zoals bij Keuze.
 */
export function Segmenten<T extends string>({ label, opties, gekozen, onKies, twijfel = false }: {
  label: string
  opties: T[]
  gekozen: T | ''
  onKies: (w: T) => void
  twijfel?: boolean
}) {
  const toets = (e: KeyboardEvent<HTMLDivElement>) => {
    const richting = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!richting) return
    e.preventDefault()
    const nu = opties.indexOf(gekozen as T)
    const volgende = opties[nu < 0 ? (richting > 0 ? 0 : opties.length - 1) : (nu + richting + opties.length) % opties.length]
    onKies(volgende)
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-id="${CSS.escape(volgende)}"]`)?.focus()
  }
  return (
    <div className={twijfel ? 'veld segment-veld twijfel' : 'veld segment-veld'}>
      <span>{label}{twijfel && <small>Klopt dit?</small>}</span>
      {/* oxlint-disable-next-line jsx-a11y/interactive-supports-focus -- de focus gaat naar de gekozen optie (roving tabindex) */}
      <div className="segmenten" role="radiogroup" aria-label={label} onKeyDown={toets}>
        {opties.map((o, i) => {
          const aan = o === gekozen
          return (
            <button
              key={o}
              type="button"
              role="radio"
              data-id={o}
              aria-checked={aan}
              tabIndex={aan || (!gekozen && i === 0) ? 0 : -1}
              onClick={() => onKies(o)}
            >
              {o}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Een veld op zwart, zoals bij lijst of veiling: label links, de waarde groot rechts. */
export function RijVeld({ label, waarde, onWijzig, invoer, voor, plaats, groot = false, focus = false, onEnter }: {
  label: string
  waarde: string
  onWijzig: (w: string) => void
  invoer?: 'numeric' | 'decimal'
  voor?: string
  plaats?: string
  groot?: boolean
  /** Zet de cursor hier als het veld verschijnt. Na het paneel zelf, dat eerst de focus neemt (Blad). */
  focus?: boolean
  /** Enter in het veld, zoals "klaar" op het toetsenbord van de telefoon. */
  onEnter?: () => void
}) {
  const veld = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!focus) return
    const straks = window.setTimeout(() => veld.current?.focus(), 0)
    return () => window.clearTimeout(straks)
    // Alleen bij het verschijnen: daarna bepaalt Marc waar de cursor staat.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <label className={groot ? 'rij-veld groot' : 'rij-veld'}>
      <span>{label}</span>
      <span className="rij-veld-waarde">
        {voor && <b>{voor}</b>}
        <input
          ref={veld}
          value={waarde}
          inputMode={invoer}
          placeholder={plaats}
          enterKeyHint="done"
          onChange={(e) => onWijzig(e.target.value)}
          onKeyDown={onEnter && ((e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter() } })}
        />
        <Pencil size={16} aria-hidden />
      </span>
    </label>
  )
}

export function BeheerBlok({ titel, rechts, children }: { titel: string; rechts?: string; children: ReactNode }) {
  return (
    <section className="beheer-blok">
      <div className="beheer-blok-kop">
        <h2>{titel}</h2>
        {rechts && <span>{rechts}</span>}
      </div>
      {children}
    </section>
  )
}

export function Stap({ nummer, titel, children }: { nummer: string; titel: string; children: ReactNode }) {
  return (
    <section className="beheer-stap">
      <div className="beheer-stap-kop">
        <span className="stap-nummer" aria-hidden>{nummer}</span>
        <h2>{titel}</h2>
      </div>
      {children}
    </section>
  )
}
