import { Camera, Search } from 'lucide-react'
import { useState } from 'react'
import { bedrag, dagDatum, euro, naamMetJaar, naarInvoer, nuUtc, vanInvoer } from '../opmaak'
import { leesEuro } from '../regels'
import { avondLoopt, heeftVeiling, korteNaam, plus, useBron, useStaat, waarStaatKaart, zoekConcept, type Staat } from '../staat'
import { meldingVoor } from '../bron'
import type { Wijn, Wijnkaart } from '../types'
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
  const [kaart, setKaart] = useState<Wijnkaart | undefined>(vasteKaart)
  const [lijstId, setLijstId] = useState<string | undefined>(vasteAvond ?? keuzes[0]?.lijstId)
  const avond = keuzes.find((k) => k.lijstId === lijstId)
  const [soort, setSoort] = useState<'lijst' | 'veiling'>(metVeiling ? 'veiling' : 'lijst')
  const [prijs, setPrijs] = useState(wijn ? bedrag(wijn.prijs) : voorstel?.prijs ? bedrag(voorstel.prijs) : '')
  const [aantal, setAantal] = useState(wijn ? String(wijn.partij ?? wijn.voorraad) : voorstel?.aantal ? String(voorstel.aantal) : '')
  const [startbod, setStartbod] = useState('')
  const [verhoging, setVerhoging] = useState('10')
  const [hamer, setHamer] = useState('')
  const [herkomst, setHerkomst] = useState('')
  const [bewaring, setBewaring] = useState('')
  const [fout, setFout] = useState<string | null>(null)

  if (!kaart) {
    return (
      <Blad titel={metVeiling ? 'Welke fles gaat onder de hamer?' : 'Uit de voorraad'} onSluit={onSluit}>
        <KaartKiezer staat={staat} lijstId={vasteAvond} onKies={setKaart} onNieuweFles={onNieuweFles} />
      </Blad>
    )
  }

  const al = lijstId ? opAvond(staat, lijstId) : { wijnen: [] as Wijn[] }
  const staatErAl = !wijn && al.wijnen.some((w) => w.kaartId === kaart.kaartId)
  const veilingKan = !alleenLijst && !wijn && lijstId !== undefined && !(avond?.lopend && heeftVeiling(staat, lijstId))
  const vervangt = lijstId && !avond?.lopend && zoekConcept(staat, lijstId)?.veiling
  const hamerWaarde = hamer || (avond?.begin ? naarInvoer(plus(avond.begin, 90 * 60_000)) : '')

  const bewaar = async () => {
    if (!lijstId) return setFout('Kies een avond.')
    if (soort === 'lijst') {
      const p = leesEuro(prijs)
      const n = Number(aantal)
      if (!p) return setFout('De prijs klopt niet. Schrijf hem als 10,50.')
      if (!Number.isInteger(n) || n < 1) return setFout('Het aantal moet minstens 1 fles zijn.')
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
          <RijVeld label="Prijs per fles" waarde={prijs} onWijzig={setPrijs} invoer="decimal" voor="€" groot />
          <RijVeld label="Aantal flessen" waarde={aantal} onWijzig={setAantal} invoer="numeric" groot />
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
