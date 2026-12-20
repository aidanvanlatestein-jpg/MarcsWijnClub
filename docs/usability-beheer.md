# Usability van het beheer: hoe snel werkt Marc?

Review van 17 december 2026. Nagelopen op de web-app in `app/` tegen de voorbeeldserver, op telefoonmaat (375 × 812), en naast de code gelegd. De stand is die van `main` (c103ee7).

De verbeterpunten staan als afvinklijst op de [roadmap](roadmap.md), onderwerp 29, met dezelfde nummers.

**Hoe te lezen.** Een *tik* is een knop of kaart aanraken. Een *veld* is een invoerveld dat Marc moet aantikken en invullen. De camera van de telefoon telt als twee tikken (foto maken, foto gebruiken). Tijden zijn schattingen, niet gemeten met Marc. Bij elke bevinding staat of hij in de browser is nagespeeld of uit de code volgt.

## Kort

- **Een fles toevoegen gaat snel als Marc zijn WhatsApp-tekst heeft:** ongeveer 13 tikken en geen enkel veld, ruwweg een minuut. Prijs en aantal komen mee uit het bericht.
- **Een avond plannen is het traagst.** Een avond met zes wijnen kost ongeveer 26 tikken en 14 velden, geschat vier tot vijf minuten. Twee derde daarvan zit in het kiezen van de wijnen: het paneel sluit na elke wijn, en prijs en aantal typt Marc elke keer opnieuw.
- **Uit de voorraad kiezen op een lopende avond is goed:** 3 tikken en 2 velden.
- **Drie fouten in de nieuwe-fles-stroom** kunnen verkeerde gegevens op een kaart zetten (B1 tot en met B3). Die horen opgelost te zijn voordat Marc flessen gaat invoeren.
- **De grootste winst:** meerdere wijnen in één keer kiezen, met de laatste prijs vooringevuld. Dat brengt een avond van zes wijnen naar ongeveer 12 tikken en een paar velden.

## Gemeten: tikken en velden per taak

| Taak | Tikken | Velden | Wachten | Oordeel |
| --- | --- | --- | --- | --- |
| Nieuwe fles, met WhatsApp-tekst en foto, en op een avond gezet | 13 | 0 | 2 × lezen | Goed, maar de volgorde luistert nauw (O4) |
| Nieuwe fles, alleen foto, en op een avond gezet | 8 | 2, plus de tekst | 1 × lezen | Goed; nu vult het voorbeeldbericht de kaart (B1) |
| Nog een fles erachteraan | 5 tot 12 | 0 tot 2 | 1 tot 2 × lezen | Goed: "Nog een fles" opent meteen de camera |
| Uit de voorraad op de lopende avond | 3 | 2 | geen | Goed |
| Een avond plannen, zes wijnen, zonder veiling | 26 | 14 | geen | Traag (O1, O2, O3, O5) |
| Dezelfde avond, na O1 tot en met O3 en O5 | ± 12 | 2 tot 4 | geen | Doel |

### Nieuwe fles met tekst en foto (13 tikken)

1. De avond → Voorraad → Nieuwe fles (2)
2. Plak tekst → lang drukken en Plak → Lees het bericht (4)
3. Tik op het lege fotovak → sluiter → foto maken en gebruiken (4)
4. Nakijken → Bewaar in de voorraad (1)
5. Zet op een avond → Zet klaar (2). Prijs € 10,50 en 18 flessen stonden al ingevuld uit het bericht. Nagespeeld.

### Een avond plannen met zes wijnen (26 tikken, 14 velden)

1. Plannen → Nieuwe avond (2)
2. Titel (veld), Begin (veld). Het einde vult de app zelf in: 19:30 werd 22:00. Nagespeeld.
3. Brengen aan, Halen aan (2). De tijden staan dan al klaar.
4. Verder: wijnen (1)
5. Per wijn: + Uit de voorraad → kaart → prijs (veld) → aantal (veld) → Zet klaar. Zes keer: 18 tikken, 12 velden.
6. Verder: volgorde → Verder: controle → Kondig aan (3)

## Wat al goed werkt

- **Prijs en aantal uit het WhatsApp-bericht** gaan mee naar het klaarzetpaneel. Marc typt ze niet over.
- **Het begin stelt de rest voor:** einde na tweeënhalf uur, brengen twee dagen later, halen vier dagen later.
- **Alles in een concept is meteen bewaard.** Er is geen bewaarknop om te vergeten.
- **"Klopt dit?"** markeert alleen wat het model raadde: jaar, kleur, land. Marc hoeft de rest niet na te lopen.
- **De avond reist mee.** Nieuwe fles vanuit een avond komt daarna terug op die avond.
- **Zoeken in de voorraad** werkt op naam, producent, druif, streek, land, kleur en jaar tegelijk.
- **Tijdens de avond is er één knop:** "Zet de … op tafel". Dat is het minimum.

## Fouten die verkeerde gegevens geven

| Nr | Wat er gebeurt | Waar | Vastgesteld |
| --- | --- | --- | --- |
| B1 | Het tekstvak "Plak tekst" begint met het voorbeeldbericht van de Soave. Maakt Marc alleen een foto, dan leest de app dat voorbeeld mee, en het bericht wint van het etiket. De kaart heet dan "Soave Classico 2023" met de voorbeeldtekst. Tegen de echte API gaat het voorbeeld bovendien naar het model | `Beheer.tsx:86` en `:115` | Nagespeeld: alleen de voorbeeldfoto gaf "Etiket + WhatsApp" met de Soave-tekst |
| B2 | "Druif · streek" is één veld, gesplitst op het teken `·`. Dat teken staat niet op het toetsenbord van een telefoon. Het etiket geeft alleen de streek; typt Marc er iets bij, dan wordt alles de druif en is de streek leeg | `Beheer.tsx:378` | De code; in de browser bleef "Veneto" na één letter erbij één waarde |
| B3 | Tikken op de foto of het lege fotovak op het nakijkscherm begint helemaal opnieuw. Alles wat Marc al verbeterde, is weg | `Beheer.tsx:216` en `:361` | De code |
| B4 | "Wijzig de kaart" in de voorraad kent geen druif, streek, erbij, drinken of foto. Een fout daarin is na het bewaren niet meer te herstellen. Een kaart verwijderen kan ook niet, dus een dubbele of mislukte kaart blijft staan | `Voorraad.tsx:86` tot `:124` | De code en het scherm |

## Optimalisaties, in volgorde van winst

### O1. Meerdere wijnen in één keer kiezen

Nu sluit het paneel na elke wijn (nagespeeld). Marc opent het zes keer en zoekt zes keer opnieuw.

**Voorstel:** de kaartkiezer blijft open. Een tik op een kaart klapt prijs en aantal eronder open; een tweede kaart kan er meteen achteraan. Onderaan één knop: "Zet 6 wijnen klaar". Voor zes wijnen is dat 8 tikken in plaats van 18.

### O2. De laatste prijs en het laatste aantal onthouden

De Chianti staat op twee avonden met een prijs, en toch zijn prijs en aantal leeg als Marc hem opnieuw kiest (nagespeeld). De regel in de roadmap, onderwerp 26, zegt dat de app prijs en aantal nooit *overneemt*. Een voorstel dat Marc ziet en kan overschrijven is iets anders, maar het raakt die regel wel: dit is een keuze voor Aidan en Marc.

**Voorstel:** toon in de kiezer "vorige keer € 12,50 · 12 flessen" en vul het in als voorstel, met "Klopt dit?" erbij zoals bij het jaar.

### O3. Een avond begint met de instellingen van de vorige

**Gebouwd op 20 december 2026.** De telling hierboven is van vóór die dag. "Kopieer deze avond" is nog niet gebouwd.

Een nieuw concept was leeg. Brengen en Halen staan uit, al heeft de app de tijden wel berekend (nagespeeld: de controle meldt "Kies brengen, halen of allebei"). De titel, de tijd van de avond en "Waar" zijn bij Marc vermoedelijk elke week hetzelfde.

**Voorstel:** "Nieuwe avond" neemt titel, begintijd, duur, brengen, halen en "Waar" over van de laatste avond, op dezelfde weekdag een week later. Marc past alleen aan wat afwijkt. Dat scheelt 2 velden en 2 tikken, en de avond is na één scherm al geldig op de wijnen na. Een stap verder is "Kopieer deze avond", met de wijnen erbij.

### O4. De tekst plakken in één tik, ook na de foto

Plakken kost nu vier tikken, en "Plak tekst" staat alleen op het camerascherm. Maakt Marc eerst de foto, dan kan hij de tekst alleen nog toevoegen door opnieuw te beginnen.

**Voorstel:** de knop leest het klembord zelf (`navigator.clipboard.readText`; iOS vraagt dan één keer "Plak") en leest het bericht meteen. Dezelfde knop komt op het nakijkscherm bij "Jouw tekst". Samen met B3 (een foto toevoegen zonder opnieuw te beginnen) maakt dat de volgorde vrij en scheelt het één keer wachten op het model.

### O5. Vier stappen worden twee

**Gebouwd op 20 december 2026.** De telling hierboven is van vóór die dag.

- Wijnen en Volgorde zijn aparte stappen, maar de volgorde is die van het toevoegen en klopt dus meestal al. De pijlen kunnen in de lijst van Wijnen staan.
- "Kondig aan" staat alleen op stap 4. Is het concept compleet, dan kan de knop op elk scherm staan, met de controle als bevestiging in een paneel.
- De veiling krijgt een eigen regel onder de wijnen in plaats van een eigen stap.

Dat scheelt 2 tikken per avond en maakt een kleine wijziging aan een bestaand concept één scherm.

### O6. Klein, maar elke keer merkbaar

| Nr | Wat | Vastgesteld |
| --- | --- | --- |
| O6a | Enter in het veld Aantal bewaart niet. Marc moet het toetsenbord wegtikken en op de knop drukken | Nagespeeld |
| O6b | Het prijsveld krijgt geen focus als het paneel opent, het zoekveld in de kiezer ook niet. Dat is elke keer één tik extra | Nagespeeld |
| O6c | "Nieuwe fles" in de kiezer staat onder alle kaarten. Bij enkele honderden kaarten is dat ver scrollen. Zet hem vast onderin het paneel | Nagespeeld met 7 kaarten: het paneel is dan al vol |
| O6d | Verkeerde kaart gekozen in de kiezer: er is geen terug, alleen sluiten en opnieuw openen | De code |
| O6e | De kiezer en de voorraad sorteren op nieuwste eerst, zonder filter op kleur. Voor een avond kiest Marc eerder op "niet gepland" en op kleur. Toon "Niet gepland" eerst in de kiezer, en voeg kleur als filter toe | Het scherm |
| O6f | "Zet op een avond" kiest standaard de avond die nu loopt. Voert Marc tijdens een avond flessen in voor volgende week, dan staat de verkeerde avond aan | Nagespeeld |
| O6g | Nieuwe fles zit op de telefoon onder Voorraad: twee tikken vanaf elk scherm. Een knop met een camera in de kop van het beheer maakt er één van | Het scherm |

## Wat de voorraad niet doet

De voorraad is een lijst van kaarten, geen telling van flessen. Het aantal typt Marc per avond. Dat is een besluit (zie de kop van `Voorraad.tsx`, en de roadmap), geen fout. Het betekent wel dat "uit de voorraad kiezen" Marc niet helpt met de vraag *hoeveel heb ik nog*. O2 vangt daar een deel van op. Het inkoopoverzicht van onderwerp 5 op de roadmap doet de rest.

Herkennen dat een fles al een kaart heeft, staat op de roadmap als onderwerp 26, stap A. Zolang dat er niet is en een kaart niet weg kan (B4), groeit de voorraad met dubbele kaarten.

## Voorstel voor de volgorde

1. **B1, B2 en B3**, in één PR: klein, en ze voorkomen verkeerde kaarten.
2. **O1 met O6a en O6b:** de grootste tijdwinst bij plannen.
3. **O3:** een avond die begint met de instellingen van de vorige.
4. **O4:** plakken in één tik, ook na de foto.
5. **B4:** een kaart helemaal kunnen wijzigen en kunnen weghalen.
6. **O2:** pas na een ja van Aidan en Marc, omdat het de regel van onderwerp 26 raakt.
7. **O5 en de rest van O6.**

## Wat niet is nagelopen

- De brede indeling op een pc. Alleen de telefoon is nagespeeld.
- De echte camera en het klembord van iOS: de tikken daar zijn geteld uit hoe iOS werkt, niet gemeten.
- Afleveren, Namens een lid, Leden en de veiling klaarzetten.
- Geen test met Marc zelf. De tijden zijn schattingen; tien minuten meekijken terwijl hij één avond plant, zegt meer dan deze telling.
