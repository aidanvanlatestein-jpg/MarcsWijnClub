import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { BeheerMenu } from '../onderdelen/BeheerMenu'
import { BeheerBlok } from '../onderdelen/Beheervelden'
import { Blad } from '../onderdelen/Blad'
import { Duim } from '../onderdelen/Foto'
import { KlaarzetPaneel, prijsRegel } from '../onderdelen/Klaarzetten'
import { Hoofdknop } from '../onderdelen/Knoppen'
import { Kop, TerugLink } from '../onderdelen/Kop'
import { dagDatum, euro, naamMetJaar, naarInvoer, nuUtc, tijd, tijdvak, vanInvoer } from '../opmaak'
import type { Reden } from '../regels'
import type { Ga } from '../route'
import { avondLoopt, geplandeTijden, herletter, huisregelsVan, korteNaam, nogHetVoorstel, plus, redenenVoorConcept, stelVoor, tijdenBuitenAvond, useBron, useStaat, zoekConcept, zoekKaart, type Concept } from '../staat'
import { meldingVoor, MAX_TAFELBERICHT } from '../bron'
import { AVOND_VANZELF, VANZELF, VOORSTEL } from '../schakelaars'
import type { Levering, Wijn } from '../types'
import { REDEN_TEKST, tekortTekst, type Tekort } from '../voorstel'
import { aankondiging, VANZELF_TEKST } from '../vanzelf'

/**
 * Twee stappen sinds roadmap 29, O5: de volgorde en de veiling staan bij de wijnen, en de controle is het paneel
 * dat opent voor het aankondigen.
 */
const STAPPEN = ['gegevens', 'wijnen'] as const
type PlanStap = (typeof STAPPEN)[number]

const STAP_WOORD: Record<PlanStap, string> = { gegevens: 'Gegevens', wijnen: 'Wijnen' }

/** Wat er nog ontbreekt, in woorden voor Marc, en bij welke stap hij het oplost. 'avond' is de avond van nu. */
const REDEN: Record<Reden, { tekst: string; stap: PlanStap | 'avond' }> = {
  andere_avond: { tekst: 'Er is al een avond aangekondigd of open. Sluit die eerst: er is er één tegelijk.', stap: 'avond' },
  geen_titel: { tekst: 'Geef de avond een titel.', stap: 'gegevens' },
  geen_tijd: { tekst: 'Kies wanneer de avond begint en eindigt.', stap: 'gegevens' },
  tijd_omgekeerd: { tekst: 'Het einde ligt voor het begin.', stap: 'gegevens' },
  begin_voorbij: { tekst: 'Het begin ligt in het verleden.', stap: 'gegevens' },
  geen_levering: { tekst: 'Kies brengen, halen of allebei.', stap: 'gegevens' },
  geen_wijn: { tekst: 'Zet minstens één wijn op de lijst.', stap: 'wijnen' },
  hamer_buiten_avond: { tekst: 'De hamer van de veiling valt niet binnen de avond.', stap: 'wijnen' },
}

/** Iets wat nog niet klopt aan een avond die vanzelf loopt, met de stap waar Marc het oplost: altijd de wijnen. */
interface PlanPunt {
  tekst: string
  stap: PlanStap
}

/** Een zin bij een wijn: één regel van hoogstens 280 tekens, zonder link (zoals een bericht aan de tafel). */
function zinKlopt(zin?: string): boolean {
  const schoon = zin?.trim() ?? ''
  return !schoon || (schoon.length <= MAX_TAFELBERICHT && !/[\r\n]/.test(schoon) && !/https?:\/\/|www\./i.test(schoon))
}

/** Wat nog niet klopt aan de tijden en zinnen van een avond die vanzelf loopt (roadmap 30, stap C). */
function planPunten(c: Concept): PlanPunt[] {
  if (!AVOND_VANZELF || !c.vanzelf) return []
  const punten: PlanPunt[] = []
  if (tijdenBuitenAvond(c).length > 0) punten.push({ tekst: 'Een wijn staat op een tijd buiten de avond.', stap: 'wijnen' })
  if (!c.wijnen.every((w) => zinKlopt(w.zin))) punten.push({ tekst: 'Een zin is te lang of heeft een link.', stap: 'wijnen' })
  return punten
}

/** Plannen: alle avonden in voorbereiding, of één concept in twee stappen. */
export function Plannen({ ga, lijstId }: { ga: Ga; lijstId?: string }) {
  return lijstId ? <Concept ga={ga} lijstId={lijstId} /> : <Overzicht ga={ga} />
}

function wanneer(c: Concept): string {
  return c.openVan ? `${dagDatum(c.openVan)} · ${tijd(c.openVan)}` : 'Nog geen datum'
}

// ---- Overzicht ----

function Overzicht({ ga }: { ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const { lijst } = staat
  const concepten = [...staat.concepten].sort((a, b) => ((a.openVan ?? '9') < (b.openVan ?? '9') ? -1 : 1))
  const nieuw = () => {
    const lijstId = `lijst-${Date.now()}`
    // Met het voorstel aan en de huisregels aan begint een nieuwe avond met de huisregels, anders met de vorige avond.
    dispatch({ type: 'nieuwConcept', lijstId, nu: nuUtc(), huisregels: VOORSTEL })
    ga({ scherm: 'beheer', tab: 'plannen', lijstId })
  }
  return (
    <>
      <Kop sub="Beheer" rechts={<span />} />
      <BeheerMenu ga={ga} huidig="plannen" />
      <main>
        <div className="masthead">
          <h1 className="groot" style={{ fontSize: 'min(88px, 22vw)' }}>Plannen</h1>
          <p className="tekst gedempt">Bereid avonden voor. Leden zien een avond pas als je hem aankondigt.</p>
        </div>
        <BeheerBlok titel="Nu" rechts={avondLoopt(staat) ? (lijst.fase === 'live' ? 'LIVE' : 'AANGEKONDIGD') : undefined}>
          {avondLoopt(staat) ? (
            <button type="button" className="beheer-wijn kaart-knop" aria-label={`${lijst.titel}, ${dagDatum(lijst.begin)}: naar de avond`} onClick={() => ga({ scherm: 'beheer' })}>
              <div>
                <strong>{lijst.titel}</strong>
                <span>{dagDatum(lijst.begin)} · {tijd(lijst.begin)} · {lijst.wijnen.length} wijnen</span>
              </div>
            </button>
          ) : (
            <p className="tekst klein gedempt">Er is geen avond aangekondigd. Kondig er hieronder een aan.</p>
          )}
        </BeheerBlok>
        <BeheerBlok titel="In voorbereiding" rechts={`${concepten.length}`}>
          {concepten.length === 0 && <p className="tekst klein gedempt">Nog niets. Begin een nieuwe avond.</p>}
          {concepten.map((c) => {
            const redenen = redenenVoorConcept(staat, c, nuUtc()).filter((r) => r !== 'andere_avond')
            const open = redenen.length + planPunten(c).length
            return (
              <button key={c.lijstId} type="button" className="beheer-wijn kaart-knop" aria-label={`${c.titel.trim() || 'Zonder titel'}, ${wanneer(c)}`} onClick={() => ga({ scherm: 'beheer', tab: 'plannen', lijstId: c.lijstId })}>
                <div>
                  <strong>{c.titel.trim() || 'Zonder titel'}</strong>
                  <span>{wanneer(c)} · {c.wijnen.length} {c.wijnen.length === 1 ? 'wijn' : 'wijnen'}{c.veiling ? ' · veiling' : ''}</span>
                  <span className={open ? 'goud' : undefined}>{open ? `Nog ${open} ${open === 1 ? 'punt' : 'punten'}` : avondLoopt(staat) ? 'Compleet. Aankondigen kan na de avond van nu' : 'Klaar om aan te kondigen'}</span>
                  {VANZELF && c.kondigAanOp && <span className="goud">{wordtAangekondigd(c.kondigAanOp)}</span>}
                </div>
              </button>
            )
          })}
        </BeheerBlok>
        {VOORSTEL && <VraagVoorstel ga={ga} />}
        <div style={{ height: 24 }} />
      </main>
      <div className="onderkant">
        <div className="hoofdknop-zone">
          <Hoofdknop onClick={nieuw}>Nieuwe avond</Hoofdknop>
        </div>
      </div>
    </>
  )
}

/**
 * Stel een avond voor (onderwerp 30, stap B): de app maakt een concept uit de voorraad met de huisregels. Is er te
 * weinig, dan zegt het blok waarom, met een knop naar de voorraad. Staan de huisregels uit, dan staat dat er.
 */
function VraagVoorstel({ ga }: { ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const [uitkomst, setUitkomst] = useState<{ uit: boolean; tekort: Tekort | null } | null>(null)
  const regels = huisregelsVan(staat)
  const vraag = () => {
    const lijstId = `lijst-${Date.now()}`
    const nu = nuUtc()
    // Eerst kijken wat de voorbeeldserver zou doen; dezelfde invoer geeft hetzelfde voorstel.
    const uit = stelVoor(staat, { lijstId, nu })
    if (uit.lijstId) {
      dispatch({ type: 'stelVoor', lijstId, nu })
      ga({ scherm: 'beheer', tab: 'plannen', lijstId })
      return
    }
    setUitkomst({ uit: Boolean(uit.uit), tekort: uit.tekort })
  }
  const naarHuisregels = () => ga({ scherm: 'beheer', tab: 'huisregels' })
  return (
    <BeheerBlok titel="Voorstel van de app" rechts={regels.aan ? undefined : 'UIT'}>
      <p className="tekst klein gedempt">
        De app kiest wijnen uit de voorraad volgens je huisregels: {regels.aantalWijnen} wijnen op {regels.weekdag} om {regels.begintijd}. Jij kijkt het na en kondigt aan.
      </p>
      {uitkomst?.uit && <p className="tekst klein goud" role="status">Het voorstel staat uit. Zet het aan in de huisregels.</p>}
      {uitkomst?.tekort && (
        <div role="status" className="voorstel-tekort">
          {tekortTekst(uitkomst.tekort, true).map((z) => <p key={z} className="tekst klein goud">{z}</p>)}
          <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={() => ga({ scherm: 'beheer', tab: 'voorraad' })}>Naar de voorraad →</button>
        </div>
      )}
      <button type="button" className="knop-grijs" onClick={vraag}><span>Stel een avond voor</span></button>
      <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={naarHuisregels}>Huisregels →</button>
    </BeheerBlok>
  )
}

// ---- Eén concept ----

function Concept({ ga, lijstId }: { ga: Ga; lijstId: string }) {
  const [staat, dispatch] = useStaat()
  const bron = useBron()
  const [stap, setStap] = useState<PlanStap>('gegevens')
  const [bezig, setBezig] = useState(false)
  const [controle, setControle] = useState(false)
  const [weg, setWeg] = useState(false)
  const c = zoekConcept(staat, lijstId)
  const naarOverzicht = () => ga({ scherm: 'beheer', tab: 'plannen' })

  if (!c) {
    const aangekondigd = staat.lijst.lijstId === lijstId
    return (
      <>
        <Kop sub="Beheer" rechts={<span />} />
        <BeheerMenu ga={ga} huidig="plannen" />
        <main className="sectie">
          <p className="tekst">{aangekondigd ? 'Deze avond is aangekondigd.' : 'Deze avond is er niet (meer).'}</p>
          <button type="button" className="tekstlink" style={{ alignSelf: 'flex-start' }} onClick={() => (aangekondigd ? ga({ scherm: 'beheer' }) : naarOverzicht())}>
            {aangekondigd ? 'Naar de avond' : 'Naar plannen'}
          </button>
        </main>
      </>
    )
  }

  const nummer = STAPPEN.indexOf(stap)
  const volgende = STAPPEN[nummer + 1]
  const redenen = redenenVoorConcept(staat, c, nuUtc())
  const punten = planPunten(c)
  const compleet = redenen.length === 0 && punten.length === 0

  const kondigAan = async () => {
    if (bezig) return
    setBezig(true)
    // Via de bron: met de API de avond, de wijnen en dan de status aangekondigd. Mislukt er iets, dan gaat opnieuw verder.
    const uit = await bron.kondigAan(c)
    setBezig(false)
    setControle(false)
    if (!uit.ok) {
      dispatch({ type: 'melding', melding: meldingVoor(uit.fout) })
      return
    }
    dispatch({ type: 'verwijderConcept', lijstId })
    dispatch({ type: 'melding', melding: { kop: 'De avond is aangekondigd', tekst: 'Leden zien nu welke wijnen er komen.' } })
    ga({ scherm: 'beheer' })
  }

  return (
    <>
      <Kop sub="Beheer" rechts={<span />} />
      <BeheerMenu ga={ga} huidig="plannen" />
      <TerugLink titel="Alle avonden" onTerug={naarOverzicht} rechts={<span className="stap-teller">Stap {nummer + 1} van {STAPPEN.length}</span>} />
      {/* Breed: de stappen links onder elkaar, de stap zelf en de controle rechts (app.css). */}
      <main className="plan-concept">
        <div className="masthead">
          <p className="label goud">{wanneer(c)}</p>
          <h1 className="groot" style={{ fontSize: 'min(56px, 14vw)' }}>{c.titel.trim() || 'Nieuwe avond'}</h1>
        </div>
        {VANZELF && <Vanzelf concept={c} />}
        <div className="segmenten" role="tablist" aria-label="Stappen">
          {STAPPEN.map((s) => (
            <button key={s} type="button" role="tab" aria-selected={s === stap} onClick={() => setStap(s)}>{STAP_WOORD[s]}</button>
          ))}
        </div>
        {stap === 'gegevens' && <Gegevens concept={c} />}
        {stap === 'gegevens' && (
          <div className="sectie" style={{ paddingTop: 0 }}>
            <button type="button" className="tekstlink zonder-lijn gedempt" style={{ alignSelf: 'flex-start' }} onClick={() => setWeg(true)}>Gooi deze avond weg</button>
          </div>
        )}
        {stap === 'wijnen' && <Wijnen concept={c} ga={ga} />}
        <div style={{ height: 24 }} />
      </main>
      {/* Compleet: Kondig aan staat op elk scherm, met de controle als bevestiging. Anders eerst verder, dan de controle.
          Bij een avond die vanzelf loopt, tellen de tijden en zinnen mee (roadmap 30, stap C). */}
      <div className="onderkant">
        <div className="hoofdknop-zone">
          {compleet ? (
            <Hoofdknop onClick={() => setControle(true)}>Kondig aan</Hoofdknop>
          ) : volgende ? (
            <Hoofdknop onClick={() => { setStap(volgende); window.scrollTo(0, 0) }}>Verder: {STAP_WOORD[volgende].toLowerCase()}</Hoofdknop>
          ) : (
            <Hoofdknop onClick={() => setControle(true)}>Bekijk de controle</Hoofdknop>
          )}
        </div>
      </div>
      {controle && (
        <Blad titel={compleet ? 'Kondig deze avond aan?' : 'Controle'} onSluit={() => setControle(false)}>
          <Controle
            concept={c}
            redenen={redenen}
            punten={punten}
            onStap={(s) => { setControle(false); if (s === 'avond') ga({ scherm: 'beheer' }); else { setStap(s); window.scrollTo(0, 0) } }}
          />
          <Hoofdknop disabled={!compleet || bezig} onClick={() => void kondigAan()}>Kondig aan</Hoofdknop>
          <button type="button" className="knop-grijs" onClick={() => setControle(false)}><span>{compleet ? 'Nog niet' : 'Terug'}</span></button>
        </Blad>
      )}
      {weg && (
        <Blad titel="Deze avond weggooien?" onSluit={() => setWeg(false)}>
          <p className="tekst">De avond en de prijzen verdwijnen. De wijnen blijven in de voorraad.</p>
          <Hoofdknop onClick={() => { setWeg(false); dispatch({ type: 'verwijderConcept', lijstId: c.lijstId }); naarOverzicht() }}>Gooi weg</Hoofdknop>
          <button type="button" className="knop-grijs" onClick={() => setWeg(false)}><span>Toch niet</span></button>
        </Blad>
      )}
    </>
  )
}

// ---- Vanzelf plannen (onderwerp 30, stap D) ----

function wordtAangekondigd(op: string): string {
  return `Wordt ${dagDatum(op).toLowerCase()} om ${tijd(op)} aangekondigd`
}

/**
 * Bij een voorstel dat de app vanzelf aankondigt: wanneer, met welke tekst, en de knop Houd tegen. Kondig aan blijft in
 * het paneel Controle, voor wie niet wil wachten. Hield Marc het tegen, of mocht de app het niet, dan staat dat er.
 */
function Vanzelf({ concept: c }: { concept: Concept }) {
  const [staat, dispatch] = useStaat()
  if (c.kondigAanOp) {
    const zin = huisregelsVan(staat).aankondiging ?? ''
    const tekst = c.inleiding?.trim() || aankondiging(zin, herletter(c.wijnen).map((w) => korteNaam(w)))
    return (
      <div className="sectie vanzelf-blok" role="status" aria-label="Vanzelf aankondigen">
        <p className="label goud">{wordtAangekondigd(c.kondigAanOp)}</p>
        <p className="tekst klein gedempt">Zoals het nu staat. Doe je niets, dan kondigt de app hem aan met deze tekst:</p>
        <p className="tekst klein">{tekst}</p>
        <button type="button" className="knop-grijs" onClick={() => dispatch({ type: 'houdTegen', lijstId: c.lijstId, nu: nuUtc() })}><span>Houd tegen</span></button>
      </div>
    )
  }
  if (c.tegengehouden) {
    return <p className="tekst klein goud sectie" role="status">Je hield dit voorstel tegen. Pas het aan en kondig zelf aan als je wilt.</p>
  }
  if (c.nietVanzelf) {
    return (
      <div className="sectie" role="status">
        <p className="tekst klein goud">De app kondigde dit voorstel niet aan:</p>
        {c.nietVanzelf.redenen.map((r) => <p key={r} className="tekst klein">{VANZELF_TEKST[r]}</p>)}
      </div>
    )
  }
  return null
}

// ---- Stap 1: gegevens ----

interface GegevensForm {
  titel: string
  inleiding: string
  van: string
  tot: string
  brengen: boolean
  brengenVan: string
  brengenTot: string
  halen: boolean
  halenVan: string
  halenTot: string
  waar: string
}

function naarForm(c: Concept): GegevensForm {
  const inv = (utc?: string) => (utc ? naarInvoer(utc) : '')
  return {
    titel: c.titel, inleiding: c.inleiding ?? '', van: inv(c.openVan), tot: inv(c.openTot),
    brengen: Boolean(c.levering.brengen), brengenVan: inv(c.levering.brengen?.van), brengenTot: inv(c.levering.brengen?.tot),
    halen: Boolean(c.levering.halen), halenVan: inv(c.levering.halen?.van), halenTot: inv(c.levering.halen?.tot), waar: c.levering.halen?.waar ?? '',
  }
}

/** Brengen en halen tellen pas als beide tijden er zijn. */
function leveringVan(f: GegevensForm): Levering {
  const uit: Levering = {}
  const bv = vanInvoer(f.brengenVan)
  const bt = vanInvoer(f.brengenTot)
  const hv = vanInvoer(f.halenVan)
  const ht = vanInvoer(f.halenTot)
  if (f.brengen && bv && bt) uit.brengen = { van: bv, tot: bt }
  if (f.halen && hv && ht) uit.halen = { van: hv, tot: ht, waar: f.waar.trim() || 'bij Marc' }
  return uit
}

/** Elke wijziging is meteen bewaard. Het formulier houdt wat Marc typt, het concept wat er al klopt. */
function Gegevens({ concept: c }: { concept: Concept }) {
  const [, dispatch] = useStaat()
  const [f, setF] = useState(() => naarForm(c))
  const wijzig = (w: Partial<GegevensForm>) => {
    const na = { ...f, ...w }
    // Een nieuw begin stelt de rest voor: twee en een half uur, brengen twee dagen later, halen vier dagen later.
    if (w.van && !f.van) {
      const begin = vanInvoer(w.van)
      if (begin) {
        if (!f.tot) na.tot = naarInvoer(plus(begin, 150 * 60_000))
        if (!f.brengenVan) Object.assign(na, { brengenVan: naarInvoer(plus(begin, 46 * 3_600_000)), brengenTot: naarInvoer(plus(begin, 48 * 3_600_000)) })
        if (!f.halenVan) Object.assign(na, { halenVan: naarInvoer(plus(begin, 86 * 3_600_000)), halenTot: naarInvoer(plus(begin, 88 * 3_600_000)) })
      }
    }
    // Een ander begin schuift de rest mee: het einde, brengen en halen houden hun afstand tot het begin. Zo blijft
    // een avond die de instellingen van de vorige overnam (roadmap 29, O3) kloppen als Marc alleen de dag verzet.
    if (w.van && f.van) {
      const oud = vanInvoer(f.van)
      const nieuw = vanInvoer(w.van)
      if (oud && nieuw && oud !== nieuw) {
        const verschil = new Date(nieuw).getTime() - new Date(oud).getTime()
        const mee = (lokaal: string) => {
          const utc = lokaal ? vanInvoer(lokaal) : null
          return utc ? naarInvoer(plus(utc, verschil)) : lokaal
        }
        Object.assign(na, { tot: mee(f.tot), brengenVan: mee(f.brengenVan), brengenTot: mee(f.brengenTot), halenVan: mee(f.halenVan), halenTot: mee(f.halenTot) })
      }
    }
    setF(na)
    dispatch({
      type: 'wijzigConcept', lijstId: c.lijstId, titel: na.titel, inleiding: na.inleiding,
      openVan: vanInvoer(na.van) ?? '', openTot: vanInvoer(na.tot) ?? '', levering: leveringVan(na),
    })
  }
  return (
    <section className="sectie" aria-label="Gegevens">
      {c.overgenomenVan && (
        <p className="tekst klein gedempt">Overgenomen van de avond van {dagDatum(c.overgenomenVan).toLowerCase()}. Pas aan wat afwijkt.</p>
      )}
      <Invoer label="Titel" waarde={f.titel} plaats="Bijvoorbeeld: Lijst van de week" onWijzig={(titel) => wijzig({ titel })} />
      <label className="veld-zwart">
        <span>Inleiding</span>
        <textarea className="invoer-groot" value={f.inleiding} placeholder="Wat leden bovenaan lezen" onChange={(e) => wijzig({ inleiding: e.target.value })} />
      </label>
      <div className="velden">
        <Invoer label="Begin" soort="datetime-local" waarde={f.van} onWijzig={(van) => wijzig({ van })} />
        <Invoer label="Einde" soort="datetime-local" waarde={f.tot} onWijzig={(tot) => wijzig({ tot })} />
      </div>
      <div className="veld-zwart">
        <span id="levering">Brengen of halen</span>
        <div className="leden-keuze" role="group" aria-labelledby="levering">
          <button type="button" aria-pressed={f.brengen} onClick={() => wijzig({ brengen: !f.brengen })}>Brengen</button>
          <button type="button" aria-pressed={f.halen} onClick={() => wijzig({ halen: !f.halen })}>Halen</button>
        </div>
      </div>
      {f.brengen && (
        <div className="velden">
          <Invoer label="Brengen vanaf" soort="datetime-local" waarde={f.brengenVan} onWijzig={(brengenVan) => wijzig({ brengenVan })} />
          <Invoer label="Brengen tot" soort="datetime-local" waarde={f.brengenTot} onWijzig={(brengenTot) => wijzig({ brengenTot })} />
        </div>
      )}
      {f.halen && (
        <>
          <div className="velden">
            <Invoer label="Halen vanaf" soort="datetime-local" waarde={f.halenVan} onWijzig={(halenVan) => wijzig({ halenVan })} />
            <Invoer label="Halen tot" soort="datetime-local" waarde={f.halenTot} onWijzig={(halenTot) => wijzig({ halenTot })} />
          </div>
          <Invoer label="Waar" waarde={f.waar} plaats="bij Marc in Roermond" onWijzig={(waar) => wijzig({ waar })} />
        </>
      )}
      <p className="tekst klein gedempt">Alles wordt meteen bewaard. Leden zien niets tot je aankondigt.</p>
    </section>
  )
}

function Invoer({ label, waarde, onWijzig, plaats, soort = 'text' }: { label: string; waarde: string; onWijzig: (w: string) => void; plaats?: string; soort?: 'text' | 'datetime-local' }) {
  return (
    <label className="veld-zwart">
      <span>{label}</span>
      <input className="invoer" type={soort} value={waarde} placeholder={plaats} onChange={(e) => onWijzig(e.target.value)} />
    </label>
  )
}

// ---- Stap 2: wijnen, volgorde en veiling ----

function Wijnen({ concept: c, ga }: { concept: Concept; ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const [paneel, setPaneel] = useState<{ wijn?: Wijn } | null>(null)
  // Het voorstel van de app (onderwerp 30, stap B): bij elke voorgestelde wijn waarom, en bovenaan dat het een voorstel
  // is, tot Marc iets wisselt.
  const voorstel = VOORSTEL ? c.voorstel : undefined
  const reden = (w: Wijn) => (voorstel && w.kaartId ? voorstel.redenen[w.kaartId] : undefined)
  const [veilingKiezen, setVeilingKiezen] = useState(false)
  const wijnen = herletter(c.wijnen)
  const v = c.veiling
  const kaartVoor = (w: Wijn) => (w.kaartId ? zoekKaart(staat, w.kaartId) : undefined)
  const schuif = (w: Wijn, richting: 1 | -1) => dispatch({ type: 'verschuif', lijstId: c.lijstId, wijnId: w.wijnId, richting })
  const vanzelf = AVOND_VANZELF && Boolean(c.vanzelf)
  const tijden = geplandeTijden(c)
  const buiten = new Set(tijdenBuitenAvond(c))
  return (
    <>
      {AVOND_VANZELF && (
        <BeheerBlok titel="Op tafel">
          <div className="leden-keuze" role="group" aria-label="Wie zet de wijnen op tafel">
            <button type="button" aria-pressed={!vanzelf} onClick={() => dispatch({ type: 'wijzigConcept', lijstId: c.lijstId, vanzelf: false })}>Ik zet ze zelf op tafel</button>
            <button type="button" aria-pressed={vanzelf} onClick={() => dispatch({ type: 'wijzigConcept', lijstId: c.lijstId, vanzelf: true })}>Zet ze op tijd op tafel</button>
          </div>
          {vanzelf && (
            <p className="tekst klein gedempt">
              {c.openVan && c.openTot
                ? 'Elke wijn komt op zijn tijd vanzelf op tafel; de laatste uiterlijk een halfuur voor het einde. Je kunt er altijd een eerder neerzetten.'
                : 'Kies eerst bij Gegevens wanneer de avond begint en eindigt; dan krijgt elke wijn een tijd.'}
            </p>
          )}
        </BeheerBlok>
      )}
      <BeheerBlok titel="Op de lijst" rechts={`${wijnen.length} ${wijnen.length === 1 ? 'WIJN' : 'WIJNEN'}`}>
        {voorstel && nogHetVoorstel(c) && <p className="label goud">Voorstel van de app</p>}
        {voorstel?.tekort && (
          <div role="status" className="voorstel-tekort">
            {tekortTekst(voorstel.tekort, false).map((z) => <p key={z} className="tekst klein goud">{z}</p>)}
            <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={() => ga({ scherm: 'beheer', tab: 'voorraad' })}>Naar de voorraad →</button>
          </div>
        )}
        {wijnen.length === 0 && <p className="tekst klein gedempt">Nog geen wijnen. Kies ze uit de voorraad.</p>}
        {wijnen.map((w, i) => {
          const rij = (
            <div key={w.wijnId} className="beheer-wijn volgorde-rij">
              <span className="volgorde-letter" aria-label={`Letter ${w.letter}`}>{w.letter}</span>
              <button type="button" className="rij-knop" aria-label={`Wijzig ${korteNaam(w)}`} onClick={() => setPaneel({ wijn: w })}>
                <strong>{naamMetJaar({ naam: korteNaam(w), jaargang: w.jaargang }, { kort: true })}</strong>
                <span>{prijsRegel(w)}</span>
                {reden(w) && <span className="voorstel-reden">{REDEN_TEKST[reden(w)!]}</span>}
              </button>
              <button type="button" className="knop-pijl" aria-label={`${korteNaam(w)} eerder`} disabled={i === 0} onClick={() => schuif(w, -1)}>
                <ArrowUp size={20} aria-hidden />
              </button>
              <button type="button" className="knop-pijl" aria-label={`${korteNaam(w)} later`} disabled={i === wijnen.length - 1} onClick={() => schuif(w, 1)}>
                <ArrowDown size={20} aria-hidden />
              </button>
            </div>
          )
          // Zonder vanzelf precies de rij van altijd; met vanzelf de tijd en de zin eronder (roadmap 30, stap C).
          if (!vanzelf) return rij
          return (
            <div key={w.wijnId} className="plan-wijn">
              {rij}
              <PlanVanWijn
                naam={korteNaam(w)}
                tijd={tijden.get(w.wijnId)}
                zin={w.zin ?? ''}
                buiten={buiten.has(w.wijnId)}
                onTijd={(opTafelGepland) => dispatch({ type: 'planWijn', lijstId: c.lijstId, wijnId: w.wijnId, opTafelGepland })}
                onZin={(zin) => dispatch({ type: 'planWijn', lijstId: c.lijstId, wijnId: w.wijnId, zin })}
              />
            </div>
          )
        })}
        {wijnen.length > 0 && (
          <p className="tekst klein gedempt">Tik op een wijn om prijs of aantal te wijzigen. De letters volgen de volgorde, zoals in WhatsApp.</p>
        )}
        <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={() => setPaneel({})}>+ Uit de voorraad</button>
        {paneel && (
          <KlaarzetPaneel
            lijstId={c.lijstId}
            wijn={paneel.wijn}
            kaart={paneel.wijn ? kaartVoor(paneel.wijn) ?? kaartUitWijn(paneel.wijn) : undefined}
            alleenLijst
            onNieuweFles={() => ga({ scherm: 'beheer', tab: 'nieuw', lijstId: c.lijstId })}
            onSluit={() => setPaneel(null)}
          />
        )}
      </BeheerBlok>
      <BeheerBlok titel="De veiling" rechts={v ? `HAMER ${tijd(v.eindtijd)}` : 'GEEN'}>
        {v ? (
          <div className="beheer-wijn">
            <Duim foto={v.foto} breedte={30} hoogte={38} goud />
            <div>
              <strong>{naamMetJaar(v, { kort: true })}</strong>
              <span>Startbod {euro(v.startbod, { heel: true })} · +{euro(v.minimaleVerhoging, { heel: true })}</span>
            </div>
            <button type="button" className="tekstlink zonder-lijn gedempt" onClick={() => dispatch({ type: 'haalVanAvond', lijstId: c.lijstId, wijnId: v.wijnId })}>Haal weg</button>
          </div>
        ) : (
          <p className="tekst klein gedempt">Een avond kan eindigen met één bijzondere fles. Dat hoeft niet.</p>
        )}
        <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={() => setVeilingKiezen(true)}>
          {v ? 'Andere fles voor de veiling' : '+ Kies een fles voor de veiling'}
        </button>
        {veilingKiezen && <KlaarzetPaneel lijstId={c.lijstId} metVeiling onSluit={() => setVeilingKiezen(false)} />}
      </BeheerBlok>
    </>
  )
}

/**
 * De tijd en de zin van één wijn bij een avond die vanzelf loopt. De tijd staat op de dag van de avond; leeg maken
 * zet hem terug op de tijd uit verdeel. De zin mag leeg blijven.
 */
function PlanVanWijn({ naam, tijd: moment, zin, buiten, onTijd, onZin }: {
  naam: string; tijd?: string; zin: string; buiten: boolean; onTijd: (utc: string | null) => void; onZin: (zin: string | null) => void
}) {
  const invoer = moment ? naarInvoer(moment) : ''
  const kies = (uurMinuut: string) => {
    if (!uurMinuut || !invoer) return onTijd(null)
    onTijd(vanInvoer(`${invoer.slice(0, 10)}T${uurMinuut}`))
  }
  return (
    <div className="plan-velden">
      <label className="veld-zwart plan-tijd">
        <span>Komt om</span>
        <input className="invoer" type="time" aria-label={`Tijd van de ${naam.toLowerCase()}`} value={invoer.slice(11, 16)} disabled={!invoer} onChange={(e) => kies(e.target.value)} />
      </label>
      <label className="veld-zwart plan-zin">
        <span>Wat zeg je erbij?</span>
        <input className="invoer" aria-label={`Wat zeg je bij de ${naam.toLowerCase()}?`} value={zin} maxLength={MAX_TAFELBERICHT} placeholder="Mag leeg blijven" onChange={(e) => onZin(e.target.value || null)} />
      </label>
      {buiten && <p className="tekst klein goud">Deze tijd valt buiten de avond.</p>}
    </div>
  )
}

/** Een wijn zonder kaart in de voorraad (uit een eerdere versie): het paneel toont hem toch. */
function kaartUitWijn(w: Wijn) {
  return { kaartId: w.kaartId ?? w.wijnId, naam: w.naam, korteNaam: w.korteNaam, jaargang: w.jaargang, foto: w.foto, tekst: w.tekst, aangemaakt: '' }
}

// ---- De controle: het paneel voor het aankondigen ----

function Controle({ concept: c, redenen, punten, onStap }: { concept: Concept; redenen: Reden[]; punten: PlanPunt[]; onStap: (s: PlanStap | 'avond') => void }) {
  const { brengen, halen } = c.levering
  return (
    <>
      {redenen.length + punten.length > 0 && (
        <section aria-label="Nog te doen">
          <p className="label goud">Nog te doen · {redenen.length + punten.length}</p>
          <ul className="nog-te-doen">
            {redenen.map((r) => {
              const stap = REDEN[r].stap
              return (
                <li key={r}>
                  <span>{REDEN[r].tekst}</span>
                  <button type="button" className="tekstlink zonder-lijn" onClick={() => onStap(stap)}>{stap === 'avond' ? 'De avond' : STAP_WOORD[stap]} →</button>
                </li>
              )
            })}
            {punten.map((p) => (
              <li key={p.tekst}>
                <span>{p.tekst}</span>
                <button type="button" className="tekstlink zonder-lijn" onClick={() => onStap(p.stap)}>{STAP_WOORD[p.stap]} →</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="Zo zien leden het">
        <p className="label">Zo zien leden het</p>
        <Regel label="Titel">{c.titel.trim() || '—'}</Regel>
        {c.inleiding && <p className="tekst klein">{c.inleiding}</p>}
        <Regel label="Avond">{c.openVan && c.openTot ? `${dagDatum(c.openVan)}, ${tijd(c.openVan)} tot ${tijd(c.openTot)}` : '—'}</Regel>
        <Regel label="Brengen">{brengen ? tijdvak(brengen.van, brengen.tot) : 'Nee'}</Regel>
        <Regel label="Halen">{halen ? `${tijdvak(halen.van, halen.tot)}, ${halen.waar}` : 'Nee'}</Regel>
        <Regel label="Wijnen">{herletter(c.wijnen).map((w) => `${w.letter} ${korteNaam(w)}`).join(' · ') || '—'}</Regel>
        <Regel label="Veiling">{c.veiling ? `${c.veiling.naam}, hamer ${tijd(c.veiling.eindtijd)}` : 'Geen'}</Regel>
      </section>
    </>
  )
}

function Regel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="controle-regel">
      <span>{label}</span>
      <strong>{children}</strong>
    </p>
  )
}
