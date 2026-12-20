import { Camera, Check, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { bedrag, dagDatum, euro, naamMetJaar, naarInvoer, nuUtc, vanInvoer } from '../opmaak'
import { leesEuro } from '../regels'
import { avondLoopt, heeftVeiling, korteNaam, plus, useBron, useStaat, waarStaatKaart, zoekConcept, zoekKaart, type Staat } from '../staat'
import { meldingVoor } from '../bron'
import { VOORRAAD_TELT } from '../schakelaars'
import type { Wijn, Wijnkaart } from '../types'
import { magKlaarzetten, telRegel, vrij } from '../voorraad'
import { RijVeld } from './Beheervelden'
import { Blad } from './Blad'
import { Duim } from './Foto'
import { Keuze } from './Keuze'
import { Hoofdknop } from './Knoppen'

/** Een avond waar Marc een wijn op kan zetten: de aangekondigde of open avond, of een concept. */
export interface AvondKeuze {
  lijstId: string
  /** "Do 15 dec" of "Nog geen datum". */
  wanneer: string
  titel: string
  lopend: boolean
  /** Begin van de avond, voor de hamer van een veiling. */
  begin?: string
}

/** De avonden die wijnen kunnen krijgen: eerst de lopende, dan de concepten op datum. */
export function avondKeuzes(s: Staat): AvondKeuze[] {
  const uit: AvondKeuze[] = []
  if (avondLoopt(s)) uit.push({ lijstId: s.lijst.lijstId, wanneer: dagDatum(s.lijst.begin), titel: s.lijst.titel, lopend: true, begin: s.lijst.begin })
  const concepten = [...s.concepten].sort((a, b) => (a.openVan ?? '9') < (b.openVan ?? '9') ? -1 : 1)
  for (const c of concepten) {
    uit.push({ lijstId: c.lijstId, wanneer: c.openVan ? dagDatum(c.openVan) : 'Nog geen datum', titel: c.titel.trim() || 'Zonder titel', lopend: false, begin: c.openVan })
  }
  return uit
}

/** De wijnen die al op een avond staan, en de veiling. */
function opAvond(s: Staat, lijstId: string): { wijnen: Wijn[]; veilingKaart?: string } {
  if (lijstId === s.lijst.lijstId) {
    return { wijnen: s.lijst.wijnen, veilingKaart: s.biedingen.find((b) => b.lijstId === lijstId && b.biedingStatus === 'open')?.kaartId }
  }
  const c = zoekConcept(s, lijstId)
  return { wijnen: c?.wijnen ?? [], veilingKaart: c?.veiling?.kaartId }
}

/**
 * De voorraad telt mee (onderwerp 30, stap A): prijs en aantal die klaarzetten van de kaart overneemt, als tekst voor
 * de velden. Het aantal is alles wat er ligt. Zonder de schakelaar, of bij een kaart die niet telt, leeg.
 */
export function vanDeKaart(k: Wijnkaart): { prijs: string; aantal: string } {
  if (!VOORRAAD_TELT) return { prijs: '', aantal: '' }
  const n = vrij(k)
  return { prijs: k.prijs ? bedrag(k.prijs) : '', aantal: n ? String(n) : '' }
}

/**
 * Waarom dit aantal niet klaar kan, of null. Alleen met de schakelaar en bij een kaart die telt: niet meer dan er ligt.
 * `alKlaar` is wat er van deze wijn al klaarstaat, bij het wijzigen.
 */
export function teVeel(k: Wijnkaart, aantal: number, alKlaar = 0): string | null {
  const n = vrij(k)
  if (!VOORRAAD_TELT || n === null || magKlaarzetten(k, aantal - alKlaar)) return null
  const max = n + alKlaar
  return `Er ${max === 1 ? 'ligt' : 'liggen'} nog ${max} ${max === 1 ? 'fles' : 'flessen'} van de ${korteNaam(k)}. Meer kun je niet klaarzetten.`
}

/** "Van de kaart. Er liggen er 24." onder prijs en aantal, als ze van de kaart kwamen. */
function VanDeKaart({ kaart }: { kaart: Wijnkaart }) {
  const n = vrij(kaart)
  if (!VOORRAAD_TELT || (n === null && !kaart.prijs)) return null
  return (
    <p className="tekst klein gedempt van-de-kaart">
      Van de kaart{n === null ? '.' : n === 0 ? '. Er liggen geen flessen meer.' : `. Er ${n === 1 ? 'ligt er 1' : `liggen er ${n}`}.`}
    </p>
  )
}

interface Props {
  /** Een kaart die al gekozen is. Zonder kaart kiest Marc eerst uit de voorraad. */
  kaart?: Wijnkaart
  /** Een vaste avond. Zonder avond kiest Marc er een. */
  lijstId?: string
  /** Prijs en aantal van een wijn die al klaarstaat: dan wijzigt het paneel die. */
  wijn?: Wijn
  /** Prijs en aantal uit het WhatsApp-bericht. */
  voorstel?: { prijs?: number; aantal?: number }
  /** Alleen de lijst, zonder veiling, zoals bij het bewerken. */
  alleenLijst?: boolean
  /** Begin bij de veiling, zoals bij "Kies een fles voor de veiling". */
  metVeiling?: boolean
  onNieuweFles?: () => void
  onKlaar?: (lijstId: string) => void
  onSluit: () => void
}

/**
 * Een kaart uit de voorraad op een avond zetten: kies de kaart (als die er nog niet is), de avond (als die nog
 * niet vaststaat), lijst of veiling, en dan prijs en aantal of het startbod. Eén paneel, zodat de terugknop het
 * in één keer sluit.
 */
export function KlaarzetPaneel({ kaart: vasteKaart, lijstId: vasteAvond, wijn, voorstel, alleenLijst = false, metVeiling = false, onNieuweFles, onKlaar, onSluit }: Props) {
  const [staat, dispatch] = useStaat()
  const bron = useBron()
  const [bezig, setBezig] = useState(false)
  const keuzes = avondKeuzes(staat)
  const [gekozenKaart, setKaart] = useState<Wijnkaart | undefined>(vasteKaart)
  // De kaart zoals hij nu in de voorraad staat: het aantal kan veranderd zijn sinds het paneel openging.
  const kaart = gekozenKaart && (zoekKaart(staat, gekozenKaart.kaartId) ?? gekozenKaart)
  const [lijstId, setLijstId] = useState<string | undefined>(vasteAvond ?? keuzes[0]?.lijstId)
  const avond = keuzes.find((k) => k.lijstId === lijstId)
  const [soort, setSoort] = useState<'lijst' | 'veiling'>(metVeiling ? 'veiling' : 'lijst')
  // Prijs en aantal: van de wijn die al klaarstaat, anders van de kaart als die telt, anders uit het WhatsApp-bericht.
  const begin = !wijn && vasteKaart ? vanDeKaart(zoekKaart(staat, vasteKaart.kaartId) ?? vasteKaart) : { prijs: '', aantal: '' }
  const [prijs, setPrijs] = useState(wijn ? bedrag(wijn.prijs) : begin.prijs || (voorstel?.prijs ? bedrag(voorstel.prijs) : ''))
  const [aantal, setAantal] = useState(wijn ? String(wijn.partij ?? wijn.voorraad) : begin.aantal || (voorstel?.aantal ? String(voorstel.aantal) : ''))
  /** Een kaart uit de kiezer: prijs en aantal komen van de kaart als die telt. */
  const kies = (k: Wijnkaart) => {
    const v = vanDeKaart(k)
    if (v.prijs) setPrijs(v.prijs)
    if (v.aantal) setAantal(v.aantal)
    setKaart(k)
  }
  const [startbod, setStartbod] = useState('')
  const [verhoging, setVerhoging] = useState('10')
  const [hamer, setHamer] = useState('')
  const [herkomst, setHerkomst] = useState('')
  const [bewaring, setBewaring] = useState('')
  const [fout, setFout] = useState<string | null>(null)

  if (!kaart) {
    // Voor de lijst van een vaste avond kiest Marc meerdere wijnen in één keer. De veiling is één fles.
    return (
      <Blad titel={metVeiling ? 'Welke fles gaat onder de hamer?' : 'Uit de voorraad'} onSluit={onSluit}>
        {vasteAvond && !metVeiling ? (
          <MeerdereKiezer staat={staat} lijstId={vasteAvond} onNieuweFles={onNieuweFles} onKlaar={() => { onKlaar?.(vasteAvond); onSluit() }} />
        ) : (
          <KaartKiezer staat={staat} lijstId={vasteAvond} onKies={kies} onNieuweFles={onNieuweFles} />
        )}
      </Blad>
    )
  }

  const al = lijstId ? opAvond(staat, lijstId) : { wijnen: [] as Wijn[] }
  const staatErAl = !wijn && al.wijnen.some((w) => w.kaartId === kaart.kaartId)
  const veilingKan = !alleenLijst && !wijn && lijstId !== undefined && !(avond?.lopend && heeftVeiling(staat, lijstId))
  const vervangt = lijstId && !avond?.lopend && zoekConcept(staat, lijstId)?.veiling
  const hamerWaarde = hamer || (avond?.begin ? naarInvoer(plus(avond.begin, 90 * 60_000)) : '')

  const bewaar = async () => {
    if (bezig || staatErAl) return
    if (!lijstId) return setFout('Kies een avond.')
    if (soort === 'lijst') {
      const p = leesEuro(prijs)
      const n = Number(aantal)
      if (!p) return setFout('De prijs klopt niet. Schrijf hem als 10,50.')
      if (!Number.isInteger(n) || n < 1) return setFout('Het aantal moet minstens 1 fles zijn.')
      const teVeelMelding = teVeel(kaart, n, wijn?.voorraad ?? 0)
      if (teVeelMelding) return setFout(teVeelMelding)
      if (lijstId === staat.lijst.lijstId) {
        // De avond die aangekondigd is of loopt: via de bron (POST of PUT /api/beheer/wijnen). Een concept blijft in Plannen.
        if (staatErAl) return setFout('Deze wijn staat al op die avond.')
        setBezig(true)
        const uit = wijn ? await bron.wijzigKlaargezet(wijn.wijnId, p, n) : await bron.zetKlaar(lijstId, kaart, p, n)
        setBezig(false)
        if (!uit.ok) return setFout(meldingVoor(uit.fout).tekst)
      } else if (wijn) dispatch({ type: 'wijzigKlaargezet', lijstId, wijnId: wijn.wijnId, prijs: p, aantal: n })
      else {
        if (staatErAl) return setFout('Deze wijn staat al op die avond.')
        dispatch({ type: 'zetKlaar', lijstId, kaartId: kaart.kaartId, wijnId: `wijn-${Date.now()}`, prijs: p, aantal: n })
      }
    } else {
      const bod = leesEuro(startbod)
      const stap = leesEuro(verhoging)
      const eindtijd = vanInvoer(hamerWaarde)
      if (!bod) return setFout('Het startbod klopt niet. Schrijf het als 250.')
      if (!stap) return setFout('De minimale verhoging klopt niet.')
      if (!eindtijd || eindtijd <= nuUtc()) return setFout('De hamer moet in de toekomst vallen.')
      if (avond?.begin && eindtijd <= avond.begin) return setFout('De hamer moet na het begin van de avond vallen.')
      dispatch({
        type: 'zetVeilingKlaar', lijstId, kaartId: kaart.kaartId, wijnId: `bieding-${Date.now()}`,
        startbod: bod, minimaleVerhoging: stap, eindtijd, herkomst, bewaring,
      })
    }
    onKlaar?.(lijstId)
    onSluit()
  }

  return (
    <Blad titel={wijn ? 'Prijs en aantal' : 'Zet klaar'} onSluit={onSluit}>
      <div className="beheer-wijn">
        <Duim foto={kaart.foto} breedte={44} hoogte={58} />
        <div>
          <strong>{naamMetJaar({ naam: korteNaam(kaart), jaargang: kaart.jaargang }, { kort: true })}</strong>
          {avond && vasteAvond && <span>{avond.wanneer} · {avond.titel}</span>}
        </div>
      </div>
      {!vasteAvond && (
        keuzes.length === 0 ? (
          <p className="tekst klein gedempt">Er is nog geen avond. Maak er een bij Plannen; de kaart blijft in de voorraad.</p>
        ) : (
          <div className="veld-zwart">
            <span id="welke-avond">Welke avond?</span>
            <div className="avond-keuze" role="radiogroup" aria-labelledby="welke-avond">
              {keuzes.map((k) => (
                <button key={k.lijstId} type="button" role="radio" aria-checked={k.lijstId === lijstId} onClick={() => { setLijstId(k.lijstId); setSoort('lijst'); setFout(null) }}>
                  <strong>{k.lopend ? `${k.wanneer} · nu` : k.wanneer}</strong>
                  <span>{k.titel}</span>
                </button>
              ))}
            </div>
          </div>
        )
      )}
      {veilingKan && (
        <Keuze
          label="Lijst of veiling"
          gekozen={soort}
          onKies={(id) => setSoort(id as 'lijst' | 'veiling')}
          opties={[
            { id: 'lijst', woord: 'Lijst', zin: 'Vaste prijs. Wie het eerst is…' },
            { id: 'veiling', woord: 'Veiling', zin: 'Eén fles. De hamer beslist.' },
          ]}
        />
      )}
      {!veilingKan && !alleenLijst && !wijn && avond?.lopend && <p className="tekst klein gedempt">Deze avond heeft al een veiling. Een avond heeft er hoogstens één.</p>}
      {soort === 'lijst' ? (
        <div className="rij-velden zonder-marge">
          {/* De cursor staat meteen in de prijs als er verder niets te kiezen is en de prijs nog leeg is. */}
          <RijVeld label="Prijs per fles" waarde={prijs} onWijzig={setPrijs} invoer="decimal" voor="€" groot focus={!prijs && (Boolean(vasteAvond) || keuzes.length === 1)} onEnter={() => void bewaar()} />
          <RijVeld label="Aantal flessen" waarde={aantal} onWijzig={setAantal} invoer="numeric" groot onEnter={() => void bewaar()} />
          <VanDeKaart kaart={kaart} />
        </div>
      ) : (
        <div className="rij-velden zonder-marge">
          {vervangt && <p className="tekst klein gedempt">Deze veiling komt in de plaats van de {korteNaam(vervangt)}.</p>}
          <RijVeld label="Startbod" waarde={startbod} onWijzig={setStartbod} invoer="decimal" voor="€" plaats="250" groot />
          <RijVeld label="Minimale verhoging" waarde={verhoging} onWijzig={setVerhoging} invoer="decimal" voor="€" />
          <label className="rij-veld">
            <span>Hamer</span>
            <input type="datetime-local" value={hamerWaarde} onChange={(e) => setHamer(e.target.value)} />
          </label>
          <RijVeld label="Herkomst" waarde={herkomst} onWijzig={setHerkomst} plaats="Waar komt hij vandaan?" />
          <RijVeld label="Bewaring" waarde={bewaring} onWijzig={setBewaring} plaats="Hoe lag hij?" />
        </div>
      )}
      {staatErAl && <p className="tekst klein gedempt">Deze wijn staat al op die avond. Wijzig hem daar.</p>}
      {fout && <p className="fout" role="alert">{fout}</p>}
      <Hoofdknop disabled={!lijstId || staatErAl || bezig} onClick={() => void bewaar()}>
        {wijn ? 'Bewaar' : avond && !vasteAvond ? `Zet klaar voor ${avond.lopend ? 'deze avond' : avond.wanneer.toLowerCase()}` : 'Zet klaar'}
      </Hoofdknop>
      {wijn && lijstId && (
        <button type="button" className="knop-grijs" onClick={() => { dispatch({ type: 'haalVanAvond', lijstId, wijnId: wijn.wijnId }); onSluit() }}>
          <span>Haal van de avond</span>
        </button>
      )}
    </Blad>
  )
}

/**
 * Meerdere wijnen in één keer op de lijst van een avond (roadmap 29, O1). Een tik op een kaart kiest hem en
 * klapt prijs en aantal eronder open; nog een tik haalt hem weer weg. De kiezer blijft open tot Marc onderaan
 * alles in één keer klaarzet, in de volgorde waarin hij koos.
 */
function MeerdereKiezer({ staat, lijstId, onNieuweFles, onKlaar }: { staat: Staat; lijstId: string; onNieuweFles?: () => void; onKlaar: () => void }) {
  const [, dispatch] = useStaat()
  const bron = useBron()
  const [zoek, setZoek] = useState('')
  const [gekozen, setGekozen] = useState<{ kaartId: string; prijs: string; aantal: string }[]>([])
  const [bezig, setBezig] = useState(false)
  const [fout, setFout] = useState<string | null>(null)
  /** De kaart waarvan het prijsveld de cursor krijgt zodra het verschijnt. */
  const focusOp = useRef<string | null>(null)
  const al = opAvond(staat, lijstId)
  const kaarten = zoekKaarten(staat.voorraad, zoek)
  const wissel = (kaartId: string) => {
    setFout(null)
    const stondErin = gekozen.some((g) => g.kaartId === kaartId)
    // Prijs en aantal komen van de kaart als die telt. De cursor gaat alleen naar de prijs als die nog leeg is.
    const k = staat.voorraad.find((x) => x.kaartId === kaartId)
    const v = k ? vanDeKaart(k) : { prijs: '', aantal: '' }
    focusOp.current = stondErin || v.prijs ? null : kaartId
    setGekozen((g) => (stondErin ? g.filter((x) => x.kaartId !== kaartId) : [...g, { kaartId, ...v }]))
  }
  const zet = (kaartId: string, w: { prijs?: string; aantal?: string }) => {
    setFout(null)
    setGekozen((g) => g.map((x) => (x.kaartId === kaartId ? { ...x, ...w } : x)))
  }

  const zetKlaar = async () => {
    if (bezig || gekozen.length === 0) return
    const rijen: { kaart: Wijnkaart; prijs: number; aantal: number }[] = []
    for (const g of gekozen) {
      const kaart = staat.voorraad.find((k) => k.kaartId === g.kaartId)
      if (!kaart) continue
      const prijs = leesEuro(g.prijs)
      const aantal = Number(g.aantal)
      if (!prijs) return setFout(`De prijs van de ${korteNaam(kaart)} klopt niet. Schrijf hem als 10,50.`)
      if (!Number.isInteger(aantal) || aantal < 1) return setFout(`Het aantal van de ${korteNaam(kaart)} moet minstens 1 fles zijn.`)
      const teVeelMelding = teVeel(kaart, aantal)
      if (teVeelMelding) return setFout(teVeelMelding)
      rijen.push({ kaart, prijs, aantal })
    }
    if (lijstId === staat.lijst.lijstId) {
      // De avond die aangekondigd is of loopt: via de bron, één voor één, zodat de volgorde die van het kiezen is.
      setBezig(true)
      const gelukt: string[] = []
      for (const r of rijen) {
        const uit = await bron.zetKlaar(lijstId, r.kaart, r.prijs, r.aantal)
        if (!uit.ok) {
          // Wat al klaarstaat, gaat uit de keuze: nog een keer tikken zet het niet dubbel.
          setGekozen((g) => g.filter((x) => !gelukt.includes(x.kaartId)))
          setBezig(false)
          return setFout(`${korteNaam(r.kaart)}: ${meldingVoor(uit.fout).tekst}`)
        }
        gelukt.push(r.kaart.kaartId)
      }
      setBezig(false)
    } else {
      const nu = Date.now()
      rijen.forEach((r, i) => dispatch({ type: 'zetKlaar', lijstId, kaartId: r.kaart.kaartId, wijnId: `wijn-${nu}-${i}`, prijs: r.prijs, aantal: r.aantal }))
    }
    onKlaar()
  }

  return (
    <>
      <label className="zoek-veld">
        <Search size={18} aria-hidden />
        <span className="sr">Zoek in de voorraad</span>
        <input type="search" value={zoek} placeholder="Zoek op naam, druif of streek" onChange={(e) => setZoek(e.target.value)} />
      </label>
      <div className="kaart-lijst">
        {kaarten.length === 0 && <p className="tekst klein gedempt">Niets gevonden.</p>}
        {kaarten.map((k) => {
          const erop = al.wijnen.some((w) => w.kaartId === k.kaartId) || al.veilingKaart === k.kaartId
          const keuze = gekozen.find((g) => g.kaartId === k.kaartId)
          const naam = korteNaam(k)
          return (
            <div key={k.kaartId} className={keuze ? 'kies-rij gekozen' : 'kies-rij'}>
              <button type="button" className="beheer-wijn kaart-knop" disabled={erop || bezig} aria-pressed={Boolean(keuze)} onClick={() => wissel(k.kaartId)}>
                <Duim foto={k.foto} breedte={36} hoogte={48} />
                <div>
                  <strong>{naamMetJaar({ naam, jaargang: k.jaargang }, { kort: true })}</strong>
                  <span>{erop ? 'Staat al op deze avond' : keuze ? 'Gekozen. Tik om weg te halen' : kaartRegel(staat, k)}</span>
                  {VOORRAAD_TELT && !erop && <span className="kaart-telling">{telRegel(k, euro)}</span>}
                </div>
                {keuze && <Check size={22} aria-hidden />}
              </button>
              {keuze && (
                <div className="kies-velden" role="group" aria-label={`Prijs en aantal van ${naam}`}>
                  <label className="vak-veld">
                    <span>Prijs per fles</span>
                    <span className="kies-euro">
                      <b>€</b>
                      <input
                        ref={(el) => {
                          if (el && focusOp.current === k.kaartId) {
                            focusOp.current = null
                            el.focus()
                          }
                        }}
                        value={keuze.prijs}
                        inputMode="decimal"
                        enterKeyHint="next"
                        placeholder="10,50"
                        onChange={(e) => zet(k.kaartId, { prijs: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter') return
                          e.preventDefault()
                          e.currentTarget.closest('.kies-velden')?.querySelector<HTMLInputElement>('input[inputmode="numeric"]')?.focus()
                        }}
                      />
                    </span>
                  </label>
                  <label className="vak-veld">
                    <span>Aantal flessen</span>
                    <input
                      value={keuze.aantal}
                      inputMode="numeric"
                      enterKeyHint="done"
                      placeholder="12"
                      onChange={(e) => zet(k.kaartId, { aantal: e.target.value })}
                      onKeyDown={(e) => {
                        // Klaar op het toetsenbord sluit het toetsenbord: de volgende kaart staat er dan weer.
                        if (e.key === 'Enter') e.currentTarget.blur()
                      }}
                    />
                  </label>
                  <VanDeKaart kaart={k} />
                </div>
              )}
            </div>
          )
        })}
      </div>
      {onNieuweFles && (
        <button type="button" className="knop-grijs" onClick={onNieuweFles}>
          <span>Nieuwe fles</span>
          <Camera size={22} aria-hidden />
        </button>
      )}
      {/* Vast onderin het paneel, zodat de knop in beeld blijft bij een lange voorraad. */}
      <div className="kies-voet">
        {fout && <p className="fout" role="alert">{fout}</p>}
        <Hoofdknop disabled={gekozen.length === 0 || bezig} onClick={() => void zetKlaar()}>
          {gekozen.length === 0 ? 'Kies een of meer wijnen' : `Zet ${gekozen.length} ${gekozen.length === 1 ? 'wijn' : 'wijnen'} klaar`}
        </Hoofdknop>
      </div>
    </>
  )
}

/** Kies een kaart uit de voorraad. Zoeken op naam, producent, druif of streek. */
function KaartKiezer({ staat, lijstId, onKies, onNieuweFles }: { staat: Staat; lijstId?: string; onKies: (k: Wijnkaart) => void; onNieuweFles?: () => void }) {
  const [zoek, setZoek] = useState('')
  const al = lijstId ? opAvond(staat, lijstId) : { wijnen: [] as Wijn[] }
  const kaarten = zoekKaarten(staat.voorraad, zoek)
  return (
    <>
      <label className="zoek-veld">
        <Search size={18} aria-hidden />
        <span className="sr">Zoek in de voorraad</span>
        <input type="search" value={zoek} placeholder="Zoek op naam, druif of streek" onChange={(e) => setZoek(e.target.value)} />
      </label>
      <div className="kaart-lijst">
        {kaarten.length === 0 && <p className="tekst klein gedempt">Niets gevonden.</p>}
        {kaarten.map((k) => {
          const erop = al.wijnen.some((w) => w.kaartId === k.kaartId) || al.veilingKaart === k.kaartId
          return (
            <button key={k.kaartId} type="button" className="beheer-wijn kaart-knop" disabled={erop} onClick={() => onKies(k)}>
              <Duim foto={k.foto} breedte={36} hoogte={48} />
              <div>
                <strong>{naamMetJaar({ naam: korteNaam(k), jaargang: k.jaargang }, { kort: true })}</strong>
                <span>{erop ? 'Staat al op deze avond' : kaartRegel(staat, k)}</span>
                {VOORRAAD_TELT && !erop && <span className="kaart-telling">{telRegel(k, euro)}</span>}
              </div>
            </button>
          )
        })}
      </div>
      {onNieuweFles && (
        <button type="button" className="knop-grijs" onClick={onNieuweFles}>
          <span>Nieuwe fles</span>
          <Camera size={22} aria-hidden />
        </button>
      )}
    </>
  )
}

/** "Rood · Italië · op 2 avonden" */
export function kaartRegel(s: Staat, k: Wijnkaart): string {
  const waar = waarStaatKaart(s, k.kaartId)
  const delen = [k.kleur, k.land].filter(Boolean) as string[]
  delen.push(waar.length === 0 ? 'nog niet gepland' : waar.length === 1 ? `op ${waar[0].openVan ? dagDatum(waar[0].openVan).toLowerCase() : 'een concept'}` : `op ${waar.length} avonden`)
  const s0 = delen.join(' · ')
  return s0.charAt(0).toUpperCase() + s0.slice(1)
}

/** Kaarten die bij de zoektekst passen, de nieuwste eerst. */
export function zoekKaarten(voorraad: Wijnkaart[], zoek: string): Wijnkaart[] {
  const woorden = zoek.toLowerCase().split(/\s+/).filter(Boolean)
  return [...voorraad]
    .filter((k) => {
      const tekst = [k.naam, k.producent, k.druif, k.streek, k.land, k.kleur, k.jaargang].filter(Boolean).join(' ').toLowerCase()
      return woorden.every((w) => tekst.includes(w))
    })
    .sort((a, b) => (a.aangemaakt < b.aangemaakt ? 1 : a.aangemaakt > b.aangemaakt ? -1 : a.naam.localeCompare(b.naam)))
}

/** "€ 10,50 · 18 flessen" */
export function prijsRegel(w: Wijn): string {
  return `${euro(w.prijs)} · ${w.partij ?? w.voorraad} flessen`
}
