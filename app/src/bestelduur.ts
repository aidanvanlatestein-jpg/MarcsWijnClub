// De bestelduur (succescriterium in het pilotplan): seconden van het openen van het aanbod tot de tik op Betaal. Gaat
// mee in POST /api/bestellingen; de handler logt hem zonder het lid. Alleen in het geheugen van deze pagina.
let begin: number | undefined

/** Het aanbod ging open. Loopt de meting al, dan blijft het eerste moment staan. */
export function startBestelduur(nu = Date.now()): void {
  if (begin === undefined) begin = nu
}

/** De bestelduur in hele seconden, 0 tot 86400 zoals het contract zegt; zonder meting niets. */
export function bestelduur(nu = Date.now()): number | undefined {
  if (begin === undefined) return undefined
  return Math.min(86400, Math.max(0, Math.round((nu - begin) / 1000)))
}

/** Na een bestelling begint de volgende meting bij het volgende openen van het aanbod. */
export function stopBestelduur(): void {
  begin = undefined
}
