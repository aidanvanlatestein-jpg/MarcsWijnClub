// De vorm van de gegevens in de web-app. Aanbod volgt GET /api/aanbod, zoals
// functions/wijnclub/handlers/aanbod.py die teruggeeft. Bedragen zijn hele centen, tijden UTC-tekst.

/** Hoe een lid zijn flessen krijgt (design-v4): Marc brengt ze, of het lid haalt ze op. */
export type LeverSoort = 'brengen' | 'halen'

/** Wat Marc per lijst aanbiedt, zoals GET /api/aanbod het geeft. Wat hij niet aanbiedt, ontbreekt. */
export interface Levering {
  brengen?: { van: string; tot: string }
  halen?: { van: string; tot: string; waar: string }
}

/** Hoe vol een wijn is (onderwerp 16 op de roadmap). */
export type Volheid = 'licht' | 'midden' | 'vol'

/** De kleuren die Marc op het nakijkscherm kiest. */
export type Kleur = 'rood' | 'wit' | 'rosé' | 'bubbels' | 'zoet'

/** Een webpagina waar de tekst over een wijn op steunt (contract/gedeeld.schema.json#/$defs/bron). */
export interface Bron {
  titel: string
  /** Altijd https. Alleen om te tonen: de app haalt de pagina zelf nooit op. */
  url: string
}

/**
 * Over deze wijn: een tekst uit wat het web over de wijn en de maker zegt, met de bronnen erbij. Niet Marcs eigen
 * tekst: hij leest haar na en keurt haar goed. Alinea's zijn gescheiden door een regeleinde; een alinea mag
 * beginnen met een kop en een dubbele punt, zoals "Smaak: …".
 */
export interface Over {
  tekst: string
  bronnen: Bron[]
}

/**
 * Een wijn in Marcs voorraad: wat de fles is, los van een avond. Marc maakt de kaart één keer en zet hem
 * daarna op een avond, met een prijs en een aantal. Een kaart heeft geen avond.
 *
 * De voorraad telt mee (onderwerp 30, stap A; in het prototype achter de schakelaar VOORRAAD_TELT): een kaart kan
 * zeggen hoeveel flessen Marc nog vrij heeft en wat een fles kost. Klaarzetten neemt ze over en haalt het aantal van
 * de kaart af; na het sluiten komt de rest terug. Zonder `flessen` telt de kaart niet en typt Marc het aantal bij het
 * klaarzetten, zoals eerst. De regels staan in voorraad.ts.
 */
export interface Wijnkaart {
  kaartId: string
  naam: string
  korteNaam?: string
  producent?: string
  jaargang?: number
  kleur?: string
  druif?: string
  streek?: string
  land?: string
  volheid?: Volheid
  tekst: string
  over?: Over
  spijs?: string
  drinken?: string
  foto?: string
  aangemaakt: string
  /** Hoeveel flessen Marc nog vrij heeft: 0 tot en met 999. Leeg: de kaart telt niet. */
  flessen?: number
  /** Prijs per fles in hele centen, 1 tot en met 100.000. Klaarzetten neemt hem over. */
  prijs?: number
  /** UTC-tekst: wanneer Marc het aantal voor het laatst zelf zette. */
  geteldOp?: string
  /**
   * "Deze wil ik erop" (onderwerp 30, stap B; achter de schakelaar VOORSTEL): het voorstel kiest deze kaart eerst. Gaat
   * vanzelf uit als de kaart op een avond is aangekondigd.
   */
  voorkeur?: boolean
}

export interface Wijn {
  wijnId: string
  /** De kaart in de voorraad waar deze wijn van komt. Klaarzetten kopieert de kaart; een latere wijziging van de kaart verandert de wijn niet. */
  kaartId?: string
  /**
   * Marcs letter uit WhatsApp. Leden zien hem niet meer (design-v4); Marc gebruikt hem nog bij
   * een bestelling namens een lid, zoals "G2 H1".
   */
  letter: string
  naam: string
  /** Korter, voor lijsten en de bon: "Janasse Côtes du Rhône" in plaats van de volle naam. */
  korteNaam?: string
  producent?: string
  jaargang?: number
  /** "rood", "wit", "rosé", "bubbels" of "zoet". */
  kleur?: string
  druif?: string
  streek?: string
  land?: string
  /** Licht tot vol. Optioneel: zonder waarde toont de app alleen kleur en land. */
  volheid?: Volheid
  tekst: string
  /** Over deze wijn: opgezocht op het web en door Marc goedgekeurd. */
  over?: Over
  spijs?: string
  drinken?: string
  foto?: string
  prijs: number
  voorraad: number
  volgorde: number
  /** Het aantal flessen waarmee de wijn op de lijst kwam. De flessenrij tekent daarmee wat al weg is.
   *  Dit veld zit nog niet in de API; zie de open punten in docs/bouwspecificatie.md. */
  partij?: number
  /** Wanneer Marc de wijn op tafel zette. Leeg: hij staat klaar maar is nog niet zichtbaar in de feed. */
  opTafelSinds?: string
  /** Wanneer de laatste fles weg was. */
  opSinds?: string
  /**
   * Alleen voor Marc, bij een avond die vanzelf loopt: wanneer de wijn vanzelf op tafel komt. Leden zien het nooit.
   * In een concept is het leeg zolang Marc de tijd uit verdeel (regels.ts) niet aanpaste.
   */
  opTafelGepland?: string
  /** Alleen voor Marc: wat hij erbij zegt als de wijn op tafel komt. Komt dan als bericht in de feed. */
  zin?: string
}

export interface Lijst {
  lijstId: string
  titel: string
  inleiding?: string
  openVan: string
  openTot: string
  /** Brengen, halen of allebei. */
  levering: Levering
  wijnen: Wijn[]
}

export interface Bieding {
  wijnId: string
  naam: string
  producent?: string
  jaargang?: number
  druif?: string
  streek?: string
  /** Waarom deze fles. */
  tekst?: string
  spijs?: string
  drinken?: string
  herkomst?: string
  /** Hoe de fles bewaard is. */
  bewaring?: string
  spraakbericht?: string
  foto?: string
  startbod: number
  minimaleVerhoging: number
  minimaalVolgendBod: number
  hoogsteBod?: number
  eindtijd: string
  aantalBiedingen?: number
  biedingStatus: 'open' | 'gesloten'
  mijnBodIsHoogste: boolean
}

export interface Aanbod {
  lijsten: Lijst[]
  biedingen: Bieding[]
}

export interface Lid {
  lidId: string
  naam: string
  email?: string
  /** Het afleveradres, alleen voor brengen. Alleen het lid zelf en de groep beheer zien het. */
  adres?: { straat: string; postcode: string; plaats: string }
}

export interface Regel {
  wijnId: string
  /** Leeg bij een fles uit een bieding. */
  letter: string
  naam: string
  jaargang?: number
  foto?: string
  aantal: number
  prijs: number
}

export type BestelStatus = 'open' | 'betaald' | 'verlopen' | 'terugbetaald'

export interface Bestelling {
  bestellingId: string
  /** Het nummer op de bon, zoals 0147. */
  bon: string
  lidId: string
  soort: 'lijst' | 'namens' | 'bieding'
  lijstId?: string
  regels: Regel[]
  totaal: number
  /** Open tot betaald of verlopen. Een bestelling van de lijst wacht 15 minuten op de betaling. */
  status: BestelStatus
  betaalVoor: string
  /** Brengen of halen. Bij een gewonnen bieding kiest het lid pas na het betalen. */
  levering: LeverSoort | null
  ingevoerdDoor: 'lid' | 'beheer'
  aangemaakt: string
  betaaldOp?: string
  afgeleverdOp?: string
}

/** Fase van een avond bij Marc. Zie docs/bouwspecificatie.md, hoofdstuk 3. */
export type Fase = 'aangekondigd' | 'live' | 'gesloten'

/** Wat er in de feed van het aanbod staat. Een gebeurtenis bevat nooit een lidId. */
export type FeedItem =
  | { id: string; op: string; soort: 'bericht'; tekst: string }
  | { id: string; op: string; soort: 'wijn'; wijnId: string }
  | { id: string; op: string; soort: 'gebeurtenis'; tekst: string }

/** Een regel in de biedlog. Een bieder heeft per veiling een vast nummer dat niet herleidbaar is tot het lid. */
export type LogItem =
  | { op: string; soort: 'open'; bedrag: number }
  | { op: string; soort: 'bod'; bedrag: number; bieder: number | 'jij' }
  | { op: string; soort: 'bericht'; tekst: string }
