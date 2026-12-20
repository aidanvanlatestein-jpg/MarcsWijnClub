# Bouwplan 30A: de voorraad telt mee

> **Stand op 20 december 2026: deel 1 is gebouwd, deel 2 staat open.** Deel 1 (de regels, de voorbeeldserver en de schermen) staat in het prototype, achter de schakelaar `VOORRAAD_TELT` (`VITE_VOORRAAD_TELT=aan`), standaard uit; de feiten staan in hoofdstuk 2, 3 en 8 van de [bouwspecificatie](../bouwspecificatie.md). Deel 2 (AWS) wacht op `wijnkaarten` en `/api/beheer/kaarten`. Dit plan blijft staan tot deel 2 gebouwd is.
>
> Keuzes bij de bouw van deel 1: een bon die na het sluiten vervalt, geeft in de voorbeeldserver zijn flessen aan de kaart (de tweede weg onder "Open punt" in deel 2; in AWS is die keuze nog open). Na het sluiten onthoudt de voorbeeldserver wat terugging in `terugInVoorraad` op de avond, in plaats van `terugOp` op de wijn. "Klopt dit nog?" opent de kaart als paneel op De avond, zonder eigen adres. Met de schakelaar aan heeft de voorbeeldvoorraad drie kaarten meer (Primitivo, Albariño, Provence), zodat zes wijnen klaarzetten zonder te typen te proberen is; de Janasse telt niet, de Verdejo telt maar heeft geen prijs. De cursor springt bij het kiezen alleen naar de prijs als die nog leeg is.

Gemaakt op 20 december 2026. Dit is het bouwplan voor stap A van onderwerp 30 op de [roadmap](../roadmap.md): een wijnkaart krijgt een aantal flessen en een prijs. Het is bedoeld voor een eigen sessie in een eigen worktree. Waarom het zo is gekozen, staat bij onderwerp 30. De stappen B en D hebben een eigen plan: [30B](30b-voorstel.md) en [30D](30d-vanzelf-plannen.md). Stap C is gebouwd en heeft geen plan meer; zie De avond loopt vanzelf in hoofdstuk 3 van de [bouwspecificatie](../bouwspecificatie.md) en onderwerp 30 op de roadmap.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

## Wat er komt

Marc vult bij een fles één keer in hoeveel hij er heeft en wat een fles kost. Klaarzetten op een avond neemt die prijs en dat aantal over, en de kaart telt af. Er komt geen tabel, route of dienst bij.

| Veld | Waar | Waarden | Stand |
| --- | --- | --- | --- |
| `flessen` | `Wijnkaart`, later `wijnkaarten` | Heel getal van 0 tot en met 999 (`MAX_VOORRAAD`); optioneel | **Nieuw** |
| `prijs` | `Wijnkaart`, later `wijnkaarten` | Hele centen, 1 tot en met 100.000 (`MAX_PRIJS`); optioneel | **Nieuw** |
| `geteldOp` | `Wijnkaart`, later `wijnkaarten` | UTC-tekst: wanneer Marc het aantal voor het laatst zelf zette | **Nieuw** |
| `terugOp` | `wijnen` | UTC-tekst: wanneer de rest van deze wijn terugging naar de kaart | **Nieuw**, alleen in deel 2 |

Een kaart zonder `flessen` werkt zoals nu: Marc typt het aantal bij het klaarzetten en er wordt niets geteld. Een kaart zonder telling is dus nooit een fout.

## 0. De poort vooraf

1. **Aidan: ja op 20 december 2026.** De voorraad mag flessen tellen en een prijs dragen.
2. **Nog te doen: Marc.** Wil hij in de app bijhouden hoeveel flessen hij heeft, ook als hij er een buiten de app verkoopt? Zonder dat ja wordt deel 1 hooguit in het prototype gebouwd, achter de schakelaar.
3. **Deel 2 wacht op de kaart in AWS.** `wijnkaarten` en `/api/beheer/kaarten` bestaan nog niet: de kaarten staan alleen in de voorbeeldserver (`ServerStaat.voorraad`). Zie hoofdstuk 8 van de [bouwspecificatie](../bouwspecificatie.md), "De avond, wat nog open is".

## Deel 1: het prototype en de regels

Eén PR. Alles staat achter de schakelaar `VOORRAAD_TELT` in [schakelaars.ts](../../app/src/schakelaars.ts), met `VITE_VOORRAAD_TELT=aan`, zoals de andere schakelaars.

### 1. Regels: `functions/wijnclub/domein/voorraad.py` en `app/src/voorraad.ts`

Puur rekenwerk, aan beide kanten hetzelfde, met de gevallen in `tests/gedeeld/regels.json` onder `voorraad`.

- `vrij(kaart)`: het aantal op de kaart, of `None` als de kaart niet telt.
- `mag_klaarzetten(kaart, aantal)`: `aantal` is hoogstens `flessen`. Een kaart die niet telt, mag altijd.
- `na_klaarzetten(kaart, aantal)`, `na_wijzigen(kaart, was, wordt)` en `na_weghalen(kaart, aantal)`: het nieuwe aantal op de kaart. Nooit onder 0.
- `na_sluiten(kaart, rest)`: wat niet verkocht is, komt terug.
- `controleer_telling(inhoud)`: `flessen` en `prijs` binnen de grenzen van `domein/wijnen.py`; alles daarbuiten is een fout, geen stille correctie.

Tests in `tests/functions/test_voorraad.py` en `app/src/voorraad.test.ts`: een kaart die niet telt, meer vragen dan er ligt, het aantal van een klaargezette wijn verhogen en verlagen, een wijn van de avond halen, sluiten met en zonder rest.

### 2. De voorbeeldserver: [voorbeeldserver.ts](../../app/src/voorbeeldserver.ts)

- `zetKlaar` weigert meer dan er ligt en haalt het aantal van de kaart af.
- `wijzigKlaargezet`, `haalVanAvond` en `verwijderConcept` zetten het verschil terug.
- `sluitLijst` geeft per wijn met een `kaartId` de rest terug aan de kaart.
- `wijzigKaart` neemt `flessen` en `prijs` aan en zet `geteldOp` als `flessen` verandert.
- De voorbeeldkaarten in `voorbeeldVoorraad` krijgen een aantal en een prijs, behalve één: die blijft zonder telling, voor de test.

Tests in `voorbeeldserver.test.ts`. `spiegel.ts` en `bron.ts` veranderen niet in deel 1: de API kent nog geen kaarten.

### 3. Schermen

- **Nieuwe fles** (`NieuweFles` in [Beheer.tsx](../../app/src/schermen/Beheer.tsx)): het bericht geeft aantal en prijs al (`herkenBericht` in `regels.ts`, `domein/herkennen.py`). Ze komen als twee velden op het nakijkscherm, "Hoeveel heb je er?" en "Prijs per fles", en gaan mee naar de kaart. Beide mogen leeg blijven.
- **Voorraad** ([Voorraad.tsx](../../app/src/schermen/Voorraad.tsx)): elke kaart toont "12 flessen · € 12,50", of "niet geteld". In `KaartPaneel` staan beide velden en de knop "Tel opnieuw", die het aantal rechtzet.
- **Klaarzetten** ([Klaarzetten.tsx](../../app/src/onderdelen/Klaarzetten.tsx)): `KlaarzetPaneel` en `MeerdereKiezer` vullen prijs en aantal in vanaf de kaart, met "van de kaart" erbij. Marc kan beide overschrijven; het aantal niet boven wat er ligt. Zes wijnen klaarzetten kost dan geen velden meer.
- **Na het sluiten** (`BeheerLive`): één regel per wijn die terugging, "4 flessen terug in de voorraad", en de vraag "Klopt dit nog?" met een tik naar de kaart.
- Schermteksten in [schermteksten.md](../schermteksten.md). Wat het ontwerp niet tekent, volgt de onderdelen die er al zijn.

Browsertests in [test_plannen.py](../../tests/web/test_plannen.py): een fles invoeren met aantal en prijs, zes wijnen klaarzetten zonder een veld te typen, meer klaarzetten dan er ligt, en de rest die terugkomt na het sluiten. Daarna `/verify`.

## Deel 2: AWS

Een eigen PR, zodra `wijnkaarten` en `/api/beheer/kaarten` gebouwd zijn, of in de PR die ze bouwt.

- **Velden.** `flessen`, `prijs` en `geteldOp` op `wijnkaarten`. De sleutel blijft `kaartId`.
- **Klaarzetten.** `klaarzet_stappen` in [domein/wijnen.py](../../functions/wijnclub/domein/wijnen.py) krijgt bij een kaart die telt een stap erbij: `SET flessen = flessen - :aantal` met de voorwaarde `flessen >= :aantal`. Faalt die, dan `409` met een nieuwe foutcode `te_weinig_flessen`. `wijzig_stappen` boekt het verschil.
- **Sluiten.** Na het sluiten, door Marc of door de taak, boekt een functie per wijn de rest terug: één transactie met `SET terugOp = :nu` op de wijn, voorwaarde `attribute_not_exists(terugOp)`, en `ADD flessen :rest` op de kaart. Twee keer draaien doet dus niets.
- **Open punt: een bon die na het sluiten vervalt.** `verlopen` in [domein/bestelling.py](../../functions/wijnclub/domein/bestelling.py) geeft de voorraad terug aan de wijn. Is de rest dan al terug naar de kaart, dan raakt die fles zoek. Twee wegen: het terugboeken wacht tot er op de avond geen open bon meer is, of `verlopen` boekt bij een wijn met `terugOp` naar de kaart. Beslis bij de bouw; de eerste is eenvoudiger, de tweede klopt sneller.
- **Rechten.** De functie die terugboekt, mag `UpdateItem` op `wijnen` en `wijnkaarten` en niets anders.
- **Contract.** `flessen` en `prijs` in het schema van de kaart, en `te_weinig_flessen` in `fout.schema.json`. Getoetst in `tests/contract` en `app/src/contract.test.ts`.
- **Tests.** Een integratietest in `tests/integratie`: twee keer tegelijk klaarzetten met samen te veel flessen, en twee keer terugboeken.

## Documenten, in dezelfde PR

- [Roadmap](../roadmap.md):
  - onderwerp 26, stap A en Regels: "Prijs en aantal neemt de app nooit over" wordt "komen van de kaart, waar Marc ze zelf invulde; nooit van het etiket, het web of een database".
  - onderwerp 29: O2 vervalt, want de kaart draagt de prijs. "Geen flessentelling" onder Wat het niet doet gaat weg.
  - onderwerp 30: stap A "gebouwd in het prototype", of "gebouwd".
- [Bouwspecificatie](../bouwspecificatie.md): hoofdstuk 2, `wijnkaarten` met de drie velden en zonder "geen flessentelling"; hoofdstuk 3, klaarzetten en sluiten; hoofdstuk 8.
- [Pilotplan](../../pilotplan-marcs-wijnclub.md): het begrip Voorraad, wijnkaart.
- De opmerking boven `Wijnkaart` in [types.ts](../../app/src/types.ts).
- Verwijder dit bouwplan na deel 2.

## Niet in deze sessie

- Kiezen door de agent. Dat is [30B](30b-voorstel.md).
- Het inkoopoverzicht van onderwerp 5 en de tabel van onderwerp 21. Ze gebruiken dit aantal, maar zijn een eigen onderwerp.
- De veilingfles. Die telt niet af: het is één fles.
- Uitrollen. Geen `cdk deploy`.

## Controleren

```bash
cd app && npm ci && npm run lint && npm test && npm run build
```

```bash
source .venv/bin/activate && pytest
```

Daarna in de browser, op telefoonbreedte, met de schakelaar aan:

1. Voer een fles in met een bericht waar aantal en prijs in staan, en kijk of ze op de kaart komen.
2. Plan een avond met zes wijnen en tel de velden die je typt: dat moeten er nul zijn.
3. Zet meer flessen klaar dan er liggen en kijk of het geweigerd wordt.
4. Sluit de avond en kijk of de rest op de kaart staat.
5. Zet de schakelaar uit en kijk of plannen werkt zoals nu.

## Parallel met andere worktrees

Dit plan raakt `types.ts`, `voorbeeldserver.ts`, `schakelaars.ts`, `Beheer.tsx`, `Voorraad.tsx`, `Klaarzetten.tsx`, `regels.json` en de drie documenten. In deel 2 ook `domein/wijnen.py`, `domein/bestelling.py`, `data_stack.py`, `api_stack.py` en `contract/`.

- **Niet tegelijk met** de punten van onderwerp 29 die de kiezer of de kaart raken: B4, O2, O6b, O6c en O6e.
- **Niet tegelijk met** ander werk aan het nakijkscherm (`NieuweFles`): de tekstvoorstellen van onderwerp 1 en onderwerp 24.
- **Wel tegelijk met** werk aan de ledenschermen, onderwerp 19 en alles in `domein/` met een eigen bestand.
