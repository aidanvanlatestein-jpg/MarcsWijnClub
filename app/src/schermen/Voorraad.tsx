import { Camera, Search } from 'lucide-react'
import { useState } from 'react'
import { BeheerMenu } from '../onderdelen/BeheerMenu'
import { Segmenten, Veld } from '../onderdelen/Beheervelden'
import { Blad } from '../onderdelen/Blad'
import { Duim } from '../onderdelen/Foto'
import { kaartRegel, KlaarzetPaneel, zoekKaarten } from '../onderdelen/Klaarzetten'
import { Hoofdknop } from '../onderdelen/Knoppen'
import { Kop } from '../onderdelen/Kop'
import { dagDatum, naamMetJaar } from '../opmaak'
import type { Ga } from '../route'
import { korteNaam, useStaat, waarStaatKaart, zoekKaart } from '../staat'
import type { Kleur, Wijnkaart } from '../types'

type Filter = 'alles' | 'los'

const KLEUREN: Kleur[] = ['rood', 'wit', 'rosé', 'bubbels', 'zoet']

/**
 * De voorraad: elke wijn die Marc ooit invoerde, als kaart. Een kaart staat los van een avond; Marc zet hem op
 * een avond met een prijs en een aantal. Geen flessentelling: dat is onderwerp 12 en 21 op de roadmap.
 */
export function Voorraad({ ga }: { ga: Ga }) {
  const [staat] = useStaat()
  const [zoek, setZoek] = useState('')
  const [filter, setFilter] = useState<Filter>('alles')
  const [open, setOpen] = useState<string | null>(null)
  const alle = zoekKaarten(staat.voorraad, zoek)
  const los = alle.filter((k) => waarStaatKaart(staat, k.kaartId).length === 0)
  const kaarten = filter === 'los' ? los : alle
  const gekozen = open ? zoekKaart(staat, open) : undefined

  return (
    <>
      <Kop sub="Beheer" rechts={<span />} />
      <BeheerMenu ga={ga} huidig="voorraad" />
      <main className="voorraad">
        <div className="masthead">
          <h1 className="groot" style={{ fontSize: 'min(88px, 22vw)' }}>Voorraad</h1>
          <p className="tekst gedempt">{staat.voorraad.length} wijnen. Zet ze op een avond wanneer het jou uitkomt.</p>
        </div>
        <div className="sectie" style={{ paddingTop: 8, gap: 0 }}>
          <label className="zoek-veld">
            <Search size={18} aria-hidden />
            <span className="sr">Zoek in de voorraad</span>
            <input type="search" value={zoek} placeholder="Zoek op naam, druif of streek" onChange={(e) => setZoek(e.target.value)} />
          </label>
        </div>
        <div className="segmenten" role="tablist" aria-label="Welke wijnen">
          <button type="button" role="tab" aria-selected={filter === 'alles'} onClick={() => setFilter('alles')}>Alles<span>{alle.length}</span></button>
          <button type="button" role="tab" aria-selected={filter === 'los'} onClick={() => setFilter('los')}>Niet gepland<span>{los.length}</span></button>
        </div>
        <section className="sectie kaart-lijst" style={{ paddingTop: 8 }} aria-label="Kaarten">
          {kaarten.length === 0 && <p className="tekst gedempt">{zoek ? 'Niets gevonden.' : 'Alles staat op een avond.'}</p>}
          {kaarten.map((k) => (
            <button key={k.kaartId} type="button" className="beheer-wijn kaart-knop" onClick={() => setOpen(k.kaartId)}>
              <Duim foto={k.foto} breedte={44} hoogte={58} />
              <div>
                <strong>{naamMetJaar({ naam: korteNaam(k), jaargang: k.jaargang }, { kort: true })}</strong>
                <span>{kaartRegel(staat, k)}</span>
              </div>
            </button>
          ))}
        </section>
        <div style={{ height: 16 }} />
      </main>
      <div className="onderkant">
        <div className="hoofdknop-zone">
          <Hoofdknop icoon={<Camera size={26} aria-hidden />} onClick={() => ga({ scherm: 'beheer', tab: 'nieuw' })}>Nieuwe fles</Hoofdknop>
        </div>
      </div>
      {/* Op de telefoon een paneel van onderaf; breed staat de gekozen kaart rechts naast de kaarten (app.css). */}
      {gekozen && (
        <div className="zij-paneel">
          <KaartPaneel key={gekozen.kaartId} kaart={gekozen} ga={ga} onSluit={() => setOpen(null)} />
        </div>
      )}
    </>
  )
}

/** Eén kaart: wat erop staat, op welke avonden hij staat, en wijzigen of op een avond zetten. */
function KaartPaneel({ kaart, ga, onSluit }: { kaart: Wijnkaart; ga: Ga; onSluit: () => void }) {
  const [staat, dispatch] = useStaat()
  const [stand, setStand] = useState<'kijk' | 'wijzig' | 'zet'>('kijk')
  const [form, setForm] = useState({
    producent: kaart.producent ?? '', naam: kaart.naam, jaar: kaart.jaargang ? String(kaart.jaargang) : '',
    kleur: (kaart.kleur ?? '') as Kleur | '', land: kaart.land ?? '', tekst: kaart.tekst,
  })
  const [fout, setFout] = useState<string | null>(null)
  const waar = waarStaatKaart(staat, kaart.kaartId)

  if (stand === 'zet') return <KlaarzetPaneel kaart={kaart} onSluit={onSluit} onKlaar={(lijstId) => ga(lijstId === staat.lijst.lijstId ? { scherm: 'beheer' } : { scherm: 'beheer', tab: 'plannen', lijstId })} />

  const zet = (veld: keyof typeof form) => (w: string) => setForm((f) => ({ ...f, [veld]: w }))
  const bewaar = () => {
    const jaargang = form.jaar ? Number(form.jaar) : undefined
    if (!form.naam.trim()) return setFout('Vul de naam van de wijn in.')
    if (jaargang !== undefined && !(Number.isInteger(jaargang) && jaargang > 1900 && jaargang < 2100)) return setFout('Het jaar klopt niet.')
    dispatch({
      type: 'wijzigKaart', kaartId: kaart.kaartId,
      wijzig: { producent: form.producent.trim() || undefined, naam: form.naam.trim(), jaargang, kleur: form.kleur || undefined, land: form.land.trim() || undefined, tekst: form.tekst.trim() },
    })
    setFout(null)
    setStand('kijk')
  }

  if (stand === 'wijzig') {
    return (
      <Blad titel="Wijzig de kaart" onSluit={onSluit}>
        <div className="herkend">
          <Veld label="Producent" waarde={form.producent} onWijzig={zet('producent')} />
          <Veld label="Naam" waarde={form.naam} onWijzig={zet('naam')} />
          <Veld label="Jaar" waarde={form.jaar} onWijzig={zet('jaar')} invoer="numeric" />
          <Segmenten label="Kleur" opties={KLEUREN} gekozen={form.kleur} onKies={zet('kleur')} />
          <Veld label="Land" waarde={form.land} onWijzig={zet('land')} />
        </div>
        <label className="sr" htmlFor="kaart-tekst">Jouw tekst</label>
        <textarea id="kaart-tekst" className="invoer-groot wit" value={form.tekst} onChange={(e) => zet('tekst')(e.target.value)} />
        <p className="tekst klein gedempt">Wijnen die al op een avond staan, houden de tekst van toen.</p>
        {fout && <p className="fout" role="alert">{fout}</p>}
        <Hoofdknop onClick={bewaar}>Bewaar</Hoofdknop>
      </Blad>
    )
  }

  return (
    <Blad titel="Uit de voorraad" onSluit={onSluit}>
      <div className="beheer-wijn">
        <Duim foto={kaart.foto} breedte={60} hoogte={80} />
        <div>
          <strong>{naamMetJaar({ naam: korteNaam(kaart), jaargang: kaart.jaargang })}</strong>
          <span>{[kaart.kleur, kaart.druif, kaart.streek, kaart.land].filter(Boolean).join(' · ')}</span>
        </div>
      </div>
      {kaart.tekst && <p className="tekst klein">{kaart.tekst}</p>}
      <div className="veld-zwart">
        <span>Op een avond</span>
        {waar.length === 0 && <p className="tekst klein gedempt">Nog niet gepland.</p>}
        {waar.map((w) => (
          <button
            key={w.lijstId}
            type="button"
            className="tekstlink zonder-lijn"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => ga(w.lopend ? { scherm: 'beheer' } : { scherm: 'beheer', tab: 'plannen', lijstId: w.lijstId })}
          >
            {w.openVan ? dagDatum(w.openVan) : 'Nog geen datum'} · {w.titel.trim() || 'Zonder titel'}{w.lopend ? ' · nu' : ''} →
          </button>
        ))}
      </div>
      <Hoofdknop onClick={() => setStand('zet')}>Zet op een avond</Hoofdknop>
      <button type="button" className="knop-grijs" onClick={() => setStand('wijzig')}><span>Wijzig de kaart</span></button>
    </Blad>
  )
}
