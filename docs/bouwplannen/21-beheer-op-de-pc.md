# Bouwplan 21: beheer op de pc

Gemaakt op 30 november 2026. Dit is het bouwplan voor het eerste deel van onderwerp 21 op de [roadmap](../roadmap.md), "Ook op de pc": de beheerschermen die nu bestaan, krijgen op een breed scherm een eigen indeling. Het is bedoeld voor een eigen sessie in een eigen worktree.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

## Waarom

De hele app is één kolom van hoogstens 430 px (`.app` in [app.css](../../app/src/stijl/app.css), `--breedte` in [tokens.css](../../app/src/stijl/tokens.css)). Er is geen enkele `min-width`-breakpoint. Op een laptop van 1280 tot 1440 px breed staat beheer dus in een smalle strook met zwart links en rechts. Dat is zo besloten ("Mobiel eerst" in het plan, eis M1), maar voor beheer werkt het slecht: flessen klaarzetten en bestellingen nalopen is werk met veel gegevens tegelijk.

## Gekozen op 30 november 2026

Aidan heeft drie dingen gekozen. Ze wijken af van wat bij onderwerp 21 staat; pas de roadmap daarop aan (stap 8).

- **Alle vier de schermen.** De avond, Nieuwe fles, Afleveren en Namens een lid krijgen een brede indeling. De roadmap liet De avond op telefoonformaat. Op de telefoon verandert niets, dus Marc aan tafel merkt er niets van.
- **Dit plan legt de indeling vast.** Er zijn geen brede frames in `design-v4/`. De indeling staat hieronder in tekst en komt in `DESIGN.md`. Er komen geen nieuwe kleuren, letters of vormen bij.
- **Dit eerst, daarna Leden.** Het wacht niet op de zes beheerschermen van de pilot. [leden-en-profiel.md](leden-en-profiel.md) bouwt `#/beheer/leden` daarna meteen in de brede schil.

**Bijgewerkt op 8 december 2026.** Beheer heeft nu een menu (`BeheerMenu.tsx`), ook op de telefoon: bovenaan, met De avond, Voorraad, Plannen en Afleveren. De tekstlinks tussen de schermen zijn weg. Nieuwe fles en Namens een lid zitten niet in het menu: Nieuwe fles is de hoofdknop van de voorraad, Namens een lid een link bij afleveren. Dit plan maakt van dat menu breed het zijmenu, en geeft ook Voorraad (`Voorraad.tsx`: kaarten links, de gekozen kaart rechts) en Plannen (`Plannen.tsx`: de stappen links, de controle rechts) een brede indeling. Het klaarzetpaneel (`Klaarzetten.tsx`) is een Blad en wordt breed een venster.

Nog niet met Marc besproken. Het blijft een verwachting van Aidan dat Marc achter de pc voorbereidt. Zet dat zo in de PR.

## Wat er komt

| Onderdeel | Telefoon, tot 900 px | Breed, vanaf 900 px |
| --- | --- | --- |
| Schil | Kolom van 430 px, zoals nu | Zijmenu van 220 px links, werkvlak rechts, samen hoogstens 1200 px, gecentreerd op zwart |
| Weg tussen de schermen | Het menu bovenaan, zoals nu | Hetzelfde menu als zijmenu |
| Voorraad | Kaarten onder elkaar | Kaarten links, de gekozen kaart rechts |
| Plannen | Stappen als tabbladen | Stappen links, de controle rechts |
| De avond | Blokken onder elkaar | Twee kolommen |
| Nieuwe fles | Camera en één kolom | Sleepvlak, en foto naast de velden |
| Afleveren | Kaarten | Rijen met kolommen en een kopregel |
| Namens een lid | Drie stappen onder elkaar | Stappen links, de bon rechts |
| Blad | Schuift van onderaf op | Venster in het midden |

De ledenschermen blijven op elk scherm de kolom van 430 px. Er komt geen route, geen tabel in DynamoDB, geen aanroep en geen afhankelijkheid bij.

**Eén opmaak, twee indelingen.** Elk scherm houdt één JSX-boom. De brede indeling is alleen CSS, binnen `@media (min-width: 900px)` en onder de klasse `.app.beheer`. Geen `matchMedia` en geen `innerWidth` in de code. Zo blijven de bestaande tests op telefoonformaat geldig en bestaat er geen tweede versie van een scherm die kan achterlopen.

## 1. De schil: `App.tsx`, `tokens.css`, `app.css`

- [App.tsx](../../app/src/App.tsx): `div.app` krijgt de klasse `beheer` als `route.scherm` `beheer` of `namens` is. De `Voorbeeldbalk` en de `Pushmelding` blijven waar ze zijn.
- [tokens.css](../../app/src/stijl/tokens.css): `--breed: 900px` als naam voor de grens (in een opmerking, want een variabele werkt niet in `@media`), `--breedte-beheer: 1200px` en `--menu: 220px`.
- [app.css](../../app/src/stijl/app.css), in een nieuwe sectie "Beheer, breed" onderaan:
  - `.app.beheer` wordt een raster: `grid-template-columns: var(--menu) minmax(0, 1fr)`, `max-width: var(--breedte-beheer)`.
  - De `Voorbeeldbalk` en de `.live-balk` lopen over beide kolommen.
  - Het werkvlak houdt `--marge` van 20 px en krijgt een stippellijn links, zoals de lijnen in V4.
- **Letters op `vw`.** Koppen als `.groot` en `.eventkop` zijn `min(Npx, Xvw)`, en [Keuze.tsx](../../app/src/onderdelen/Keuze.tsx) rekent met `50vw`. In een brede kolom kloppen die niet meer. Zet in de brede sectie een vaste maat in px, en vervang `50vw` in `Keuze` door een CSS-variabele `--kolom` die op de telefoon `100vw` is en breed de breedte van de kolom. Zoek met `grep vw` na of er geen andere zijn.
- **Hoogtes op `dvh`.** `.camera` en `.foto-kop` rekenen met `100dvh`. Breed krijgen ze een vaste hoogste maat, zodat een foto op een scherm van 1440 × 900 niet het hele werkvlak vult.

## 2. Het zijmenu: `app/src/onderdelen/BeheerMenu.tsx`

- Het menu bestaat al: een `nav` met `aria-label="Beheer"` en vier links, De avond, Voorraad, Plannen en Afleveren. Breed wordt het een zijmenu. Het gebruikt `adres()` uit [route.ts](../../app/src/route.ts) en `ga`, zoals de tekstlinks nu.
- De link van het huidige scherm krijgt `aria-current="page"` en de gouden kleur van Marc uit de live-balk.
- Bovenaan het woordmerk met "Beheer" (`Woordmerk` uit [Kop.tsx](../../app/src/onderdelen/Kop.tsx)). Breed verdwijnt de `.kop` uit het werkvlak, zodat het er niet twee keer staat.
- Het menu staat al in de DOM, tot 900 px als rij bovenaan.
- Het menu is `position: sticky; top: 0` en blijft staan bij scrollen.
- Een nieuw beheerscherm, zoals Leden, voegt hier één regel toe.

## 3. De avond: `BeheerLive` in `Beheer.tsx`

- Twee kolommen in het werkvlak, elk een `div` om de bestaande `BeheerBlok`ken:
  - **Links:** "Klaar om neer te zetten" en "Op tafel". Dat zijn de lijsten die lang worden.
  - **Rechts:** de tellers, het bericht aan de tafel met de snelle zinnen, en het veilingblok.
- De hoofdknop (begin, zet op tafel, sluit) staat breed onder de rechterkolom, hoogstens 360 px breed, en blijft plakken aan de onderkant.
- Op de telefoon blijft de volgorde van nu: de tellers eerst. Regel dat met `order` in de brede sectie, niet door de JSX om te gooien. Controleer dat de tabvolgorde dan nog logisch is; is die het niet, kies dan de volgorde links-dan-rechts in de JSX en zet `order` op de telefoon.

## 4. Nieuwe fles: `NieuweFles` in `Beheer.tsx`

- **Stap `foto`.** Breed is er geen nagebootste camera. Er staat een sleepvlak met een stippelrand: "Sleep een foto hierheen, of kies een bestand". De hint "Fles rechtop, etiket naar je toe" en `.camera-donker` zijn breed verborgen.
  - Het blijft dezelfde `input type="file"` met hetzelfde label, "Maak de foto". `capture` doet op een pc niets: de browser opent de bestandskiezer.
  - Slepen is nieuw: `onDragOver` en `onDrop` op het vlak geven het eerste bestand aan dezelfde functie als de `input`. Er is dus één weg voor een gekozen bestand.
  - **Let op, een upload.** Een gesleept bestand is invoer van buiten. Het gaat door precies dezelfde controle als een gekozen bestand: alleen `image/jpeg`, `image/png`, `image/webp` en `image/heic`, en de grens voor de grootte uit "Uploads zijn een risico" in de bouwspecificatie, hoofdstuk 5. Staat die controle nog niet in de web-app, bouw hem dan hier voor beide wegen. Een ander bestand geeft een melding in de je-vorm en verandert niets.
  - "Plak tekst" blijft, in het Blad van stap 7.
- **Stap `na`.** Twee kolommen: links de foto, en straks het icoon van bouwplan 24; rechts het "papier" met de herkende velden (`.herkend`), de eigen tekst en Erbij/Drinken. "Klopt, verder" staat onder de rechterkolom.
- **Stap `soort`.** Eén kolom van hoogstens 560 px, links in het werkvlak. De `Keuze` Lijst of veiling houdt zijn vorm, met de maat uit stap 1. De spraakopname "Houd ingedrukt" moet ook met de muis en met de spatiebalk werken; controleer dat en herstel het als het niet zo is.
- **Stap `klaar`.** Kop en voorbeeldkaart naast elkaar, de duimpjes eronder.

## 5. Afleveren: `Afleveren` en `AfleverRij` in `Beheer.tsx`

- De tabs brengen, halen en klaar (`.segmenten`) blijven, links boven de lijst.
- Breed wordt elke `.aflever-rij` een rasterrij met vaste kolommen: lid, adres of tijdvak, wijnen (de duimpjes), bedrag, status, actie. Geef de delen van `AfleverRij` daarvoor elk een eigen klasse; de volgorde in de JSX is al goed.
- Boven de lijst komt een kopregel met de namen van de kolommen, alleen breed zichtbaar. Geef de lijst `role="table"` met `rowgroup`, `row`, `columnheader` en `cell`, zodat een schermlezer breed en smal dezelfde tabel leest. Is dat met de huidige opmaak niet netjes te doen, maak er dan een echte `table` van die op de telefoon met `display: block` de kaarten van nu geeft. Kies één van de twee; geen dubbele lijst.
- "Ik ben onderweg" staat breed rechts boven de tabel, naast de tabs, en niet vast onderin.
- Sorteren en zoeken horen bij het voorraadoverzicht van de roadmap en komen hier niet.

## 6. Namens een lid: `Namens` in `Beheer.tsx`

- Twee kolommen: links de drie `Stap`pen (lid kiezen, de letters, brengen of halen), rechts de `Bon` die meegroeit, met de knop eronder.
- De knoppen per lid blijven. Een zoekveld voor 120 leden komt met het ledenplan.

## 7. Blad, onderkant en focus

- [Blad.tsx](../../app/src/onderdelen/Blad.tsx) verandert niet. In `app.css` wordt `.blad-achter` breed `align-items: center`, en `.blad` hoogstens 520 px breed zonder de animatie van onderaf. `.blad.vol` wordt breed een venster van hoogstens 720 px breed en 80 procent van de hoogte. Dit geldt overal, ook voor de `Voorbeeldbalk` op een ledenscherm.
- `.app.beheer .onderkant` blijft plakken, binnen het werkvlak. De `.hoofdknop` is daar hoogstens 360 px breed en staat rechts.
- Beheer schrijft `div.onderkant` nu zes keer met de hand. Laat dat zo; de component `Onderkant` uit [Knoppen.tsx](../../app/src/onderdelen/Knoppen.tsx) heeft een keukenbon die beheer niet gebruikt.
- **Toetsenbord.** Elke link, knop en invoer in beheer heeft een zichtbare `:focus-visible`. Loop de vier schermen met Tab door en herstel wat geen rand krijgt.
- De tikvlakken van 44 px (M2) blijven ook breed gelden. Dat kost niets en een laptop met aanraakscherm heeft het nodig.

## 8. Tests

- [tests/web/conftest.py](../../tests/web/conftest.py): een maat `BREED = (1280, 720)` en een fixture `laptop`: `is_mobile=False`, `has_touch=False`, `device_scale_factor=1`. De fixtures `telefoon` en `gewone_telefoon` veranderen niet.
- Nieuw: `tests/web/test_breed.py`, met de fixture `laptop`:
  - Elk beheerscherm (`#/beheer`, `#/beheer/nieuw`, `#/beheer/afleveren`, `#/beheer/namens`) scrolt niet horizontaal, toont het zijmenu, en heeft een werkvlak breder dan 430 px. Gebruik `scherm_klopt` uit [telefoon_metingen.py](../../tests/web/telefoon_metingen.py) waar de meting dezelfde is.
  - Het menu brengt je naar elk van de vier schermen, en het huidige heeft `aria-current`.
  - Een nieuwe fles van foto tot "Klaar." met dezelfde stappen als `test_nieuwe_fles`, en één keer met een gesleept bestand.
  - Een gesleept bestand dat geen foto is, geeft de melding en geen stap verder.
  - Afleveren toont de kopregel en de kolommen; een bestelling afronden werkt.
  - De avond sluiten opent het Blad in het midden; Escape sluit het.
  - Een ledenscherm (`#/`) blijft op 1280 px een kolom van hoogstens 430 px.
- `tests/web/test_telefoon.py` blijft ongewijzigd groen. Voeg één controle toe: op 375 px is het zijmenu niet zichtbaar en zijn de tekstlinks er wel.
- **Firefox.** De roadmap vraagt Firefox voor de pc. Draai `test_breed.py` in Chromium, WebKit en Firefox; de telefoontests blijven Chromium en WebKit. Dat vraagt Firefox in de installatie van Playwright in [controles.yml](../../.github/workflows/controles.yml), job `telefoon`, en een eigen lijst browsers voor de brede maat naast `WIJNCLUB_BROWSERS`.
- [hulpjes.test.ts](../../app/src/hulpjes.test.ts): er komen geen routes bij, dus deze verandert niet.

## 9. Documenten, in dezelfde PR

- [pilotplan-marcs-wijnclub.md](../../pilotplan-marcs-wijnclub.md), "Mobiel eerst" en de regels voor elk scherm: de telefoon blijft het uitgangspunt en leden zien altijd de kolom van 430 px. Beheer krijgt vanaf 900 px een brede indeling. Schrap "Dit geldt ook voor het beheer" in die vorm.
- [bouwspecificatie.md](../bouwspecificatie.md):
  - Hoofdstuk 10, eis M1: een tweede deel voor beheer op een breed scherm, en de referentiemaat 1280 × 720 px naast de twee telefoonmaten. Werk de stand per eis bij.
  - De browsertests: de derde maat en Firefox.
  - Het zijmenu als de weg tussen de beheerschermen op een breed scherm.
  - Hoofdstuk 8: wat gebouwd is.
- [design-v4/DESIGN.md](../../design-v4/DESIGN.md): een hoofdstuk "Breed scherm, alleen beheer" met de grens, de maten van de schil, het zijmenu, en de indeling per scherm uit dit plan. Zet erbij dat er geen frames van zijn.
- [pencilontwerp-v5.md](../pencilontwerp-v5.md): de regel over 430 px krijgt dezelfde uitzondering.
- [Roadmap](../roadmap.md), onderwerp 21: "beheer breed: gebouwd in het prototype", met de drie keuzes van 30 november 2026. Wat blijft staan: het voorraadoverzicht, de brede indeling voor Plannen en Leden, de foto ernaast voor leden, en inloggen op een gedeelde pc. Werk ook de intro en de tabel bovenaan bij.
- Verwijder dit bouwplan.

## Niet in deze sessie

- Het voorraadoverzicht in één tabel, met sorteren en zoeken.
- Een avond plannen en Leden. Die bestaan nog niet; ze bouwen straks in deze schil.
- De ledenschermen breed, met de foto ernaast.
- Een kortere sessie of een knop Uitloggen voor een gedeelde pc. Dat hoort bij inloggen via Cognito, gebouwd; zie hoofdstuk 6 van de [bouwspecificatie](../bouwspecificatie.md).
- Een echte bewerkweergave achter "Bewerk" op De avond.
- Uitrollen. Geen `cdk deploy`.

## Controleren

```bash
cd app && npm ci && npm test && npm run build
```

```bash
source .venv/bin/activate && pytest
```

Daarna in de browser, op 1280 × 720 en op 1440 × 900, in Chrome, Safari en Firefox:

1. Ga via het zijmenu langs de vier beheerschermen, alleen met het toetsenbord.
2. Voeg een fles toe door een foto te slepen, en één keer via "kies een bestand".
3. Sleep een pdf op het vlak en kijk of de melding verschijnt.
4. Begin de avond, zet een fles op tafel, stuur een bericht en sluit de avond.
5. Rond een bestelling af in Afleveren en maak er één namens een lid.
6. Maak het venster smaller dan 900 px: het menu verdwijnt, de tekstlinks komen terug, niets springt of scrolt opzij.
7. Open `#/` als lid: de kolom van 430 px, zoals altijd.

En op telefoonbreedte, 375 × 667: loop dezelfde vier schermen na. Er mag niets veranderd zijn.

## Parallel met andere worktrees

Dit plan raakt `App.tsx`, `Beheer.tsx`, `Keuze.tsx`, een nieuw `BeheerMenu.tsx`, `app.css`, `tokens.css`, `tests/web/conftest.py`, een nieuw `tests/web/test_breed.py`, `controles.yml`, het pilotplan, de bouwspecificatie, `DESIGN.md` en de roadmap. Het raakt niets in `functions/` of `infra/`.

- **Voor** [leden-en-profiel.md](leden-en-profiel.md): dat plan zet `#/beheer/leden` in het zijmenu en bouwt het scherm in de brede schil.
- **Niet tegelijk met** ander werk in `Beheer.tsx` of onderaan `app.css`: [24-flesicoon.md](24-flesicoon.md), [etiket-lezen.md](etiket-lezen.md) en [leden-en-profiel.md](leden-en-profiel.md). Dit plan verandert in `Beheer.tsx` vooral klassen en de omhullende `div`s, dus een conflict is klein, maar het raakt elk beheerscherm.
- **Wel tegelijk met** alles in `functions/` en `infra/`. Inloggen en de naden voor de koppeling zijn gebouwd.
