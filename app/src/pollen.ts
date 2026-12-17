// Pollen (hoofdstuk 3 van docs/bouwspecificatie.md): GET /api/aanbod elke 3 seconden zolang het scherm zichtbaar is,
// met ?sinds= het tijdstip van de laatste rij uit de feed. sinds is inclusief, dus de poller laat rijen vallen waarvan
// hij de tijdstipId al kent. Bij terugkomst in de app vraagt hij meteen. Eén plek: maakPoller, met usePollen als haakje
// voor React.
import { useCallback, useEffect, useRef } from 'react'
import type { Aanbod } from './bron'

export const POLL_MS = 3000

/** laden: nog geen antwoord. klaar: er is een aanbod. fout: het eerste antwoord kwam niet. weg: het kwam eerder wel. */
export type LaadStatus = 'laden' | 'klaar' | 'fout' | 'weg'

export interface PollerOpties {
  /** GET /api/aanbod, met of zonder ?sinds=. Weigert bij een fout. */
  haal: (sinds?: string) => Promise<Aanbod>
  /** Het antwoord, met alleen de nieuwe rijen in de feed. volledig: zonder ?sinds= gevraagd. */
  verwerk: (aanbod: Aanbod, volledig: boolean) => void
  status?: (status: LaadStatus) => void
  /** Standaard document.visibilityState. */
  zichtbaar?: () => boolean
  /** Luistert naar terugkomst in de app; geeft een functie om te stoppen. Standaard visibilitychange. */
  bijZichtbaar?: (doe: () => void) => () => void
  ms?: number
}

export interface Poller {
  start(): void
  stop(): void
  /** Nu vragen, als het scherm zichtbaar is en er geen vraag loopt. */
  nu(): Promise<void>
}

function documentZichtbaar(): boolean {
  return typeof document === 'undefined' || document.visibilityState === 'visible'
}

function luisterNaarDocument(doe: () => void): () => void {
  if (typeof document === 'undefined') return () => undefined
  const bij = () => {
    if (document.visibilityState === 'visible') doe()
  }
  document.addEventListener('visibilitychange', bij)
  return () => document.removeEventListener('visibilitychange', bij)
}

export function maakPoller({ haal, verwerk, status = () => undefined, zichtbaar = documentZichtbaar, bijZichtbaar = luisterNaarDocument, ms = POLL_MS }: PollerOpties): Poller {
  let lijstId: string | undefined
  let sinds: string | undefined
  let bekend = new Set<string>()
  let bezig = false
  let geladen = false
  let actief = false
  let klok: ReturnType<typeof setInterval> | undefined
  let stopLuisteren = () => {}

  async function vraag(): Promise<void> {
    let volledig = sinds === undefined
    let a = await haal(sinds)
    // Een andere avond: wat de app van de vorige kende, telt niet. Vraag de hele feed van de nieuwe.
    if (!volledig && (a.avond?.lijstId ?? undefined) !== lijstId) {
      sinds = undefined
      volledig = true
      a = await haal(undefined)
    }
    if (volledig) {
      lijstId = a.avond?.lijstId
      bekend = new Set()
    }
    const rijen = (a.feed ?? []).filter((r) => !bekend.has(r.tijdstipId))
    // Zonder rijen blijft sinds leeg: dan vraagt de volgende keer weer alles, tot er een rij is om vanaf te vragen.
    for (const r of a.feed ?? []) {
      bekend.add(r.tijdstipId)
      if (sinds === undefined || r.tijdstip > sinds) sinds = r.tijdstip
    }
    if (!actief) return
    const { feed: _, ...zonderFeed } = a
    verwerk(rijen.length > 0 ? { ...zonderFeed, feed: rijen } : zonderFeed, volledig)
  }

  async function nu(): Promise<void> {
    if (bezig || !actief || !zichtbaar()) return
    bezig = true
    try {
      await vraag()
      geladen = true
      if (actief) status('klaar')
    } catch {
      if (actief) status(geladen ? 'weg' : 'fout')
    } finally {
      bezig = false
    }
  }

  return {
    start() {
      if (actief) return
      actief = true
      status(geladen ? 'klaar' : 'laden')
      void nu()
      klok = setInterval(() => void nu(), ms)
      stopLuisteren = bijZichtbaar(() => void nu())
    },
    stop() {
      actief = false
      if (klok !== undefined) clearInterval(klok)
      klok = undefined
      stopLuisteren()
    },
    nu,
  }
}

/**
 * Het haakje voor React: pollt zolang actief waar is. Geeft een functie om meteen te vragen, voor "Probeer opnieuw".
 * haal, verwerk en status mogen per tekenbeurt veranderen; de poller gebruikt steeds de laatste.
 */
export function usePollen(actief: boolean, opties: Pick<PollerOpties, 'haal' | 'verwerk' | 'status'>): () => void {
  const laatste = useRef(opties)
  const poller = useRef<Poller | null>(null)
  useEffect(() => {
    laatste.current = opties
  })
  useEffect(() => {
    if (!actief) return
    const p = maakPoller({
      haal: (sinds) => laatste.current.haal(sinds),
      verwerk: (a, volledig) => laatste.current.verwerk(a, volledig),
      status: (s) => laatste.current.status?.(s),
    })
    poller.current = p
    p.start()
    return () => {
      p.stop()
      poller.current = null
    }
  }, [actief])
  return useCallback(() => void poller.current?.nu(), [])
}
