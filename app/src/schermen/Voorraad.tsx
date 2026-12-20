import { Camera, Check, Search } from 'lucide-react'
import { useState } from 'react'
import { BeheerMenu } from '../onderdelen/BeheerMenu'
import { Segmenten, Veld } from '../onderdelen/Beheervelden'
import { Blad } from '../onderdelen/Blad'
import { Duim } from '../onderdelen/Foto'
import { kaartRegel, KlaarzetPaneel, zoekKaarten } from '../onderdelen/Klaarzetten'
import { Hoofdknop } from '../onderdelen/Knoppen'
import { Kop } from '../onderdelen/Kop'
import { bedrag, dagDatum, euro, naamMetJaar, nuUtc } from '../opmaak'
import type { Ga } from '../route'
import { VOORRAAD_TELT, VOORSTEL } from '../schakelaars'
import { korteNaam, useStaat, waarStaatKaart, zoekKaart } from '../staat'
import type { Kleur, Wijnkaart } from '../types'
import { leesTelInvoer, telRegel, vrij } from '../voorraad'

type Filter = 'alles' | 'los'

const KLEUREN: Kleur[] = ['rood', 'wit', 'rosé', 'bubbels', 'zoet']

/**
 * De voorraad: elke wijn die Marc ooit invoerde, als kaart. Een kaart staat los van een avond; Marc zet hem op
 * een avond met een prijs en een aantal. Met de schakelaar VOORRAAD_TELT (onderwerp 30, stap A) draagt een kaart
 * zelf een aantal en een prijs, en telt de voorraad mee; zonder telt hij niet.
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
                {VOORRAAD_TELT && <span className="kaart-telling">{telRegel(k, euro)}</span>}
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

/** De velden van Wijzig de kaart, zoals de kaart nu is: ook het aantal na Tel opnieuw. */
function formVan(kaart: Wijnkaart) {
  return {
    producent: kaart.producent ?? '', naam: kaart.naam, jaar: kaart.jaargang ? String(kaart.jaargang) : '',
    kleur: (kaart.kleur ?? '') as Kleur | '', land: kaart.land ?? '', tekst: kaart.tekst,
    flessen: kaart.flessen !== undefined ? String(kaart.flessen) : '', prijs: kaart.prijs ? bedrag(kaart.prijs) : '',
  }
}

/** Eén kaart: wat erop staat, op welke avonden hij staat, en wijzigen of op een avond zetten. Ook voor De avond. */
export function KaartPaneel({ kaart, ga, onSluit, begin = 'kijk' }: { kaart: Wijnkaart; ga: Ga; onSluit: () => void; begin?: 'kijk' | 'tel' }) {
  const [staat, dispatch] = useStaat()
  const [stand, setStand] = useState<'kijk' | 'wijzig' | 'zet' | 'tel'>(begin)
  const [form, setForm] = useState(() => formVan(kaart))
  const [geteld, setGeteld] = useState(kaart.flessen !== undefined ? String(kaart.flessen) : '')
  const [fout, setFout] = useState<string | null>(null)
  const waar = waarStaatKaart(staat, kaart.kaartId)

  if (stand === 'zet') return <KlaarzetPaneel kaart={kaart} onSluit={onSluit} onKlaar={(lijstId) => ga(lijstId === staat.lijst.lijstId ? { scherm: 'beheer' } : { scherm: 'beheer', tab: 'plannen', lijstId })} />

  const zet = (veld: keyof typeof form) => (w: string) => setForm((f) => ({ ...f, [veld]: w }))
  const bewaar = () => {
    const jaargang = form.jaar ? Number(form.jaar) : undefined
    if (!form.naam.trim()) return setFout('Vul de naam van de wijn in.')
    if (jaargang !== undefined && !(Number.isInteger(jaargang) && jaargang > 1900 && jaargang < 2100)) return setFout('Het jaar klopt niet.')
    const telling = VOORRAAD_TELT ? leesTelInvoer(form.flessen, form.prijs) : {}
    if ('fout' in telling) return setFout(telling.fout)
    dispatch({
      type: 'wijzigKaart', kaartId: kaart.kaartId, op: nuUtc(),
      wijzig: {
        producent: form.producent.trim() || undefined, naam: form.naam.trim(), jaargang, kleur: form.kleur || undefined, land: form.land.trim() || undefined, tekst: form.tekst.trim(),
        // Leeg haalt het aantal of de prijs weg: dan telt de kaart niet meer.
        ...(VOORRAAD_TELT && { flessen: telling.flessen, prijs: telling.prijs }),
      },
    })
    setFout(null)
    setStand('kijk')
  }
  /** Tel opnieuw: Marc zet het aantal recht, bijvoorbeeld na een fles die hij buiten de app verkocht. */
  const telOpnieuw = () => {
    const telling = leesTelInvoer(geteld, '')
    if ('fout' in telling) return setFout(telling.fout)
    if (telling.flessen === undefined) return setFout('Vul in hoeveel flessen je nu hebt.')
    dispatch({ type: 'wijzigKaart', kaartId: kaart.kaartId, op: nuUtc(), wijzig: { flessen: telling.flessen } })
    setFout(null)
    setStand('kijk')
  }

  if (stand === 'tel') {
    return (
      <Blad titel="Tel opnieuw" onSluit={onSluit}>
        <div className="beheer-wijn">
          <Duim foto={kaart.foto} breedte={44} hoogte={58} />
          <div>
            <strong>{naamMetJaar({ naam: korteNaam(kaart), jaargang: kaart.jaargang }, { kort: true })}</strong>
            <span>{vrij(kaart) === null ? 'Nog niet geteld' : `Volgens de app ${telRegel({ flessen: kaart.flessen }, euro)}`}</span>
          </div>
        </div>
        <div className="herkend">
          <Veld label="Hoeveel heb je er nu?" waarde={geteld} onWijzig={setGeteld} invoer="numeric" na="flessen" />
        </div>
        <p className="tekst klein gedempt">Tel wat je vrij hebt. Flessen die al op een avond klaarstaan, tel je niet mee.</p>
        {fout && <p className="fout" role="alert">{fout}</p>}
        <Hoofdknop onClick={telOpnieuw}>Bewaar</Hoofdknop>
      </Blad>
    )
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
          {VOORRAAD_TELT && (
            <>
              <Veld label="Hoeveel heb je er?" waarde={form.flessen} onWijzig={zet('flessen')} invoer="numeric" na="flessen" />
              <Veld label="Prijs per fles" waarde={form.prijs} onWijzig={zet('prijs')} invoer="decimal" voor="€" />
            </>
          )}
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
      {VOORRAAD_TELT && (
        <div className="veld-zwart">
          <span>In de voorraad</span>
          <p className="tekst kaart-voorraad">{telRegel(kaart, euro)}</p>
          {kaart.geteldOp && vrij(kaart) !== null && <p className="tekst klein gedempt">Zelf geteld op {dagDatum(kaart.geteldOp).toLowerCase()}.</p>}
          <button type="button" className="tekstlink zonder-lijn" style={{ alignSelf: 'flex-start' }} onClick={() => { setGeteld(kaart.flessen !== undefined ? String(kaart.flessen) : ''); setFout(null); setStand('tel') }}>Tel opnieuw</button>
        </div>
      )}
      {VOORSTEL && (
        // Het voorstel (onderwerp 30, stap B) kiest deze kaart eerst. Gaat vanzelf uit als de kaart is aangekondigd.
        <button type="button" role="checkbox" aria-checked={Boolean(kaart.voorkeur)} className="vinkje-rij" onClick={() => dispatch({ type: 'zetVoorkeur', kaartId: kaart.kaartId, aan: !kaart.voorkeur })}>
          <span className="vinkje" aria-hidden>{kaart.voorkeur && <Check size={20} strokeWidth={3} />}</span>
          Deze wil ik erop
        </button>
      )}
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
      <button type="button" className="knop-grijs" onClick={() => { setForm(formVan(kaart)); setFout(null); setStand('wijzig') }}><span>Wijzig de kaart</span></button>
    </Blad>
  )
}
