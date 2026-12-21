import { Camera, Check, ClipboardPaste, Send, Truck, X, ZapOff } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode } from 'react'
import { BeheerBlok, Segmenten, Stap, Veld } from '../onderdelen/Beheervelden'
import { LiveBalk } from '../onderdelen/Avond'
import { BeheerMenu } from '../onderdelen/BeheerMenu'
import { avondKeuzes, KlaarzetPaneel } from '../onderdelen/Klaarzetten'
import { BonRegels } from '../onderdelen/Bon'
import { Blad } from '../onderdelen/Blad'
import { Duim } from '../onderdelen/Foto'
import { Keuze } from '../onderdelen/Keuze'
import { Hoofdknop } from '../onderdelen/Knoppen'
import { Kop, TerugLink } from '../onderdelen/Kop'
import { Bronnen } from '../onderdelen/OverWijn'
import { adresRegel, bedrag, euro, kortTijdvak, naamMetJaar, nuUtc, tijd, weekdag } from '../opmaak'
import { geldigOver, markeerNieuw, meldingVoor, MAX_NOTITIE, MAX_OVER, MAX_TAFELBERICHT, type Etiket, type HerkendBericht, type LidOverzicht, type Tekstvoorstel } from '../bron'
import type { Uitkomst } from '../api'
import { controleerKeuze, FotoFout, KAN_NIET_OPENEN, verklein } from '../foto'
import { leesLetters } from '../regels'
import { adres as routeAdres, type BeheerTab, type Ga } from '../route'
import { avondLoopt, gesorteerd, LID, kaartVan, klaar, korteNaam, levermomenten, opTafel, roepNaam, tellers, useBron, useStaat, veilingVanAvond, zoekKaart, type Staat } from '../staat'
import { AVOND_VANZELF, KENMERKEN, OVER_WIJN, TEKSTVOORSTELLEN, VOORRAAD_TELT, VOORSTEL } from '../schakelaars'
import type { Bestelling, Kleur, LeverSoort, Over, Volheid, Wijn, Wijnkaart } from '../types'
import { voorbeeldBericht, voorbeeldBerichten, voorbeeldEtiket, voorbeeldLedenBinnen, voorbeeldSnelleZinnen } from '../voorbeeld'
import { LEVER_WOORD } from './Bestelling'
import { Huisregels } from './Huisregels'
import { Leden } from './Leden'
import { Plannen } from './Plannen'
import { KaartPaneel, Voorraad } from './Voorraad'
import { leesTelInvoer } from '../voorraad'

/** Een lid uit de tabel leden van de voorbeeldserver (verzonnen leden), met het adres voor afleveren. */
function lid(staat: Staat, lidId: string) {
  return staat.leden.find((l) => l.lidId === lidId)
}

function lidNaam(staat: Staat, lidId: string): string {
  return lid(staat, lidId)?.naam ?? lidId
}

/**
 * Beheer: de avond presenteren, de voorraad, avonden plannen en afleveren, met een menu ertussen. Een nieuwe fles
 * (camera, nakijken, klaar) komt in de voorraad; daarna zet Marc hem op een avond. In de echte app alleen voor de
 * groep beheer.
 */
export function Beheer({ ga, tab, lijstId }: { ga: Ga; tab: BeheerTab; lijstId?: string }) {
  if (tab === 'nieuw') return <NieuweFles ga={ga} lijstId={lijstId} />
  if (tab === 'afleveren') return <Afleveren ga={ga} />
  if (tab === 'voorraad') return <Voorraad ga={ga} />
  if (tab === 'plannen') return <Plannen ga={ga} lijstId={lijstId} />
  if (tab === 'leden') return <Leden ga={ga} />
  if (tab === 'huisregels') return VOORSTEL ? <Huisregels ga={ga} /> : <Plannen ga={ga} />
  return <BeheerLive ga={ga} />
}

// ---- Nieuwe fles ----

interface Formulier {
  producent: string
  naam: string
  jaar: string
  druif: string
  streek: string
  kleur: Kleur | ''
  land: string
  volheid: Volheid | ''
  tekst: string
  spijs: string
  drinken: string
  /** De voorraad telt mee (VOORRAAD_TELT): hoeveel flessen Marc heeft en de prijs per fles, als tekst. */
  flessen: string
  prijs: string
}

type Stap = 'foto' | 'na' | 'klaar'

const KLEUREN: Kleur[] = ['rood', 'wit', 'rosé', 'bubbels', 'zoet']
const VOLHEDEN: Volheid[] = ['licht', 'midden', 'vol']

/**
 * Een nieuwe fles in de voorraad: foto of WhatsApp-bericht, nakijken, klaar. Prijs en aantal horen bij een avond:
 * die kiest Marc daarna, of meteen als hij hier vanuit een avond kwam (#/beheer/nieuw/{lijstId}).
 */
function NieuweFles({ ga, lijstId }: { ga: Ga; lijstId?: string }) {
  const [staat, dispatch] = useStaat()
  const bron = useBron()
  const voorAvond = lijstId ? avondKeuzes(staat).find((k) => k.lijstId === lijstId) : undefined
  const [stap, setStap] = useState<Stap>('foto')
  const [bezig, setBezig] = useState(false)
  const [foto, setFoto] = useState<string | undefined>()
  /** De foto waarvan de app nu het etiket leest. */
  const [leest, setLeest] = useState<string | undefined>()
  const [plakken, setPlakken] = useState(false)
  const [bericht, setBericht] = useState(voorbeeldBericht)
  /** Marc heeft het bericht zelf laten lezen (Plak tekst). Pas dan gaat het mee met een foto. */
  const [geplakt, setGeplakt] = useState(false)
  const [form, setForm] = useState<Formulier | null>(null)
  const [twijfel, setTwijfel] = useState<Set<keyof Formulier>>(new Set())
  const [voorstel, setVoorstel] = useState<{ prijs?: number; aantal?: number }>({})
  const [fout, setFout] = useState<string | null>(null)
  /** Over deze wijn: wat de app op het web vond, tot Marc het bewaart of weghaalt. */
  const [over, setOver] = useState<Over | null>(null)
  const [zoekt, setZoekt] = useState(false)
  const [overMelding, setOverMelding] = useState<string | null>(null)
  /** Tekstvoorstellen: Marcs steekwoorden en wat het model ervan maakte, tot hij er een kiest of zelf schrijft. */
  const [notitie, setNotitie] = useState('')
  const [voorstellen, setVoorstellen] = useState<Tekstvoorstel[] | null>(null)
  const [schrijft, setSchrijft] = useState(false)
  const [voorstelMelding, setVoorstelMelding] = useState<string | null>(null)
  const [kaart, setKaart] = useState<Wijnkaart | null>(null)
  const [zetten, setZetten] = useState(false)
  const [gezet, setGezet] = useState<string | null>(null)
  /** Er wordt een bestand boven het sleepvlak gehouden (alleen op een pc). */
  const [slepen, setSlepen] = useState(false)

  // Een gekozen foto blijft alleen in deze browser. Ruim het tijdelijke adres op als hij vervangen wordt, behalve
  // als een klaargezette wijn hem nog toont.
  const bewaard = useRef(new Set<string>())
  useEffect(() => () => {
    if (foto?.startsWith('blob:') && !bewaard.current.has(foto)) URL.revokeObjectURL(foto)
  }, [foto])

  /**
   * Lees de WhatsApp-tekst en het etiket via de bron, tegelijk. Met de API leest het taalmodel ze
   * (POST /api/beheer/herken en, na de upload, POST /api/beheer/etiket); in het voorbeeld een eenvoudige regel en
   * het voorbeeldetiket. Het bericht wint, het etiket vult aan. Lukt iets niet, dan gaat Marc toch door en vult
   * hij zelf in. Zonder foto is dit Lees het bericht. Met een foto gaat het bericht alleen mee als Marc het eerder
   * zelf liet lezen: de voorbeeldtekst die in het veld klaarstaat, is niet zijn bericht en mag het etiket niet
   * overschrijven.
   */
  const herken = async (metFoto?: { adres: string; foto: Blob }) => {
    if (bezig) return
    setBezig(true)
    setLeest(metFoto?.adres)
    const metBericht = !metFoto || geplakt
    if (!metFoto) setGeplakt(true)
    const [uitBericht, uitEtiket] = await Promise.all([
      metBericht && bericht.trim() ? bron.herken(bericht) : undefined,
      metFoto ? bron.leesEtiket(metFoto.foto) : undefined,
    ])
    setBezig(false)
    setLeest(undefined)
    const h: HerkendBericht | undefined = uitBericht?.ok ? uitBericht.waarde : undefined
    const etiket: Etiket | undefined = uitEtiket?.ok ? uitEtiket.waarde : undefined
    const melding = (uitBericht && !uitBericht.ok ? uitBericht.fout.bericht : null) ?? (uitEtiket && !uitEtiket.ok ? uitEtiket.fout.bericht : null)
    setPlakken(false)
    setFoto(metFoto?.adres)
    setForm({
      producent: h?.producent ?? etiket?.producent ?? '',
      naam: h?.naam ?? etiket?.naam ?? '',
      jaar: String(h?.jaargang ?? etiket?.jaargang ?? ''),
      druif: etiket?.druif ?? '',
      streek: etiket?.streek ?? '',
      kleur: etiket?.kleur ?? '',
      land: etiket?.land ?? '',
      volheid: KENMERKEN ? etiket?.volheid ?? '' : '',
      tekst: h?.tekst ?? '',
      spijs: '',
      drinken: '',
      // Met de schakelaar komen aantal en prijs uit het bericht op de kaart; Marc kijkt ze na.
      flessen: VOORRAAD_TELT && h?.aantal ? String(h.aantal) : '',
      prijs: VOORRAAD_TELT && h?.prijs ? bedrag(h.prijs) : '',
    })
    // Prijs en aantal uit het bericht gaan mee als voorstel als Marc de fles op een avond zet.
    setVoorstel({ prijs: h?.prijs ?? undefined, aantal: h?.aantal ?? undefined })
    // Het jaar en de naam vraagt de app na: op het etiket en in het bericht verschillen ze vaak. Kleur, land en
    // licht tot vol stelt het model voor; Marc kijkt ze na.
    const anders = (a: unknown, b: unknown) => a != null && b != null && String(a).toLocaleLowerCase('nl') !== String(b).toLocaleLowerCase('nl')
    const voorgesteld: (keyof Formulier)[] = [
      ...(h?.jaargang || etiket?.jaargang ? ['jaar' as const] : []),
      ...(anders(h?.naam, etiket?.naam) ? ['naam' as const] : []),
      ...(etiket?.kleur ? ['kleur' as const] : []),
      ...(etiket?.land ? ['land' as const] : []),
      ...(KENMERKEN && etiket?.volheid ? ['volheid' as const] : []),
    ]
    setTwijfel(new Set(voorgesteld))
    setFout(melding)
    setStap('na')
  }
  /**
   * Een foto uit de camera of de fotorol. Let op: dit is een bestand van de gebruiker. Eerst een ruwe controle,
   * dan opnieuw geschreven als JPEG van hoogstens 1600 px (foto.ts): zo verdwijnen locatie en andere gegevens.
   * Alleen die verkleinde foto gaat naar de bron; de server controleert het type nog eens aan de inhoud.
   */
  const maakKlein = async (bestand: Blob): Promise<Blob | undefined> => {
    const melding = controleerKeuze(bestand)
    if (melding) return void setFout(melding)
    setFout(null)
    try {
      return await verklein(bestand)
    } catch (f) {
      return void setFout(f instanceof FotoFout ? f.message : KAN_NIET_OPENEN)
    }
  }
  const leesFoto = async (bestand: Blob, toon?: string) => {
    if (bezig) return
    const klein = await maakKlein(bestand)
    if (klein) await herken({ adres: toon ?? URL.createObjectURL(klein), foto: klein })
  }
  const kiesFoto = (e: ChangeEvent<HTMLInputElement>) => {
    const bestand = e.target.files?.[0]
    e.target.value = ''
    if (bestand) void leesFoto(bestand)
  }
  /**
   * Een foto op het nakijkscherm: een eerste foto bij een gelezen bericht, of een betere foto. Let op: ook dit is
   * een bestand van de gebruiker en het gaat door dezelfde controle en verkleining (maakKlein). Het etiket vult
   * alleen velden die nog leeg zijn: wat er al staat, uit het bericht of van Marc zelf, blijft staan. Lukt het
   * lezen niet, dan staat de foto er toch en vult Marc zelf in.
   */
  const vulAanMetFoto = async (bestand: Blob) => {
    if (bezig || !form) return
    const klein = await maakKlein(bestand)
    if (!klein) return
    const adres = URL.createObjectURL(klein)
    setBezig(true)
    setLeest(adres)
    const uit = await bron.leesEtiket(klein)
    setBezig(false)
    setLeest(undefined)
    setFoto(adres)
    if (!uit.ok) return setFout(uit.fout.bericht)
    const e = uit.waarde
    const gelezen: Partial<Formulier> = {
      producent: e.producent ?? '', naam: e.naam ?? '', jaar: String(e.jaargang ?? ''), druif: e.druif ?? '', streek: e.streek ?? '',
      kleur: e.kleur ?? '', land: e.land ?? '', volheid: KENMERKEN ? e.volheid ?? '' : '',
    }
    const nieuw = (Object.keys(gelezen) as (keyof Formulier)[]).filter((v) => gelezen[v] && !form[v].trim())
    setForm((f) => (f ? { ...f, ...Object.fromEntries(nieuw.map((v) => [v, gelezen[v]])) } : f))
    // Wat het model voorstelt, kijkt Marc na, zoals bij een eerste foto.
    const naKijken: (keyof Formulier)[] = ['jaar', 'kleur', 'land', 'volheid']
    setTwijfel((t) => new Set([...t, ...nieuw.filter((v) => naKijken.includes(v))]))
  }
  const kiesAndereFoto = (e: ChangeEvent<HTMLInputElement>) => {
    const bestand = e.target.files?.[0]
    e.target.value = ''
    if (bestand) void vulAanMetFoto(bestand)
  }
  /**
   * Op een pc: een foto op het sleepvlak slepen. Let op: ook dit is een bestand van buiten. Het gaat door precies
   * dezelfde weg als een gekozen bestand (leesFoto): dezelfde controle op type en grootte, dan verkleind.
   */
  const sleep = {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      e.preventDefault()
      setSlepen(true)
    },
    onDragLeave: () => setSlepen(false),
    onDrop: (e: DragEvent<HTMLElement>) => {
      // Altijd de standaard voorkomen: anders opent de browser het bestand en is de app weg.
      e.preventDefault()
      setSlepen(false)
      const bestand = e.dataTransfer.files[0]
      if (bestand) void leesFoto(bestand)
    },
  }
  /**
   * Zonder camera bij de hand: de voorbeeldfoto gaat door dezelfde stappen als een eigen foto. Op het scherm en
   * bij de wijn staat zijn vaste adres, zodat hij na opnieuw laden nog te zien is.
   */
  const gebruikVoorbeeldfoto = async () => {
    try {
      const antwoord = await fetch(voorbeeldEtiket.foto)
      if (!antwoord.ok) throw new Error('geen voorbeeldfoto')
      await leesFoto(await antwoord.blob(), voorbeeldEtiket.foto)
    } catch {
      setFout(KAN_NIET_OPENEN)
    }
  }
  const zet = (veld: keyof Formulier) => (waarde: string) => {
    setForm((f) => (f ? { ...f, [veld]: waarde } : f))
    setTwijfel((t) => {
      const n = new Set(t)
      n.delete(veld)
      return n
    })
  }
  /**
   * POST /api/beheer/over: zoek de fles op het web op en laat er een tekst van schrijven. Het is een voorstel: Marc
   * leest het na, past het aan of haalt het weg. Vindt de app niets of lukt het niet, dan gaat hij zonder verder.
   */
  const zoekOp = async () => {
    if (!form || zoekt || !form.naam.trim()) return
    setZoekt(true)
    setOverMelding(null)
    const jaargang = Number(form.jaar)
    const uit = await bron.zoekOver({
      naam: [form.producent.trim(), form.naam.trim()].filter(Boolean).join(' '),
      producent: form.producent.trim() || undefined, jaargang: Number.isInteger(jaargang) && jaargang > 0 ? jaargang : undefined,
      streek: form.streek.trim() || undefined, druif: form.druif.trim() || undefined, kleur: form.kleur || undefined, land: form.land.trim() || undefined,
    })
    setZoekt(false)
    if (!uit.ok) return setOverMelding(uit.fout.bericht)
    if (uit.waarde.tekst === null) return setOverMelding('Niets bruikbaars gevonden over deze wijn. Je kunt zonder verder.')
    setOver(uit.waarde)
  }
  /**
   * POST /api/beheer/teksten: drie voorstellen in Marcs stijl uit zijn steekwoorden. Heeft hij Over deze wijn al laten
   * opzoeken, dan gaat die tekst mee; het model haalt daar alleen feiten over de maker uit. Smaak en gerechten komen
   * alleen uit de steekwoorden.
   */
  const stelVoor = async () => {
    if (!form || schrijft || !notitie.trim()) return
    setSchrijft(true)
    setVoorstelMelding(null)
    const jaargang = Number(form.jaar)
    const overTekst = OVER_WIJN && over?.tekst.trim() ? over.tekst : undefined
    const uit = await bron.stelTekstenVoor({
      notitie, overTekst, naam: form.naam.trim() || undefined, producent: form.producent.trim() || undefined,
      jaargang: Number.isInteger(jaargang) && jaargang > 0 ? jaargang : undefined,
      streek: form.streek.trim() || undefined, druif: form.druif.trim() || undefined,
    })
    setSchrijft(false)
    if (!uit.ok) return setVoorstelMelding(uit.fout.bericht)
    if (uit.waarde.length === 0) return setVoorstelMelding('Er kwam geen bruikbaar voorstel uit. Pas je steekwoorden aan of schrijf zelf.')
    setVoorstellen(uit.waarde)
  }
  const opnieuw = () => {
    setStap('foto')
    setOver(null)
    setOverMelding(null)
    setNotitie('')
    setVoorstellen(null)
    setVoorstelMelding(null)
    setForm(null)
    setFoto(undefined)
    setKaart(null)
    setGezet(null)
    setFout(null)
  }

  /** POST /api/beheer/kaarten: de fles komt in de voorraad. */
  const bewaar = () => {
    if (!form) return
    const jaargang = form.jaar ? Number(form.jaar) : undefined
    if (!form.naam.trim()) return setFout('Vul de naam van de wijn in.')
    if (OVER_WIJN && over && over.tekst.trim() && !geldigOver(over)) return setFout('De tekst over de wijn klopt niet: hij is te lang of mist zijn bronnen. Pas hem aan of haal hem weg.')
    if (jaargang !== undefined && !(Number.isInteger(jaargang) && jaargang > 1900 && jaargang < 2100)) return setFout('Het jaar klopt niet.')
    const telling = VOORRAAD_TELT ? leesTelInvoer(form.flessen, form.prijs) : {}
    if ('fout' in telling) return setFout(telling.fout)
    const nu = nuUtc()
    const nieuw: Wijnkaart = {
      kaartId: `kaart-${Date.now()}`,
      naam: [form.producent.trim(), form.naam.trim()].filter(Boolean).join(' '),
      korteNaam: form.naam.trim() || undefined, producent: form.producent.trim() || undefined, jaargang,
      druif: form.druif.trim() || undefined, streek: form.streek.trim() || undefined,
      kleur: form.kleur || undefined, land: form.land.trim() || undefined, volheid: (KENMERKEN && form.volheid) || undefined,
      tekst: form.tekst.trim(), over: OVER_WIJN ? geldigOver(over) : undefined,
      spijs: form.spijs.trim() || undefined, drinken: form.drinken.trim() || undefined, foto,
      aangemaakt: nu,
      ...(telling.flessen !== undefined && { flessen: telling.flessen, geteldOp: nu }),
      ...(telling.prijs !== undefined && { prijs: telling.prijs }),
    }
    if (foto) bewaard.current.add(foto)
    dispatch({ type: 'nieuweKaart', kaart: nieuw })
    setKaart(nieuw)
    setFout(null)
    setStap('klaar')
    window.scrollTo(0, 0)
  }

  const naarAvond = (id: string) => ga(id === staat.lijst.lijstId ? { scherm: 'beheer' } : { scherm: 'beheer', tab: 'plannen', lijstId: id })

  if (stap === 'foto') {
    return (
      <>
        <BeheerMenu ga={ga} huidig="voorraad" alleenBreed />
        <main className={slepen ? 'camera sleept' : 'camera'} {...sleep}>
          {/* Tijdens het lezen staat de gemaakte foto in beeld, waar anders de zoeker staat. */}
          <img className="camera-beeld" src={leest ?? voorbeeldEtiket.foto} alt={leest ? 'Je foto' : ''} />
          <span className="camera-donker boven" aria-hidden />
          <span className="camera-donker onder" aria-hidden />
          <header className="camera-kop">
            <button type="button" className="camera-knop" aria-label="Stop" onClick={() => (lijstId ? naarAvond(lijstId) : ga({ scherm: 'beheer', tab: 'voorraad' }))}><X size={22} aria-hidden /></button>
            <h1>
              <span>Nieuwe fles</span>
              <small>{voorAvond ? `Voor ${voorAvond.wanneer.toLowerCase()}` : 'In de voorraad'}</small>
            </h1>
            <span className="camera-knop flits" aria-hidden><ZapOff size={20} /></span>
          </header>
          <div className="camera-kader" aria-hidden><i /><i /><i /><i /></div>
          <p className={leest ? 'camera-hint leest' : 'camera-hint'} role={leest ? 'status' : undefined}>{leest ? 'Ik lees het etiket…' : 'Fles rechtop, etiket naar je toe'}</p>
          <div className="camera-bediening">
            <label className="camera-zij fotorol">
              <img src="/voorbeeld/candido.jpg" alt="" />
              Fotorol
              {/* Elke foto, ook HEIC: de app schrijft hem opnieuw als JPEG, of meldt dat hij hem niet kan openen. */}
              <input type="file" accept="image/*" disabled={bezig} onChange={kiesFoto} />
            </label>
            {/* De sluiter opent de camera van de telefoon, aan de achterkant. Een computer zonder camera opent de bestandskiezer.
                Op een pc is dit het sleepvlak: hetzelfde veld, met de tekst erbij. */}
            <label className="sluiter">
              <span className="sluiter-knop" aria-hidden />
              <span className="sleep-tekst alleen-breed">Sleep een foto hierheen, of kies een bestand</span>
              <input type="file" accept="image/*" capture="environment" aria-label="Maak de foto" disabled={bezig} onChange={kiesFoto} />
            </label>
            <button type="button" className="camera-zij" onClick={() => setPlakken(true)}>
              <span className="camera-plak"><ClipboardPaste size={24} aria-hidden /></span>
              Plak tekst
            </button>
          </div>
          {fout && <p className="fout" role="alert" style={{ textAlign: 'center' }}>{fout}</p>}
          {bezig && !leest && <p className="camera-voet" role="status">Bezig met lezen…</p>}
          <p className="camera-voet">De app leest je WhatsApp-tekst en het etiket. Jij kijkt het na.</p>
          <p className="uitleg-voorbeeld camera-voet">
            Voorbeeld: de app verkleint je foto, maar leest het etiket niet echt.{' '}
            <button type="button" className="tekstlink gedempt" disabled={bezig} onClick={() => void gebruikVoorbeeldfoto()}>Gebruik de voorbeeldfoto</button>
          </p>
          {plakken && (
            <Blad titel="Plak je WhatsApp-bericht" onSluit={() => setPlakken(false)}>
              <label className="sr" htmlFor="bericht">Je WhatsApp-bericht</label>
              <textarea id="bericht" className="invoer-groot" value={bericht} onChange={(e) => setBericht(e.target.value)} placeholder="*Wijn J Soave Classico 2023* …" />
              <Hoofdknop disabled={!bericht.trim() || bezig} onClick={() => void herken()}>{bezig ? 'Bezig met lezen…' : 'Lees het bericht'}</Hoofdknop>
            </Blad>
          )}
        </main>
      </>
    )
  }

  if (stap === 'klaar' && kaart) {
    const kort = (kaart.korteNaam ?? kaart.naam).split(' ')[0]
    const gezetOp = gezet ? avondKeuzes(staat).find((k) => k.lijstId === gezet) : undefined
    return (
      <>
        <BeheerMenu ga={ga} huidig="voorraad" alleenBreed />
        <main className="sectie klaar-scherm" style={{ gap: 16, paddingTop: 28 }}>
          <h1 className="eventkop goud" style={{ fontSize: 'min(110px, 28vw)' }}>Klaar.</h1>
          <p className="tekst">
            {gezetOp ? `De ${kort} staat in de voorraad en klaar voor ${gezetOp.lopend ? 'deze avond' : gezetOp.wanneer.toLowerCase()}.` : `De ${kort} staat in de voorraad.`}
          </p>
          <div className="klaar-kaart">
            <Duim foto={kaart.foto} breedte={72} hoogte={96} />
            <div>
              <p className="label goud" style={{ fontSize: 13 }}>{gezetOp ? gezetOp.titel : 'Voorraad'}</p>
              <strong>{naamMetJaar(kaart)}</strong>
              <span className="klaar-tekst">{kaart.tekst}</span>
            </div>
          </div>
        </main>
        <div className="onderkant">
          <div className="hoofdknop-zone">
            {gezet ? (
              <Hoofdknop onClick={() => naarAvond(gezet)}>{gezetOp?.lopend ? 'Naar de avond' : 'Terug naar de avond'}</Hoofdknop>
            ) : (
              <Hoofdknop onClick={() => setZetten(true)}>{voorAvond ? `Zet klaar voor ${voorAvond.lopend ? 'deze avond' : voorAvond.wanneer.toLowerCase()}` : 'Zet op een avond'}</Hoofdknop>
            )}
            <div className="beheer-links">
              <button type="button" className="tekstlink zonder-lijn" onClick={opnieuw}><Camera size={18} aria-hidden /> Nog een fles</button>
              <button type="button" className="tekstlink zonder-lijn gedempt" onClick={() => ga({ scherm: 'beheer', tab: 'voorraad' })}>Voorraad →</button>
            </div>
          </div>
        </div>
        {zetten && (
          <KlaarzetPaneel
            kaart={kaart}
            lijstId={voorAvond?.lijstId}
            voorstel={voorstel}
            onKlaar={setGezet}
            onSluit={() => setZetten(false)}
          />
        )}
      </>
    )
  }

  if (!form) return null

  return (
    <>
      <BeheerMenu ga={ga} huidig="voorraad" alleenBreed />
      <TerugLink titel="Opnieuw" onTerug={opnieuw} rechts={<span className="stap-teller">Stap 2 van 2</span>} />
      <main className="na-scherm">
        <div className="na-kop">
          {/* Een bestandsveld, geen knop: een nieuwe foto vult aan en laat staan wat Marc al nakeek. Zonder capture,
              zodat de telefoon ook de fotorol aanbiedt. */}
          <label className="na-foto">
            <Duim foto={leest ?? foto} breedte={120} hoogte={160} />
            <input type="file" accept="image/*" aria-label="Maak de foto opnieuw" disabled={bezig} onChange={kiesAndereFoto} />
          </label>
          <div>
            <p className="label goud" style={{ fontSize: 13 }}>{voorAvond ? `Voor ${voorAvond.wanneer.toLowerCase()}` : 'Voor de voorraad'}</p>
            <h1 className="na-titel">Nieuwe fles</h1>
            <p className="tekst klein gedempt" role={leest ? 'status' : undefined}>
              {leest ? 'Ik lees het etiket…' : foto ? 'Foto gelukt. Tik op de foto om hem opnieuw te maken.' : 'Nog geen foto. Tik op het vak om er een te maken.'}
            </p>
          </div>
        </div>
        <div className="herkend">
          <div className="herkend-kop">
            <span>Herkend</span>
            <span>{foto ? 'Etiket + WhatsApp' : 'WhatsApp'}</span>
          </div>
          <Veld label="Producent" waarde={form.producent} onWijzig={zet('producent')} />
          <Veld label="Naam" waarde={form.naam} onWijzig={zet('naam')} />
          <Veld label="Jaar" waarde={form.jaar} onWijzig={zet('jaar')} invoer="numeric" twijfel={twijfel.has('jaar')} />
          <Veld label="Druif" waarde={form.druif} onWijzig={zet('druif')} />
          <Veld label="Streek" waarde={form.streek} onWijzig={zet('streek')} />
          <Segmenten label="Kleur" opties={KLEUREN} gekozen={form.kleur} onKies={zet('kleur')} twijfel={twijfel.has('kleur')} />
          <Veld label="Land" waarde={form.land} onWijzig={zet('land')} twijfel={twijfel.has('land')} />
          {KENMERKEN && <Segmenten label="Licht tot vol" opties={VOLHEDEN} gekozen={form.volheid} onKies={zet('volheid')} twijfel={twijfel.has('volheid')} />}
          {VOORRAAD_TELT && (
            <>
              <Veld label="Hoeveel heb je er?" waarde={form.flessen} onWijzig={zet('flessen')} invoer="numeric" na="flessen" />
              <Veld label="Prijs per fles" waarde={form.prijs} onWijzig={zet('prijs')} invoer="decimal" voor="€" />
            </>
          )}
        </div>
        <section className="sectie">
          <div className="beheer-blok-kop">
            <h2>Jouw tekst</h2>
            <span>Uit je bericht</span>
          </div>
          <label className="sr" htmlFor="tekst">Jouw tekst</label>
          <textarea id="tekst" className="invoer-groot wit" value={form.tekst} onChange={(e) => zet('tekst')(e.target.value)} />
          <div className="twee-kolommen" style={{ gap: 10 }}>
            <label className="vak-veld"><span>Erbij</span><input value={form.spijs} placeholder="Wat eet je erbij?" onChange={(e) => zet('spijs')(e.target.value)} /></label>
            <label className="vak-veld"><span>Drinken</span><input value={form.drinken} placeholder="Nu tot …" onChange={(e) => zet('drinken')(e.target.value)} /></label>
          </div>
          <p className="tekst klein gedempt">
            {VOORRAAD_TELT
              ? 'Aantal en prijs mogen leeg blijven; dan kies je ze als je de fles op een avond zet. Herkomst en bewaring vult de app nooit zelf in.'
              : 'Prijs en aantal kies je als je de fles op een avond zet. Herkomst en bewaring vult de app nooit zelf in.'}
          </p>
        </section>
        {TEKSTVOORSTELLEN && (
          <section className="sectie tekstvoorstellen" aria-labelledby="voorstellen-kop">
            <div className="beheer-blok-kop">
              <h2 id="voorstellen-kop">Laat een tekst voorstellen</h2>
              <span>Als je wilt</span>
            </div>
            <label className="vak-veld">
              <span>Steekwoorden</span>
              <textarea value={notitie} maxLength={MAX_NOTITIE} rows={2} placeholder="fris, citrus, bij asperges, nu drinken" onChange={(e) => setNotitie(e.target.value)} />
            </label>
            <p className="tekst klein gedempt">
              {OVER_WIJN && over
                ? 'De app schrijft drie voorstellen in jouw stijl. Feiten over de maker haalt ze uit Over deze wijn; smaak en gerechten alleen uit je steekwoorden.'
                : 'De app schrijft drie voorstellen in jouw stijl, alleen uit je steekwoorden en de velden hierboven.'}
            </p>
            <button type="button" className="knop-grijs" disabled={schrijft || !notitie.trim()} onClick={() => void stelVoor()}>
              {schrijft ? 'Ik schrijf voorstellen…' : voorstellen ? 'Stel opnieuw voor' : 'Stel een tekst voor'}
            </button>
            {!voorstellen && <p className="uitleg-voorbeeld">Voorbeeld: de app schrijft niet echt en toont voorbeeldteksten.</p>}
            {voorstellen && (
              <>
                <ol className="voorstellen" aria-label="Voorstellen">
                  {voorstellen.map((v, i) => (
                    <li key={i} className="voorstel">
                      <p className="label">Voorstel {i + 1}</p>
                      <p className="voorstel-tekst">
                        {markeerNieuw(v.tekst, v.nieuw).map((stuk, j) => (stuk.nieuw ? <mark key={j}>{stuk.tekst}</mark> : <span key={j}>{stuk.tekst}</span>))}
                      </p>
                      <button type="button" className="tekstlink" onClick={() => { zet('tekst')(v.tekst); document.getElementById('tekst')?.focus() }}>Gebruik deze</button>
                    </li>
                  ))}
                </ol>
                <p className="tekst klein gedempt"><mark>Gemarkeerd</mark>: woorden die niet in je steekwoorden staan. Kijk ze na voordat je een voorstel gebruikt; daarna pas je het aan in Jouw tekst.</p>
              </>
            )}
            {schrijft && <p className="sr" role="status">Ik schrijf voorstellen…</p>}
            {voorstelMelding && <p className="tekst klein" role="status">{voorstelMelding}</p>}
          </section>
        )}
        {OVER_WIJN && (
          <section className="sectie over-beheer" aria-labelledby="over-beheer-kop">
            <div className="beheer-blok-kop">
              <h2 id="over-beheer-kop">Over deze wijn</h2>
              <span>{over ? 'Van het web' : 'Als je wilt'}</span>
            </div>
            {over ? (
              <>
                <label className="sr" htmlFor="over">Over deze wijn</label>
                <textarea id="over" className="invoer-groot wit hoog" value={over.tekst} maxLength={MAX_OVER} onChange={(e) => setOver({ ...over, tekst: e.target.value })} />
                <p className="label">Bronnen</p>
                <Bronnen bronnen={over.bronnen} />
                <p className="tekst klein gedempt">Dit vond de app op het web; het is niet jouw tekst. Lees het na en pas aan wat niet klopt. Leden zien het apart, met de bronnen erbij.</p>
                <div className="beheer-links links">
                  <button type="button" className="tekstlink" disabled={zoekt} onClick={() => void zoekOp()}>{zoekt ? 'Ik zoek op het web…' : 'Zoek opnieuw'}</button>
                  <button type="button" className="tekstlink gedempt" onClick={() => { setOver(null); setOverMelding(null) }}>Haal weg</button>
                </div>
              </>
            ) : (
              <>
                <p className="tekst klein gedempt">De app zoekt op het web wat er over deze wijn en de maker te vinden is en schrijft er een korte tekst van, met de bronnen erbij. Jij leest hem na voordat een lid hem ziet.</p>
                <button type="button" className="knop-grijs" disabled={zoekt || !form.naam.trim()} onClick={() => void zoekOp()}>{zoekt ? 'Ik zoek op het web…' : 'Zoek op het web'}</button>
                <p className="uitleg-voorbeeld">Voorbeeld: de app zoekt niet echt en toont een voorbeeldtekst.</p>
              </>
            )}
            {zoekt && <p className="sr" role="status">Ik zoek op het web…</p>}
            {overMelding && <p className="tekst klein" role="status">{overMelding}</p>}
          </section>
        )}
        <div style={{ height: 16 }} />
      </main>
      <div className="onderkant">
        <div className="hoofdknop-zone">
          {fout && <p className="fout" role="alert" style={{ marginBottom: 10 }}>{fout}</p>}
          <Hoofdknop onClick={bewaar}>Bewaar in de voorraad</Hoofdknop>
        </div>
      </div>
    </>
  )
}

// ---- De avond presenteren ----

/** Een flessenrij om naar te kijken, zonder knoppen. */
function KleineRij({ vrij, partij }: { vrij: number; partij: number }) {
  return (
    <div className="flessenrij" aria-hidden>
      {Array.from({ length: Math.min(partij, 12) }, (_, i) => <span key={i} className={i < vrij ? 'fles' : 'fles weg'} />)}
    </div>
  )
}

/**
 * Een knop van Marc op de avond: via de bron, met een melding als het niet lukt. Eén tegelijk: tikt Marc twee keer,
 * dan gaat er één aanvraag.
 */
function useMarcKnop() {
  const [, dispatch] = useStaat()
  const [bezig, setBezig] = useState(false)
  const doe = async <T,>(actie: () => Promise<Uitkomst<T>>): Promise<boolean> => {
    if (bezig) return false
    setBezig(true)
    const uit = await actie()
    setBezig(false)
    if (!uit.ok) dispatch({ type: 'melding', melding: meldingVoor(uit.fout) })
    return uit.ok
  }
  return { bezig, doe }
}

/** Marc presenteert: wijnen op tafel zetten, iets zeggen, de veiling starten, de avond sluiten. */
function BeheerLive({ ga }: { ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const bron = useBron()
  const { bezig, doe } = useMarcKnop()
  // Bij het openen de avond zoals Marc hem ziet: ook wat klaarstaat, en de tellers (GET /api/beheer/lijsten).
  useEffect(() => {
    void bron.beheerAvond()
  }, [bron])
  const [tekst, setTekst] = useState('')
  const [sluiten, setSluiten] = useState(false)
  const [zelf, setZelf] = useState(false)
  /** Het paneel om uit de voorraad klaar te zetten, of om een klaargezette wijn te wijzigen. */
  const [paneel, setPaneel] = useState<{ wijn?: Wijn } | null>(null)
  /** De kaart die Marc na het sluiten nakijkt: "Klopt dit nog?". */
  const [nakijken, setNakijken] = useState<string | null>(null)
  const kaartNakijken = nakijken ? zoekKaart(staat, nakijken) : undefined
  const terugInVoorraad = VOORRAAD_TELT && staat.lijst.fase === 'gesloten' ? staat.lijst.terugInVoorraad ?? [] : []
  const kaartVoor = (w: Wijn): Wijnkaart => (w.kaartId && zoekKaart(staat, w.kaartId)) || kaartVan(w, w.kaartId ?? w.wijnId, '')
  const { lijst } = staat
  const t = tellers(staat)
  const klaarstaand = klaar(staat)
  const opDeTafel = [...opTafel(staat)].reverse()
  const veiling = veilingVanAvond(staat)
  const live = lijst.fase === 'live'
  const volgende = klaarstaand[0]
  // De avond loopt vanzelf (roadmap 30, stap C): alleen met de schakelaar, en alleen tot hij sluit.
  const vanzelf = AVOND_VANZELF && Boolean(lijst.vanzelf) && avondLoopt(staat)

  const stuur = async (zin: string) => {
    if (!zin.trim()) return
    if (await doe(() => bron.zegTegenTafel(lijst.lijstId, zin))) setTekst('')
    dispatch({ type: 'marcTypt', ja: false })
  }

  let balk = `JE BENT LIVE · SINDS ${tijd(lijst.begin)}`
  if (lijst.fase === 'aangekondigd') balk = `AANGEKONDIGD · BEGIN ${tijd(lijst.begin)}`
  if (lijst.fase === 'gesloten') balk = 'DE AVOND IS GESLOTEN'

  let knop: ReactNode = null
  if (lijst.fase === 'aangekondigd') knop = <Hoofdknop disabled={bezig} onClick={() => void doe(() => bron.beginAvond(lijst.lijstId))}>Begin de avond</Hoofdknop>
  else if (live && volgende) knop = <Hoofdknop disabled={bezig} onClick={() => void doe(() => bron.zetOpTafel(volgende.wijnId))}>Zet de {roepNaam(volgende).toLowerCase()} op tafel</Hoofdknop>
  else if (live) knop = <Hoofdknop onClick={() => setSluiten(true)}>Sluit de avond</Hoofdknop>
  else knop = <Hoofdknop onClick={() => ga({ scherm: 'beheer', tab: 'afleveren' })}>Naar afleveren</Hoofdknop>

  return (
    <>
      <LiveBalk marc tekst={balk} rechts={live && !staat.spiegel ? `${voorbeeldLedenBinnen} LEDEN BINNEN` : undefined} />
      <BeheerMenu ga={ga} huidig="avond" />
      <main>
        <div className="masthead" style={{ paddingTop: 16 }}>
          <h1>
            <span className="groot">De avond</span>
            <span className="groot spook" style={{ fontSize: 'min(64px, 16vw)' }}>van {weekdag(lijst.begin)}</span>
          </h1>
        </div>
        {/* Op de telefoon onder elkaar; breed twee kolommen: links de lijsten die lang worden, rechts de tellers,
            het bericht en de veiling (app.css). De volgorde hier is die van de telefoon. */}
        {vanzelf && (
          <BeheerBlok titel="De avond loopt vanzelf">
            <p className="tekst klein gedempt">Elke wijn komt op zijn tijd op tafel, met wat je erbij schreef. Je kunt er altijd een eerder neerzetten.</p>
            <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={() => setZelf(true)}>Ik doe het zelf</button>
          </BeheerBlok>
        )}
        <div className="avond-kolommen">
          <div className="tellers lijn-boven lijn-onder">
            <div><strong>{t.flessen}</strong><span>FLESSEN</span></div>
            <div><strong>{t.bestellingen}</strong><span>BESTELLINGEN</span></div>
            <div><strong>{euro(t.betaald, { heel: true })}</strong><span>BETAALD</span></div>
          </div>

          <div className="avond-links">
            {terugInVoorraad.length > 0 && (
              <BeheerBlok titel="Terug in de voorraad" rechts={`${terugInVoorraad.length} ${terugInVoorraad.length === 1 ? 'WIJN' : 'WIJNEN'}`}>
                {terugInVoorraad.map((t) => {
                  const w = lijst.wijnen.find((x) => x.wijnId === t.wijnId)
                  return (
                    <div key={t.wijnId} className="beheer-wijn terug-rij">
                      <Duim foto={w?.foto} breedte={30} hoogte={38} />
                      <div>
                        <strong>{w ? naamMetJaar({ naam: korteNaam(w), jaargang: w.jaargang }, { kort: true }) : t.kaartId}</strong>
                        <span>{t.flessen} {t.flessen === 1 ? 'fles' : 'flessen'} terug in de voorraad</span>
                        <button type="button" className="tekstlink zonder-lijn" aria-label={`Klopt dit nog? ${w ? korteNaam(w) : ''}`.trim()} onClick={() => setNakijken(t.kaartId)}>Klopt dit nog?</button>
                      </div>
                    </div>
                  )
                })}
              </BeheerBlok>
            )}
            <BeheerBlok titel="Klaar om neer te zetten" rechts={`${klaarstaand.length} ${klaarstaand.length === 1 ? 'WIJN' : 'WIJNEN'}`}>
              {klaarstaand.length === 0 && <p className="tekst klein gedempt">Alles staat op tafel.</p>}
              {klaarstaand.map((w) => (
                <div key={w.wijnId} className="beheer-wijn">
                  <Duim foto={w.foto} breedte={52} hoogte={64} />
                  <div>
                    <strong>{naamMetJaar({ naam: korteNaam(w), jaargang: w.jaargang })}</strong>
                    <span>{w.partij ?? w.voorraad} flessen · {euro(w.prijs)} · {w.foto ? 'tekst en foto klaar' : 'nog geen foto'}</span>
                    {vanzelf && w.opTafelGepland && <span className="goud">komt om {tijd(w.opTafelGepland)}</span>}
                  </div>
                  <button type="button" className="tekstlink zonder-lijn gedempt" onClick={() => setPaneel({ wijn: w })}>Wijzig</button>
                </div>
              ))}
              {avondLoopt(staat) ? (
                <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={() => setPaneel({})}>+ Uit de voorraad</button>
              ) : (
                <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={() => ga({ scherm: 'beheer', tab: 'plannen' })}>Plan de volgende avond →</button>
              )}
            </BeheerBlok>

            <BeheerBlok titel="Op tafel" rechts={`${opDeTafel.length} ${opDeTafel.length === 1 ? 'WIJN' : 'WIJNEN'}`}>
              {opDeTafel.length === 0 && <p className="tekst klein gedempt">Nog niets op tafel.</p>}
              {opDeTafel.map((w) => (
                <div key={w.wijnId} className={w.voorraad === 0 ? 'beheer-wijn op-tafel op' : 'beheer-wijn op-tafel'}>
                  <Duim foto={w.foto} breedte={30} hoogte={38} />
                  <div>
                    <strong>{naamMetJaar({ naam: korteNaam(w), jaargang: w.jaargang }, { kort: true })}</strong>
                    <KleineRij vrij={w.voorraad} partij={w.partij ?? w.voorraad} />
                  </div>
                  <p className="beheer-rest">
                    <strong>{w.voorraad === 0 ? 'OP' : `NOG ${w.voorraad}`}</strong>
                    <span>SINDS {tijd(w.opTafelSinds!)}</span>
                  </p>
                </div>
              ))}
            </BeheerBlok>
          </div>

          <div className="avond-rechts">
            {live && (
              <BeheerBlok titel="Zeg iets tegen de tafel">
                <form className="bericht-veld" onSubmit={(e) => { e.preventDefault(); void stuur(tekst) }}>
                  <label className="sr" htmlFor="bericht-tafel">Bericht aan de tafel</label>
                  <input
                    id="bericht-tafel"
                    className="invoer"
                    value={tekst}
                    maxLength={MAX_TAFELBERICHT}
                    placeholder="Typ een bericht…"
                    enterKeyHint="send"
                    onChange={(e) => { setTekst(e.target.value); dispatch({ type: 'marcTypt', ja: e.target.value.trim().length > 0 }) }}
                    onBlur={() => dispatch({ type: 'marcTypt', ja: false })}
                  />
                  <button type="submit" className="stuur" aria-label="Stuur" disabled={!tekst.trim() || bezig}><Send size={22} aria-hidden /></button>
                </form>
                {voorbeeldSnelleZinnen.map((zin) => (
                  <button key={zin} type="button" className="snelle-zin" disabled={bezig} onClick={() => void stuur(zin)}>{zin}</button>
                ))}
                <p className="uitleg-voorbeeld">Voorbeeldzinnen. Marc stelt zijn snelle zinnen zelf in.</p>
              </BeheerBlok>
            )}

            {veiling && (
              <BeheerBlok
                titel="De veiling"
                rechts={veiling.biedingStatus === 'gesloten' ? 'AFGELOPEN' : veiling.geopend ? `HAMER ${tijd(veiling.eindtijd)}` : `START OM ${tijd(lijst.veilingBegin)}`}
              >
                <div className="beheer-wijn">
                  <Duim foto={veiling.foto} breedte={30} hoogte={38} goud />
                  <div>
                    <strong>{naamMetJaar(veiling, { kort: true })}</strong>
                    <span>
                      {veiling.geopend
                        ? `${veiling.hoogsteBod ? `Hoogste bod ${euro(veiling.hoogsteBod, { heel: true })}` : 'Nog geen bod'} · ${veiling.aantalBiedingen ?? 0} biedingen`
                        : `Startbod ${euro(veiling.startbod, { heel: true })} · +${euro(veiling.minimaleVerhoging, { heel: true })} · hamer ${tijd(veiling.eindtijd)}`}
                    </span>
                  </div>
                  {live && !veiling.geopend && veiling.biedingStatus === 'open' && (
                    <button type="button" className="knop-nu" onClick={() => dispatch({ type: 'openVeiling', wijnId: veiling.wijnId, nu: nuUtc() })}>Nu starten</button>
                  )}
                </div>
              </BeheerBlok>
            )}
          </div>
        </div>
        <div style={{ height: 24 }} />
      </main>
      <div className="onderkant">
        <div className="hoofdknop-zone">
          {knop}
          <div className="beheer-links">
            {live && volgende && (
              <button type="button" className="tekstlink zonder-lijn gedempt" onClick={() => setSluiten(true)}>Sluit de avond</button>
            )}
          </div>
        </div>
      </div>
      {sluiten && <SluitBevestiging onSluit={() => setSluiten(false)} />}
      {kaartNakijken && <KaartPaneel key={kaartNakijken.kaartId} kaart={kaartNakijken} ga={ga} onSluit={() => setNakijken(null)} />}
      {zelf && (
        <Blad titel="Zelf verder?" onSluit={() => setZelf(false)}>
          <p className="tekst">
            Daarna komt er niets meer vanzelf op tafel: je zet elke wijn zelf neer. De tijden vervallen. Dit kun je op
            deze avond niet terugzetten.
          </p>
          <Hoofdknop disabled={bezig} onClick={() => void doe(() => bron.doeHetZelf(lijst.lijstId)).then(() => setZelf(false))}>Ik doe het zelf</Hoofdknop>
          <button type="button" className="knop-grijs" onClick={() => setZelf(false)}><span>Toch niet</span></button>
        </Blad>
      )}
      {paneel && (
        <KlaarzetPaneel
          lijstId={lijst.lijstId}
          wijn={paneel.wijn}
          kaart={paneel.wijn ? kaartVoor(paneel.wijn) : undefined}
          alleenLijst={Boolean(paneel.wijn)}
          onNieuweFles={() => ga({ scherm: 'beheer', tab: 'nieuw', lijstId: lijst.lijstId })}
          onSluit={() => setPaneel(null)}
        />
      )}
    </>
  )
}

/** Sluiten is niet terug te draaien: daarom eerst een bevestiging (bouwspecificatie, M10). */
function SluitBevestiging({ onSluit }: { onSluit: () => void }) {
  const [staat] = useStaat()
  const bron = useBron()
  const { bezig, doe } = useMarcKnop()
  return (
    <Blad titel="De avond sluiten?" onSluit={onSluit}>
      <p className="tekst">
        Daarna kan niemand meer bestellen; wijnen die nog klaarstaan, komen niet op tafel. Wie net besteld heeft, kan
        nog betalen tot zijn bon verloopt. Een lopende veiling gaat door tot de hamer. Dit kun je niet terugdraaien.
      </p>
      <Hoofdknop
        disabled={bezig}
        onClick={() => {
          void doe(() => bron.sluitAvond(staat.lijst.lijstId)).then(onSluit)
        }}
      >
        Sluit de avond
      </Hoofdknop>
      <button type="button" className="knop-grijs" onClick={onSluit}>
        <span>Toch niet</span>
      </button>
    </Blad>
  )
}

// ---- Afleveren ----

type AfleverTab = 'brengen' | 'halen' | 'klaar'

/** Na de avond: wat Marc brengt, wat leden ophalen, en wat al weg is. */
function Afleveren({ ga }: { ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const [tab, setTab] = useState<AfleverTab>('brengen')
  const { lijst } = staat
  const alle = staat.bestellingen.filter((b) => (b.lijstId === lijst.lijstId || b.soort === 'bieding') && b.status !== 'verlopen')
  const per: Record<AfleverTab, Bestelling[]> = {
    brengen: alle.filter((b) => !b.afgeleverdOp && b.levering !== 'halen'),
    halen: alle.filter((b) => !b.afgeleverdOp && b.levering === 'halen'),
    klaar: alle.filter((b) => b.afgeleverdOp),
  }
  const teBrengen = per.brengen.filter((b) => b.status === 'betaald' && b.levering === 'brengen')
  const melding = (kop: string, tekst: string) => dispatch({ type: 'melding', melding: { kop, tekst } })

  return (
    <>
      <Kop sub="Beheer" rechts={<span />} />
      <BeheerMenu ga={ga} huidig="afleveren" />
      <main className="afleveren">
        <div className="masthead">
          <h1 className="groot" style={{ fontSize: 'min(88px, 22vw)' }}>Afleveren</h1>
          <p className="tekst gedempt">Na de avond van {weekdag(lijst.begin)}</p>
        </div>
        <div className="segmenten" role="tablist" aria-label="Afleveren">
          {(['brengen', 'halen', 'klaar'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
              {t}<span>{per[t].length}</span>
            </button>
          ))}
        </div>
        <section className="sectie" style={{ paddingTop: 4, gap: 0 }} aria-label={tab}>
          {per[tab].length === 0 && <p className="tekst gedempt" style={{ padding: '16px 0' }}>{tab === 'klaar' ? 'Nog niets afgeleverd.' : 'Niets te doen.'}</p>}
          {/* Eén tabel voor een schermlezer, breed en smal. Op de telefoon is elke rij een kaart en is de kopregel
              alleen voor de schermlezer; breed staan de kolommen naast elkaar onder een zichtbare kopregel. */}
          {per[tab].length > 0 && (
            <div className="aflever-tabel" role="table" aria-label={`Bestellingen: ${tab}`}>
              <div role="rowgroup" className="aflever-kop">
                <div role="row">
                  {AFLEVER_KOLOMMEN.map((k) => <span key={k} role="columnheader">{k}</span>)}
                </div>
              </div>
              <div role="rowgroup">
                {per[tab].map((b) => (
                  <AfleverRij
                    key={b.bestellingId}
                    staat={staat}
                    bestelling={b}
                    onKlaar={(ja) => dispatch({ type: 'afgeleverd', bestellingId: b.bestellingId, ja, nu: nuUtc() })}
                    onBetaallink={() => melding('Betaallink gestuurd', `${lidNaam(staat, b.lidId)} krijgt een link om ${euro(b.totaal)} te betalen, vóór ${weekdag(b.betaalVoor)} ${tijd(b.betaalVoor)}.`)}
                  />
                ))}
              </div>
            </div>
          )}
          <div className="knoppen-rij" style={{ marginTop: 12 }}>
            <button type="button" className="tekstlink zonder-lijn" disabled={lijst.status !== 'open'} onClick={() => ga({ scherm: 'namens' })}>
              + Bestelling namens een lid
            </button>
            {/* Op de telefoon staat Leden niet in het menu; breed wel. */}
            <a className="tekstlink zonder-lijn alleen-smal" href={routeAdres({ scherm: 'beheer', tab: 'leden' })} onClick={(e) => { e.preventDefault(); ga({ scherm: 'beheer', tab: 'leden' }) }}>
              Leden
            </a>
          </div>
          {lijst.status !== 'open' && <p className="tekst klein gedempt">Namens een lid bestellen kan alleen zolang de avond open is.</p>}
        </section>
        <div style={{ height: 16 }} />
      </main>
      {/* Breed staat "ik ben onderweg" rechts boven, naast de kop, en niet vast onderin (app.css). */}
      <div className="onderkant aflever-onderkant">
        <div className="hoofdknop-zone">
          {tab === 'brengen' && (
            <Hoofdknop
              className="klein"
              disabled={teBrengen.length === 0}
              icoon={<Truck size={26} aria-hidden />}
              onClick={() => melding('Laat weten: ik ben onderweg', `${teBrengen.length} ${teBrengen.length === 1 ? 'lid krijgt' : 'leden krijgen'} een melding: "${voorbeeldBerichten.onderweg}"`)}
            >
              Laat weten: ik ben onderweg
            </Hoofdknop>
          )}
        </div>
      </div>
    </>
  )
}

/** De kolommen van afleveren, in de volgorde van de cellen in AfleverRij. */
const AFLEVER_KOLOMMEN = ['Lid', 'Adres of tijdvak', 'Wijnen', 'Bedrag', 'Status', 'Actie']

function AfleverRij({ staat, bestelling: b, onKlaar, onBetaallink }: { staat: Staat; bestelling: Bestelling; onKlaar: (ja: boolean) => void; onBetaallink: () => void }) {
  const l = lid(staat, b.lidId)
  const moment = staat.lijst.levering
  const betaald = b.status === 'betaald'
  const delen: string[] = []
  if (b.levering === 'brengen') delen.push(adresRegel(l?.adres) || 'geen adres')
  if (b.levering === 'halen') delen.push('ophalen')
  if (b.soort === 'bieding') delen.push('veiling')
  if (b.soort === 'namens') delen.push('door jou ingevoerd')
  const vak = b.levering === 'brengen' ? moment.brengen : b.levering === 'halen' ? moment.halen : undefined
  if (vak) delen.push(kortTijdvak(vak.van, vak.tot))
  if (!b.levering) delen.push('brengen of halen nog niet gekozen')

  let actie: ReactNode
  if (b.afgeleverdOp) actie = <button type="button" className="knop-klein grijs" onClick={() => onKlaar(false)}>Terugzetten</button>
  else if (!betaald) actie = <button type="button" className="knop-klein grijs" onClick={onBetaallink}>Stuur betaallink</button>
  else actie = (
    <button type="button" className="knop-klein" onClick={() => onKlaar(true)}>
      {b.levering === 'halen' ? 'Opgehaald' : 'Gebracht'} <Check size={16} strokeWidth={2.5} aria-hidden />
    </button>
  )

  // De cellen staan in de volgorde van de kolommen. Op de telefoon zet app.css ze als kaart: lid en adres links,
  // bedrag en status rechts, de wijnen en de actie eronder.
  return (
    <div role="row" className={b.afgeleverdOp ? 'aflever-rij klaar' : 'aflever-rij'}>
      <strong role="cell" className="aflever-lid">{l?.naam ?? b.lidId}</strong>
      <span role="cell" className="aflever-waar">{delen.join(' · ')}</span>
      <span role="cell" className="aflever-flessen">
        {b.regels.map((r) => (
          <span key={r.wijnId}><Duim foto={r.foto} breedte={22} hoogte={28} goud={b.soort === 'bieding'} />{r.aantal}×</span>
        ))}
      </span>
      <strong role="cell" className="aflever-bedrag">{euro(b.totaal)}</strong>
      <span role="cell" className={betaald ? 'aflever-status' : 'aflever-status goud'}>{betaald ? 'Betaald' : 'Wacht op betaling'}</span>
      <span role="cell" className="aflever-actie">{actie}</span>
    </div>
  )
}

// ---- Namens een lid ----

/** Bestelling namens een lid: lid kiezen, letters en aantallen zoals "G2 H1", brengen of halen. Het lid krijgt een betaallink. */
export function Namens({ ga }: { ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const { lijst } = staat
  const bron = useBron()
  // Met de API de leden uit GET /api/beheer/leden; in het voorbeeld de verzonnen leden, zonder het ingelogde lid.
  const [leden, setLeden] = useState<LidOverzicht[]>([])
  useEffect(() => {
    let weg = false
    void bron.leden().then((uit) => {
      if (!weg && uit.ok) setLeden(uit.waarde.filter((l) => l.lidId !== LID))
    })
    return () => {
      weg = true
    }
  }, [bron])
  const naamVan = (id: string) => leden.find((l) => l.lidId === id)?.naam ?? lidNaam(staat, id)
  const heeftAdres = (id: string) => leden.find((l) => l.lidId === id)?.heeftAdres ?? !!lid(staat, id)?.adres
  const momenten = levermomenten(staat)
  const [lidId, setLidId] = useState<string | null>(null)
  const [letters, setLetters] = useState('')
  const [levering, setLevering] = useState<LeverSoort | null>(momenten[0]?.soort ?? null)
  const [fout, setFout] = useState<string | null>(null)

  const gelezen = leesLetters(letters)
  const regels = gelezen.regels.map((r) => ({ ...r, wijn: lijst.wijnen.find((w) => w.letter === r.letter) }))
  let probleem = gelezen.fout
  if (!probleem) {
    const onbekend = regels.find((r) => !r.wijn)
    const nietOpTafel = regels.find((r) => r.wijn && !r.wijn.opTafelSinds)
    const teVeel = regels.find((r) => r.wijn && r.aantal > r.wijn.voorraad)
    if (onbekend) probleem = `Wijn ${onbekend.letter} staat niet op de lijst.`
    else if (nietOpTafel?.wijn) probleem = `De ${korteNaam(nietOpTafel.wijn)} staat nog niet op tafel.`
    else if (teVeel?.wijn) probleem = `Van de ${korteNaam(teVeel.wijn)} zijn er nog ${teVeel.wijn.voorraad}.`
  }

  const bestel = () => {
    if (lijst.status !== 'open') return setFout('De avond is gesloten.')
    if (!lidId) return setFout('Kies het lid.')
    if (!levering) return setFout('Kies brengen of halen.')
    if (levering === 'brengen' && !heeftAdres(lidId)) return setFout(`${naamVan(lidId)} heeft geen adres. Kies halen.`)
    if (regels.length === 0) return setFout('Schrijf welke wijnen, zoals G2 H1.')
    if (probleem) return setFout(probleem)
    dispatch({
      type: 'bestel', lidId, door: 'beheer', levering, nu: nuUtc(),
      regels: regels.map((r) => ({ wijnId: r.wijn!.wijnId, aantal: r.aantal })),
    })
    dispatch({ type: 'melding', melding: { kop: `Bestelling voor ${naamVan(lidId)}`, tekst: 'Het lid krijgt een betaallink en heeft 48 uur om te betalen.' } })
    ga({ scherm: 'beheer', tab: 'afleveren' })
  }

  return (
    <>
      <Kop sub="Beheer" rechts={<span />} />
      <BeheerMenu ga={ga} huidig="afleveren" alleenBreed />
      <TerugLink titel="Terug naar afleveren" onTerug={() => ga({ scherm: 'beheer', tab: 'afleveren' })} />
      {/* Breed: links de drie stappen, rechts de bon die meegroeit, met de knop eronder (app.css). */}
      <main className="namens">
        <div className="masthead">
          <h1>
            <span className="groot spook">Namens</span>
            <span className="groot">een lid</span>
          </h1>
        </div>
        <Stap nummer="01" titel="Welk lid?">
          <div className="leden-keuze" role="radiogroup" aria-label="Lid">
            {leden.map((l) => (
              <button key={l.lidId} type="button" role="radio" aria-checked={l.lidId === lidId} onClick={() => setLidId(l.lidId)}>{l.naam}</button>
            ))}
          </div>
        </Stap>
        <Stap nummer="02" titel="Welke wijnen?">
          <label className="veld-zwart">
            <span>Letters en aantallen, zoals in WhatsApp</span>
            <input className="invoer" value={letters} placeholder="G2 H1" autoCapitalize="characters" onChange={(e) => { setLetters(e.target.value); setFout(null) }} />
          </label>
          <p className="tekst klein gedempt">{gesorteerd(lijst.wijnen).filter((w) => w.opTafelSinds).map((w) => `${w.letter} = ${korteNaam(w)}`).join(' · ')}</p>
          {letters.trim() && probleem && <p className="fout">{probleem}</p>}
          {letters.trim() && !probleem && regels.length > 0 && (
            <div className="bon-klein namens-bon" style={{ display: 'block' }}>
              <BonRegels
                regels={regels.map((r) => ({
                  sleutel: r.letter, aantal: r.aantal, naam: korteNaam(r.wijn!), jaargang: r.wijn!.jaargang, prijs: r.wijn!.prijs,
                }))}
              />
            </div>
          )}
        </Stap>
        <Stap nummer="03" titel="Brengen of halen?">
          <Keuze
            label="Brengen of halen"
            vorm={momenten.length === 2 ? 'split' : 'banden'}
            gekozen={levering}
            onKies={(id) => setLevering(id as LeverSoort)}
            opties={momenten.map((m) => ({ id: m.soort, woord: LEVER_WOORD[m.soort], zin: m.wanneer }))}
          />
          {levering === 'brengen' && lidId && <p className="tekst klein gedempt">{adresRegel(lid(staat, lidId)?.adres) || (heeftAdres(lidId) ? `Naar het adres van ${naamVan(lidId)}.` : `${naamVan(lidId)} heeft geen adres.`)}</p>}
          <p className="uitleg-voorbeeld">Het lid krijgt een betaallink en heeft 48 uur om te betalen.</p>
        </Stap>
        <div style={{ height: 24 }} />
      </main>
      <div className="onderkant">
        <div className="hoofdknop-zone">
          {fout && <p className="fout" role="alert" style={{ marginBottom: 10 }}>{fout}</p>}
          <Hoofdknop onClick={bestel}>Bestel{lidId ? ` voor ${naamVan(lidId)}` : ''}</Hoofdknop>
        </div>
      </div>
    </>
  )
}
