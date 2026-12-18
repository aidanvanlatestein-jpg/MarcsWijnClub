import { geldigOver } from '../bron'
import { overAlineas } from '../opmaak'
import type { Bron, Over } from '../types'

/** De bronnen onder een tekst over een wijn. Een bron opent in een nieuw tabblad en krijgt niets mee van de app. */
export function Bronnen({ bronnen }: { bronnen: Bron[] }) {
  return (
    <ul className="bronnen" aria-label="Bronnen">
      {bronnen.map((b) => (
        <li key={b.url}>
          <a href={b.url} target="_blank" rel="noopener noreferrer nofollow">{b.titel}</a>
        </li>
      ))}
    </ul>
  )
}

/**
 * Over deze wijn, zoals een lid het ziet: de alinea's en eronder de bronnen. Dit is niet Marcs tekst, dus zonder
 * aanhalingsteken en zonder zijn naam. Zonder bronnen met een veilig adres toont de app niets.
 */
export function OverWijn({ over }: { over?: Over }) {
  const geldig = geldigOver(over)
  if (!geldig) return null
  return (
    <section className="over-wijn" aria-labelledby="over-wijn-kop">
      <h2 id="over-wijn-kop" className="blok-kop">Over deze wijn</h2>
      {overAlineas(geldig.tekst).map((a, i) => (
        <p key={i} className="blok-tekst">
          {a.kop && <strong>{a.kop}: </strong>}
          {a.tekst}
        </p>
      ))}
      <p className="label over-bron-kop">Opgezocht op het web · bronnen</p>
      <Bronnen bronnen={geldig.bronnen} />
    </section>
  )
}
