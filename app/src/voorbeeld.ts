// Voorbeeldinhoud voor het klikbare prototype. De app toont een balk "voorbeeldinhoud"
// zolang deze gegevens gebruikt worden; er wordt niets besteld, betaald of verstuurd.
//
// Uit de praktijk: de teksten, prijzen en aantallen van de Janasse en de Cándido, en
// "En de laatste van vandaag". Verzonnen: de Verdejo en de Chianti, de Barolo en alles wat erbij staat,
// de brengen- en haalmomenten, de inleiding, Marcs berichten in de feed en de biedlog, de snelle zinnen,
// het aantal leden, de leden, hun adressen en hun bestellingen, licht tot vol bij de wijnen, en de tekst en de
// bronnen van Over deze wijn. Dit zijn geen woorden van Marc.
import { KENMERKEN } from './schakelaars'
import type { Bieding, Kleur, Levering, LeverSoort, Lid, Lijst, Over, Volheid } from './types'

/**
 * Verzonnen leden en adressen. Echte namen en adressen van leden komen nooit in de code. In het prototype staan ze in de
 * ServerStaat (beginServer in voorbeeldserver.ts), zodat Marc ze kan uitnodigen, bijwerken en verwijderen.
 */
export const voorbeeldLid: Lid = {
  lidId: 'lid-1', naam: 'Lid 1', email: 'lid-1@voorbeeld.nl', adres: { straat: 'Voorbeeldstraat 1', postcode: '1234 AA', plaats: 'Roermond' },
}

export const voorbeeldLeden: Lid[] = [
  voorbeeldLid,
  { lidId: 'lid-2', naam: 'Lid 2', email: 'lid-2@voorbeeld.nl', adres: { straat: 'Voorbeeldstraat 2', postcode: '1234 AA', plaats: 'Roermond' } },
  { lidId: 'lid-3', naam: 'Lid 3', email: 'lid-3@voorbeeld.nl', adres: { straat: 'Voorbeeldweg 3', postcode: '1234 AB', plaats: 'Herten' } },
  { lidId: 'lid-4', naam: 'Lid 4', email: 'lid-4@voorbeeld.nl' },
  { lidId: 'lid-5', naam: 'Lid 5', email: 'lid-5@voorbeeld.nl', adres: { straat: 'Voorbeeldplein 5', postcode: '1234 AC', plaats: 'Swalmen' } },
]

/** De tijden schuiven in het prototype mee met de avond (zie beginStaat in staat.tsx). */
const levering: Levering = {
  brengen: { van: '2026-11-26T17:00:00Z', tot: '2026-11-26T19:00:00Z' },
  halen: { van: '2026-11-28T09:00:00Z', tot: '2026-11-28T11:00:00Z', waar: 'bij Marc in Roermond' },
}

/**
 * Licht tot vol bij een voorbeeldwijn, alleen als de schakelaar aan staat. De Janasse heeft bewust geen
 * volheid: die toont alleen kleur en land.
 */
function kenmerk(volheid: Volheid): { volheid?: Volheid } {
  return KENMERKEN ? { volheid } : {}
}

export const voorbeeldLijst: Lijst = {
  lijstId: 'lijst-47',
  titel: 'Lijst van de week',
  inleiding: 'Ik heb deze week een paar mooie flessen kunnen kopen, alleen voor jullie. Vanaf 19:30 kun je bestellen.',
  openVan: '2026-11-16T08:00:00Z',
  openTot: '2026-11-22T19:00:00Z',
  levering,
  wijnen: [
    {
      wijnId: 'wijn-f', letter: 'F', naam: 'Verdejo Rueda', jaargang: 2024, volgorde: 1,
      kleur: 'wit', druif: 'Verdejo', streek: 'Rueda', land: 'Spanje', ...kenmerk('licht'),
      tekst: 'Fris en sappig, citrus en een beetje venkel. Mijn zomerwit.',
      foto: '/voorbeeld/verdejo.jpg', prijs: 975, voorraad: 6, partij: 6,
    },
    {
      wijnId: 'wijn-g', letter: 'G', naam: 'Chianti Classico', jaargang: 2021, volgorde: 2,
      kleur: 'rood', druif: 'Sangiovese', streek: 'Toscane', land: 'Italië', ...kenmerk('midden'),
      tekst: 'Kersen, viooltjes en een droge, stevige finale. Perfect bij pasta.',
      foto: '/voorbeeld/chianti.jpg', prijs: 1600, voorraad: 6, partij: 6,
    },
    {
      wijnId: 'wijn-h', letter: 'H', naam: 'Domaine de la Janasse Côtes du Rhône', korteNaam: 'Janasse Côtes du Rhône', jaargang: 2023, volgorde: 3,
      kleur: 'rood', streek: 'Rhône', land: 'Frankrijk',
      tekst: 'Sappige, karaktervolle rode Rhône-wijn met rijpe aardbeien, zwarte bessen en bramen.',
      foto: '/voorbeeld/janasse.jpg', prijs: 1350, voorraad: 6, partij: 6,
    },
    {
      wijnId: 'wijn-i', letter: 'I', naam: 'Cándido Immensum', jaargang: 2022, volgorde: 4,
      kleur: 'rood', producent: 'Cándido', druif: 'Negroamaro', streek: 'Puglia', land: 'Italië', ...kenmerk('vol'),
      tekst: 'Krachtige Negroamaro uit Puglia, boordevol rijp zwart fruit, pruimen en warme kruiden. Vol en soepel in de mond, met zwoele tannines en een rijke, lange afdronk. Een echte Italiaanse krachtpatser.',
      spijs: 'Stoofvlees, pasta met ragù of lam van de barbecue.',
      drinken: 'Nu tot 2028. Een half uur open voor je schenkt.',
      foto: '/voorbeeld/candido.jpg', prijs: 1150, voorraad: 12, partij: 12,
    },
  ],
}

export const voorbeeldBiedingen: Bieding[] = [
  {
    wijnId: 'bieding-1', naam: 'Barolo Cannubi', jaargang: 2010, druif: 'Nebbiolo', streek: 'Piemonte',
    tekst: 'Ik heb deze fles zelf sinds 2014 liggen. Cannubi is een van de beste wijngaarden van Barolo, en 2010 een topjaar.',
    drinken: 'Nu open, tot ongeveer 2030. Twee uur in een karaf.',
    spijs: 'Risotto met witte truffel, of langzaam gegaarde runderwang.',
    herkomst: 'Gekocht in 2014 bij de importeur, sindsdien in mijn kelder.',
    bewaring: 'Liggend, donker, constant 13 °C.',
    foto: '/voorbeeld/barolo.jpg',
    startbod: 25000, minimaleVerhoging: 1000, minimaalVolgendBod: 25000,
    eindtijd: '2026-11-19T20:00:00Z', aantalBiedingen: 0, biedingStatus: 'open', mijnBodIsHoogste: false,
  },
]

/**
 * Wat andere leden bestelden en betaalden op de lopende avond (zie "Spring naar de lopende avond" in de
 * voorbeeldbalk). Samen met de wijnen die op tafel staan geeft dit de stand van het aanbod en van Marcs avond.
 */
export const voorbeeldBestellingen: { lidId: string; door: 'lid' | 'beheer'; wijnId: string; aantal: number; levering: LeverSoort; minuut: number; betaald: boolean }[] = [
  { lidId: 'lid-3', door: 'lid', wijnId: 'wijn-f', aantal: 3, levering: 'brengen', minuut: 3, betaald: true },
  { lidId: 'lid-4', door: 'beheer', wijnId: 'wijn-f', aantal: 3, levering: 'halen', minuut: 9, betaald: false },
  { lidId: 'lid-2', door: 'lid', wijnId: 'wijn-h', aantal: 2, levering: 'brengen', minuut: 14, betaald: true },
  { lidId: 'lid-5', door: 'lid', wijnId: 'wijn-i', aantal: 3, levering: 'halen', minuut: 22, betaald: true },
]

/** Berichten van Marc op de lopende avond, in minuten na het begin. Verzonnen voorbeelden. */
export const voorbeeldBerichten = {
  begin: 'Goedenavond! Ik zet ze een voor een op tafel. Wie het eerst is, die het eerst maalt.',
  laatste: 'En de laatste van vandaag 👇',
  veiling: 'Mooi! Durft er iemand naar 400?',
  slot: 'Nog even volhouden…',
  verkocht: 'Gefeliciteerd! Deze fles lag al tien jaar in mijn kelder te wachten op de juiste persoon. Proost.',
  betaald: 'Dank je! Je krijgt een berichtje als ik onderweg ben.',
  onderweg: 'Ik ben onderweg met je flessen.',
  nietsOpen: 'De volgende avond kondig ik hier aan. Je krijgt een melding.',
}

/**
 * Zinnen in de stem van Marc uit ontwerp V10, het gesprek (design-v10/DESIGN.md). Verzonnen voor het ontwerp: het
 * scherm zegt erbij dat het een voorbeeld is, tot Marc ze goedkeurt of zelf schrijft.
 */
export const voorbeeldGesprek = {
  brengenOfHalen: 'Zal ik ze brengen, of haal je ze op?',
  /** `wanneer` zoals "Donderdag tussen 17:00 en 19:00". */
  brengen: (wanneer: string) => `Top! ${wanneer} sta ik bij je op de stoep.`,
  halen: (wanneer: string) => `Top! ${wanneer} staan ze voor je klaar.`,
  dank: 'Betaald, dank je wel!',
  veiling: (om: string, fles: string) => `Om ${om} veil ik nog een ${fles} uit mijn kelder. Kijk je mee? 🔨`,
}

/** Snelle zinnen in het beheer. Marc stelt ze zelf in. */
export const voorbeeldSnelleZinnen = ['En de laatste van vandaag 👇', 'Nog maar een paar flessen!', 'Dank jullie wel, proost!']

/** Hoeveel leden de avond of de veiling open hebben. In de echte app een telling van open verbindingen. */
export const voorbeeldLedenBinnen = 14
export const voorbeeldLedenKijken = 12

/** Het bericht dat in beheer al klaarstaat om te laten herkennen (Plak tekst). Verzonnen. */
export const voorbeeldBericht = `*Wijn J Soave Classico 2023*
Fris en rond, met amandel en witte perzik. Lekker bij vis.
18 flessen beschikbaar €10,5 pfl`

/** Wat de app in het voorbeeld "op het etiket leest" bij een foto. In de echte app doet een taalmodel dat. */
export const voorbeeldEtiket: {
  naam: string; producent: string; jaargang: number; druif: string; streek: string; foto: string; kleur: Kleur; land: string; volheid: Volheid
} = {
  naam: 'Soave Classico', producent: 'Cantina Voorbeeld', jaargang: 2023, druif: 'Garganega', streek: 'Veneto', foto: '/voorbeeld/verdejo.jpg',
  kleur: 'wit', land: 'Italië', volheid: 'licht',
}

/**
 * Wat de app in het voorbeeld "op het web vindt" over een fles. In de echte app zoekt de zoekdienst en schrijft een
 * taalmodel de tekst. Verzonnen en als voorbeeld gemarkeerd: er staat geen feit over een echte maker in.
 */
export const voorbeeldOver: Over = {
  tekst:
    'Voorbeeld: hier staat straks wat de app op het web vond over deze wijn: wie hem maakt, uit welke streek hij komt en van welke druiven.\n' +
    'Stijl van het domein: Voorbeeld: een alinea over de maker en hoe het domein werkt, in eigen woorden naverteld uit de bronnen.\n' +
    'Smaak: Voorbeeld: zo beschrijven de bronnen de smaak. Marc leest alles na voordat een lid het ziet.',
  bronnen: [
    { titel: 'Voorbeeldbron: de site van de maker', url: 'https://example.com/maker' },
    { titel: 'Voorbeeldbron: een proefnotitie', url: 'https://example.org/proefnotitie' },
  ],
}

/**
 * Wat de app in het voorbeeld "voorstelt" uit Marcs steekwoorden. In de echte app schrijft een taalmodel drie
 * teksten in Marcs stijl (domein/tekst.py). Verzonnen en als voorbeeld gemarkeerd: het is niet Marcs tekst en er staat
 * geen feit over een echte maker in. De gemarkeerde woorden laten zien hoe Marc ziet wat niet van hem komt.
 */
export function voorbeeldVoorstellen(metOver: boolean): { tekst: string; nieuw: string[] }[] {
  return [
    {
      tekst: 'Voorbeeld: zo begint een voorstel over de wijn, met de aroma\'s uit je steekwoorden.\nLekker bij wat je in je steekwoorden noemde.',
      nieuw: ['zo', 'begint'],
    },
    {
      tekst: metOver
        ? 'Voorbeeld: hier vertelt het voorstel over de maker, met feiten uit Over deze wijn.\nDe smaak blijft uit je steekwoorden komen.'
        : 'Voorbeeld: een kortere versie van het eerste voorstel. Over de maker staat er niets in je steekwoorden.',
      nieuw: metOver ? ['vertelt', 'feiten'] : ['kortere'],
    },
    {
      tekst: 'Voorbeeld: hier vertel jij in de ik-vorm waarom je deze fles koos.',
      nieuw: ['vorm', 'koos'],
    },
  ]
}
