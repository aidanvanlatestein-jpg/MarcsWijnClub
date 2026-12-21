import { geldigOver } from '../bron'
import { Flessenrij } from '../onderdelen/Flessenrij'
import { GrootBedrag, Onderkant, Stippellijn } from '../onderdelen/Knoppen'
import { OverWijn } from '../onderdelen/OverWijn'
import { TerugLink, ZwevendeNav } from '../onderdelen/Kop'
import { naamMetJaar, tijd } from '../opmaak'
import { terug, type Ga } from '../route'
import { V10 } from '../schakelaars'
import { useStaat, zoekWijn } from '../staat'
import { GesprekAanbod } from './Gesprek'

/**
 * Wijn (design-v4): foto, naam, Marcs tekst, erbij en drinken, prijs en de flessenrij. Heeft Marc een tekst over
 * de wijn goedgekeurd die de app op het web opzocht, dan staat die er apart onder, met de bronnen. Vanuit de
 * aankondiging is de wijn alvast te bekijken; bestellen kan pas als Marc hem op tafel zet.
 */
export function WijnVanDeLijst({ wijnId, ga }: { wijnId: string; ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const wijn = zoekWijn(staat, wijnId)
  const naarAanbod = () => terug(() => ga({ scherm: 'aanbod' }))

  if (!wijn || staat.lijst.status !== 'open') {
    return (
      <>
        <TerugLink titel="Het aanbod" onTerug={() => ga({ scherm: 'aanbod' })} />
        <main className="sectie"><p className="tekst">Deze wijn staat niet (meer) op de lijst.</p></main>
      </>
    )
  }

  // Ontwerp V10 heeft tijdens de avond geen wijnpagina: een link naar een wijn opent het aanbod met het blad
  // "Hoeveel flessen?" voor die wijn. Vóór de avond, vanuit de aankondiging van V4, blijft deze pagina.
  if (V10 && staat.lijst.fase === 'live' && wijn.opTafelSinds) return <GesprekAanbod ga={ga} open={wijn.wijnId} />

  const gekozen = staat.mandje[wijn.wijnId] ?? 0
  const opTafel = Boolean(wijn.opTafelSinds)
  const op = wijn.voorraad <= 0
  const partij = wijn.partij ?? wijn.voorraad
  const streek = [wijn.streek, wijn.land].filter(Boolean).join(', ')
  const herkomst = [wijn.kleur, wijn.druif, streek, wijn.volheid].filter(Boolean).join(' · ')
  const kies = (aantal: number) => dispatch({ type: 'mandje', wijnId: wijn.wijnId, aantal })

  return (
    <>
      <main>
        <div className="foto-kop">
          {wijn.foto ? <img src={wijn.foto} alt="" /> : null}
          <span className="verloop" aria-hidden />
          <ZwevendeNav titel="Het aanbod" onTerug={naarAanbod} vraag={`Hoi Marc, een vraag over de ${naamMetJaar(wijn)}: `} />
        </div>
        <div className="wijn-inhoud">
          <h1 className="naam-groot">
            {wijn.naam}
            {wijn.jaargang ? <span className="jaar">{wijn.jaargang}</span> : null}
          </h1>
          {herkomst && <p className="herkomst-regel">{herkomst}</p>}
          <figure className="citaat" style={{ margin: 0 }}>
            <span className="citaat-teken" aria-hidden>“</span>
            <div>
              <blockquote style={{ margin: 0 }}><p>{wijn.tekst}</p></blockquote>
              <figcaption className="door">— MARC</figcaption>
            </div>
          </figure>
          {(wijn.spijs || wijn.drinken) && (
            <>
              <Stippellijn />
              <div className="twee-kolommen">
                {wijn.spijs && (
                  <div>
                    <h2 className="blok-kop">Erbij</h2>
                    <p className="blok-tekst">{wijn.spijs}</p>
                  </div>
                )}
                {wijn.drinken && (
                  <div>
                    <h2 className="blok-kop">Drinken</h2>
                    <p className="blok-tekst">{wijn.drinken}</p>
                  </div>
                )}
              </div>
            </>
          )}
          {geldigOver(wijn.over) && (
            <>
              <Stippellijn />
              <OverWijn over={wijn.over} />
            </>
          )}
          <Stippellijn />
          <div className="prijs-groot">
            <GrootBedrag centen={wijn.prijs} />
            <p className="rechts">
              <span>PER FLES</span>
              <span>{!opTafel ? `${partij} FLESSEN` : op ? 'UITVERKOCHT' : `${wijn.voorraad} VAN ${partij} OVER`}</span>
            </p>
          </div>
          {!opTafel && (
            <p className="label goud" style={{ padding: '8px 0' }}>
              {staat.lijst.fase === 'aangekondigd' ? `Komt vanavond op tafel · vanaf ${tijd(staat.lijst.begin)}` : 'Marc zet deze wijn straks op tafel'}
            </p>
          )}
          {opTafel && (
            <Flessenrij groot uitleg vrij={wijn.voorraad} weg={Math.max(0, partij - wijn.voorraad)} gekozen={gekozen} onKies={kies} naam={naamMetJaar(wijn)} />
          )}
        </div>
      </main>
      <Onderkant ga={ga} bon />
    </>
  )
}
