# Design: Marc Kookt Wijnclub (V4)

Ontwerp voor de pilot uit `../pilotplan-marcs-wijnclub.md`. Dit document en de map `schermen/` zijn samen de specificatie voor de bouw van de web-app. V4 bouwt voort op V3 ("Vanavond bij Marc"): wat hier niet staat, staat in `../design-v3/DESIGN.md` en blijft gelden.

**Wat waar wint**

- **Functie, regels, data en beveiliging:** het pilotplan en `../docs/bouwspecificatie.md`. Sinds 20 november 2026 volgen die V4 op het betalen en de levering (zie "Wat V4 aan de regels verandert"). Sinds 21 november 2026 staan de open beslissingen uit V3 (rust, wie bood, live, de rol van Marc, de avond sluiten) als besluit of voorlopige bouwkeuze in de besluiten van het plan.
- **Uiterlijk, opmaak en interactie:** dit document en de schermen.
- **Tegenstrijdig of niet beschreven:** vraag het na, niet gokken.

## Inhoud van deze map

| Pad | Wat |
| --- | --- |
| `DESIGN.md` | Dit document |
| `schermen/01…21-*.png` | Elk scherm op 2× (780 px breed). Het ontwerp is 390 px breed. 04 en 05 zijn vervallen |

Het bronbestand is hetzelfde als `../design-v3/referentie/marc-wijnclub.pen`. Alleen de frames met `V4 –`, `V4 Marc –` en `V4 Login –` in de naam horen bij V4.

## Wat V4 verandert ten opzichte van V3

**Geen tabbalk meer.** Het lid heeft één startpagina: de aankondiging, het aanbod tijdens de avond, of de terugblik. Mijn flessen en de pagina van Marc zijn geen tab meer.

**Geen letters meer voor leden.** Een wijn heet bij zijn naam en heeft een foto. De reuzenletters zijn weg uit de aankondiging, de feed, de wijnpagina, de bon en de terugblik. Gebeurtenissen noemen de wijn bij het eerste woord van zijn korte naam: "EEN LID NAM 2 × JANASSE", "DE VERDEJO IS OP". Marc gebruikt de letters nog bij een bestelling namens een lid ("G2 H1").

**Betalen bij het bestellen.** De bon heeft BETAAL MET IDEAL (goud). Daarna volgt het scherm BETAALD. Marc houdt de flessen 15 minuten vast.

**Brengen of halen.** Op de bon kiest het lid BRENG of HAAL. Brengen gaat naar het adres van het lid, op een moment dat Marc per avond kiest.

**Inloggen in drie schermen.** E-mailadres, code, 18 jaar of ouder. Face ID en terugkomen met Face ID (04 en 05) vervallen op 21 november 2026: een passkey valt buiten de pilot, zie [roadmap, onderwerp 22](../docs/roadmap.md).

**Een fles klaarzetten begint met de camera.** Marc fotografeert de fles. De app leest het etiket en zijn WhatsApp-tekst. Marc kijkt het na en kiest lijst of veiling.

**Afleveren.** Een nieuw beheerscherm na de avond, met brengen, halen en klaar.

### Componenten

- **Duim:** een kleine foto van een fles (26 × 34 px in lijsten, groter in de feed en het beheer). De veiling heeft een gouden rand. Zonder foto een grijs vlak.
- **Wijn in de feed:** de foto links in plaats van de reuzenletter. Bovenaan staat "WIT · SPANJE · 19:31": kleur, land en tijd. De nieuwste heeft het gouden label "NET OP TAFEL · ROOD · ITALIË · 19:52" op de foto, zonder reuzenletter.
- **Zwevende navigatie op de wijnpagina:** "← HET AANBOD" en "VRAAG MARC" met het icoon `message-circle`, elk in een zwart vlak.
- **Bon:** zoals in V3, met "TAFEL" en de naam van het lid. Onderaan staat "Ik houd je flessen 15 minuten vast. — Marc".
- **Split-keuze:** BRENG / HAAL met een zin eronder ("Ik breng ze donderdagavond", "Jij haalt ze zaterdag op"), en LIJST / VEILING in het beheer.
- **Betaald-bon:** wit papier zonder draaiing, met per regel een duim, het totaal "€ 38,50 · iDEAL" en de groene stempel BETAALD.
- **Hoe je ze krijgt:** het woord BRENG of HAAL groot, met het moment en het adres ernaast.
- **Biedlog:** jouw eigen bod staat in goud, zonder doorhaling, ook als je overboden bent.
- **Voortgang bij inloggen:** drie gouden balkjes van 3 px.
- **Rij-veld (beheer):** een label links in hoofdletters en de waarde groot rechts, met een potlood. Een veld waar de app aan twijfelt, krijgt een lichtgele achtergrond en "KLOPT DIT?".
- **Segmenten (afleveren):** BRENGEN n · HALEN n · KLAAR n. Het gekozen segment is wit.

De tokens, de typografie, de ruimte en de vorm zijn ongewijzigd ten opzichte van V3.

### Tokens die alleen in de code stonden

Vastgelegd uit `app/src/stijl/tokens.css` en `app.css` op 30 november 2026. Het prototype heeft ze toegevoegd; `design-v3/DESIGN.md` noemt ze niet. Een herbouw neemt ze over.

| Token | Waarde | Gebruik |
| --- | --- | --- |
| `--paper-weg` | `#B0B0B0` | Een regel op de bon die wegvalt, zoals een wijn die net op is |
| `--ok` | `#9CCB9C` | De stempel op zwart, 4° naar links gedraaid |
| `--ok-paper` | `#2F6B45` | De stempel BETAALD op papier, 8° gedraaid. In V3 heet deze kleur `--ok` |
| `--stip` | `#5A5A5A` | De stippellijn: 2 px stip, 3 px ruimte |
| `--melding` | `#1C1C1C` | De achtergrond van een melding bovenaan het scherm, met hoeken van 16 px |
| `--ghost-2` | `#3A3A3A` | Eén waarde; V3 noemt er twee |
| `--breedte` | `430px` | De grootste breedte van de kolom, gecentreerd op een breder scherm |
| `--marge` | `20px` | De ruimte links en rechts van de inhoud |
| `--breedte-beheer` | `1200px` | Het beheer op een breed scherm: zijmenu en werkvlak samen. Zie "Breed scherm, alleen beheer" |
| `--menu` | `220px` | De breedte van het zijmenu op een breed scherm |
| `--kolom` | `min(100vw, 430px)` | De breedte van de kolom waarin een split-keuze staat. Breed in beheer 600 px, in een venster 520 of 720 px |

- **Lettertype:** `'Barlow Condensed', 'Arial Narrow', sans-serif`.
- **Lopende tekst:** 17 px met een regelhoogte van 22 px, gewicht 400. Klein: 16 px op 21 px. Gedempt: `--muted`, gewicht 300.
- **Label:** 14 px, gewicht 700, 2 px letterafstand, hoofdletters, `--muted` of goud.
- **Paneel:** hoogstens 92% van de hoogte van het scherm, schuift in 200 ms omhoog, met onderaan ruimte voor de veilige rand. Vanaf 900 px breed is het een venster in het midden; zie hieronder.

## Schermen

| # | Bestand | Route | Doel | Hoofdactie |
| --- | --- | --- | --- | --- |
| 01 | `01-login-1-je-emailadres.png` | `/welkom` | Het e-mailadres dat het lid aan Marc gaf | STUUR MIJ EEN CODE |
| 02 | `02-login-2-de-code.png` | `/welkom` | De code uit de mail. De telefoon vult hem in (`one-time-code`), daarna gaat het lid vanzelf verder | – |
| 03 | `03-login-3-achttien.png` | `/welkom` | "Welkom, …" en de vraag: ben je 18 of ouder? Met Ja ga je akkoord met de voorwaarden | JA, KOM BINNEN |
| 04 | – | – | Vervallen op 21 november 2026: Face ID valt buiten de pilot, zie [roadmap, onderwerp 22](../docs/roadmap.md) | – |
| 05 | – | – | Vervallen op 21 november 2026: terugkomen met Face ID, zie 04 | – |
| 06 | `06-aankondiging.png` | `/` vóór de avond | Wat er vanavond op tafel komt | HERINNER MIJ OM 19:30 |
| 07 | `07-het-aanbod-live.png` | `/` tijdens de avond | De live feed met de flessenrij en de keukenbon | Keukenbon → BESTEL |
| 08 | `08-wijn.png` | `/wijn/:id` | Eén wijn in detail | Keukenbon → BESTEL |
| 09 | `09-bestelling-de-bon.png` | `/bestelling` | Controle, brengen of halen | BETAAL MET IDEAL |
| 10 | `10-betaald.png` | `/bon/:id` | Na de betaling: de bon met stempel, en hoe je ze krijgt | TERUG NAAR HET AANBOD |
| 11 | `11-de-veiling-live.png` | `/veiling/:id` | De zaal | BIED € … |
| 12 | `12-bod-bevestigen.png` | paneel boven 11 | Bedrag kiezen, bindend bevestigen | BEVESTIG € … |
| 13 | `13-eenmaal-andermaal.png` | `/veiling/:id`, laatste 2 min | Spanning tot de hamer | BIED € … of JE STAAT BOVENAAN |
| 14 | `14-verkocht.png` | `/veiling/:id` na de hamer | Hamerslag en terugblik | BETAAL € … MET IDEAL |
| 15 | `15-marc-1-fotografeer.png` | `/beheer/nieuw` | Camera, fotorol of WhatsApp-tekst plakken | De sluiter |
| 16 | `16-marc-2-kijk-het-na.png` | `/beheer/nieuw` | Herkend van het etiket en uit WhatsApp; nakijken | KLOPT, VERDER |
| 17 | `17-marc-3a-op-de-lijst.png` | `/beheer/nieuw` | Lijst: prijs, aantal, wanneer op tafel | ZET KLAAR VOOR DINSDAG |
| 18 | `18-marc-3b-in-de-veiling.png` | `/beheer/nieuw` | Veiling: startbod, verhoging, hamer, herkomst, bewaring, spraakbericht | ZET KLAAR VOOR DINSDAG |
| 19 | `19-marc-4-klaar.png` | `/beheer/nieuw` | Zo zien leden de fles; wat klaarstaat voor de avond | NOG EEN FLES |
| 20 | `20-marc-5-live-verkopen.png` | `/beheer` | Marc presenteert de avond | ZET DE CHIANTI OP TAFEL |
| 21 | `21-marc-6-afleveren.png` | `/beheer/afleveren` | Brengen, halen, klaar; betaallink sturen | LAAT WETEN: IK BEN ONDERWEG |

In de web-app staan de routes achter een hekje: `/wijn/:id` is `#/wijn/:id`. De volledige lijst staat in `../docs/bouwspecificatie.md`, hoofdstuk 1.

Zonder `V4`-frame in de tabel hierboven:

- **De bijzondere fles:** de poster met spraakbericht, herkomst en bewaring. Komt uit V3 (scherm 06) en is te openen vanaf de aankondiging en de zaal.
- **Net op:** komt uit V3 (scherm 16), zonder letters.
- **Je bestellingen:** nog niet getekend. Het lid komt er via de terugblik na de avond.
- **Marc:** het scherm met voorwaarden en privacy. Nog niet getekend, en zonder tab.

## Wat V4 aan de regels verandert

Aidan besloot op 20 november 2026 om V4 te volgen. Het plan en de bouwspecificatie zijn daarop aangepast.

| Punt | Was (plan, V3-prototype) | Nu (V4) |
| --- | --- | --- |
| Betalen | Bestellen kost niets; één betaling per lid als de lijst sluit, binnen 48 uur | Meteen bij het bestellen, per bon. Marc houdt de flessen 15 minuten vast; daarna vervalt de bon en komt de voorraad terug |
| Namens een lid | Betalen bij het sluiten | Het lid krijgt een betaallink en heeft 48 uur |
| Levering | Afhaalpunten per regio | Brengen (naar het adres van het lid) of halen (bij Marc), per avond met een moment |
| Gewonnen fles | Na het betalen een afhaalpunt kiezen | Na het betalen brengen of halen kiezen |
| Persoonsgegevens | Geen adres | Een afleveradres voor wie wil dat Marc brengt. Alleen het lid en Marc zien het |
| Inloggen | Code per e-mail | Code per e-mail. De passkey ("Face ID") die V4 tekende, valt buiten de pilot |

## Hoe het prototype afwijkt van de schermen

- **Flessen kiezen.** Tikken op de flessen werkt, zoals V4 laat zien. De min- en de plusknop van 44 px blijven toch staan: een fles is te smal om met een duim zeker te raken (bouwspecificatie, M2).
- **Namen en adressen.** Het prototype gebruikt verzonnen leden (`Lid 1`, `Voorbeeldstraat 1`), geen namen zoals in de schermen. Zo staat het in CLAUDE.md.
- **Marcs woorden.** Teksten in Marcs stem zijn in het prototype als voorbeeld gemarkeerd. In de beelden van V4 staan ze zonder dat label, bijvoorbeeld op 06 en 11 en bij "Ik houd je flessen 15 minuten vast": ook dat zijn voorbeeldteksten, geen woorden van Marc. V5 toont het label wel.
- **Camera.** De sluiter opent de camera van de telefoon zelf (`capture="environment"`), niet een zoeker in de app zoals scherm 15 tekent; het beeld achter het kader is een voorbeeldfoto. De foto blijft op het toestel en de herkenning is een eenvoudige regel. Zonder camera kan het prototype verder met "Gebruik de voorbeeldfoto". In de echte app leest een taalmodel het etiket en het bericht.
- **Navigatie in het beheer.** V4 tekent geen weg tussen de beheerschermen. Het prototype heeft daarom een menu bovenaan: De avond, Voorraad, Plannen, Afleveren, en breed ook Leden. Vanaf 900 px breed is dat menu een zijmenu; zie "Breed scherm, alleen beheer".
- **Beheer op een breed scherm.** V4 tekent alleen frames van 390 px. De brede indeling van het beheer staat in tekst in het hoofdstuk hieronder; er zijn geen frames van.
- **Leden.** V4 tekent geen ledenscherm voor het beheer. Het prototype volgt Afleveren: een tabel met per lid naam en e-mail, adres bekend of niet, ingelogd of "Nog niet ingelogd" in goud, en de knoppen Opnieuw, Adres en Verwijder. Op de telefoon een kaart per lid; breed kolommen. Uitnodigen gaat in een paneel met naam, e-mail, het verplichte vinkje "18 jaar of ouder" (het vinkje van scherm 07) en een adres dat leeg mag. Verwijderen vraagt eerst bevestiging in een paneel, zoals het sluiten van de avond. Op de telefoon past een vijfde ingang niet in het menu; daar opent Leden met een link bij Afleveren, naast "+ Bestelling namens een lid".
- **Nee bij 18 jaar of ouder.** In de stijl van scherm 03: onder de vraag "Dan kan ik je helaas geen wijn verkopen" in goud en "Je kunt niet bestellen en niet bieden", en Nee wordt Log uit. Wie geen lid (meer) is, ziet op dezelfde plek "Geen lid." met uitloggen.
- **Nieuwe fles.** Na het nakijken staat de fles als kaart in de voorraad, zonder prijs of aantal. Lijst of veiling, prijs en aantal kiest Marc als hij de kaart op een avond zet, in een paneel. V4 vraagt ze meteen (17 en 18).

## Breed scherm, alleen beheer

Vastgelegd op 17 december 2026, uit bouwplan 21 (onderwerp 21 op de [roadmap](../docs/roadmap.md)). **Er zijn geen frames van**: deze tekst is de specificatie, tot V5 of Aidan brede schermen levert. Nog niet met Marc besproken; het is een verwachting van Aidan dat Marc achter de pc voorbereidt.

- **Wie.** Alleen het beheer (`#/beheer…`), vanaf een breedte van **900 px**. Leden zien op elk scherm de kolom van 430 px, gecentreerd op zwart, ook op een laptop. Op de telefoon verandert niets.
- **Eén opmaak.** Elk scherm heeft één opmaak; de brede indeling is alleen CSS, binnen `@media (min-width: 900px)` onder `.app.beheer` (`app/src/stijl/app.css`, "Beheer, breed"). Er komen geen kleuren, letters of vormen bij.
- **Schil.** Een zijmenu van 220 px links en een werkvlak rechts, samen hoogstens 1200 px, gecentreerd op zwart. Tussen menu en werkvlak loopt de stippellijn. Het werkvlak houdt de marge van 20 px. De gouden voorbeeldbalk en de live-balk lopen over de volle breedte.
- **Zijmenu.** Bovenaan het woordmerk met BEHEER, daaronder De avond, Voorraad, Plannen, Afleveren en Leden onder elkaar, 17 px in hoofdletters, `--muted`. Het huidige scherm is goud met een gouden streep van 2 px links (`aria-current="page"`). Het menu blijft staan bij scrollen. De kop met het woordmerk verdwijnt dan uit het werkvlak. Ook Nieuwe fles en Namens een lid tonen het menu, met Voorraad en Afleveren als huidig; op de telefoon hebben die twee geen menu.
- **Onderkant.** Plakt onderaan binnen het werkvlak, rechts. De hoofdknop is hoogstens 360 px breed.
- **Letters.** Koppen die op de telefoon met `vw` meeschalen, hebben breed een vaste maat in px.
- **Tikvlakken.** Ook breed minstens 44 px: een laptop kan een aanraakscherm hebben.
- **Focus.** Elke link, knop en invoer heeft met het toetsenbord een gouden rand van 2 px.

| Scherm | Telefoon, tot 900 px | Breed, vanaf 900 px |
| --- | --- | --- |
| De avond | Blokken onder elkaar | Twee kolommen: links Klaar om neer te zetten en Op tafel, rechts de tellers, het bericht aan de tafel en de veiling |
| Voorraad | Kaarten onder elkaar, een kaart opent een paneel | De kaarten links, hoogstens 600 px; de gekozen kaart opent rechts ernaast als paneel over de volle hoogte |
| Plannen, één avond | Stappen als tabbladen | De stappen links onder elkaar, de stap zelf rechts; de laatste stap is de controle |
| Nieuwe fles, de foto | Camera | Geen nagebootste camera: een sleepvlak met een stippelrand, "Sleep een foto hierheen, of kies een bestand", en Plak tekst. Hetzelfde bestandsveld; een gesleept bestand gaat door dezelfde controle |
| Nieuwe fles, nakijken | De foto boven het papier | Links de foto, rechts het papier met de velden, je tekst en Erbij en Drinken |
| Nieuwe fles, klaar | Onder elkaar | KLAAR. links, de tekst en de kaart rechts ernaast |
| Afleveren | Kaarten | Rijen met kolommen onder een kopregel: lid, adres of tijdvak, wijnen, bedrag, status, actie. Vanaf 1100 px staat "Laat weten: ik ben onderweg" rechts boven, naast de kop; daaronder rechts onderin |
| Leden | Een kaart per lid | Rijen met kolommen onder een kopregel: lid, adres, ingelogd, actie |
| Namens een lid | Drie stappen onder elkaar | De stappen links, de bon die meegroeit rechts, de knop rechts onderin |
| Paneel | Schuift van onderaf op | Een venster in het midden van hoogstens 520 px, zonder beweging. Het biedpaneel: hoogstens 720 px breed en 80% van de hoogte. Dit geldt ook op een ledenscherm |

## Nog niet getekend

- Je bestellingen, en de pagina met voorwaarden en privacy
- Het adres invullen of wijzigen, en brengen voor een lid zonder adres
- Betaling mislukt, en een bon die vervallen is. Het prototype gebruikt de stijl van scherm 10: "NIET BETAALD." en "VERVALLEN."
- AFGELOPEN. voor wie de veiling niet won
- Een gewonnen fles na het betalen: brengen of halen kiezen
- Nee bij 18 jaar of ouder (het prototype volgt scherm 03, zie hierboven)
- Het ledenscherm van het beheer (het prototype volgt Afleveren, zie hierboven)
- Bestelling namens een lid, in de stijl van V4
- Het beheer op een breed scherm: alleen in tekst, zie hierboven
- De voorraad, en een avond plannen: datum, tijden, de momenten van brengen en halen, de aankondiging, wijnen uit de voorraad en hun volgorde. Het prototype heeft een eigen invulling; V5 tekent ze als schermen 51 en 51b

## Let op voor de openbare repository

De schermen 01, 02, 03, 09, 10 en 21 en het bronbestand (ook het vervallen frame 05) bevatten namen en adressen die de ontwerper verzon (een voornaam op de bon en bij het inloggen, straten in Zeeuwse plaatsen). Het zijn geen leden. Ze lijken wel echt. Vervang ze bij een volgende ronde in pen.dev door `Lid 1` en `Voorbeeldstraat 1`. Hetzelfde geldt voor de oudere beelden `design-v3/schermen/01-eerste-login.png` en `05-bestelling-de-bon.png`, en `design-v2/schermen/01-eerste-login.png` en `04-bestelling-de-bon.png`.

In de tekst van de repository zijn ze al vervangen: de HTML-exports in `design-v2/referentie/` en `design-v3/referentie/` en `design-v2/DESIGN.md` noemen sinds 16 december 2026 `Lid 1`, `Lid 2` en `Lid 3`. De beelden en de `.pen`-bestanden zelf kunnen alleen in pen.dev veranderen.
