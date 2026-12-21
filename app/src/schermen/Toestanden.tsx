import { useEffect, useRef, useState } from 'react'
import { MarcBericht } from '../onderdelen/Avond'
import { Betalen } from '../onderdelen/Betalen'
import { BonRegels } from '../onderdelen/Bon'
import { Keuze } from '../onderdelen/Keuze'
import { Hoofdknop, Onderkant } from '../onderdelen/Knoppen'
import { Kop, VraagMarc } from '../onderdelen/Kop'
import { adresRegel, dagEnTijd, euro, nuUtc, tijd } from '../opmaak'
import { ALGEMEEN } from '../api'
import { betaalpagina, meldingVoor } from '../bron'
import type { Ga } from '../route'
import { levermoment, levermomenten, mandjeRegels, korteNaam, roepNaam, tekorten, useBron, useNu, useStaat, zoekBestelling } from '../staat'
import { Welkom } from './Welkom'
import type { Bestelling, LeverSoort } from '../types'
import { voorbeeldBerichten, voorbeeldLid } from '../voorbeeld'
import { LEVER_WOORD, leverZin } from './Bestelling'
import { V10 } from '../schakelaars'
import { GesprekBon } from './Gesprek'

/** Zo vaak vraagt de bon de status, zolang hij open is (hoofdstuk 3, Betalen). */
const STATUS_MS = 3000
/** Zo lang vraagt de bon de status na het openen; daarna ververst het lid zelf, of het pollen van je bestellingen. */
const STATUS_HOOGSTENS = 2 * 60_000
/** Zo lang zegt de bon na terugkomst van Mollie "Even kijken"; daarna "Niet betaald" met opnieuw betalen. */
const EVEN_KIJKEN = 10_000

/**
 * Een bon na het bestellen (design-v4, "Betaald"). Open: Marc houdt de flessen vast tot de termijn en het lid
 * betaalt met iDEAL. Betaald: de bon met de stempel en hoe het lid de flessen krijgt. Verlopen: te laat betaald.
 * Een gewonnen fles komt hier ook terecht; na het betalen kies je brengen of halen.
 *
 * Hier komt het lid ook terug van de betaalpagina (de redirectUrl van Mollie). De bon meldt dat één keer
 * (POST /api/bestellingen/{id}/terug) en vraagt daarna elke 3 seconden de status, tot hij niet meer open is of
 * twee minuten voorbij zijn. De melding van Mollie beslist; de bon toont alleen wat de API zegt.
 */
export function BonStatus({ bestellingId, ga }: { bestellingId: string; ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const bron = useBron()
  const b = zoekBestelling(staat, bestellingId)
  const poging = staat.betaling?.bestellingId === bestellingId ? staat.betaling : null
  const pagina = staat.betaalpagina?.bestellingId === bestellingId ? staat.betaalpagina : null
  // Net besteld: de nagebootste betaalpagina gaat meteen open, zoals na een tik op "Betaal met iDEAL".
  const [betalen, setBetalen] = useState(() => Boolean(b && b.status === 'open' && pagina?.soort === 'app'))
  /** Staat de bon niet op dit toestel (een nieuwe browser na de bank): eerst zoeken. */
  const [zoeken, setZoeken] = useState<'bezig' | 'klaar' | 'weg'>(b ? 'klaar' : 'bezig')
  const [geopend] = useState(() => Date.now())
  const nu = useNu(1000)
  const status = useRef(b?.status)
  useEffect(() => {
    status.current = b?.status
  })
  useEffect(() => {
    let weg = false
    // Eén keer: terug van de betaalpagina, of de bon is nog niet bekend. Een betaalde bon hoeft dat niet.
    if (status.current === undefined || status.current === 'open') {
      void bron.terugVanBetalen(bestellingId).then((uit) => {
        if (weg) return
        if (uit.ok) setZoeken('klaar')
        else setZoeken(uit.fout.fout === 'niet_gevonden' || status.current === undefined ? 'weg' : 'klaar')
      })
    }
    const klok = window.setInterval(() => {
      if (status.current !== 'open' || Date.now() - geopend > STATUS_HOOGSTENS) return
      void bron.bestelling(bestellingId)
    }, STATUS_MS)
    return () => {
      weg = true
      window.clearInterval(klok)
    }
  }, [bestellingId, bron, geopend])

  if (!b) {
    if (zoeken === 'weg') return <Onbekend ga={ga} />
    return (
      <>
        <Kop />
        <main className="sectie bon-status" aria-busy="true">
          <h1 className="eventkop" style={{ fontSize: 'min(96px, 24vw)' }}>Even kijken.</h1>
          <p className="tekst gedempt">Ik zoek je bon op.</p>
        </main>
      </>
    )
  }

  const naarAanbod = () => ga({ scherm: 'aanbod' })
  const betaald = b.status === 'betaald'
  // Terug van Mollie en nog open: eerst even wachten op de melding van Mollie; komt die niet, dan niet betaald.
  const vanMollie = b.status === 'open' && pagina?.soort === 'mollie'
  const wacht = vanMollie && nu - Math.max(geopend, new Date(pagina.op).getTime()) < EVEN_KIJKEN
  const mislukt = b.status === 'open' && ((poging && !poging.gelukt) || (vanMollie && !wacht))

  let kop = 'Betalen.'
  if (betaald) kop = 'Betaald.'
  else if (b.status === 'verlopen') kop = 'Vervallen.'
  else if (wacht) kop = 'Even kijken.'
  else if (mislukt) kop = 'Niet betaald.'

  let knop = <Hoofdknop onClick={naarAanbod}>Terug naar het aanbod</Hoofdknop>
  // Eerst de betaling starten bij de bron; die geeft de betaalpagina: de nagebootste van de bon, of die van Mollie.
  const startBetalen = async () => {
    const uit = await bron.startBetaling(b.bestellingId)
    if (!uit.ok) {
      dispatch({ type: 'melding', melding: meldingVoor(uit.fout) })
      return
    }
    const naar = betaalpagina(uit.waarde.betaalUrl, b.bestellingId)
    if (naar.soort === 'mollie') {
      dispatch({ type: 'betaalpagina', waarde: { bestellingId: b.bestellingId, soort: 'mollie', op: nuUtc() } })
      window.location.assign(naar.url)
    } else if (naar.soort === 'app') {
      setBetalen(true)
    } else {
      dispatch({ type: 'melding', melding: meldingVoor(ALGEMEEN) })
    }
  }
  if (b.status === 'open' && !wacht) knop = <Hoofdknop goud onClick={() => void startBetalen()}>{mislukt ? 'Probeer opnieuw' : `Betaal ${euro(b.totaal)} met iDEAL`}</Hoofdknop>
  const sluitBetalen = () => {
    setBetalen(false)
    dispatch({ type: 'betaalpagina', waarde: null })
  }

  // Wat de bon zegt zolang hij niet betaald is. V4 en V10 zeggen hetzelfde.
  const wachtTekst = 'Ik kijk of je betaling binnen is. Dat duurt meestal een paar seconden.'
  let openTekst = `${mislukt ? 'Er is niets afgeschreven. ' : ''}Betaal vóór ${dagEnTijd(b.betaalVoor)}.${b.soort === 'bieding' ? ' Daarna kies je: brengen of halen.' : ''}`
  if (vanMollie && mislukt) openTekst = `Ik zie nog geen betaling. Betaalde je toch, dan staat dat hier vanzelf. Je flessen houd ik nog tot ${tijd(b.betaalVoor)} voor je vast.`
  else if (b.soort === 'lijst') openTekst = `${mislukt ? 'Er is niets afgeschreven. ' : ''}Je flessen houd ik nog tot ${tijd(b.betaalVoor)} voor je vast.`
  const verlopenTekst = `Je betaalde niet op tijd. De flessen staan weer op tafel${staat.lijst.status === 'open' ? '; je kunt ze opnieuw kiezen' : ''}.`

  const paneel = betalen && b.status === 'open' && (
    <Betalen
      bedrag={b.totaal}
      onSluit={sluitBetalen}
      onKlaar={(gelukt) => {
        sluitBetalen()
        dispatch({ type: 'betaal', bestellingId: b.bestellingId, gelukt, nu: nuUtc() })
      }}
    />
  )

  if (V10) {
    let toestand: 'open' | 'wacht' | 'mislukt' | 'betaald' | 'verlopen' = 'open'
    if (betaald) toestand = 'betaald'
    else if (b.status === 'verlopen') toestand = 'verlopen'
    else if (wacht) toestand = 'wacht'
    else if (mislukt) toestand = 'mislukt'
    const kiesLevering = async (levering: LeverSoort) => {
      const uit = await bron.kiesLevering(b.bestellingId, levering)
      if (!uit.ok) dispatch({ type: 'melding', melding: meldingVoor(uit.fout) })
    }
    return (
      <GesprekBon
        ga={ga}
        bestelling={b}
        toestand={toestand}
        uitleg={toestand === 'wacht' ? wachtTekst : toestand === 'verlopen' ? verlopenTekst : betaald ? undefined : openTekst}
        onBetaal={() => void startBetalen()}
        onKiesLevering={(levering) => void kiesLevering(levering)}
        paneel={paneel}
      />
    )
  }

  return (
    <>
      <main className="sectie bon-status" style={{ gap: 18 }} aria-busy={wacht || undefined}>
        <p className="label">{tijd(b.aangemaakt)} · Bestelling Nº {b.bon}</p>
        <h1 className={b.status === 'verlopen' ? 'eventkop spook' : 'eventkop'} style={{ fontSize: 'min(96px, 24vw)' }}>{kop}</h1>
        <div className="betaald-bon">
          <BonRegels
            fotos
            regels={b.regels.map((r) => ({ sleutel: r.wijnId, aantal: r.aantal, naam: r.naam, jaargang: r.jaargang, foto: r.foto, prijs: r.prijs, weg: b.status === 'verlopen' }))}
          />
          <div className="betaald-voet">
            <strong>{euro(b.totaal)}{betaald ? ' · iDEAL' : ''}</strong>
            {betaald && <span className="stempel papier">Betaald</span>}
          </div>
        </div>

        {wacht && <p className="tekst" role="status">{wachtTekst}</p>}
        {b.status === 'open' && !wacht && <p className="tekst">{openTekst}</p>}
        {b.status === 'verlopen' && <p className="tekst gedempt">{verlopenTekst}</p>}

        {betaald && <HoeJeZeKrijgt bestelling={b} />}
        {betaald && b.levering === 'brengen' && !staat.spiegel && (
          <>
            <MarcBericht tekst={voorbeeldBerichten.betaald} />
            <p className="uitleg-voorbeeld">Voorbeeldtekst. Marc schrijft dit bericht zelf.</p>
          </>
        )}
      </main>
      <Onderkant
        ga={ga}
        knop={betaald && !b.levering ? undefined : knop}
        onder={betaald ? <VraagMarc tekst={`Hoi Marc, over bestelling ${b.bon}: `} label="Iets wijzigen? Vraag Marc" className="tekstlink zonder-lijn gedempt midden" /> : undefined}
      />
      {paneel}
    </>
  )
}

/**
 * Terug van de bank, maar niet ingelogd: de app van de bank opende de bon in een andere browser (hoofdstuk 9). Zonder
 * token vraagt de app niets aan de API, en toont dus geen bedragen, wijnen of gegevens van het lid. Na het inloggen
 * opent de bon zelf.
 */
export function TerugVanBetalen({ ga }: { ga: Ga }) {
  const [inloggen, setInloggen] = useState(false)
  if (inloggen) return <Welkom ga={ga} blijfHier />
  return (
    <>
      <Kop />
      <main className="sectie" style={{ gap: 16 }}>
        <h1 className="eventkop" style={{ fontSize: 'min(72px, 18vw)' }}>Terug van betalen.</h1>
        <p className="tekst">
          Je bank stuurde je terug naar de wijnclub, maar in deze browser ben je niet ingelogd. Je betaling komt los
          daarvan binnen: daar hoef je niets voor te doen.
        </p>
        <p className="tekst gedempt">Log in om je bon te zien, of ga terug naar de browser waarin je bestelde.</p>
      </main>
      <Onderkant ga={ga} knop={<Hoofdknop onClick={() => setInloggen(true)}>Log in</Hoofdknop>} />
    </>
  )
}

/** Brengen of halen, met wanneer en waar. Bij een gewonnen fles kiest het lid dat hier, na het betalen. */
function HoeJeZeKrijgt({ bestelling: b }: { bestelling: Bestelling }) {
  const [staat, dispatch] = useStaat()
  const bron = useBron()
  const kies = async (levering: LeverSoort) => {
    const uit = await bron.kiesLevering(b.bestellingId, levering)
    if (!uit.ok) dispatch({ type: 'melding', melding: meldingVoor(uit.fout) })
  }
  const moment = levermoment(staat, b.levering)
  if (!b.levering || !moment) {
    return (
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="label">Hoe wil je hem krijgen?</h2>
        <Keuze
          label="Brengen of halen"
          vorm={levermomenten(staat).length === 2 ? 'split' : 'banden'}
          gekozen={null}
          onKies={(id) => void kies(id as LeverSoort)}
          opties={levermomenten(staat).map((l) => ({ id: l.soort, woord: LEVER_WOORD[l.soort], zin: leverZin(l.soort, l.wanneer) }))}
        />
      </section>
    )
  }
  // Met de API staat het adres in het profiel, niet in de app: dan alleen wanneer.
  const waar = moment.soort === 'brengen' ? (staat.spiegel ? undefined : adresRegel(voorbeeldLid.adres)) : moment.waar
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 className="label">Hoe je ze krijgt</h2>
      <div className="lever-rij lijn-boven lijn-onder">
        <strong>{LEVER_WOORD[moment.soort]}</strong>
        <span>{moment.wanneer}{waar ? `, ${waar}` : ''}</span>
      </div>
    </section>
  )
}

/** Toestand: een wijn is net op terwijl je bestelde. Er is niets besteld. */
export function NetOp({ ga }: { ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const op = tekorten(staat)
  const regels = mandjeRegels(staat)
  if (op.length === 0) {
    return (
      <>
        <Kop />
        <main className="sectie"><p className="tekst">Alles wat je koos is er nog.</p></main>
        <Onderkant ga={ga} knop={<Hoofdknop onClick={() => ga({ scherm: 'bestelling' })}>Naar de bon</Hoofdknop>} />
      </>
    )
  }
  const namen = op.map((w) => `de ${roepNaam(w).toLowerCase()}`)
  const kop = namen.length === 1 ? `${namen[0]} is net op.` : `${namen.slice(0, -1).join(', ')} en ${namen.at(-1)} zijn net op.`
  const allesWeg = op.every((w) => w.voorraad === 0)
  const blijft = regels.some((r) => r.wijn.voorraad > 0)
  const knop = !blijft ? 'Terug naar het aanbod' : allesWeg ? 'Verder zonder' : 'Bestel wat er nog is'

  return (
    <>
      <Kop />
      <main className="sectie" style={{ gap: 16 }}>
        <h1 className="goud" style={{ fontSize: 48, fontWeight: 700, lineHeight: '43px', textTransform: 'uppercase' }}>{kop}</h1>
        <div className="bon-klein" style={{ display: 'block' }}>
          <BonRegels
            regels={regels.map((r) => ({
              sleutel: r.wijn.wijnId,
              aantal: r.aantal,
              naam: korteNaam(r.wijn),
              jaargang: r.wijn.jaargang,
              prijs: r.wijn.prijs,
              weg: r.aantal > r.wijn.voorraad,
            }))}
          />
        </div>
        <p className="tekst gedempt">
          Iemand was je net voor. Er is niets besteld en niets betaald.
          {op.some((w) => w.voorraad > 0) && ` Van ${op.filter((w) => w.voorraad > 0).map((w) => `de ${korteNaam(w)} zijn er nog ${w.voorraad}`).join(', ')}.`}
        </p>
      </main>
      <Onderkant
        ga={ga}
        knop={
          <Hoofdknop
            onClick={() => {
              dispatch({ type: 'pasMandjeAan' })
              ga({ scherm: blijft ? 'bestelling' : 'aanbod' })
            }}
          >
            {knop}
          </Hoofdknop>
        }
      />
    </>
  )
}

function Onbekend({ ga }: { ga: Ga }) {
  return (
    <>
      <Kop />
      <main className="sectie"><p className="tekst">Deze bon is er niet (meer).</p></main>
      <Onderkant ga={ga} knop={<Hoofdknop onClick={() => ga({ scherm: 'aanbod' })}>Naar het aanbod</Hoofdknop>} />
    </>
  )
}
