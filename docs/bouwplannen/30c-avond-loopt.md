# Bouwplan 30C: de avond loopt vanzelf

Gemaakt op 20 december 2026. Dit is het bouwplan voor stap C van onderwerp 30 op de [roadmap](../roadmap.md): de wijnen komen op een geplande tijd op tafel, zonder dat Marc ze neerzet. Het is bedoeld voor een eigen sessie in een eigen worktree. Het staat los van het voorstel van [30B](30b-voorstel.md): ook een avond die Marc zelf plande, kan vanzelf lopen.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

## Wat er komt

Bij het aankondigen krijgt elke wijn van de lijst een tijd. Op die tijd zet een taak hem op tafel, met dezelfde transactie als Marcs knop. Marc kan elke wijn eerder neerzetten, een tijd verschuiven of de hele avond zelf doen. Er komt geen tabel, dienst of afhankelijkheid bij.

| Veld | Waar | Waarden | Stand |
| --- | --- | --- | --- |
| `opTafelGepland` | `wijnen`, alleen soort `vast` | UTC-tekst, na `openVan` en vóór `openTot`; optioneel | **Nieuw** |
| `vanzelf` | `lijsten` | `true` of afwezig: of de wijnen van deze avond een tijd krijgen | **Nieuw** |
| `zin` | `wijnen` | Hoogstens 280 tekens (`MAX_BERICHT`), door Marc vooraf geschreven; optioneel | **Nieuw** |

Een avond zonder `vanzelf` werkt zoals nu.

## 0. De poort vooraf

1. **Marc: het open besluit "Zonder Marc op de avond".** In het [pilotplan](../../pilotplan-marcs-wijnclub.md) staat het bij de besluiten als open, bij Marc. Zonder zijn ja wordt hier niets van gebouwd, ook niet achter een schakelaar: het verandert wat een avond is.
2. **De signalen van onderwerp 19, stap A, zijn gebouwd.** Loopt een avond zonder Marc, dan moet een bestelling die misgaat ergens zichtbaar worden.
3. **De start op de roadmap:** Marc keurde vijf voorstellen achter elkaar goed en wisselde per voorstel hoogstens één wijn. Bouwt Aidan dit eerder voor avonden die Marc zelf plant, dan geldt alleen punt 1 en 2.

## 1. Regels: `domein/avond.py` en `app/src/regels.ts`

- **`verdeel(open_van, open_tot, aantal)`**: de tijden waarop de wijnen op tafel komen. De eerste op `openVan`, de volgende op gelijke afstand, en de laatste uiterlijk 30 minuten voor `openTot`, zodat leden hem nog kunnen bestellen. Hele minuten. Bij één wijn: op `openVan`.
- **`controleer_gepland(lijst, wijn, moment)`**: de tijd ligt niet voor `openVan` en niet na `openTot`. Een nieuwe foutcode `tijd_buiten_avond`.
- **`taken_voor`** krijgt een derde soort, `tafel`, met de naam `<lijstId>-tafel-<wijnId>` en de invoer `{"soort": "tafel", "lijstId": …, "wijnId": …}`. **Eerst nagaan:** de naam van een taak in EventBridge Scheduler heeft een maximale lengte. Past `lijstId` met `wijnId` daar niet in, gebruik dan de letter van de wijn.
- **De taak die afgaat** gebruikt `op_tafel_stappen`, met één voorwaarde erbij op de wijn: `opTafelGepland` is niet later dan nu plus een minuut (`MARGE`), zoals `taak_wijziging` dat nu voor openen en sluiten doet. Zo doet een taak niets als Marc de wijn al neerzette, de tijd verschoof of de avond zelf ging doen.
- **De zin.** Heeft de wijn een `zin`, dan schrijft dezelfde transactie hem als `bericht` in de feed, direct na de rij `wijn`.

De gevallen van `verdeel` komen in `tests/gedeeld/regels.json`, voor beide kanten. Tests in [test_avond.py](../../tests/functions/test_avond.py): zes wijnen in tweeënhalf uur, één wijn, een avond korter dan een halfuur, een taak die te vroeg afgaat, een taak voor een wijn die al op tafel staat, en een taak nadat de tijd verschoven is.

## 2. De functie Taak en haar rechten

- [handlers/taak.py](../../functions/wijnclub/handlers/taak.py) krijgt een tak voor `tafel`: de avond en de wijn lezen, `op_tafel_stappen` uitvoeren met `opslag.schrijf`. Een `AvondFout` (`al_op_tafel`, `avond_dicht`) of een gefaalde voorwaarde is "niets te doen", geen fout. Een andere fout gaat terug naar Scheduler, die het opnieuw probeert.
- **Rechten in [api_stack.py](../../infra/wijnclub_infra/api_stack.py).** De functie mag nu alleen `UpdateItem` op `lijsten`. Erbij: `GetItem` op `lijsten` en `wijnen`, en de transactie die `op_tafel_stappen` schrijft, op `lijsten`, `wijnen` en `feed`. Niets anders.
- **De taken zetten.** `wijzig` in [handlers/beheer_lijsten.py](../../functions/wijnclub/handlers/beheer_lijsten.py) zet bij het aankondigen de taken voor openen en sluiten. Bij een avond met `vanzelf` komen de taken `tafel` erbij. De functie mag al taken aanmaken en bijwerken in de eigen groep.
- **Een tijd verschuiven** werkt de taak bij (`UpdateSchedule`). **Een taak weghalen hoeft niet** en de functie heeft er geen recht voor: een taak waarvan de voorwaarde niet klopt, doet niets.
- **Een wijn die Marc tijdens de avond klaarzet,** krijgt geen tijd. Die zet hij zelf op tafel.

Een integratietest in `tests/integratie`: de taak en Marcs knop tegelijk op dezelfde wijn. Eén wint, de ander doet niets, en er staat één rij in de feed. Een test in `tests/infra` op de rechten van de functie.

## 3. Aanroepen

- `PUT /api/beheer/lijsten/{lijstId}` neemt `vanzelf` aan, alleen bij `concept` en `aangekondigd`. Zet Marc het bij een open avond uit ("Ik doe het zelf"), dan wist dezelfde aanroep `opTafelGepland` van de wijnen die nog niet op tafel staan.
- `PUT /api/beheer/wijnen/{wijnId}` neemt `opTafelGepland` en `zin` aan, zolang de wijn niet op tafel staat.
- `GET /api/aanbod` geeft `opTafelGepland` **niet** aan leden. Bij `aangekondigd` zien ze de wijnen zoals nu; wanneer welke komt, blijft van Marc.
- Schema's in `contract/`: `lijst-aanvraag`, `wijn-aanvraag`, `beheer-wijn` en `beheer-lijst`.

## 4. Schermen

- **Plannen** ([Plannen.tsx](../../app/src/schermen/Plannen.tsx)), in de stap Volgorde: een keuze "Ik zet ze zelf op tafel" of "Zet ze op tijd op tafel". Bij de tweede staat achter elke wijn zijn tijd, uit `verdeel`, en kan Marc hem aanpassen. Onder elke wijn een veld "Wat zeg je erbij?", dat leeg mag blijven.
- **De avond** (`BeheerLive` in [Beheer.tsx](../../app/src/schermen/Beheer.tsx)): bij een wijn die klaarstaat "komt om 20:10", de knop Op tafel zoals nu, en bovenaan "Ik doe het zelf".
- **De voorbeeldserver:** `tik` in [voorbeeldserver.ts](../../app/src/voorbeeldserver.ts) zet een wijn op tafel als zijn tijd voorbij is, zoals ze nu de zaal van de veiling opent en sluit. `teDoen` krijgt dezelfde voorwaarde, zodat de klok het merkt.
- **De pagina van Marc** ([Marc.tsx](../../app/src/schermen/Marc.tsx)): één zin dat wijnen op een avond volgens een schema op tafel kunnen komen. De tekst is van Marc; tot hij hem schreef, staat er een voorbeeld dat als voorbeeld gemarkeerd is.
- Het ontwerp tekent dit niet. Aidan levert de stap Volgorde met tijden, of hij volgt de onderdelen die er al zijn.

Browsertest `tests/web/test_avond_vanzelf.py`: een avond plannen met tijden, de klok vooruitzetten en zien dat de wijn op tafel komt met zijn zin, een wijn eerder neerzetten, en "Ik doe het zelf". Daarna `/verify`.

## Regels

- **De taak schrijft nooit een tekst die Marc niet schreef.** Geen bericht van het model in de feed, en geen vaste zin die als Marc leest.
- **Een melding aan Marc bij het begin:** "Je avond loopt. De eerste wijn staat op tafel." Die komt met de meldingen van week 7.
- **Geen wijn op tafel zonder voorraad.** `op_tafel_stappen` leest de voorraad al; een wijn met 0 flessen komt niet op tafel en de taak meldt dat in het logboek, zonder naam of bedrag.

## Documenten, in dezelfde PR

- [Pilotplan](../../pilotplan-marcs-wijnclub.md): het besluit "Zonder Marc op de avond" van open naar besloten, met de datum en wat Marc koos.
- [Bouwspecificatie](../bouwspecificatie.md): hoofdstuk 2 (de drie velden), hoofdstuk 3 (Op tafel, de taken en het open punt "Wanneer op tafel op scherm 17"), de API en hoofdstuk 8.
- [Roadmap](../roadmap.md), onderwerp 30: stap C "gebouwd".
- [schermteksten.md](../schermteksten.md).
- Verwijder dit bouwplan.

## Niet in deze sessie

- De veiling. Die heeft al een eigen begintijd (`veilingBegin`) en eigen taken, in week 6.
- Het voorstel van [30B](30b-voorstel.md) en aankondigen zonder Marc van [30D](30d-vanzelf-plannen.md).
- Een tijd per wijn voor leden, of een melding per wijn. Dat is onderwerp 3 en 16.
- Uitrollen. Geen `cdk deploy`.

## Controleren

```bash
source .venv/bin/activate && pytest
```

```bash
cd app && npm ci && npm run lint && npm test && npm run build
```

```bash
cd infra && npx aws-cdk@2.1149.0 synth -c afzender_email=noreply@voorbeeld.nl
```

Daarna in de browser, op telefoonbreedte:

1. Plan een avond met zes wijnen en "Zet ze op tijd op tafel". Staat de laatste minstens een halfuur voor het einde?
2. Laat de avond lopen en kijk of elke wijn op zijn tijd in de feed komt, met de zin erbij.
3. Zet één wijn eerder op tafel en kijk of hij op zijn geplande tijd niet nog een keer komt.
4. Kies "Ik doe het zelf" en kijk of er daarna niets meer vanzelf gebeurt.
5. Open de avond als lid: je ziet geen tijden.

## Parallel met andere worktrees

Dit plan raakt `domein/avond.py`, `domein/wijnen.py`, `handlers/taak.py`, `handlers/beheer_lijsten.py`, `handlers/beheer_wijnen.py`, `taken.py`, `api_stack.py`, `contract/`, `Plannen.tsx`, `Beheer.tsx`, `Marc.tsx`, `voorbeeldserver.ts` en `regels.json`.

- **Niet tegelijk met** de veiling van week 6: die raakt dezelfde taken en dezelfde functie.
- **Niet tegelijk met** O5 van onderwerp 29, dat de stap Volgorde opheft, en niet met [30B](30b-voorstel.md).
- **Wel tegelijk met** [30A](30a-voorraad-telt.md) deel 1, de ledenschermen en het nakijkscherm van een nieuwe fles.
