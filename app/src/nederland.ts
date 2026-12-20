// De tijd van Nederland (huisregels.ts en vanzelf.ts). Marc denkt in Nederlandse tijd en de avond staat in UTC. De
// browser rekent om met Europe/Amsterdam, zodat de wissel naar zomer- en wintertijd klopt, waar de browser of de test
// ook draait.

const ZONE = 'Europe/Amsterdam'
export const DAG = 24 * 3_600_000

/** Datum, weekdag en tijd van een UTC-moment in Nederland. */
export function inNederland(utc: Date): { jaar: number; maand: number; dag: number; uur: number; minuut: number } {
  const delen = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(utc)
  const deel = (t: string) => Number(delen.find((d) => d.type === t)!.value)
  return { jaar: deel('year'), maand: deel('month'), dag: deel('day'), uur: deel('hour'), minuut: deel('minute') }
}

/** Het UTC-moment van een datum en tijd in Nederland. */
export function utcVanNederland(jaar: number, maand: number, dag: number, uur: number, minuut: number): string {
  const alsUtc = Date.UTC(jaar, maand - 1, dag, uur, minuut)
  // Het verschil met UTC op dat moment; twee keer, zodat een moment vlak na de wissel ook klopt.
  let moment = alsUtc
  for (let i = 0; i < 2; i++) {
    const nl = inNederland(new Date(moment))
    moment = alsUtc - (Date.UTC(nl.jaar, nl.maand - 1, nl.dag, nl.uur, nl.minuut) - moment)
  }
  return new Date(moment).toISOString().replace(/\.\d{3}Z$/, 'Z')
}
