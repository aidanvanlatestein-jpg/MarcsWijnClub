import { Check, Send } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { LidOverzicht } from '../bron'
import { Blad } from '../onderdelen/Blad'
import { BeheerMenu } from '../onderdelen/BeheerMenu'
import { Hoofdknop } from '../onderdelen/Knoppen'
import { Kop } from '../onderdelen/Kop'
import { kortDatum } from '../opmaak'
import { LEEG_FORMULIER, leesUitnodiging, type UitnodigFormulier } from '../leden'
import { controleerAdres } from '../regels'
import type { Ga } from '../route'
import { useBron, useStaat } from '../staat'

type Paneel = { soort: 'uitnodigen' } | { soort: 'adres'; lid: LidOverzicht } | { soort: 'verwijderen'; lid: LidOverzicht }

/** De kolommen van de ledenlijst, in de volgorde van de cellen in LidRij. */
const KOLOMMEN = ['Lid', 'Adres', 'Ingelogd', 'Actie']

/**
 * Beheer: de leden (#/beheer/leden). Design-v4 tekent dit scherm niet; het volgt Afleveren, het dichtstbijzijnde
 * beheerscherm: één tabel, op de telefoon een kaart per lid en breed kolommen (app.css, "Beheer, breed"). Marc nodigt
 * uit, ziet wie nog niet inlogde, stuurt de uitnodiging opnieuw, wijzigt het adres en verwijdert een lid. Alles gaat
 * via de bron: met de API naar /api/beheer/leden, in het voorbeeld naar de voorbeeldserver. Er gaat geen mail weg.
 */
export function Leden({ ga }: { ga: Ga }) {
  const [, dispatch] = useStaat()
  const bron = useBron()
  const [leden, setLeden] = useState<LidOverzicht[] | null>(null)
  const [fout, setFout] = useState<string | null>(null)
  const [paneel, setPaneel] = useState<Paneel | null>(null)
  const melding = useCallback((kop: string, tekst: string) => dispatch({ type: 'melding', melding: { kop, tekst } }), [dispatch])

  // Na elke wijziging de lijst opnieuw: versie telt op, en het effect vraagt de bron.
  const [versie, setVersie] = useState(0)
  const laad = useCallback(() => setVersie((v) => v + 1), [])
  useEffect(() => {
    let weg = false
    void bron.leden().then((uit) => {
      if (weg) return
      if (uit.ok) {
        setLeden(uit.waarde)
        setFout(null)
      } else setFout(uit.fout.bericht)
    })
    return () => {
      weg = true
    }
  }, [bron, versie])

  const opnieuw = async (lid: LidOverzicht) => {
    const uit = await bron.nodigOpnieuwUit(lid.lidId)
    if (!uit.ok) return melding('Opnieuw uitnodigen lukte niet', uit.fout.bericht)
    melding(uit.waarde.uitnodigingVerstuurd ? 'Uitnodiging opnieuw gestuurd' : 'Mail niet verstuurd', uit.waarde.uitnodigingVerstuurd
      ? `${lid.naam} krijgt de uitnodiging nog een keer.`
      : 'De mail kon niet weg. Probeer het later opnieuw.')
    laad()
  }

  const nietIngelogd = leden?.filter((l) => !l.ingelogd).length ?? 0
  return (
    <>
      <Kop sub="Beheer" rechts={<span />} />
      <BeheerMenu ga={ga} huidig="leden" />
      <main className="leden">
        <div className="masthead">
          <h1 className="groot" style={{ fontSize: 'min(88px, 22vw)' }}>Leden</h1>
          {leden && (
            <p className="tekst gedempt">
              {leden.length} {leden.length === 1 ? 'lid' : 'leden'}
              {nietIngelogd > 0 ? ` · ${nietIngelogd} nog niet ingelogd` : ''}
            </p>
          )}
        </div>
        <section className="sectie" style={{ paddingTop: 4, gap: 0 }} aria-label="Leden">
          {fout && <p className="fout" role="alert">{fout}</p>}
          {leden && leden.length === 0 && <p className="tekst gedempt" style={{ padding: '16px 0' }}>Nog geen leden.</p>}
          {/* Eén tabel voor een schermlezer, breed en smal, zoals Afleveren. */}
          {leden && leden.length > 0 && (
            <div className="leden-tabel" role="table" aria-label="Leden">
              <div role="rowgroup" className="aflever-kop">
                <div role="row">
                  {KOLOMMEN.map((k) => <span key={k} role="columnheader">{k}</span>)}
                </div>
              </div>
              <div role="rowgroup">
                {leden.map((l) => (
                  <LidRij
                    key={l.lidId}
                    lid={l}
                    onOpnieuw={() => void opnieuw(l)}
                    onAdres={() => setPaneel({ soort: 'adres', lid: l })}
                    onVerwijder={() => setPaneel({ soort: 'verwijderen', lid: l })}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
        <div style={{ height: 16 }} />
      </main>
      <div className="onderkant">
        <div className="hoofdknop-zone">
          <Hoofdknop className="klein" icoon={<Send size={24} aria-hidden />} onClick={() => setPaneel({ soort: 'uitnodigen' })}>
            Lid uitnodigen
          </Hoofdknop>
        </div>
      </div>
      {paneel?.soort === 'uitnodigen' && (
        <UitnodigPaneel
          onSluit={() => setPaneel(null)}
          onKlaar={(naam, verstuurd) => {
            setPaneel(null)
            melding(verstuurd ? `${naam} is uitgenodigd` : `${naam} staat erin`, verstuurd
              ? 'De uitnodiging is gestuurd. Het lid logt in met dit e-mailadres en krijgt dan een code.'
              : 'De mail kon niet weg. Stuur hem later opnieuw.')
            laad()
          }}
        />
      )}
      {paneel?.soort === 'adres' && (
        <AdresPaneel
          lid={paneel.lid}
          onSluit={() => setPaneel(null)}
          onKlaar={(tekst) => {
            setPaneel(null)
            melding('Adres bijgewerkt', tekst)
            laad()
          }}
        />
      )}
      {paneel?.soort === 'verwijderen' && (
        <VerwijderPaneel
          lid={paneel.lid}
          onSluit={() => setPaneel(null)}
          onKlaar={() => {
            setPaneel(null)
            melding(`${paneel.lid.naam} is verwijderd`, 'Bestellingen en biedingen blijven staan voor de boekhouding.')
            laad()
          }}
        />
      )}
    </>
  )
}

function LidRij({ lid, onOpnieuw, onAdres, onVerwijder }: { lid: LidOverzicht; onOpnieuw: () => void; onAdres: () => void; onVerwijder: () => void }) {
  return (
    <div role="row" className="leden-rij">
      <span role="cell" className="leden-wie">
        <strong>{lid.naam}</strong>
        <span>{lid.email}</span>
      </span>
      <span role="cell" className="leden-adres">{lid.heeftAdres ? 'Adres bekend' : 'Geen adres'}</span>
      <span role="cell" className={lid.ingelogd ? 'leden-status' : 'leden-status goud'}>
        {lid.ingelogd ? 'Ingelogd' : `Nog niet ingelogd${lid.uitgenodigdOp ? ` · uitgenodigd ${kortDatum(lid.uitgenodigdOp)}` : ''}`}
      </span>
      <span role="cell" className="leden-acties">
        {!lid.ingelogd && (
          <button type="button" className="knop-klein grijs" onClick={onOpnieuw} aria-label={`Nodig ${lid.naam} opnieuw uit`}>Opnieuw</button>
        )}
        <button type="button" className="knop-klein grijs" onClick={onAdres} aria-label={`Adres van ${lid.naam}`}>Adres</button>
        <button type="button" className="knop-klein grijs" onClick={onVerwijder} aria-label={`Verwijder ${lid.naam}`}>Verwijder</button>
      </span>
    </div>
  )
}

function Invoer({ label, waarde, onWijzig, soort = 'text', autoComplete }: {
  label: string
  waarde: string
  onWijzig: (w: string) => void
  soort?: 'text' | 'email'
  autoComplete?: string
}) {
  return (
    <label className="veld-zwart">
      <span>{label}</span>
      <input className="invoer" type={soort} value={waarde} autoComplete={autoComplete ?? 'off'} onChange={(e) => onWijzig(e.target.value)} />
    </label>
  )
}

/** Uitnodigen: naam, e-mail en het verplichte vinkje "18 jaar of ouder". Een adres mag erbij. */
function UitnodigPaneel({ onSluit, onKlaar }: { onSluit: () => void; onKlaar: (naam: string, verstuurd: boolean) => void }) {
  const bron = useBron()
  const [f, setF] = useState<UitnodigFormulier>(LEEG_FORMULIER)
  const [fout, setFout] = useState<string | null>(null)
  const [bezig, setBezig] = useState(false)
  const zet = (veld: keyof UitnodigFormulier) => (waarde: string | boolean) => {
    setF((oud) => ({ ...oud, [veld]: waarde }))
    setFout(null)
  }
  const stuur = async () => {
    if (bezig) return
    const gelezen = leesUitnodiging(f)
    if (!gelezen.ok) return setFout(gelezen.fout)
    setBezig(true)
    const uit = await bron.nodigUit(gelezen.uitnodiging)
    setBezig(false)
    if (!uit.ok) return setFout(uit.fout.bericht)
    onKlaar(uit.waarde.naam, uit.waarde.uitnodigingVerstuurd)
  }
  return (
    <Blad titel="Lid uitnodigen" onSluit={onSluit}>
      <form className="velden" onSubmit={(e) => { e.preventDefault(); void stuur() }}>
        <Invoer label="Naam" waarde={f.naam} onWijzig={zet('naam')} />
        <Invoer label="E-mail" soort="email" waarde={f.email} onWijzig={zet('email')} />
        <button type="button" role="checkbox" aria-checked={f.volwassen} className="vinkje-rij" onClick={() => zet('volwassen')(!f.volwassen)}>
          <span className="vinkje" aria-hidden>{f.volwassen && <Check size={20} strokeWidth={3} />}</span>
          18 jaar of ouder
        </button>
        <p className="tekst klein gedempt">Je bevestigt dat het lid 18 jaar of ouder is. Zonder vinkje kun je niet uitnodigen.</p>
        <p className="tekst klein gedempt">Adres, alleen als je wilt brengen. Mag leeg.</p>
        <Invoer label="Straat en huisnummer" waarde={f.straat} onWijzig={zet('straat')} />
        <div className="leden-postcode">
          <Invoer label="Postcode" waarde={f.postcode} onWijzig={zet('postcode')} />
          <Invoer label="Plaats" waarde={f.plaats} onWijzig={zet('plaats')} />
        </div>
        {fout && <p className="fout" role="alert">{fout}</p>}
        <Hoofdknop type="submit" disabled={!f.volwassen || bezig} aria-busy={bezig || undefined}>Stuur de uitnodiging</Hoofdknop>
        <p className="uitleg-voorbeeld">Het lid krijgt een mail met de link naar de app, zonder wachtwoord. In het voorbeeld gaat er geen mail weg.</p>
      </form>
    </Blad>
  )
}

/** Het adres wijzigen of wissen. Het huidige adres staat niet in de lijst; vul het nieuwe in. */
function AdresPaneel({ lid, onSluit, onKlaar }: { lid: LidOverzicht; onSluit: () => void; onKlaar: (tekst: string) => void }) {
  const bron = useBron()
  const [adres, setAdres] = useState({ straat: '', postcode: '', plaats: '' })
  const [fout, setFout] = useState<string | null>(null)
  const [bezig, setBezig] = useState(false)
  const zet = (veld: keyof typeof adres) => (waarde: string) => {
    setAdres((oud) => ({ ...oud, [veld]: waarde }))
    setFout(null)
  }
  const bewaar = async (wissen: boolean) => {
    if (bezig) return
    const gelezen = wissen ? { adres: null } : controleerAdres(adres)
    if (gelezen.fout) return setFout('Vul straat met huisnummer, postcode en plaats in.')
    if (!wissen && !gelezen.adres) return setFout('Vul het nieuwe adres in, of wis het adres.')
    setBezig(true)
    const uit = await bron.zetAdres(lid.lidId, gelezen.adres)
    setBezig(false)
    if (!uit.ok) return setFout(uit.fout.bericht)
    onKlaar(gelezen.adres ? `Het adres van ${lid.naam} is gewijzigd.` : `${lid.naam} heeft geen adres meer.`)
  }
  return (
    <Blad titel={`Adres van ${lid.naam}`} onSluit={onSluit}>
      <form className="velden" onSubmit={(e) => { e.preventDefault(); void bewaar(false) }}>
        <p className="tekst gedempt">{lid.heeftAdres ? 'Er staat een adres. Vul het nieuwe in, of wis het.' : 'Er staat nog geen adres.'}</p>
        <Invoer label="Straat en huisnummer" waarde={adres.straat} onWijzig={zet('straat')} />
        <div className="leden-postcode">
          <Invoer label="Postcode" waarde={adres.postcode} onWijzig={zet('postcode')} />
          <Invoer label="Plaats" waarde={adres.plaats} onWijzig={zet('plaats')} />
        </div>
        {fout && <p className="fout" role="alert">{fout}</p>}
        <Hoofdknop type="submit" disabled={bezig}>Bewaar het adres</Hoofdknop>
        {lid.heeftAdres && (
          <button type="button" className="knop-grijs midden" disabled={bezig} onClick={() => void bewaar(true)}>
            <span>Wis het adres</span>
          </button>
        )}
      </form>
    </Blad>
  )
}

/** Verwijderen is niet terug te draaien: daarom eerst een bevestiging, zoals bij het sluiten van de avond (M10). */
function VerwijderPaneel({ lid, onSluit, onKlaar }: { lid: LidOverzicht; onSluit: () => void; onKlaar: () => void }) {
  const bron = useBron()
  const [fout, setFout] = useState<string | null>(null)
  const [bezig, setBezig] = useState(false)
  const verwijder = async () => {
    if (bezig) return
    setBezig(true)
    const uit = await bron.verwijderLid(lid.lidId)
    setBezig(false)
    if (!uit.ok) return setFout(uit.fout.bericht)
    onKlaar()
  }
  return (
    <Blad titel={`${lid.naam} verwijderen?`} onSluit={onSluit}>
      <p className="tekst">
        {lid.naam} kan daarna niet meer inloggen. Naam, e-mail en adres zijn weg; bestellingen en biedingen blijven staan
        voor de boekhouding. Dit kun je niet terugdraaien.
      </p>
      {fout && <p className="fout" role="alert">{fout}</p>}
      <Hoofdknop onClick={() => void verwijder()} disabled={bezig}>Verwijder {lid.naam}</Hoofdknop>
      <button type="button" className="knop-grijs" onClick={onSluit}>
        <span>Toch niet</span>
      </button>
    </Blad>
  )
}
