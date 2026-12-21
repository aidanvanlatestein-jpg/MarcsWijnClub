# Bouwplan 30B: het voorstel

> **Stand op 20 december 2026: deel 1 is gebouwd, van deel 2 alleen de regels voor de aankondiging.** Deel 1 (de regels, de huisregels, de voorbeeldserver en de schermen) staat in het prototype, achter de schakelaar `VOORSTEL` (`VITE_VOORSTEL=aan`), standaard uit; hij gaat alleen aan als ook `VOORRAAD_TELT` aan staat. Van deel 2 is alleen `domein/aankondiging.py` gebouwd (vraag, schema, instructie en controle, met tests op een nagebootst model), zonder handler, route of knop. De feiten staan in hoofdstuk 2, 3, 5 en 8 van de [bouwspecificatie](../bouwspecificatie.md). Dit plan blijft staan tot deel 2 gebouwd is.
>
> **Open:** de vraag aan Marc hoe hij nu kiest (de poort); de tabel `instellingen`, `GET` en `PUT /api/beheer/huisregels`, `POST /api/beheer/voorstel` en de schema's in `contract/`; de geplande taak met `voorstelVoor` en de tijd met `zoneinfo`; de aanroep `POST /api/beheer/lijsten/{lijstId}/aankondiging` en de knop bij het nakijken; de test met het echte model; de melding aan Marc. Dat alles wacht op concepten op de server en de meldingen van week 7. `voorstel` en `gewisseld` gaan met de API-bron nog niet mee naar de server.
>
> **Na main met O3 en O5 van onderwerp 29 (21 december 2026):** Plannen heeft twee stappen, Gegevens en Wijnen; de reden per voorgestelde wijn staat in de lijst van Wijnen, onder de naam en de prijs, naast de pijlen voor de volgorde. De regel voor een nieuwe avond: met `VOORSTEL` aan en de huisregels aan begint Nieuwe avond met de instellingen uit de huisregels (titel, eerstvolgende vaste dag en tijd, duur, brengen en halen), zonder wijnen; met de huisregels uit, of zonder de schakelaar, neemt hij de vorige avond over (O3). Stel een avond voor neemt altijd de huisregels en toont geen "Overgenomen van".
>
> **Keuzes bij de bouw van deel 1:** de huisregels hebben `levering` als `brengen`, `halen` en `waar`; de tijden volgen uit het begin zoals bij een nieuwe avond op Plannen (brengen twee dagen later 17:00 tot 19:00, halen vier dagen later 9:00 tot 11:00, Nederlandse tijd). `weekdag` is een Nederlandse dagnaam. De grenzen: duur 30 tot 720 minuten, 1 tot 12 wijnen, `dagenVooraf` 1 tot 6. Een kaart zonder `kleur` kan niet mee. "Drinken van en tot" leest jaartallen uit de vrije tekst bij `drinken`. Onder de prijsgrens is goedkoper dan de grens; de grens zelf telt als erboven. Een kaart zonder producent telt als een eigen producent. De prijsregel wisselt geen wijn met `voorkeur`. De volgorde gaat op volheid alleen als elke gekozen wijn van die kleur er een heeft. `vult_de_mix` is ook de reden voor een wijn die achteraan stond omdat hij op de vorige avond bleef staan. De vorige avond is de avond die leden het laatst zagen (`ServerStaat.lijst`). Het voorstel is `voorstel` op het concept met `gemaaktOp`, `kaartIds`, `redenen` (per kaart) en `tekort`; `gewisseld` is het grootste van wat eruit ging en wat erbij kwam. De huisregels van het voorbeeld staan uit en vragen vijf wijnen (één wit, één rosé, drie rood, grens € 12,00), passend bij de voorbeeldvoorraad. De domeintest heet `tests/functions/test_voorstel_regels.py`, omdat `tests/web/test_voorstel.py` dezelfde modulenaam zou hebben. De aankondiging laat een antwoord ook vallen als het een wijn uit de voorraad noemt die niet op de avond staat (`andere_namen`).

Gemaakt op 20 december 2026. Dit is het bouwplan voor stap B van onderwerp 30 op de [roadmap](../roadmap.md): de app stelt een avond voor uit de voorraad, en Marc kijkt hem na. Het is bedoeld voor een eigen sessie in een eigen worktree. Het bouwt op [30A](30a-voorraad-telt.md): zonder flessen en prijs op de kaart is er niets te kiezen.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

## Wat er komt

Een knop "Stel een avond voor" op Plannen. De app maakt een concept met wijnen, prijs, aantal en volgorde, en zegt bij elke wijn waarom hij gekozen is. Marc wisselt wat hij wil en kondigt aan zoals nu. In deel 2 doet een geplande taak hetzelfde, enkele dagen voor de vaste dag, en schrijft het model een concept voor de aankondiging.

| Wat | Waar | Stand |
| --- | --- | --- |
| Huisregels | Eén rij `huisregels` in een nieuwe tabel `instellingen` (sleutel `instellingId`) | **Nieuw** |
| `voorkeur` | `Wijnkaart`: "Deze wil ik erop", een vinkje van Marc | **Nieuw** |
| `voorstel` | De avond: `gemaaktOp`, de gekozen `kaartIds` en per kaart de `reden` | **Nieuw** |
| `gewisseld` | De avond: hoeveel kaarten bij het aankondigen anders waren dan het voorstel | **Nieuw** |

De huisregels:

| Veld | Betekenis | Voorbeeld |
| --- | --- | --- |
| `aan` | De schakelaar van Marc. Uit: geen voorstel, geen taak | `false` |
| `weekdag`, `begintijd`, `duurMinuten` | De vaste avond, in de tijd van Nederland | donderdag, 19:30, 150 |
| `titel`, `levering` | Zoals op een avond | |
| `aantalWijnen`, `minimumWijnen` | Hoeveel wijnen, en onder welk aantal er geen voorstel komt | 6 en 4 |
| `mix` | Het aantal per kleur; samen `aantalWijnen` | 1 bubbels, 2 wit, 3 rood |
| `minFlessen` | Zoveel flessen moet een kaart hebben | 6 |
| `prijsgrens` | Minstens één wijn eronder en één erboven, in centen | 1500 |
| `dagenVooraf` | Hoeveel dagen voor de avond het voorstel komt | 3 |

## 0. De poort vooraf

1. **[30A](30a-voorraad-telt.md) is gebouwd,** en Marc heeft drie avonden zelf gepland waarna de telling klopte. Dat is de start van stap B op de roadmap.
2. **Vraag voor Marc:** hoe kiest hij nu? Zegt hij "op thema" of "op wat er net binnen is", dan veranderen de regels van stap 1 voordat ze gebouwd worden.
3. **Deel 2 wacht op twee dingen die er nog niet zijn:**
   - **Concepten op de server.** Plannen bewaart een concept nu in de browser en stuurt het pas bij Kondig aan naar de API (`kondigAan` in [bron.ts](../../app/src/bron.ts): eerst de avond, dan de wijnen, dan `aangekondigd`). Een taak die 's nachts een concept maakt, heeft Plannen nodig dat concepten leest en bewaart via `/api/beheer/lijsten`. Dat is een eigen PR vóór deel 2.
   - **Meldingen** (week 7 van het plan). Tot die er zijn, ziet Marc een voorstel alleen als hij Plannen opent.

## Deel 1: de knop, in het prototype

Eén PR, achter de schakelaar `VOORSTEL` in [schakelaars.ts](../../app/src/schakelaars.ts). Zonder model en zonder AWS.

### 1. Regels: `functions/wijnclub/domein/voorstel.py` en `app/src/voorstel.ts`

Eén functie, `stel_voor(kaarten, huisregels, vorige_avond, nu)`, die een lijst geeft van `kaartId`, `prijs`, `aantal`, `volgorde` en `reden`, plus een `tekort` als de voorraad het aantal niet haalt. Geen willekeur: dezelfde invoer geeft hetzelfde voorstel. Bij gelijke stand beslist `aangemaakt`, daarna `kaartId`.

De stappen, in deze volgorde:

1. **Wat mag.** Een kaart met `prijs`, `foto`, `tekst` en `flessen` van minstens `minFlessen`. Niet als `nu` buiten "drinken van en tot" valt, voor zover Marc dat invulde.
2. **Wat voorgaat.** Eerst `voorkeur`. Dan een restant: een kaart die op de vorige avond stond en uitverkocht raakte op die avond. Dan wat het langst ligt, op `aangemaakt`. Een kaart die op de vorige avond stond en niet uitverkocht raakte, komt achteraan.
3. **De mix.** Vul per kleur het aantal uit `mix`, in de volgorde van stap 2. Hoogstens één wijn per producent, tenzij een kleur anders niet vol komt.
4. **De prijzen.** Ligt alles aan één kant van `prijsgrens`, wissel dan de laatst gekozen wijn voor de eerstvolgende van dezelfde kleur aan de andere kant. Is die er niet, dan blijft het voorstel staan.
5. **De volgorde.** Bubbels, wit, rosé, rood, zoet; daarbinnen licht, midden, vol als `volheid` er is, anders van goedkoop naar duur.
6. **Prijs en aantal.** De prijs van de kaart. Het aantal is alles wat er ligt.
7. **Te weinig.** Minder dan `aantalWijnen`: een korter voorstel met `tekort`. Minder dan `minimumWijnen`: geen voorstel, alleen `tekort`.

De redenen zijn vaste codes: `voorkeur`, `restant`, `ligt_het_langst` en `vult_de_mix`. De zin voor Marc staat in de web-app, niet in de regel.

De huisregels krijgen een eigen controle, `domein/huisregels.py`: elk veld binnen zijn grenzen, `mix` telt op tot `aantalWijnen`, en alles daarbuiten is een fout.

Tests in `tests/functions/test_voorstel.py` en `app/src/voorstel.test.ts`, met dezelfde gevallen in `tests/gedeeld/regels.json` onder `stelVoor`: een volle voorraad, te weinig rood, alles onder de prijsgrens, twee kaarten van één producent, een kaart met voorkeur zonder foto (valt af), een lege voorraad, en twee keer dezelfde invoer.

### 2. De voorbeeldserver en de schermen

- `stelVoor(s, { lijstId, nu })` in [voorbeeldserver.ts](../../app/src/voorbeeldserver.ts): maakt een `Concept` met de huisregels, zet de wijnen klaar met `zetKlaar` van 30A en bewaart `voorstel`. `kondigAan` telt `gewisseld`.
- **Plannen** ([Plannen.tsx](../../app/src/schermen/Plannen.tsx)): in `Overzicht` de knop "Stel een avond voor". In `Wijnen` bij elke voorgestelde wijn één regel, zoals "Ligt er het langst" of "Jij wilde deze erop", en bovenaan "Voorstel van de app" tot Marc iets wisselt. Wisselen gaat met de kiezer van O1.
- **Huisregels:** een scherm in het beheer, bereikbaar vanuit Plannen en het zijmenu, met de velden uit de tabel hierboven en de schakelaar.
- **Voorraad:** het vinkje "Deze wil ik erop" in `KaartPaneel`. Het gaat vanzelf uit als de kaart op een avond is aangekondigd.
- **Bij een tekort:** de reden in gewone taal, zoals "Er liggen maar drie wijnen klaar", met een knop naar de voorraad.

Browsertest `tests/web/test_voorstel.py`: een voorstel vragen, de redenen zien, een wijn wisselen, aankondigen, en een voorstel vragen bij een bijna lege voorraad. Daarna `/verify`.

## Deel 2: de taak en de aankondiging

Een eigen PR, na de poort.

### 3. Opslag en aanroepen

- De tabel `instellingen` in [data_stack.py](../../infra/wijnclub_infra/data_stack.py).
- `GET` en `PUT /api/beheer/huisregels`, alleen voor de groep `beheer`. `PUT` weigert alles buiten `domein/huisregels.py`.
- `POST /api/beheer/voorstel`: maakt een concept op de server en geeft het terug. Het lid komt uit het token en de aanroep heeft geen velden.
- Schema's in `contract/`: `huisregels.schema.json`, `huisregels-aanvraag.schema.json` en `voorstel.schema.json`.
- Een integratietest: het voorstel zet de wijnen klaar en telt de kaarten af in dezelfde stappen als Marc dat doet.

### 4. De geplande taak

- Een vaste taak in de schemagroep, één keer per dag, zoals `VerlopenTaak` in [api_stack.py](../../infra/wijnclub_infra/api_stack.py). Ze roept een nieuwe functie `Voorstel` aan.
- De functie leest de huisregels. Staat `aan` uit, of is het vandaag niet `dagenVooraf` voor de vaste weekdag, dan doet ze niets.
- **Eén voorstel per avond.** De functie zet eerst `voorstelVoor` (de datum van de avond) op de rij `huisregels`, met de voorwaarde dat die datum er nog niet staat. Lukt dat niet, dan is het voorstel er al.
- **De tijd.** De begintijd is Nederlandse tijd en de avond staat in UTC. Reken om met `zoneinfo` en `Europe/Amsterdam`, met een test rond de wissel naar zomer- en wintertijd. Ga eerst na of de runtime van Lambda de tijdzones heeft; anders komt het pakket `tzdata` erbij, met een vaste versie.
- **Rechten.** De functie mag lezen in `instellingen`, `wijnkaarten`, `lijsten` en `wijnen`, en schrijven wat klaarzetten schrijft. Niets met `bestellingen`, `leden` of Mollie.
- **Een bericht aan Marc** via de meldingen van week 7: "De avond van donderdag staat klaar. Kijk hem na." Eén keer per voorstel.

### 5. De aankondiging als concept

- `domein/aankondiging.py`, in de opzet van [domein/tekst.py](../../functions/wijnclub/domein/tekst.py): een vast schema, een instructie met Marcs stijl, en een controle van het antwoord. Het antwoord is onbetrouwbare invoer.
- **De vraag** bevat de titel en per wijn de naam, de kleur en Marcs goedgekeurde tekst. Geen prijzen, geen aantallen en niets over leden. De tekst van Over deze wijn gaat niet mee.
- **De controle.** Hoogstens `MAX_INLEIDING` tekens, geen link, en geen getal of wijnnaam die niet in de vraag stond. Een antwoord dat daar niet aan voldoet, valt weg.
- **Aanroep.** `POST /api/beheer/lijsten/{lijstId}/aankondiging`, via `vraag_model` in `model.py`. Ze telt mee in de 100 per dag (`opslag.tel_modelaanroep`).
- **In het scherm** staat de tekst in het veld Inleiding, gemarkeerd als voorstel tot Marc bewaart. Weigert het model of is het er niet, dan blijft het veld leeg en schrijft Marc zelf.
- De geplande taak vraagt de tekst niet zelf aan. Marc vraagt hem met een knop bij het nakijken, zodat er geen modeltekst klaarstaat die hij niet zag.
- Een test in `tests/model/` met het echte model, na een ja van Aidan: tien voorstellen, en geen smaak of gerecht dat niet in Marcs teksten stond.

## Documenten, in dezelfde PR

- [Bouwspecificatie](../bouwspecificatie.md): hoofdstuk 2 (`instellingen`, `voorkeur`, `voorstel`, `gewisseld`), hoofdstuk 3 (het voorstel bij `concept`), hoofdstuk 5 (de aankondiging), de API en hoofdstuk 8.
- [Roadmap](../roadmap.md), onderwerp 30: stap B "gebouwd in het prototype", of "gebouwd". Onderwerp 29, O3: de huisregels vervangen "de instellingen van de vorige avond".
- [Pilotplan](../../pilotplan-marcs-wijnclub.md): het taalmodel schrijft nu ook een concept voor de aankondiging; dat hoort bij Advies en bij de kosten.
- [schermteksten.md](../schermteksten.md): de redenen en de tekst bij een tekort.
- Verwijder dit bouwplan na deel 2.

## Niet in deze sessie

- **De veilingfles.** De veiling hangt nog niet aan de API (week 6). Het voorstel is alleen de lijst.
- Wijnen die vanzelf op tafel komen: stap C, gebouwd op 20 december 2026 (De avond loopt vanzelf in hoofdstuk 3 van de [bouwspecificatie](../bouwspecificatie.md)). Aankondigen zonder Marc: [30D](30d-vanzelf-plannen.md).
- Kiezen met het model, of op wat goed verkocht. Dat laatste vraagt de cijfers van onderwerp 5.
- Het bericht voor de WhatsApp-groep. Dat is onderwerp 3.
- Uitrollen. Geen `cdk deploy`.

## Controleren

```bash
cd app && npm ci && npm run lint && npm test && npm run build
```

```bash
source .venv/bin/activate && pytest
```

```bash
cd infra && npx aws-cdk@2.1149.0 synth -c afzender_email=noreply@voorbeeld.nl
```

Daarna in de browser, op telefoonbreedte en op 1280 px:

1. Vul de huisregels in en vraag een voorstel. Kloppen het aantal, de mix en de volgorde?
2. Vraag het voorstel nog een keer zonder iets te wijzigen: het moet hetzelfde zijn.
3. Wissel één wijn en kondig aan. Staat `gewisseld` op 1?
4. Haal de voorraad leeg tot onder het minimum en kijk of de reden verschijnt.
5. Zet de schakelaar uit en kijk of de knop weg is.

## Parallel met andere worktrees

Dit plan raakt `voorbeeldserver.ts`, `Plannen.tsx`, `Voorraad.tsx`, `BeheerMenu.tsx`, `types.ts`, `schakelaars.ts` en `regels.json`. In deel 2 ook `data_stack.py`, `api_stack.py`, `opslag.py`, `handlers/` en `contract/`.

- **Niet tegelijk met** 30A, en niet met O3 en O5 van onderwerp 29: die veranderen dezelfde stappen van Plannen.
- **Niet tegelijk met** ander werk aan `api_stack.py` in deel 2.
- **Wel tegelijk met** werk aan de ledenschermen en aan het nakijkscherm van een nieuwe fles.
