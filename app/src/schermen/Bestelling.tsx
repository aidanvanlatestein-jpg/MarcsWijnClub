import { Bon } from '../onderdelen/Bon'
import { Keuze } from '../onderdelen/Keuze'
import { Hoofdknop, Onderkant } from '../onderdelen/Knoppen'
import { TerugLink } from '../onderdelen/Kop'
import { adresRegel, kortDatum, nuUtc, tijd } from '../opmaak'
import { terug, type Ga } from '../route'
import { useRef, useState } from 'react'
import { betaalpagina, meldingVoor, nieuweSleutel } from '../bron'
import { bestelduur, stopBestelduur } from '../bestelduur'
import { bonNummer, korteNaam, levermoment, levermomenten, mandjeRegels, useBron, useStaat, vergeetAchttien } from '../staat'
import type { LeverSoort } from '../types'
import { voorbeeldLid } from '../voorbeeld'
import { V10 } from '../schakelaars'
import { GesprekAfrekenen } from './Gesprek'

export const LEVER_WOORD: Record<LeverSoort, string> = { brengen: 'Breng', halen: 'Haal' }

/** "Ik breng ze donderdagavond", "Jij haalt ze zaterdag op". */
export function leverZin(soort: LeverSoort, wanneer: string): string {
  const uur = Number(/(\d{2}):\d{2}/.exec(wanneer)?.[1] ?? 0)
  const dag = wanneer.split(' ')[0].toLowerCase() + (uur >= 17 ? 'avond' : '')
  return soort === 'brengen' ? `Ik breng ze ${dag}` : `Jij haalt ze ${dag} op`
}

/**
 * De bon (design-v4): controle, brengen of halen, en meteen betalen met iDEAL. Op het moment van
 * betalen ontstaat de bestelling; Marc houdt de flessen 15 minuten vast.
 */
export function Bestelling({ ga }: { ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const bron = useBron()
  const [bezig, setBezig] = useState(false)
  // Eén sleutel per bestelpoging: tikt het lid twee keer, dan blijft het één bestelling.
  const sleutel = useRef(nieuweSleutel())
  const regels = mandjeRegels(staat)
  const { lijst } = staat
  const naarAanbod = () => terug(() => ga({ scherm: 'aanbod' }))

  if (lijst.status !== 'open' || regels.length === 0) {
    return (
      <>
        <TerugLink titel="Terug naar het aanbod" onTerug={() => ga({ scherm: 'aanbod' })} />
        <main className="sectie">
          <p className="tekst">{lijst.status === 'open' ? 'Je hebt nog geen flessen gekozen.' : 'De avond is gesloten; bestellen kan niet meer.'}</p>
        </main>
      </>
    )
  }

  const nu = nuUtc()
  const gekozen = levermoment(staat, staat.levering) ? staat.levering : null
  // Brengen kan alleen naar een adres. Zonder adres vraagt de app er eerst om; dat scherm is nog niet getekend.
  const opties = levermomenten(staat).map((l) => ({ id: l.soort, woord: LEVER_WOORD[l.soort], zin: leverZin(l.soort, l.wanneer) }))

  const betaal = async () => {
    if (!gekozen || bezig) return
    setBezig(true)
    const duur = bestelduur()
    const uit = await bron.bestel({
      sleutel: sleutel.current,
      levering: gekozen,
      regels: regels.map((r) => ({ wijnId: r.wijn.wijnId, aantal: r.aantal })),
      ...(duur === undefined ? {} : { bestelduur: duur }),
    })
    if (uit.ok) {
      sleutel.current = nieuweSleutel()
      stopBestelduur()
      dispatch({ type: 'besteld', levering: gekozen })
      const { bestellingId } = uit.waarde
      const pagina = betaalpagina(uit.waarde.betaalUrl, bestellingId)
      if (pagina.soort === 'mollie') {
        // Naar de betaalpagina van Mollie; de redirectUrl brengt het lid terug op #/bon/{bestellingId}. De knop blijft
        // uit tot de browser weg is.
        dispatch({ type: 'betaalpagina', waarde: { bestellingId, soort: 'mollie', op: nuUtc() } })
        window.location.assign(pagina.url)
        return
      }
      setBezig(false)
      // De nagebootste betaalpagina opent op de bon. Zonder betaalpagina (Mollie gaf er net geen): de bon met "Betaal".
      dispatch({ type: 'betaalpagina', waarde: pagina.soort === 'app' ? { bestellingId, soort: 'app', op: nuUtc() } : null })
      ga({ scherm: 'bon', bestellingId })
      return
    }
    setBezig(false)
    if (uit.fout.fout === 'uitverkocht') {
      // Iemand was je net voor: het scherm "net op" zegt welke wijn, en wat er nog is.
      ga({ scherm: 'net-op' })
    } else if (uit.fout.fout === 'niet_bevestigd') {
      // Het profiel zegt dat de stap 18 of ouder nog niet bevestigd is: terug naar die stap.
      vergeetAchttien()
      dispatch({ type: 'melding', melding: meldingVoor(uit.fout) })
    } else {
      dispatch({ type: 'melding', melding: meldingVoor(uit.fout) })
    }
  }

  if (V10) {
    return (
      <GesprekAfrekenen
        ga={ga}
        regels={regels}
        gekozen={gekozen}
        bezig={bezig}
        onKies={(levering) => dispatch({ type: 'levering', levering })}
        onBetaal={() => void betaal()}
        onTerug={naarAanbod}
      />
    )
  }

  return (
    <>
      <TerugLink titel="Terug naar het aanbod" onTerug={naarAanbod} />
      <main>
        <h1 className="sr">Je bon</h1>
        <Bon
          kop={staat.spiegel ? `${kortDatum(nu)} · ${tijd(nu)}` : `Nº ${bonNummer(staat.volgendeBon)} · ${kortDatum(nu)} · ${tijd(nu)}`}
          tafel={staat.spiegel ? 'Jouw bon' : voorbeeldLid.naam}
          regels={regels.map((r) => ({ sleutel: r.wijn.wijnId, aantal: r.aantal, naam: korteNaam(r.wijn), jaargang: r.wijn.jaargang, prijs: r.wijn.prijs }))}
          voet={<>Ik houd je flessen 15 minuten vast. — Marc</>}
        />
        <section className="sectie bestel-keuze" style={{ paddingTop: 26 }}>
          <h2 className="label">Hoe krijg je ze?</h2>
          <Keuze
            label="Brengen of halen"
            vorm={opties.length === 2 ? 'split' : 'banden'}
            gekozen={gekozen}
            onKies={(id) => dispatch({ type: 'levering', levering: id as LeverSoort })}
            opties={opties}
          />
          {gekozen === 'brengen' && !staat.spiegel && voorbeeldLid.adres && <p className="tekst klein gedempt">Naar {adresRegel(voorbeeldLid.adres)}.</p>}
          <p className="uitleg-voorbeeld">Voorbeeld: de zin op de bon is in de stem van Marc; hij kiest zelf zijn woorden.</p>
        </section>
      </main>
      <Onderkant
        ga={ga}
        knop={<Hoofdknop goud disabled={!gekozen || bezig} onClick={() => void betaal()}>{gekozen ? 'Betaal met iDEAL' : 'Kies breng of haal'}</Hoofdknop>}
      />
    </>
  )
}
