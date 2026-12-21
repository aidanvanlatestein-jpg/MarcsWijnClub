// Schakelaars voor wat gebouwd is maar nog niet aan mag in productie. Elke schakelaar staat op één plek
// en staat standaard uit.

/**
 * Licht tot vol (onderwerp 16 op de roadmap, stap A): de rij Licht tot vol op het nakijkscherm van een
 * nieuwe fles. Staat uit tot Marc ermee instemt; alleen aan in een build met VITE_KENMERKEN=aan.
 * Leden hebben geen schakelaar nodig: een wijn zonder volheid toont alleen kleur en land.
 */
export const KENMERKEN = import.meta.env.VITE_KENMERKEN === 'aan'

/**
 * Over deze wijn (onderwerp 26 op de roadmap, stap B): de knop Zoek op het web op het nakijkscherm van een nieuwe
 * fles. Staat uit tot Marc ermee instemt; alleen aan in een build met VITE_OVER_WIJN=aan. Leden hebben geen
 * schakelaar nodig: een wijn zonder zo'n tekst toont het blok niet.
 */
export const OVER_WIJN = import.meta.env.VITE_OVER_WIJN === 'aan'

/**
 * Tekstvoorstellen (onderwerp 1 op de roadmap): op het nakijkscherm van een nieuwe fles geeft Marc steekwoorden en kiest
 * hij uit drie voorstellen in zijn stijl. Staat uit tot Marc ermee instemt; alleen aan in een build met
 * VITE_TEKSTVOORSTELLEN=aan. Leden merken er niets van: zij zien alleen de tekst die Marc bewaart.
 */
export const TEKSTVOORSTELLEN = import.meta.env.VITE_TEKSTVOORSTELLEN === 'aan'

/**
 * De voorraad telt mee (onderwerp 30 op de roadmap, stap A): een kaart in de voorraad draagt een aantal flessen en een
 * prijs; klaarzetten neemt ze over en telt af, en na het sluiten komt de rest terug. Staat uit tot Marc ermee instemt;
 * alleen aan in een build met VITE_VOORRAAD_TELT=aan. Leden merken er niets van.
 */
export const VOORRAAD_TELT = import.meta.env.VITE_VOORRAAD_TELT === 'aan'

/**
 * Het voorstel (onderwerp 30 op de roadmap, stap B): de knop Stel een avond voor op Plannen, het scherm Huisregels en
 * het vinkje Deze wil ik erop in de voorraad. Het voorstel kiest uit kaarten met een aantal en een prijs, dus het
 * staat alleen aan als ook VOORRAAD_TELT aan staat. Staat uit tot Marc ermee instemt; alleen aan in een build met
 * VITE_VOORSTEL=aan en VITE_VOORRAAD_TELT=aan. Leden merken er niets van.
 */
export const VOORSTEL = VOORRAAD_TELT && import.meta.env.VITE_VOORSTEL === 'aan'

/**
 * De avond loopt vanzelf (onderwerp 30 op de roadmap, stap C): bij Plannen krijgt elke wijn een tijd en wat Marc
 * erbij zegt, en op de avond komt hij op die tijd vanzelf op tafel. Staat uit tot Marc besluit over "Zonder Marc op
 * de avond" (pilotplan); alleen aan in een build met VITE_AVOND_VANZELF=aan. Zonder de schakelaar gedraagt een avond
 * zich zoals altijd: Marc zet elke wijn zelf op tafel.
 */
export const AVOND_VANZELF = import.meta.env.VITE_AVOND_VANZELF === 'aan'

/**
 * Vanzelf plannen (onderwerp 30 op de roadmap, stap D): in de huisregels kiest Marc "Vraag mij eerst" of "Doe maar";
 * met "Doe maar" kondigt de klok een voorstel een dag na de melding zelf aan, tenzij Marc het tegenhoudt. Bouwt op het
 * voorstel (B) en de avond die vanzelf loopt (C), dus het staat alleen aan als VOORSTEL en AVOND_VANZELF ook aan staan.
 * Staat uit tot Marc ja zegt tegen een avond die hij niet zag; alleen aan in een build met VITE_VANZELF=aan. Leden merken
 * er niets van: zij zien een aangekondigde avond zoals altijd.
 */
export const VANZELF = VOORSTEL && AVOND_VANZELF && import.meta.env.VITE_VANZELF === 'aan'

/**
 * Ontwerp V10, "Super eenvoudig" (design-v10/DESIGN.md): het aanbod tijdens de avond, afrekenen, de bon en de zaal van
 * de veiling als een gesprek met Marc, met één grote knop onderaan. Staat uit tot Marc het ontwerp en de zinnen in zijn
 * stem goedkeurt; alleen aan in een build met VITE_V10=aan. Zonder de schakelaar zien leden ontwerp V4. De regels
 * voor bestellen, betalen en bieden zijn in beide ontwerpen dezelfde.
 */
export const V10 = import.meta.env.VITE_V10 === 'aan'
