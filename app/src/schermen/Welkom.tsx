import { ArrowUpRight, CircleCheck } from 'lucide-react'
import { useEffect, useRef, useState, type ClipboardEvent } from 'react'
import { Hoofdknop } from '../onderdelen/Knoppen'
import { Woordmerk } from '../onderdelen/Kop'
import type { Ga } from '../route'
import { onthoudAchttien, useBron, useKoppeling, useStaat, vergeetAchttien } from '../staat'
import { stapNaProfiel } from '../leden'
import { voorbeeldLid } from '../voorbeeld'
import { Avatar } from '../onderdelen/Avond'
import { ClubBlad, type Pagina } from './Marc'
import { CODELENGTE as LENGTE, leesCode } from '../regels'

/** De code die "Open mail" in het voorbeeld invult. Elke code van acht cijfers werkt. */
const VOORBEELDCODE = '48291736'

type Stap = 'email' | 'code' | 'profiel' | 'achttien' | 'geen-lid'

/**
 * Inloggen (design-v4, schermen 01 tot en met 03): e-mailadres, de code uit de mail, 18 of ouder.
 * Na de code vraagt de app het profiel op (GET /api/mijn/profiel). Bevestigde het lid de huidige voorwaarden al, dan
 * slaat de app stap 3 over; Ja zet de bevestiging in het profiel (PUT /api/mijn/profiel). Zonder rij in leden is het
 * lid geen lid (meer).
 * Met de vlag apiAan doet Cognito dit met een eenmalige code per e-mail (inloggen.ts); inloggen wordt
 * niet zelf gebouwd. Zonder de vlag is het nagebootst: elke code van acht cijfers werkt.
 * De code telt acht cijfers, net als die van Cognito. Typen, plakken en de knop Plak code werken alle drie.
 * Een passkey ("Face ID") valt buiten de pilot: zie onderwerp 22 in docs/roadmap.md.
 *
 * blijfHier: het scherm staat in plaats van een ander scherm, zoals een diepe link uit een melding. Na het
 * inloggen opent dat scherm alsnog.
 */
export function Welkom({ ga, blijfHier = false }: { ga: Ga; blijfHier?: boolean }) {
  const [, dispatch] = useStaat()
  const bron = useBron()
  const koppeling = useKoppeling()
  const inloggen = koppeling.soort === 'api' ? koppeling.inloggen : null
  const echt = koppeling.soort === 'api'
  // Ingelogd bij Cognito maar nog niet binnen op dit toestel: eerst het profiel.
  const [stap, setStap] = useState<Stap>(inloggen?.isIngelogd() ? 'profiel' : 'email')
  /** De naam uit het profiel, voor "Welkom, …". */
  const [naam, setNaam] = useState<string | null>(null)
  // Zolang het lid niets typte, volgt het veld de koppeling: config.json is pas na het eerste tekenen gelezen,
  // en blijkt de vlag aan, dan staat er geen voorbeeldadres in het veld.
  const [getypt, setEmail] = useState<string | null>(null)
  const email = getypt ?? (echt ? '' : (voorbeeldLid.email ?? ''))
  const [code, setCode] = useState('')
  const [nee, setNee] = useState(false)
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  const [opnieuw, setOpnieuw] = useState(false)
  const [pagina, setPagina] = useState<Pagina | null>(null)
  const invoer = useRef<HTMLInputElement>(null)
  const binnen = () => {
    if (echt) onthoudAchttien()
    dispatch({ type: 'inloggen' })
    if (!blijfHier) ga({ scherm: 'aanbod' })
  }

  /** Na de code: het profiel beslist of stap 3 nodig is. */
  const naProfiel = async () => {
    setBezig(true)
    const uit = await bron.profiel()
    setBezig(false)
    if (uit.ok) setNaam(uit.waarde.naam || null)
    const volgende = stapNaProfiel(uit)
    if (volgende === 'binnen') binnen()
    else setStap(volgende)
  }

  // Met een token maar nog niet binnen (bijvoorbeeld na herladen tijdens stap 3): meteen het profiel vragen.
  const profielGevraagd = useRef(false)
  useEffect(() => {
    if (stap !== 'profiel' || profielGevraagd.current) return
    profielGevraagd.current = true
    void naProfiel()
  })

  /** Ja: de bevestiging met de huidige voorwaarden in het profiel, dan naar binnen. */
  const ja = async () => {
    if (bezig) return
    setBezig(true)
    setFout(null)
    const uit = await bron.bevestigVolwassen(true)
    setBezig(false)
    if (uit.ok) binnen()
    else if (uit.fout.fout === 'geen_lid') setStap('geen-lid')
    else setFout(uit.fout.bericht)
  }

  const uitloggen = () => {
    if (echt) {
      vergeetAchttien()
      void inloggen?.uitloggen()
    }
    dispatch({ type: 'uitloggen' })
    setNee(false)
    setFout(null)
    setCode('')
    profielGevraagd.current = false
    setStap('email')
  }

  const voortgang = stap === 'email' ? 1 : stap === 'code' ? 2 : 3

  const stuurCode = async (nogmaals = false) => {
    if (bezig) return
    setFout(null)
    if (!echt) {
      setStap('code')
      return
    }
    if (!inloggen) {
      setFout('Er ging iets mis. Probeer het opnieuw.')
      return
    }
    setBezig(true)
    const uit = await inloggen.vraagCode(email.trim())
    setBezig(false)
    if (!uit.ok) {
      setFout(uit.melding)
      return
    }
    setCode('')
    setOpnieuw(nogmaals)
    setStap('code')
  }

  const bevestig = async (waarde: string) => {
    if (!inloggen) return
    setBezig(true)
    setFout(null)
    const uit = await inloggen.bevestigCode(waarde)
    setBezig(false)
    if (!uit.ok) {
      setFout(uit.melding)
      setCode('')
      invoer.current?.focus()
      return
    }
    // Cognito zei ja. Wie de huidige voorwaarden al bevestigde, is meteen binnen.
    profielGevraagd.current = true
    void naProfiel()
  }

  const zetCode = (waarde: string) => {
    if (bezig) return
    const schoon = leesCode(waarde)
    setCode(schoon)
    if (schoon.length < LENGTE) return
    // Je gaat automatisch verder zodra de code klopt. In het voorbeeld klopt elke code van acht cijfers.
    if (echt) void bevestig(schoon)
    else window.setTimeout(() => void naProfiel(), 350)
  }

  // Plakken vervangt wat er al stond, ook de hele zin uit de mail: leesCode haalt de code eruit.
  const plak = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    zetCode(e.clipboardData.getData('text'))
  }
  // De knop Plak code leest het klembord zelf. De browser vraagt daar soms eerst toestemming voor.
  const kanPlakken = typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function'
  const plakKnop = async () => {
    try {
      zetCode(await navigator.clipboard.readText())
    } catch {
      invoer.current?.focus()
    }
  }

  return (
    <main className="login">
      <div className="login-kop">
        <Woordmerk />
        <div className="login-voortgang" role="progressbar" aria-label="Stap" aria-valuemin={1} aria-valuemax={3} aria-valuenow={voortgang}>
          {[1, 2, 3].map((i) => <span key={i} className={i <= voortgang ? 'klaar' : undefined} />)}
        </div>
      </div>

      {stap === 'email' && (
        <form className="login-stap" onSubmit={(e) => { e.preventDefault(); if (email.includes('@')) void stuurCode() }}>
          <div className="marc-bericht">
            <Avatar maat={40} />
            <p className="tekst">Marc heeft je uitgenodigd voor zijn wijnclub.</p>
          </div>
          <label className="login-vraag" htmlFor="email">Welk e-mailadres gaf je aan Marc?</label>
          <input
            id="email"
            className="login-invoer"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            aria-invalid={fout ? true : undefined}
            aria-describedby={fout ? 'login-fout' : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
          {fout && <p id="login-fout" className="fout" role="alert">{fout}</p>}
          <Hoofdknop type="submit" disabled={!email.includes('@') || bezig} aria-busy={bezig || undefined}>
            {bezig ? 'Even geduld…' : 'Stuur mij een code'}
          </Hoofdknop>
          <p className="tekst klein gedempt">Geen wachtwoord nodig. Je krijgt een code van 8 cijfers in je mail.</p>
        </form>
      )}

      {stap === 'code' && (
        <div className="login-stap">
          <h1 className="login-vraag">De code staat in je mail</h1>
          <p className="tekst gedempt">
            {opnieuw ? 'Opnieuw gestuurd' : 'Gestuurd'} naar {email}. Tik hieronder op de code, dan vult je telefoon hem in.
          </p>
          {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- een tik op het vak geeft het invoerveld de focus */}
          <div className="login-code" onClick={() => invoer.current?.focus()}>
            <label className="sr" htmlFor="code">Code uit de e-mail, acht cijfers</label>
            <input
              id="code"
              ref={invoer}
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              // Geen maxLength: die kapt geplakte tekst af voordat leesCode de code eruit kan halen.
              // oxlint-disable-next-line jsx-a11y/no-autofocus -- het enige veld van deze stap; de telefoon vult de code in
              autoFocus
              readOnly={bezig}
              aria-invalid={fout ? true : undefined}
              aria-describedby={fout ? 'login-fout' : undefined}
              onChange={(e) => zetCode(e.target.value)}
              onPaste={plak}
            />
            <span className={code ? 'login-cijfers' : 'login-cijfers leeg'} aria-hidden>
              {(code.padEnd(LENGTE, '·')).replace(/^(.{4})/, '$1 ')}
            </span>
            {code.length === LENGTE && (
              <span className="login-ingevuld" aria-live="polite">
                <CircleCheck size={18} aria-hidden /> {bezig ? 'Controleren…' : 'Ingevuld'}
              </span>
            )}
          </div>
          {fout && <p id="login-fout" className="fout" role="alert">{fout}</p>}
          <div className="login-links">
            {kanPlakken && (
              <button type="button" className="tekstlink zonder-lijn" disabled={bezig} onClick={() => void plakKnop()}>
                Plak code
              </button>
            )}
            {echt ? (
              <button type="button" className="tekstlink zonder-lijn" disabled={bezig} onClick={() => void stuurCode(true)}>
                Opnieuw sturen
              </button>
            ) : (
              <button type="button" className="tekstlink zonder-lijn" onClick={() => zetCode(VOORBEELDCODE)}>
                Open mail <ArrowUpRight size={16} aria-hidden />
              </button>
            )}
            <button type="button" className="tekstlink zonder-lijn gedempt" disabled={bezig} onClick={() => { setCode(''); setFout(null); setStap('email') }}>
              {echt ? 'Ander adres' : 'Ander adres / opnieuw'}
            </button>
          </div>
          <p className="tekst klein gedempt">Je gaat automatisch verder zodra de code klopt.</p>
          {!echt && <p className="uitleg-voorbeeld">Voorbeeld: er gaat geen mail weg. Elke code van acht cijfers werkt; Open mail vult er een in.</p>}
        </div>
      )}

      {stap === 'profiel' && <div className="login-stap vol" aria-busy="true" />}

      {stap === 'achttien' && (
        <div className="login-stap vol">
          <h1 className="login-groot">{naam ? `Welkom, ${naam}.` : 'Welkom.'}</h1>
          <p className="tekst">Ik verkoop wijn, dus ik moet het even vragen:</p>
          <p className="login-vraag">Ben je 18 of ouder?</p>
          {nee && (
            <div role="alert" className="login-nee">
              <p className="tekst goud">Dan kan ik je helaas geen wijn verkopen. Tot over een paar jaar!</p>
              <p className="tekst gedempt">Je kunt niet bestellen en niet bieden.</p>
            </div>
          )}
          {fout && <p className="fout" role="alert">{fout}</p>}
          <div className="login-onder">
            <Hoofdknop onClick={() => void ja()} disabled={bezig} aria-busy={bezig || undefined}>Ja, kom binnen</Hoofdknop>
            {nee ? (
              <button type="button" className="knop-grijs midden" onClick={uitloggen}>Log uit</button>
            ) : (
              <button type="button" className="knop-grijs midden" disabled={bezig} onClick={() => setNee(true)}>Nee</button>
            )}
            <p className="login-voet">
              Met ‘Ja’ ga je akkoord met de{' '}
              <button type="button" onClick={() => setPagina('voorwaarden')}>clubvoorwaarden</button> en de{' '}
              <button type="button" onClick={() => setPagina('privacy')}>privacyverklaring</button>.
            </p>
          </div>
        </div>
      )}

      {stap === 'geen-lid' && (
        <div className="login-stap vol">
          <h1 className="login-groot">Geen lid.</h1>
          <p className="tekst" role="alert">Je bent geen lid (meer) van de wijnclub. Vraag Marc om een nieuwe uitnodiging.</p>
          <div className="login-onder">
            <button type="button" className="knop-grijs midden" onClick={uitloggen}>Log uit</button>
          </div>
        </div>
      )}

      {pagina && <ClubBlad pagina={pagina} onSluit={() => setPagina(null)} />}
    </main>
  )
}
