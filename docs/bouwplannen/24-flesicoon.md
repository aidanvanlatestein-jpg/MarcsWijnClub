# Bouwplan 24: het flesicoon

Gemaakt op 25 november 2026. Dit is het bouwplan voor onderwerp 24 op de [roadmap](../roadmap.md), het flesicoon. Het is bedoeld voor een eigen sessie in een eigen worktree. Waarom het zo is gekozen, en waarom niet gelikter of met een betaalde dienst, staat bij onderwerp 24 en 18 op de roadmap.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

**Bijgewerkt op 30 november 2026.** De eerste proef, een gewone uitsnede, was niet goed genoeg. De tweede proef, in stripstijl, was de goede richting. De derde, extremer en recht gezet, heeft Aidan vastgelegd. Zie onderwerp 24 op de roadmap. Bouw niets voordat Marc de stripflessen heeft gezien.

## Wat er komt

Een icoon in stripstijl naast elke flesfoto, gemaakt in de browser van Marc, en getoond op de kleine plekken in de app. Er komt geen tabel, route, Lambda of dienst bij. Er komt één afhankelijkheid bij in `app/`: `onnxruntime-web`.

| Veld | Waar | Waarden | Stand |
| --- | --- | --- | --- |
| `icoon` | `Wijn`, de bieding en de regels van een bestelling, naast `foto` | Doorzichtige PNG of WebP van 3:4, 600 bij 800 pixels, ongeveer 20 kB; optioneel | **Nieuw** |

Zonder `icoon` toont de app de duim zoals nu. Een wijn zonder icoon is dus nooit een fout.

## 0. De poort vooraf: de proef en Marc

1. **Proef 1, 25 november 2026: niet goed genoeg.** Een gewone uitsnede van 172 bij 230 pixels.
2. **Proef 2, 30 november 2026: de goede richting.** Dezelfde uitsnede op 600 bij 800 pixels, in een milde stripstijl. De iconen staan in `photos/proef-strip/`.
3. **Proef 3, 30 november 2026: vastgelegd.** Extremer en recht gezet, met het rechtzetten en de stripfilters van stap 2. Het script `strip2.py` en de iconen staan in `photos/proef-strip-2/`, buiten git.
4. **Nog te doen: Marc.** Laat hem de vijf stripflessen van proef 3 naast zijn foto's zien. Herkent hij ze niet, of past het volgens hem niet bij de club, dan wordt er niets gebouwd en komt dat bij onderwerp 24.

Het script, het model en de iconen blijven buiten de repository, net als de foto's.

## 1. Regels: `app/src/icoon.ts`

Puur rekenwerk zonder model, zodat het te testen is met een verzonnen masker.

- `vakVanDeFles(masker, breedte, hoogte)`: uit een masker van 0 tot 255 het kader van de fles bepalen.
- Drie keuringen, met dezelfde grenzen als de proef van onderwerp 18:
  - **Meer dan één fles:** tel de flessen bij de hals, op een vaste hoogte, omdat flessen die elkaar raken anders als één tellen.
  - **De fles raakt de rand** van de foto.
  - **Te klein:** de fles is lager dan 600 pixels.
- Wat onder de voet uitsteekt, zoals een houder, valt weg.
- `plaatsInVak(kader)`: de fles in een vak van 3:4, met de voet op een vaste lijn en 85 procent van de hoogte. Dezelfde maten als onderwerp 18, zodat het later één stijl kan worden.
- Een afgekeurde foto geeft een reden in de je-vorm voor Marc, zoals "Er staat meer dan één fles op de foto".

Tests in `app/src/icoon.test.ts`, met vitest: één fles, twee flessen die elkaar raken, een fles tegen de rand, een te kleine fles, een houder onder de voet, en een leeg masker. Zet de grenzen ook in `tests/gedeeld/regels.json`, zodat een latere controle in Python dezelfde grenzen gebruikt.

## 2. Vrijmaken: `app/src/vrijmaken.ts`

- `onnxruntime-web` met een vaste versie in `app/package.json`. Meld in de PR de bekende kwetsbaarheden en de licentie, MIT.
- Het model u2netp, ongeveer 5 MB, Apache-2.0, en de WASM-bestanden van `onnxruntime-web` staan in `app/public/model/` en komen van de eigen CloudFront, niet van een CDN. Vermeld de herkomst en de licentie van het model in een `LEESMIJ` in die map.
- De module laadt alleen met `import()` in beheer, zodat leden het model en de WASM nooit binnenhalen. Controleer met `npm run build` dat het in een eigen stuk zit.
- `maakIcoon(bestand)`: verkleinen tot de maat van het model, het masker berekenen, de regels van stap 1, uitsnijden uit de verkleinde foto van hoogstens 1600 pixels, rechtzetten, de stripfilters toepassen, en wegschrijven als doorzichtige PNG of WebP via een canvas. Geeft het icoon of een reden.
- **Rechtzetten**, in `app/src/strip.ts`, op het uitgeknipte icoon van 600 bij 800 pixels:
  1. Bepaal de as: de rijen van de romp (breder dan 80 procent van de breedste rij), en een rechte lijn door hun middens. Draai de fles zodat die lijn verticaal staat.
  2. Snij opnieuw bij en zet de fles in het vak: 85 procent hoog, voet op de lijn, midden.
  3. Elke rij op de middenlijn. Rijen onder de schouder die breder zijn dan 60 procent van de rompbreedte, worden even breed als de romp: het 95e percentiel van de rijbreedtes. Maak de doelbreedte glad met een mediaan over 25 rijen en rek elke rij daarnaar op.
  4. Snij opnieuw bij en zet de fles opnieuw in het vak.
- **Stripfilters**, ook in `app/src/strip.ts`, op de pixels van een canvas en zonder model. Zet ze over uit `strip2.py` van proef 3, met dezelfde waarden:
  1. De rand van de fles glad met een modusfilter van 9 pixels op het masker.
  2. Twee keer een mediaanfilter van 7 pixels.
  3. Donker glas lichter: elke kleurwaarde v wordt 255 × (v / 255)^0,55. De tint blijft.
  4. Verzadiging × 1,7 en contrast × 1,25.
  5. Terug naar acht kleuren uit de fles zelf, zonder dithering. De proef gebruikte median cut. Een eenvoudige k-means op de pixels van de fles mag ook, als het resultaat er hetzelfde uitziet.
  6. Een modusfilter van 11 pixels tegen losse spikkels.
  7. Celschaduw: per rij het rechterdeel vanaf 68 procent van de breedte, alle kleuren × 0,62, met een harde rand.
  8. Inktlijnen (`#100c0a`), vijf pixels breed, waar twee vlakken meer dan 20 verschillen in helderheid. Alleen binnen de fles.
  9. Glans: twee harde witte strepen, van 15 tot 27 procent en van 33 tot 37 procent van de breedte vanaf links, van 6 tot 92 procent van de hoogte.
  10. Een inktlijn van ongeveer tien pixels om de hele fles.
- Rechtzetten en filters zijn puur rekenwerk op een `Uint8ClampedArray`. Test ze met vitest op een klein verzonnen beeld:
  - dezelfde invoer geeft hetzelfde icoon
  - een schuine verzonnen fles komt recht
  - het aantal kleuren in de fles is hoogstens acht, plus inkt en wit
  - buiten de fles blijft alles doorzichtig
- Op een gewone telefoon hoogstens enkele seconden. Toon intussen dat er aan het icoon gewerkt wordt; Marc kan doorgaan met nakijken.

## 3. Scherm: `NieuweFles` in `Beheer.tsx`

- Na de stap `foto` start `maakIcoon` in de achtergrond.
- In de stap `na` staat het icoon naast de grote foto, op de kaart waarop leden het zien. Lukte het niet, dan staat er de reden en de duim zoals nu.
- Een nieuwe foto maakt een nieuw icoon. Er is geen knop om alleen het icoon te verwijderen; dat hoeft niet, want zonder icoon werkt alles.
- Ruim de `blob:`-URL van het icoon op zoals die van de foto, in [staat.tsx](../../app/src/staat.tsx) bij het opslaan.

## 4. Tonen

- [types.ts](../../app/src/types.ts): `icoon?: string` naast elke `foto`.
- [Foto.tsx](../../app/src/onderdelen/Foto.tsx): `Duim` krijgt `icoon`. Is het er, dan `object-fit: contain` op de kaart, en anders de duim van nu.
- Alle kleine plekken gebruiken al `Duim`: [Aanbod.tsx](../../app/src/schermen/Aanbod.tsx), [Bon.tsx](../../app/src/onderdelen/Bon.tsx), [MijnBestelling.tsx](../../app/src/schermen/MijnBestelling.tsx) en [Beheer.tsx](../../app/src/schermen/Beheer.tsx). Geef daar `icoon` mee.
- De kavel in [Bieding.tsx](../../app/src/schermen/Bieding.tsx) gebruikt een eigen `img`: daar ook het icoon als het er is.
- Niet aanpassen: `.foto-kop` op de wijnpagina, `.feed-foto` en de poster van de veiling.
- [app.css](../../app/src/stijl/app.css): een klasse `.duim.icoon` met `object-fit: contain`. Achter de fles komt een kaart met de gloed uit proef 1: een radiaal verloop van ongeveer `#5a5550` in het midden naar `#1c1c1c` aan de rand, als CSS, niet in het bestand.
- [voorbeeld.ts](../../app/src/voorbeeld.ts): geen iconen van echte flessen. Laat de voorbeeldwijnen zonder icoon, of maak één icoon van een voorbeeldfoto in `app/public/voorbeeld/`.

## 5. Aanbod

In [handlers/aanbod.py](../../functions/wijnclub/handlers/aanbod.py) komt `icoon` in `WIJN_VELDEN`, en in [domein/bieding.py](../../functions/wijnclub/domein/bieding.py) naast `foto`. Werk de tests bij.

## 6. Documenten, in dezelfde PR

- [bouwspecificatie.md](../bouwspecificatie.md):
  - Hoofdstuk 2: `icoon` bij `wijnen`.
  - Bij Uploads zijn een risico: het icoon wordt in de browser gemaakt, volgt dezelfde regels als de foto, en gaat via dezelfde uploadlink in dezelfde map. **Open punt:** het icoon is een doorzichtige PNG of WebP, maar de foto wordt opnieuw als JPEG weggeschreven, een uploadlink is voor één bestand van één type, en uploads gaan naar een eigen bucket (Uploads zijn een risico in hoofdstuk 5 van de [bouwspecificatie](../bouwspecificatie.md)); `domein/uploads.py` kent nu alleen de soort `foto`. Beslis bij de bouw hoe het icoon daarin past.
  - Hoofdstuk 8: wat gebouwd is.
- [design-v4/DESIGN.md](../../design-v4/DESIGN.md): de duim met een icoon, en zonder icoon zoals nu.
- [Roadmap](../roadmap.md), onderwerp 24: "gebouwd in het prototype".
- Verwijder dit bouwplan.

## Niet in deze sessie

- De grote foto. Die blijft zoals Marc hem maakt.
- Uploaden naar S3. Dat komt in week 4 voor de foto, en het icoon gaat dan mee.
- Onderwerp 18: pakshots, schaduw en een vaste achtergrond voor de grote foto.
- Uitrollen. Geen `cdk deploy`.

## Controleren

```bash
cd app && npm ci && npm test && npm run build
```

```bash
source .venv/bin/activate && pytest
```

Daarna in de browser, op telefoonbreedte:

1. Voeg een nieuwe fles toe met een voorbeeldfoto en kijk het icoon na.
2. Voeg een foto toe met twee flessen en kijk of de reden verschijnt.
3. Bekijk het aanbod, de bon en de veiling met en zonder icoon.
4. Controleer in het netwerkverkeer dat een lid het model niet laadt.

## Parallel met andere worktrees

Dit plan raakt `types.ts`, `Foto.tsx`, `app.css`, `Aanbod.tsx`, `Bon.tsx`, `MijnBestelling.tsx`, `Bieding.tsx`, `Beheer.tsx`, `staat.tsx`, `app/package.json`, `handlers/aanbod.py`, `domein/bieding.py` en de bouwspecificatie. Het raakt geen bestanden in `infra/`.

- **Niet tegelijk met** ander werk aan het nakijkscherm (`NieuweFles` in `Beheer.tsx`): onderwerp 16 van de [roadmap](../roadmap.md), stap A (kenmerken per wijn; gebouwd, het bouwplan 16A is daarmee verdwenen), het etiket en de tekstvoorstellen van week 4, en onderwerp 18.
- **Liefst niet tegelijk met** werk aan het aanbod: de nieuwe vorm van `GET /api/aanbod` in week 5, en onderwerp 17.
- **Wel tegelijk met** onderwerp 20, stap A van onderwerp 19, en alles in `domein/` met een eigen bestand.
