# Design: Marc Kookt Wijnclub (V10, "Super eenvoudig")

Ontwerp V10 tekent vijf schermen voor het lid als een gesprek met Marc, met één grote knop onderaan. Het is op 21 december 2026 in de web-app gebouwd achter de schakelaar `VITE_V10` (`V10` in `app/src/schakelaars.ts`), die standaard uit staat. Zonder de schakelaar zien leden ontwerp V4. V4 blijft de specificatie tot Marc V10 en de zinnen in zijn stem goedkeurt.

**Wat waar wint**

- **Functie, regels, data en beveiliging:** het pilotplan en `../docs/bouwspecificatie.md`. V10 verandert geen regel voor bestellen, betalen of bieden; de afwijkingen staan onder "Wat V10 anders doet".
- **Uiterlijk, opmaak en interactie van de vijf schermen:** dit document. Elk ander scherm blijft `../design-v4/DESIGN.md`.

## Inhoud van deze map

| Pad | Wat |
| --- | --- |
| `DESIGN.md` | Dit document |
| `schermen/01…05-*.png` | De vijf schermen zoals de web-app ze toont met de schakelaar aan, op 2× (780 px breed), met voorbeeldinhoud |

De bron is de pagina "V10 · Super eenvoudig (klant)" in Aidans Pencil-bestand, met de frames `V10 · 1 Het aanbod` tot en met `V10 · 5 De veiling`. Dat bestand staat niet in de repository. De schermen hier zijn daarom opnamen van de gebouwde app en geen export van de tekening: de tekening legt Marc zinnen in de mond zonder dat erbij staat dat het een voorbeeld is, en noemt een bieder bij zijn voornaam.

## De vijf schermen

| Nr | Scherm | Adres | In V4 |
| --- | --- | --- | --- |
| 1 | Het aanbod | `#/` tijdens de avond | 07 Het aanbod (live) |
| 2 | Hoeveel flessen? | een blad over het aanbod; ook `#/wijn/{wijnId}` tijdens de avond | 08 Wijn |
| 3 | Afrekenen | `#/bestelling` | 09 Bestelling (de bon) |
| 4 | Betaald | `#/bon/{bestellingId}` en `#/veiling/{wijnId}/gewonnen` | 10 Betaald |
| 5 | De veiling | `#/veiling/{wijnId}`, de zaal | 11 De veiling (live) |

Niet getekend en dus V4: inloggen, de aankondiging, de terugblik en "Niets open", Net op, Bod bevestigen, Eenmaal andermaal, Verkocht en Afgelopen, de bijzondere fles, Je bestellingen, de pagina van Marc en het hele beheer.

**1 Het aanbod.** De feed van de avond als gesprek, het oudste boven en het nieuwste onderaan bij de knop. Een bericht van Marc is een grijze ballon links. Een wijn is een ballon met de foto, de naam, "Rood · Italië · € 11,50 · nog 8" en één witte knop "BESTEL · € 11,50". Staat de wijn in je bestelling, dan is de knop een gouden lijn met "✓ 1 IN JE BESTELLING" en staat eronder jouw gouden ballon rechts, "1 × Cándido". Een gebeurtenis ("EEN LID NAM 2 × JANASSE") is een regel in het midden. De veiling van de avond staat onderaan als ballon met de knop naar de zaal. Zodra er iets gekozen is, staat onderaan "AFREKENEN · € 11,50" in goud met het aantal flessen eronder.

**2 Hoeveel flessen?** Een blad van onderaf met een greep. De foto en de naam, "€ 13,50 per fles · nog 2", Marcs tekst bij de wijn als citaat (drie regels, met Lees verder), de vraag en drie knoppen: 1, 2 en 3. Wat er niet meer is, is uitgeschakeld. De gouden knop "TOEVOEGEN · € 27,00" zet het aantal in de bestelling. Staat de wijn er al in, dan heet de knop Bewaar en staat eronder "Haal uit je bestelling".

**3 Afrekenen.** De bestelling in een ballon, met het totaal. Daaronder de vraag brengen of halen, met een knop per moment dat Marc die avond aanbiedt: "BRENG ZE — VR 18-20 UUR", "IK HAAL ZE — ZA 10-12". Na de keuze staat jouw antwoord rechts en bevestigt Marc het moment. Onderaan "BETAAL € 38,50 MET iDEAL" in goud; zonder keuze is de knop uitgeschakeld en staat er "KIES BRENGEN OF HALEN".

**4 Betaald.** Jouw ballon "Betaald € 38,50 ✓", daaronder een ballon met het gouden vinkje, "BETAALD, DANK JE WEL!" en wat je krijgt en wanneer. Loopt of komt er een veiling, dan staat die eronder. Onderaan "VERDER KIJKEN". Zolang de bon niet betaald is, toont hetzelfde scherm Betalen, Even kijken, Niet betaald of Vervallen, met de zinnen van V4.

**5 De veiling.** De fles met foto en "DE VEILING IS BEGONNEN", de biedingen als regels in het midden, jouw eigen bod als gouden ballon, en het hoogste bod groot in een ballon met wie bood en hoe lang nog. Onderaan twee knoppen naast elkaar: het laagste bod in goud en de hogere stap in wit, met "Je betaalt alleen als je wint".

## Componenten

- **Kop van het gesprek:** terug (niet op het aanbod), Marcs portret rond op 42 px, "MARC KOOKT" en een regel eronder: "live · vanavond tot 22:00", of bij de veiling "veiling · hamer om 21:15". Een tik op de naam opent de pagina van Marc met de voorwaarden en privacy. Valt de verbinding weg, dan staat dat in de regel.
- **Ballon van Marc:** `#1E1E1E`, hoeken 4 / 18 / 18 / 18 px, hoogstens 310 px breed, links. De tijd staat rechtsonder.
- **Jouw ballon:** goud met zwarte tekst, hoeken 18 / 4 / 18 / 18 px, rechts.
- **Regel in het midden:** `#1E1E1E`, hoeken 8 px, hoofdletters op 13 px: de dag, een gebeurtenis, een bod van een ander.
- **Ronde knop:** volledig rond, minstens 56 px hoog, Barlow Condensed 600 in hoofdletters. Wit: bestellen. Goud: waar geld weggaat, en het laagste bod. Gouden lijn: al gekozen. Grijs (`#2A2A2A`): de tweede keuze.
- **Grote actie:** een balk onderaan op `#111111` met de ene knop van het scherm, 64 px hoog, en één regel uitleg. De balk is hoogstens een kwart van het scherm (M3).
- **Blad:** `#161616`, bovenhoeken 24 px, een greep van 44 × 5 px. De greep, een tik ernaast, Escape en de terugknop sluiten het blad.

## Tokens

De kleuren zijn die van V3 en V4. Nieuw is alleen de letter voor lopende tekst.

| Token | Waarde | Gebruik |
| --- | --- | --- |
| `--font-lees` | Barlow 400 en 600 | Lopende tekst in een ballon en de regels onder een knop. Koppen en knoppen blijven Barlow Condensed |

Het pakket is `@fontsource/barlow`, vaste versie, zelf geserveerd zoals Barlow Condensed.

## Wat V10 anders doet

Besloten door Aidan op 21 december 2026.

- **Het nieuwste staat onderaan.** In V4 staat de nieuwste wijn bovenaan (plan, stap 5 van de avond). Een gesprek leest andersom; het scherm opent onderaan en schuift mee met wat erbij komt, zolang het lid niet omhoog aan het lezen is.
- **Aantal alleen 1, 2 of 3.** Het blad heeft drie knoppen, begrensd door wat er nog is. Dat is een grens van dit scherm (`MAX_PER_WIJN` in `app/src/schermen/Gesprek.tsx`), geen regel van de API: V4 en de API laten meer toe.
- **Geen wijnpagina tijdens de avond.** Een tik op Bestel opent het blad. Een link naar `#/wijn/{wijnId}` opent tijdens de avond het aanbod met het blad van die wijn. Erbij, Drinken en Over deze wijn staan in V10 niet op het scherm van een lid. Vóór de avond, vanuit de aankondiging van V4, blijft de wijnpagina van V4.
- **Bieden houdt de bevestiging.** De tekening biedt met één tik. Een bod is bindend, dus beide knoppen openen Bod bevestigen van V4; pas daar staat het bod.
- **De hogere stap is die van V4:** het eerstvolgende veelvoud van € 50 boven het laagste bod, en alleen als dat onder het hoogste toegestane bod blijft. De bedragen in de tekening (€ 62 en € 65) zijn een voorbeeld.

## Wat de bouw anders doet dan de tekening

- **Marcs zinnen zijn een voorbeeld.** "Zal ik ze brengen, of haal je ze op?", "Top! … sta ik bij je op de stoep.", "Betaald, dank je wel!" en de uitnodiging voor de veiling staan in `voorbeeldGesprek` in `app/src/voorbeeld.ts`. Elk scherm zegt erbij dat ze verzonnen zijn. Ze gaan pas zonder die regel naar leden als Marc ze goedkeurt of zelf schrijft. De begroeting uit de tekening is er niet: het eerste bericht van de avond is wat Marc zelf in de feed zet.
- **Geen naam van een bieder.** De tekening zegt "van Pieter". De app volgt de regel van V4: "van bieder 3" als bijnamen aan staan, "van jou" bij je eigen bod, anders niets.
- **"live" in plaats van "online".** De regel in de kop zegt niet dat Marc meekijkt; met een avond die vanzelf loopt, is dat niet zeker.
- **Geen tijd en geen vinkjes in jouw ballon.** De app weet niet wanneer je een wijn koos, en "gelezen" zou iets beweren wat niet gemeten is.
- **Kleine tekst is groter.** De tekening heeft tijden op 11 px en grijze regels op 13 tot 15 px. De app houdt de eis uit hoofdstuk 10 van de bouwspecificatie aan: lopende tekst minstens 16 px, hoofdletters en tijden minstens 13 px.
- **"Zet 21:00 in mijn agenda"** op Betaald is niet gebouwd; zie Nog open.

## Nog open

- **Marcs ja.** Op het ontwerp, op de vier zinnen in zijn stem en op zijn portret in de kop van elk scherm. Tot dan blijft de schakelaar uit, ook in test.
- **De andere schermen.** De aankondiging, Eenmaal andermaal, Verkocht, Net op en Je bestellingen zijn V4. Loopt een lid van het gesprek naar zo'n scherm, dan wisselt de stijl. Wie V10 aanzet voor leden, tekent die schermen eerst.
- **De agendaknop** voor de veiling op Betaald: een agendabestand met het begin van de veiling. Staat niet in het plan.
- **Het blad omlaag vegen.** De greep nodigt daartoe uit, maar sluiten gaat nu met een tik op de greep of ernaast (M3 in hoofdstuk 10 van de bouwspecificatie).
- **Meer dan drie flessen** van één wijn kan in V10 alleen met een tweede bestelling. Of dat genoeg is, moet uit de pilot blijken.
- **Erbij, Drinken en Over deze wijn** hebben in V10 geen plek tijdens de avond.
- **Met de schakelaar aan slagen de browsertests van V4 voor deze vijf schermen niet;** `tests/web/test_gesprek.py` neemt ze dan over. De pipeline bouwt zonder de schakelaar en draait de tests van V10 dus niet.
