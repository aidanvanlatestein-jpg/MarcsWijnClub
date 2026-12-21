// Ontwerp V10, "Super eenvoudig" (design-v10/DESIGN.md): het aanbod tijdens de avond, afrekenen, de bon en de zaal van
// de veiling als een gesprek met Marc. Alleen de weergave: wat er besteld, betaald en geboden wordt, beslissen de
// schermen van V4 die deze weergaven aanroepen (Aanbod, Bestelling, Toestanden, Bieding), met dezelfde regels.
import { Check } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { startBestelduur } from '../bestelduur'
import { Blad } from '../onderdelen/Blad'
import { Duim } from '../onderdelen/Foto'
import { Ballon, Chip, GesprekKop, GroteActie, Pil } from '../onderdelen/Gesprek'
import { VraagMarc } from '../onderdelen/Kop'
import { adresRegel, euro, flessen, geleden, klok, kortTijdvak, naamMetJaar, tijd } from '../opmaak'
import type { Ga } from '../route'
import {
  eersteWoord, korteNaam, levermoment, levermomenten, mandjeRegels, useStaat, veilingVanAvond, zoekWijn,
  type BiedingStaat, type Staat,
} from '../staat'
import type { Bestelling, FeedItem, LeverSoort, Wijn } from '../types'
import { voorbeeldBerichten, voorbeeldGesprek, voorbeeldLid } from '../voorbeeld'

/** Zoveel flessen van één wijn kiest een lid in het blad van V10: de knoppen 1, 2 en 3. */
export const MAX_PER_WIJN = 3

/** De regel onder "Marc Kookt": tijdens de avond tot wanneer, anders de naam van de club. */
function kopRegel(staat: Staat): string {
  return staat.lijst.fase === 'live' ? `live · vanavond tot ${tijd(staat.lijst.openTot)}` : 'Wijnclub'
}

function hoofdletter(tekst: string): string {
  return tekst.charAt(0).toUpperCase() + tekst.slice(1)
}

/**
 * Een gesprek leest van boven naar beneden: het nieuwste staat onderaan, bij de knop. Het scherm opent daarom
 * onderaan, en schuift mee met wat erbij komt zolang het lid niet omhoog aan het lezen is.
 */
function useOnderaan(sleutel: unknown) {
  const eerste = useRef(true)
  // Een blad sluit met een stap terug in de geschiedenis (Blad.tsx). De browser zet het scherm dan terug waar het bij
  // het openen stond; in een gesprek zou dat het nieuwste bericht uit beeld schuiven.
  useEffect(() => {
    const vorige = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    return () => {
      window.history.scrollRestoration = vorige
    }
  }, [])
  useEffect(() => {
    const pagina = document.documentElement
    const dichtbij = pagina.scrollHeight - window.scrollY - window.innerHeight < 500
    if (eerste.current || dichtbij) window.scrollTo(0, pagina.scrollHeight)
    eerste.current = false
  }, [sleutel])
}

/** Pijltjes in een rij keuzes, zoals in een radiogroep hoort. */
function pijlen(e: KeyboardEvent<HTMLElement>) {
  const richting = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
  if (!richting) return
  const knoppen = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')]
  const nu = knoppen.indexOf(document.activeElement as HTMLButtonElement)
  if (nu < 0 || knoppen.length === 0) return
  e.preventDefault()
  const volgende = knoppen[(nu + richting + knoppen.length) % knoppen.length]
  volgende.focus()
  volgende.click()
}

// ---- 1 Het aanbod ----

/**
 * Het aanbod tijdens de avond. Elke wijn is een bericht van Marc met een foto en één knop; een tik opent het blad
 * "Hoeveel flessen?". Met `open` staat dat blad al open voor die wijn: zo werkt een link naar een wijn, want V10 heeft
 * geen aparte wijnpagina.
 */
export function GesprekAanbod({ ga, open }: { ga: Ga; open?: string }) {
  const [staat, dispatch] = useStaat()
  const [blad, setBlad] = useState<string | null>(open ?? null)
  // De bestelduur loopt vanaf het openen van het aanbod (bestelduur.ts).
  useEffect(() => startBestelduur(), [])
  const veiling = veilingVanAvond(staat)
  const regels = mandjeRegels(staat)
  const aantal = regels.reduce((som, r) => som + r.aantal, 0)
  // Ook als de knop Afrekenen verschijnt: die schuift het gesprek omhoog.
  useOnderaan(`${staat.feed.length}/${aantal > 0}`)
  const totaal = regels.reduce((som, r) => som + r.aantal * r.wijn.prijs, 0)
  const wijn = blad ? zoekWijn(staat, blad) : undefined
  const sluit = () => {
    setBlad(null)
    if (open) ga({ scherm: 'aanbod' })
  }

  return (
    <>
      <GesprekKop sub={kopRegel(staat)} onMarc={() => ga({ scherm: 'marc' })} />
      <main className="g-gesprek">
        <h1 className="sr">Het aanbod: de avond bij Marc</h1>
        <p className="uitleg-voorbeeld g-voorbeeld">Voorbeeld: de berichten van Marc in dit gesprek zijn verzonnen.</p>
        <Chip>Vandaag</Chip>
        <div className="g-feed" aria-live="polite" aria-relevant="additions">
          {staat.feed.map((item) => (
            <FeedBallon key={item.id} item={item} staat={staat} onOpen={setBlad} />
          ))}
          {staat.feed.length === 0 && <Chip>Marc begint zo. De eerste wijn verschijnt hier.</Chip>}
        </div>
        {veiling && veiling.biedingStatus === 'open' && <VeilingBallon veiling={veiling} begin={staat.lijst.veilingBegin} ga={ga} />}
        {staat.marcTypt && <Chip>Marc typt…</Chip>}
      </main>
      {aantal > 0 && (
        <GroteActie>
          <Pil soort="goud" onClick={() => ga({ scherm: 'bestelling' })}>Afrekenen · {euro(totaal)}</Pil>
          <p className="g-onder" aria-live="polite">{flessen(aantal)} in je bestelling</p>
        </GroteActie>
      )}
      {wijn && wijn.opTafelSinds && (
        <Hoeveel
          wijn={wijn}
          gekozen={staat.mandje[wijn.wijnId] ?? 0}
          onSluit={sluit}
          onKies={(n) => {
            dispatch({ type: 'mandje', wijnId: wijn.wijnId, aantal: n })
            sluit()
          }}
        />
      )}
    </>
  )
}

function FeedBallon({ item, staat, onOpen }: { item: FeedItem; staat: Staat; onOpen: (wijnId: string) => void }) {
  if (item.soort === 'bericht') return <Ballon op={item.op}><p>{item.tekst}</p></Ballon>
  if (item.soort === 'gebeurtenis') return <Chip>{item.tekst} · {tijd(item.op)}</Chip>
  const wijn = zoekWijn(staat, item.wijnId)
  if (!wijn) return null
  const gekozen = staat.mandje[wijn.wijnId] ?? 0
  const op = wijn.voorraad <= 0
  const naam = naamMetJaar(wijn)
  const meta = [wijn.kleur, wijn.land, wijn.volheid, euro(wijn.prijs), op ? 'op' : `nog ${wijn.voorraad}`].filter(Boolean).join(' · ')
  return (
    <>
      <Ballon van="app" foto={wijn.foto} op={item.op}>
        <article aria-label={naam} style={{ display: 'contents' }}>
          <div>
            <h2 className="g-naam">{naam}</h2>
            <p className="g-meta">{hoofdletter(meta)}</p>
          </div>
          {op ? (
            <Pil disabled>Op</Pil>
          ) : gekozen > 0 ? (
            <Pil soort="lijn" aria-label={`${gekozen} in je bestelling van de ${naam}, wijzig`} onClick={() => onOpen(wijn.wijnId)}>
              <Check size={20} aria-hidden /> {gekozen} in je bestelling
            </Pil>
          ) : (
            <Pil aria-label={`Bestel de ${naam}, ${euro(wijn.prijs)} per fles`} onClick={() => onOpen(wijn.wijnId)}>
              Bestel · {euro(wijn.prijs)}
            </Pil>
          )}
        </article>
      </Ballon>
      {gekozen > 0 && <Ballon van="jij"><p>{gekozen} × {eersteWoord(korteNaam(wijn))} <span aria-hidden>👍</span></p></Ballon>}
    </>
  )
}

/** De veiling van de avond in het gesprek: wanneer hij begint of dat hij loopt, en de knop naar de zaal. */
function VeilingBallon({ veiling, begin, ga }: { veiling: BiedingStaat; begin: string; ga: Ga }) {
  return (
    <Ballon van="app">
      <p className="g-kopje goud"><span aria-hidden>🔨 </span>{veiling.geopend ? 'De veiling is begonnen' : `De veiling begint om ${tijd(begin)}`}</p>
      <p>{naamMetJaar(veiling)}. Eén fles.</p>
      <Pil soort="grijs" onClick={() => ga({ scherm: 'veiling', wijnId: veiling.wijnId })}>{veiling.geopend ? 'Kijk mee' : 'Naar de veiling'}</Pil>
    </Ballon>
  )
}

// ---- 2 Hoeveel flessen? ----

function Hoeveel({ wijn, gekozen, onKies, onSluit }: { wijn: Wijn; gekozen: number; onKies: (aantal: number) => void; onSluit: () => void }) {
  const hoogste = Math.min(MAX_PER_WIJN, wijn.voorraad)
  const [aantal, setAantal] = useState(() => Math.max(1, Math.min(gekozen || 1, hoogste)))
  const [heel, setHeel] = useState(false)
  const naam = naamMetJaar(wijn)
  const op = wijn.voorraad <= 0
  return (
    <Blad titel={`Hoeveel flessen van de ${naam}?`} onSluit={onSluit} greep>
      <div className="g-blad-wijn">
        <Duim foto={wijn.foto} breedte={64} hoogte={84} />
        <div>
          <h2>{naam}</h2>
          <p>{euro(wijn.prijs)} per fles · {op ? 'op' : `nog ${wijn.voorraad}`}</p>
        </div>
      </div>
      {wijn.tekst && (
        <figure className={`g-ballon breed g-citaat${heel ? '' : ' kort'}`}>
          <div className="g-binnen">
            <blockquote>“{wijn.tekst}”</blockquote>
            <figcaption>— Marc</figcaption>
            {!heel && wijn.tekst.length > 120 && (
              <button type="button" className="tekstlink" onClick={() => setHeel(true)}>Lees verder</button>
            )}
          </div>
        </figure>
      )}
      <h3 className="g-vraag" id="g-hoeveel">Hoeveel flessen?</h3>
      {/* oxlint-disable-next-line jsx-a11y/interactive-supports-focus -- de focus gaat naar de knoppen zelf */}
      <div className="g-aantallen" role="radiogroup" aria-labelledby="g-hoeveel" onKeyDown={pijlen}>
        {Array.from({ length: MAX_PER_WIJN }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === aantal}
            aria-label={flessen(n)}
            tabIndex={n === aantal ? 0 : -1}
            disabled={n > wijn.voorraad}
            onClick={() => setAantal(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <Pil soort="goud" disabled={op} onClick={() => onKies(aantal)}>
        {op ? 'Deze wijn is op' : `${gekozen > 0 ? 'Bewaar' : 'Toevoegen'} · ${euro(aantal * wijn.prijs)}`}
      </Pil>
      {gekozen > 0 && <button type="button" className="tekstlink zonder-lijn gedempt" onClick={() => onKies(0)}>Haal uit je bestelling</button>}
    </Blad>
  )
}

// ---- 3 Afrekenen ----

/** "Breng ze — do 17-19 uur", "Ik haal ze — za 9-11 uur". */
function LeverKnoppen({ gekozen, onKies, uitgeschakeld = false }: { gekozen: LeverSoort | null; onKies: (soort: LeverSoort) => void; uitgeschakeld?: boolean }) {
  const [staat] = useStaat()
  const { brengen, halen } = staat.lijst.levering
  const opties: { soort: LeverSoort; teken: string; tekst: string }[] = []
  if (brengen) opties.push({ soort: 'brengen', teken: '🚗', tekst: `Breng ze — ${kortTijdvak(brengen.van, brengen.tot)} uur` })
  if (halen) opties.push({ soort: 'halen', teken: '🏠', tekst: `Ik haal ze — ${kortTijdvak(halen.van, halen.tot)}` })
  return (
    // oxlint-disable-next-line jsx-a11y/interactive-supports-focus -- de focus gaat naar de knoppen zelf
    <div className="g-keuzes" role="radiogroup" aria-label="Brengen of halen" onKeyDown={pijlen}>
      {opties.map((o, i) => (
        <Pil
          key={o.soort}
          soort="grijs"
          role="radio"
          aria-checked={o.soort === gekozen}
          tabIndex={o.soort === gekozen || (gekozen === null && i === 0) ? 0 : -1}
          disabled={uitgeschakeld}
          onClick={() => onKies(o.soort)}
        >
          <span aria-hidden>{o.teken}</span><span>{o.tekst}</span>
        </Pil>
      ))}
    </div>
  )
}

/** Het antwoord op de keuze: jouw ballon, en wat Marc dan zegt. De zin van Marc is een voorbeeld. */
function LeverAntwoord({ soort }: { soort: LeverSoort }) {
  const [staat] = useStaat()
  const moment = levermoment(staat, soort)
  if (!moment) return null
  return (
    <>
      <Ballon van="jij">
        <p>{soort === 'brengen' ? <>Breng ze maar <span aria-hidden>🙏</span></> : <>Ik haal ze op <span aria-hidden>👍</span></>}</p>
      </Ballon>
      <Ballon>
        <p>{soort === 'brengen' ? voorbeeldGesprek.brengen(moment.wanneer) : voorbeeldGesprek.halen(moment.wanneer)}</p>
        {soort === 'brengen' && !staat.spiegel && voorbeeldLid.adres && <p className="g-meta">Naar {adresRegel(voorbeeldLid.adres)}.</p>}
        {soort === 'halen' && moment.waar && <p className="g-meta">{hoofdletter(moment.waar)}.</p>}
      </Ballon>
    </>
  )
}

const VOORBEELD_ZINNEN = 'Voorbeeld: de zinnen van Marc in dit gesprek zijn verzonnen; hij kiest zelf zijn woorden.'

function BonBallon({ regels, totaal, op, weg = false }: { regels: { sleutel: string; aantal: number; naam: string; prijs: number }[]; totaal: number; op?: string; weg?: boolean }) {
  return (
    <Ballon van="app" op={op}>
      <h2 className="g-kopje goud">Je bestelling</h2>
      <ul className="g-regels">
        {regels.map((r) => (
          <li key={r.sleutel} className={weg ? 'weg' : undefined}>
            <span>{r.aantal} × {r.naam}</span>
            <span>{euro(r.aantal * r.prijs)}</span>
          </li>
        ))}
      </ul>
      <p className="g-totaal"><span>Totaal</span><strong>{euro(totaal)}</strong></p>
    </Ballon>
  )
}

interface AfrekenenProps {
  ga: Ga
  regels: { wijn: Wijn; aantal: number }[]
  gekozen: LeverSoort | null
  bezig: boolean
  onKies: (soort: LeverSoort) => void
  onBetaal: () => void
  onTerug: () => void
}

/** Afrekenen: de bestelling, brengen of halen, en de gouden knop naar iDEAL. Bestelling.tsx voert het uit. */
export function GesprekAfrekenen({ ga, regels, gekozen, bezig, onKies, onBetaal, onTerug }: AfrekenenProps) {
  const [staat] = useStaat()
  const totaal = regels.reduce((som, r) => som + r.aantal * r.wijn.prijs, 0)
  useOnderaan(gekozen)
  return (
    <>
      <GesprekKop sub={kopRegel(staat)} onTerug={onTerug} onMarc={() => ga({ scherm: 'marc' })} />
      <main className="g-gesprek">
        <h1 className="sr">Afrekenen</h1>
        <p className="uitleg-voorbeeld g-voorbeeld">{VOORBEELD_ZINNEN}</p>
        <BonBallon regels={regels.map((r) => ({ sleutel: r.wijn.wijnId, aantal: r.aantal, naam: korteNaam(r.wijn), prijs: r.wijn.prijs }))} totaal={totaal} />
        <Ballon>
          <p>{levermomenten(staat).length > 1 ? voorbeeldGesprek.brengenOfHalen : 'Zo krijg je ze:'}</p>
          <LeverKnoppen gekozen={gekozen} onKies={onKies} uitgeschakeld={bezig} />
        </Ballon>
        {gekozen && <LeverAntwoord soort={gekozen} />}
      </main>
      <GroteActie>
        <Pil soort="goud" disabled={!gekozen || bezig} onClick={onBetaal}>
          {gekozen ? <span>Betaal {euro(totaal)} met <span className="g-eigen">iDEAL</span></span> : 'Kies brengen of halen'}
        </Pil>
        <p className="g-onder">Je gaat naar je bank-app. Je flessen staan 15 minuten vast.</p>
      </GroteActie>
    </>
  )
}

// ---- 4 Betaald, en de bon zolang hij nog niet betaald is ----

interface BonProps {
  ga: Ga
  bestelling: Bestelling
  /** Wacht: terug van de bank en nog geen bericht. Mislukt: niet betaald, opnieuw proberen kan. */
  toestand: 'open' | 'wacht' | 'mislukt' | 'betaald' | 'verlopen'
  /** De uitleg bij een bon die niet betaald is, zoals V4 hem zegt. */
  uitleg?: string
  onBetaal: () => void
  onKiesLevering: (soort: LeverSoort) => void
  /** De betaalpagina van het prototype, als die open is. */
  paneel?: ReactNode
}

const BON_KOP: Record<BonProps['toestand'], string> = {
  open: 'Betalen', wacht: 'Even kijken', mislukt: 'Niet betaald', betaald: 'Betaald', verlopen: 'Vervallen',
}

/** De bon na het bestellen. Toestanden.tsx bepaalt de toestand en voert het betalen uit. */
export function GesprekBon({ ga, bestelling: b, toestand, uitleg, onBetaal, onKiesLevering, paneel }: BonProps) {
  const [staat] = useStaat()
  useOnderaan(`${toestand}/${b.levering}`)
  const naarAanbod = () => ga({ scherm: 'aanbod' })
  const betaald = toestand === 'betaald'
  const aantal = b.regels.reduce((som, r) => som + r.aantal, 0)
  const moment = levermoment(staat, b.levering)
  const veiling = veilingVanAvond(staat)
  const veilingOpen = b.soort !== 'bieding' && veiling && veiling.biedingStatus === 'open' ? veiling : undefined
  let waar: string | undefined
  if (moment) waar = moment.soort === 'brengen' ? (staat.spiegel ? undefined : adresRegel(voorbeeldLid.adres)) : moment.waar

  return (
    <>
      <GesprekKop sub={kopRegel(staat)} onTerug={naarAanbod} onMarc={() => ga({ scherm: 'marc' })} />
      <main className="g-gesprek" aria-busy={toestand === 'wacht' || undefined}>
        <h1 className="sr">{BON_KOP[toestand]}.</h1>
        <p className="uitleg-voorbeeld g-voorbeeld">{VOORBEELD_ZINNEN}</p>
        <Chip>{tijd(b.aangemaakt)} · Bestelling Nº {b.bon}</Chip>
        <BonBallon
          regels={b.regels.map((r) => ({ sleutel: r.wijnId, aantal: r.aantal, naam: r.naam, prijs: r.prijs }))}
          totaal={b.totaal}
          op={b.aangemaakt}
          weg={toestand === 'verlopen'}
        />
        {!betaald && uitleg && (
          <Ballon van="app">
            <h2 className={toestand === 'verlopen' ? 'g-kopje' : 'g-kopje goud'}>{BON_KOP[toestand]}</h2>
            <p role={toestand === 'wacht' ? 'status' : undefined}>{uitleg}</p>
          </Ballon>
        )}
        {betaald && (
          <>
            <Ballon van="jij"><p>Betaald {euro(b.totaal)} <span aria-hidden>✓</span></p></Ballon>
            <Ballon op={b.betaaldOp}>
              <div className="g-binnen g-dank" style={{ padding: 0 }}>
                <span className="g-vink" aria-hidden><Check size={32} /></span>
                <h2 className="g-naam">{voorbeeldGesprek.dank}</h2>
                {moment && (
                  <p className="g-zacht">
                    {flessen(aantal)} · {moment.wanneer.charAt(0).toLowerCase() + moment.wanneer.slice(1)}{waar ? `, ${waar}` : ''}.
                    {moment.soort === 'brengen' && !staat.spiegel ? ` ${voorbeeldBerichten.betaald}` : ''}
                  </p>
                )}
              </div>
            </Ballon>
            {!moment && (
              <Ballon>
                <p>{voorbeeldGesprek.brengenOfHalen}</p>
                <LeverKnoppen gekozen={null} onKies={onKiesLevering} />
              </Ballon>
            )}
            {veilingOpen && !veilingOpen.geopend && (
              <Ballon><p>{voorbeeldGesprek.veiling(tijd(staat.lijst.veilingBegin), eersteWoord(veilingOpen.naam))}</p></Ballon>
            )}
            {veilingOpen && <VeilingBallon veiling={veilingOpen} begin={staat.lijst.veilingBegin} ga={ga} />}
            <VraagMarc tekst={`Hoi Marc, over bestelling ${b.bon}: `} label="Iets wijzigen? Vraag Marc" className="tekstlink zonder-lijn gedempt g-midden" />
          </>
        )}
      </main>
      <GroteActie>
        {betaald && <Pil soort="goud" onClick={naarAanbod}>Verder kijken</Pil>}
        {(toestand === 'open' || toestand === 'mislukt') && (
          <Pil soort="goud" onClick={onBetaal}>
            {toestand === 'mislukt' ? 'Probeer opnieuw' : <span>Betaal {euro(b.totaal)} met <span className="g-eigen">iDEAL</span></span>}
          </Pil>
        )}
        {(toestand === 'wacht' || toestand === 'verlopen') && <Pil onClick={naarAanbod}>Terug naar het aanbod</Pil>}
      </GroteActie>
      {paneel}
    </>
  )
}

// ---- 5 De veiling ----

interface ZaalProps {
  bieding: BiedingStaat
  nu: number
  ga: Ga
  onTerug: () => void
  /** Opent "Bod bevestigen" met dit bedrag: een bod is bindend en vraagt een bevestiging. */
  onBied: (bedrag: number) => void
  /** De hogere stap naast het laagste bod, of null als die boven het hoogste toegestane bod ligt. */
  hoger: number | null
}

/** De zaal van de veiling: de fles, de biedingen, het hoogste bod en twee knoppen. Bieding.tsx voert het bieden uit. */
export function GesprekZaal({ bieding: b, nu, ga, onTerug, onBied, hoger }: ZaalProps) {
  const [staat] = useStaat()
  useOnderaan(b.biedlog.length)
  const begin = staat.lijst.veilingBegin
  const overboden = b.mijnBod !== undefined && !b.mijnBodIsHoogste
  let label = b.hoogsteBod ? 'Hoogste bod' : 'Startbod'
  if (overboden) label = 'Overboden · hoogste bod'
  if (b.mijnBodIsHoogste) label = 'Jij bent de hoogste'
  const laatste = [...b.biedlog].reverse().find((r) => r.soort === 'bod')
  const rest = new Date(b.eindtijd).getTime() - nu
  const delen: string[] = []
  if (laatste?.soort === 'bod') {
    if (laatste.bieder === 'jij') delen.push('van jou')
    else if (staat.instellingen.bijnamen) delen.push(`van bieder ${laatste.bieder}`)
  }
  if (b.geopend) delen.push(rest < 10 * 60_000 ? `nog ${klok(rest)}` : `hamer om ${tijd(b.eindtijd)}`)
  else delen.push(`begint om ${tijd(begin)}`)

  return (
    <>
      <GesprekKop
        sub={b.geopend ? `veiling · hamer om ${tijd(b.eindtijd)}` : `veiling · begint om ${tijd(begin)}`}
        onTerug={onTerug}
        onMarc={() => ga({ scherm: 'marc' })}
      />
      <main className="g-gesprek">
        <h1 className="sr">De veiling van de {naamMetJaar(b)}</h1>
        <p className="uitleg-voorbeeld g-voorbeeld">Voorbeeld: de bieders en de woorden van Marc zijn verzonnen.</p>
        <Ballon van="app" foto={b.foto} fotoHoogte={170} op={b.geopend}>
          <h2 className="g-kopje goud"><span aria-hidden>🔨 </span>{b.geopend ? 'De veiling is begonnen' : `De veiling begint om ${tijd(begin)}`}</h2>
          <p>{naamMetJaar(b)}. Eén fles.</p>
          <button type="button" className="tekstlink g-link" onClick={() => ga({ scherm: 'fles', wijnId: b.wijnId })}>Meer over deze fles</button>
        </Ballon>
        {b.geopend && (
          <div className="g-feed" role="log" aria-label="Biedingen">
            {b.biedlog.slice(-12).map((r, i) => {
              const sleutel = `${r.op}/${i}`
              if (r.soort === 'bericht') return <Ballon key={sleutel} op={r.op}><p>{r.tekst}</p></Ballon>
              if (r.soort === 'open') return <Chip key={sleutel}>Marc opent de veiling · {euro(r.bedrag, { heel: true })}</Chip>
              if (r.bieder === 'jij') return <Ballon key={sleutel} van="jij"><p>Ik bied {euro(r.bedrag, { heel: true })}</p></Ballon>
              return (
                <Chip key={sleutel}>
                  {staat.instellingen.bijnamen ? `Bieder ${r.bieder} · ` : ''}{euro(r.bedrag, { heel: true })} · {geleden(r.op, nu)}
                </Chip>
              )
            })}
          </div>
        )}
        <Ballon van="app">
          <section className="g-binnen g-stand" style={{ padding: 0 }} aria-label="Stand van de veiling">
            <p className={overboden || b.mijnBodIsHoogste ? 'g-label goud' : 'g-label'}>{label}</p>
            <strong>{euro(b.hoogsteBod ?? b.startbod, { heel: true })}</strong>
            <p className="g-meta">{delen.join(' · ')}</p>
          </section>
        </Ballon>
        <p className="sr" aria-live="assertive">{overboden ? `Je bent overboden. Hoogste bod nu ${euro(b.hoogsteBod ?? 0, { heel: true })}.` : ''}</p>
      </main>
      <GroteActie>
        {!b.geopend ? (
          <Pil disabled>Bieden kan vanaf {tijd(begin)}</Pil>
        ) : b.mijnBodIsHoogste ? (
          <Pil soort="lijn" disabled><Check size={22} aria-hidden /> Je staat bovenaan</Pil>
        ) : (
          <div className="g-twee">
            <Pil soort="goud" onClick={() => onBied(b.minimaalVolgendBod)}>Bied {euro(b.minimaalVolgendBod, { heel: true })}</Pil>
            {hoger !== null && <Pil onClick={() => onBied(hoger)}>Bied {euro(hoger, { heel: true })}</Pil>}
          </div>
        )}
        <p className="g-onder">Je betaalt alleen als je wint</p>
      </GroteActie>
    </>
  )
}
