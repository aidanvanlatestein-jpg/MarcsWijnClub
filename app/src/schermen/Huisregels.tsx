import { Check } from 'lucide-react'
import { useState } from 'react'
import { BeheerMenu } from '../onderdelen/BeheerMenu'
import { BeheerBlok } from '../onderdelen/Beheervelden'
import { Hoofdknop } from '../onderdelen/Knoppen'
import { Kop, TerugLink } from '../onderdelen/Kop'
import { bedrag, dagDatum } from '../opmaak'
import { leesEuro } from '../regels'
import { controleerHuisregels, WEEKDAGEN, type Huisregels as Regels, type Weekdag } from '../huisregels'
import type { Ga } from '../route'
import { herletter, huisregelsVan, korteNaam, useStaat } from '../staat'
import { VANZELF } from '../schakelaars'
import { aankondiging, controleerZin, MIN_DAGEN_VOORAF, PLEK, VANZELF_TEKST, type Stand } from '../vanzelf'
import type { Kleur } from '../types'
import { KLEUREN } from '../voorstel'

/** Wat Marc typt; pas bij Bewaar wordt het gecontroleerd. */
interface Form {
  aan: boolean
  weekdag: Weekdag
  begintijd: string
  duur: string
  titel: string
  brengen: boolean
  halen: boolean
  waar: string
  aantal: string
  minimum: string
  mix: Record<Kleur, string>
  minFlessen: string
  prijsgrens: string
  dagenVooraf: string
  /** Vanzelf plannen (stap D). */
  stand: Stand
  zin: string
}

function naarForm(r: Regels): Form {
  const mix = Object.fromEntries(KLEUREN.map((k) => [k, r.mix[k] ? String(r.mix[k]) : ''])) as Record<Kleur, string>
  return {
    aan: r.aan, weekdag: r.weekdag, begintijd: r.begintijd, duur: String(r.duurMinuten), titel: r.titel,
    brengen: r.levering.brengen, halen: r.levering.halen, waar: r.levering.waar ?? '',
    aantal: String(r.aantalWijnen), minimum: String(r.minimumWijnen), mix,
    minFlessen: String(r.minFlessen), prijsgrens: bedrag(r.prijsgrens), dagenVooraf: String(r.dagenVooraf),
    stand: r.stand ?? 'vraag', zin: r.aankondiging ?? '',
  }
}

/** Een heel getal uit een veld; leeg is 0 bij de mix, anders geen getal. */
function getal(w: string): number {
  return /^\d{1,4}$/.test(w.trim()) ? Number(w.trim()) : Number.NaN
}

/**
 * De huisregels (onderwerp 30, stap B): hoe Marc een avond wil als de app hem voorstelt. Bereikbaar vanuit Plannen en
 * het zijmenu. Alleen met de schakelaar VOORSTEL.
 */
export function Huisregels({ ga }: { ga: Ga }) {
  const [staat, dispatch] = useStaat()
  const regels = huisregelsVan(staat)
  const [f, setF] = useState(() => naarForm(regels))
  const [fout, setFout] = useState<string | null>(null)
  const [bewaard, setBewaard] = useState(false)
  const zet = <K extends keyof Form>(veld: K, waarde: Form[K]) => {
    setF((x) => ({ ...x, [veld]: waarde }))
    setBewaard(false)
  }

  const bewaar = () => {
    const mix: Partial<Record<Kleur, number>> = {}
    for (const k of KLEUREN) if (f.mix[k].trim()) mix[k] = getal(f.mix[k])
    const aantal = getal(f.aantal)
    const som = Object.values(mix).reduce((a, b) => a + b, 0)
    if (Number.isInteger(aantal) && Number.isInteger(som) && som !== aantal) {
      return setFout(`De kleuren tellen op tot ${som}, maar je wilt ${aantal} wijnen.`)
    }
    if (!f.brengen && !f.halen) return setFout('Kies brengen, halen of allebei.')
    if (VANZELF && f.zin.trim() && controleerZin(f.zin) === null) {
      return setFout(`De zin klopt niet: hoogstens 500 tekens, zonder link, en ${PLEK} hoogstens één keer.`)
    }
    if (VANZELF && f.stand === 'doe-maar' && !f.zin.trim()) return setFout('Schrijf eerst je vaste zin. Zonder zin kan Doe maar niet.')
    if (VANZELF && f.stand === 'doe-maar' && getal(f.dagenVooraf) < MIN_DAGEN_VOORAF) {
      return setFout(`Met Doe maar komt het voorstel minstens ${MIN_DAGEN_VOORAF} dagen vooraf.`)
    }
    // Zonder de schakelaar blijven de velden van stap D zoals ze waren. De reden van terugzetten blijft zolang de stand
    // op Vraag mij eerst blijft.
    const vanzelf = VANZELF
      ? { stand: f.stand, ...(f.zin.trim() && { aankondiging: f.zin }), ...(f.stand === 'vraag' && regels.terugGezet && { terugGezet: regels.terugGezet }) }
      : {
        ...(regels.stand && { stand: regels.stand }), ...(regels.aankondiging && { aankondiging: regels.aankondiging }),
        ...(regels.terugGezet && { terugGezet: regels.terugGezet }),
      }
    const uit = controleerHuisregels({
      ...vanzelf,
      aan: f.aan, weekdag: f.weekdag, begintijd: f.begintijd, duurMinuten: getal(f.duur), titel: f.titel,
      levering: { brengen: f.brengen, halen: f.halen, ...(f.waar.trim() && { waar: f.waar }) },
      aantalWijnen: aantal, minimumWijnen: getal(f.minimum), mix, minFlessen: getal(f.minFlessen),
      prijsgrens: leesEuro(f.prijsgrens) ?? Number.NaN, dagenVooraf: getal(f.dagenVooraf),
    })
    if ('fout' in uit) return setFout('Een veld klopt nog niet. Kijk de getallen en de titel na.')
    dispatch({ type: 'zetHuisregels', huisregels: uit.huisregels })
    setF(naarForm(uit.huisregels))
    setFout(null)
    setBewaard(true)
  }

  return (
    <>
      <Kop sub="Beheer" rechts={<span />} />
      <BeheerMenu ga={ga} huidig="huisregels" />
      <TerugLink titel="Plannen" onTerug={() => ga({ scherm: 'beheer', tab: 'plannen' })} />
      <main>
        <div className="masthead">
          <h1 className="groot" style={{ fontSize: 'min(72px, 18vw)' }}>Huisregels</h1>
          <p className="tekst gedempt">Zo wil je een avond. De app stelt er een voor uit de voorraad; jij kijkt hem na en kondigt aan.</p>
        </div>
        <section className="sectie" aria-label="Huisregels">
          <button type="button" role="checkbox" aria-checked={f.aan} className="vinkje-rij" onClick={() => zet('aan', !f.aan)}>
            <span className="vinkje" aria-hidden>{f.aan && <Check size={20} strokeWidth={3} />}</span>
            Stel avonden voor
          </button>
          <p className="tekst klein gedempt">Uit: de app stelt niets voor. Je plant zelf, zoals altijd.</p>
        </section>
        <BeheerBlok titel="De vaste avond">
          <div className="veld-zwart">
            <span id="weekdag">Dag</span>
            <div className="leden-keuze" role="radiogroup" aria-labelledby="weekdag">
              {WEEKDAGEN.map((d) => (
                <button key={d} type="button" role="radio" aria-checked={f.weekdag === d} onClick={() => zet('weekdag', d)}>{d}</button>
              ))}
            </div>
          </div>
          <div className="velden">
            <Invoer label="Begint om" soort="time" waarde={f.begintijd} onWijzig={(w) => zet('begintijd', w)} />
            <Invoer label="Duur in minuten" waarde={f.duur} invoer="numeric" onWijzig={(w) => zet('duur', w)} />
          </div>
          <Invoer label="Titel" waarde={f.titel} onWijzig={(w) => zet('titel', w)} />
          <div className="veld-zwart">
            <span id="hr-levering">Brengen of halen</span>
            <div className="leden-keuze" role="group" aria-labelledby="hr-levering">
              <button type="button" aria-pressed={f.brengen} onClick={() => zet('brengen', !f.brengen)}>Brengen</button>
              <button type="button" aria-pressed={f.halen} onClick={() => zet('halen', !f.halen)}>Halen</button>
            </div>
          </div>
          {f.halen && <Invoer label="Waar" waarde={f.waar} plaats="bij Marc in Roermond" onWijzig={(w) => zet('waar', w)} />}
          <p className="tekst klein gedempt">Brengen twee dagen na de avond, halen vier dagen erna. Je past het aan in het voorstel.</p>
        </BeheerBlok>
        <BeheerBlok titel="De wijnen">
          <div className="velden">
            <Invoer label="Hoeveel wijnen" waarde={f.aantal} invoer="numeric" onWijzig={(w) => zet('aantal', w)} />
            <Invoer label="Geen voorstel onder" waarde={f.minimum} invoer="numeric" onWijzig={(w) => zet('minimum', w)} />
          </div>
          <div className="velden">
            {KLEUREN.map((k) => (
              <Invoer key={k} label={k} waarde={f.mix[k]} invoer="numeric" plaats="0" onWijzig={(w) => zet('mix', { ...f.mix, [k]: w })} />
            ))}
          </div>
          <div className="velden">
            <Invoer label="Minstens flessen per wijn" waarde={f.minFlessen} invoer="numeric" onWijzig={(w) => zet('minFlessen', w)} />
            <Invoer label="Prijsgrens in euro" waarde={f.prijsgrens} invoer="decimal" onWijzig={(w) => zet('prijsgrens', w)} />
          </div>
          <p className="tekst klein gedempt">Minstens één wijn onder de prijsgrens en één erboven, als de voorraad dat toelaat.</p>
          <Invoer label="Dagen vooraf" waarde={f.dagenVooraf} invoer="numeric" onWijzig={(w) => zet('dagenVooraf', w)} />
          <p className="tekst klein gedempt">Later maakt de app het voorstel vanzelf, zoveel dagen voor de avond. Nu nog met de knop op Plannen.</p>
        </BeheerBlok>
        {VANZELF && <Aankondigen f={f} zet={zet} />}
        {fout && <p className="fout sectie" role="alert">{fout}</p>}
        {bewaard && <p className="tekst klein sectie" role="status">Bewaard.</p>}
        <div style={{ height: 24 }} />
      </main>
      <div className="onderkant">
        <div className="hoofdknop-zone">
          <Hoofdknop onClick={bewaar}>Bewaar</Hoofdknop>
        </div>
      </div>
    </>
  )
}

function Invoer({ label, waarde, onWijzig, plaats, soort = 'text', invoer }: {
  label: string; waarde: string; onWijzig: (w: string) => void; plaats?: string; soort?: 'text' | 'time'; invoer?: 'numeric' | 'decimal'
}) {
  return (
    <label className="veld-zwart">
      <span>{label}</span>
      <input className="invoer" type={soort} inputMode={invoer} value={waarde} placeholder={plaats} onChange={(e) => onWijzig(e.target.value)} />
    </label>
  )
}

/** De namen voor het voorbeeld: het nieuwste voorstel, anders de avond van nu. */
function namenVanNu(staat: ReturnType<typeof useStaat>[0]): string[] {
  const c = [...staat.concepten].reverse().find((x) => x.voorstel && x.wijnen.length > 0)
  return herletter(c?.wijnen ?? staat.lijst.wijnen).map((w) => korteNaam(w))
}

/**
 * Vanzelf plannen (onderwerp 30, stap D): "Vraag mij eerst" of "Doe maar", en Marcs vaste zin. Er staat geen zin
 * ingevuld: het veld is leeg, en zonder zin kan Doe maar niet. Ging de app zelf terug, dan staat de reden erbij.
 */
function Aankondigen({ f, zet }: { f: Form; zet: <K extends keyof Form>(veld: K, waarde: Form[K]) => void }) {
  const [staat] = useStaat()
  const terug = huisregelsVan(staat).terugGezet
  const zin = controleerZin(f.zin)
  return (
    <BeheerBlok titel="Aankondigen">
      <div className="veld-zwart">
        <span id="hr-stand">Een voorstel aankondigen</span>
        <div className="leden-keuze" role="radiogroup" aria-labelledby="hr-stand">
          <button type="button" role="radio" aria-checked={f.stand === 'vraag'} onClick={() => zet('stand', 'vraag')}>Vraag mij eerst</button>
          <button type="button" role="radio" aria-checked={f.stand === 'doe-maar'} onClick={() => zet('stand', 'doe-maar')}>Doe maar</button>
        </div>
      </div>
      <p className="tekst klein gedempt">
        {f.stand === 'doe-maar'
          ? 'Je ziet het voorstel zodra het er is, en een dag later kondigt de app het zelf aan, nooit tussen 21:30 en 9:00; tot dan kun je het tegenhouden op Plannen.'
          : 'Je kijkt elk voorstel na en kondigt zelf aan, zoals nu.'}
      </p>
      {terug && f.stand === 'vraag' && (
        <p className="tekst klein goud" role="status">Op {dagDatum(terug.op).toLowerCase()} ging de app terug naar Vraag mij eerst. {VANZELF_TEKST[terug.reden]}</p>
      )}
      <label className="veld-zwart">
        <span>Je vaste zin</span>
        <textarea className="invoer-groot" value={f.zin} rows={3} onChange={(e) => zet('zin', e.target.value)} />
      </label>
      <p className="tekst klein gedempt">Zet {PLEK} waar de namen van de wijnen moeten komen. De app schrijft er zelf niets bij.</p>
      {zin ? (
        <div className="vanzelf-blok">
          <p className="label">Zo ziet hij eruit met de wijnen van nu</p>
          <p className="tekst klein">{aankondiging(zin, namenVanNu(staat))}</p>
        </div>
      ) : (
        <p className="tekst klein gedempt">Voorbeeld, verzonnen: “Donderdag op tafel: {PLEK}. Tot dan!”</p>
      )}
    </BeheerBlok>
  )
}
