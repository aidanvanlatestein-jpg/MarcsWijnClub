# Bouwplan: de avond, bestellen en betalen

Gemaakt op 30 november 2026. Dit plan bouwt week 5 van de [planning](../../pilotplan-marcs-wijnclub.md#planning): de avond van aankondigen tot sluiten, bestellen met de houdtijd van 15 minuten, meteen betalen via Mollie in testmodus, de bon laten vervallen, en de web-app die dit echt doet in plaats van het na te spelen. De regels staan al in de [bouwspecificatie](../bouwspecificatie.md): hoofdstuk 2 (tabellen), 3 (levensloop) en 5 (aanroepen). Het meeste van `domein/bestelling.py` is gebouwd en getest. Dit plan voert die regels uit.

Het plan heeft drie delen. Elk deel is een eigen sessie in een eigen worktree en een eigen PR, en ze komen na elkaar. Is een deel gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dat deel uit dit bestand. Na deel 3 verdwijnt het hele bestand.

| Deel | Wat | Na |
| --- | --- | --- |
| 1 | De avond: plannen, aankondigen, beginnen, op tafel, de feed, sluiten, `GET /api/aanbod` in de nieuwe vorm, taken in EventBridge Scheduler | [Naden](naden-voor-de-koppeling.md) en 1A (gebouwd) |
| 2 | Bestellen en betalen: `POST /api/bestellingen`, Mollie, de melding, de taak voor verlopen, je bestellingen, de tijdlijn | Deel 1 |
| 3 | De web-app aan de API: pollen, bestellen, betalen, de bon, je bestellingen, Marcs knoppen op de avond | Deel 2, [inloggen](inloggen-cognito.md), [leden en profiel](leden-en-profiel.md) |

De veiling (week 6) valt erbuiten, net als meldingen, namens een lid, afleveren en de signalen (week 7). Elk krijgt een eigen plan.

## Gekozen op 30 november 2026

Aidan bevestigde er vier op 30 november 2026: Mollie zonder pakket, het adres van de site in SSM, eerder beginnen en de foutcodes van hoofdstuk 5. De melding rechtstreeks naar API Gateway en de begrenzing zijn bouwkeuzes.

- **Mollie zonder pakket.** De functies praten met de API van Mollie (v2) via `urllib` uit de standaardbibliotheek, in één klein bestand `functions/wijnclub/mollie.py`. Het gaat om twee aanroepen: een betaling aanmaken en een betaling ophalen. Zo komt er geen Lambda-laag terug na 1A, en geen pakket met afhankelijkheden om bij te houden. Het officiële pakket `mollie-api-python` is daarom niet gekozen.
- **De melding van Mollie gaat rechtstreeks naar API Gateway,** niet via CloudFront. De `webhookUrl` is `https://<api-domein>/api/webhooks/mollie`. Dat domein kent de API-stack al (`ApiStack.domein`).
- **Het adres van de site** voor de `redirectUrl` (`https://<cloudfront>/#/bon/{bestellingId}`) staat in een SSM-parameter `/wijnclub/<omgeving>/site-adres`. De webstack schrijft hem; de functie leest hem één keer per opstart. Een omgevingsvariabele kan niet: de webstack hangt al af van de API-stack, dus andersom geeft een kring. Het recht op de parameter gaat op naam, niet via een verwijzing tussen de stacks.
- **Marc kan de avond eerder beginnen.** Het prototype heeft de knop "Begin de avond", maar hoofdstuk 3 kent alleen de taak op `openVan`. Daarom staat `PUT /api/beheer/lijsten/{lijstId}` met `status` `open` toe vanuit `aangekondigd`, en zet hij `openVan` op nu. De taak op `openVan` doet daarna niets meer, door zijn voorwaarde. Pas hoofdstuk 3 en 5 hierop aan in deel 1.
- **De foutcodes van hoofdstuk 5 gaan naar de web-app.** Dit lost het open punt "Foutcodes: document en code verschillen" in hoofdstuk 9 op. De web-app krijgt `ongeldige_regels`, `uitverkocht`, `niet_op_tafel`, `avond_dicht` en `fout`. De preciezere codes uit `domein/bestelling.py` (`geen_regels`, `dubbele_wijn` en zo verder) blijven bestaan, maar gaan alleen naar het logboek. `interne_fout` wordt `fout`. Pas hoofdstuk 5 en `contract/fout.schema.json` aan in deel 1, en `handlers/aanbod.py` ook.
- **De begrenzing van de API gaat in deel 1 naar 50 per seconde, met een piek van 100.** Met 30 leden die pollen is 20 te krap (hoofdstuk 9, Live bijwerken). De melding van Mollie krijgt een eigen, lage grens op de route: 5 per seconde, piek 10 (punt C2). Een grens per lid voor bestellen (punt B4) zit niet in dit plan.

## Voorwaarde en vooraf

- **Naden en 1A zijn samengevoegd.** Deel 1 bouwt op `contract/` en de xfail-test op het aanbod uit de naden. Na 1A is de laag met `anthropic` weg uit `api_stack.py`. Begin pas daarna: beide plannen raken `api_stack.py`.
- **Aidan doet dit zelf, niet de bouwsessie:**
  - Vóór deel 2: de testsleutel van Mollie (`test_…`) als platte tekst in Secrets Manager zetten, onder `wijnclub/test/mollie-api-sleutel` (`Omgeving.mollie_geheim` bestaat al). In `prod` komt nooit een testsleutel, en in `test` nooit een live-sleutel. De sleutel komt nergens in de repository, het logboek of de chat.
  - Bij welk Mollie-account de testsleutel hoort: volgens het plan is dat Marcs account (de poort "Marc akkoord, Mollie-account" vóór week 5). Zonder sleutel werkt deel 2 ook, behalve het starten van een betaling: de tests gebruiken een nagebootste Mollie.
  - De uitrol naar `test` en de proef met de testbetaalpagina van Mollie, na elk deel. Geen `cdk deploy` vanuit de bouwsessie.

### Nazoeken vóór deel 2

Deze feiten over Mollie zijn niet letterlijk nagelezen. Zoek ze op in de documentatie van Mollie en zet ze in de tabel "Nagezocht" in hoofdstuk 1:

- de velden van een betaling aanmaken: `amount` (`currency`, `value` als tekst met twee decimalen, die `geld.naar_mollie` al maakt), `description`, `redirectUrl`, `webhookUrl`, `method` `ideal`, en waar de betaalpagina in het antwoord staat (`_links.checkout.href`);
- of Mollie een kop `Idempotency-Key` ondersteunt bij het aanmaken. Zo ja, gebruik `<bestellingId>#<poging>`, dan maakt een herhaalde aanroep geen tweede betaling. Dit lost het open punt "Dubbele betaling voorkomen" op;
- hoe een terugbetaling in het antwoord van een betaling staat, bijvoorbeeld `amountRefunded`. De status blijft dan `paid`, en `besluit_na_melding` krijgt `terugbetaald` mee;
- of de testmodus de melding naar een openbaar adres stuurt zoals de live-modus, en hoe je op de testbetaalpagina kiest tussen `paid`, `failed`, `canceled` en `expired`.

## Deel 1: de avond

### 1.1 Regels: `domein/avond.py`

Zonder AWS, met tests in `tests/functions/test_avond.py`.

- **Overgangen** zoals het diagram in hoofdstuk 3: `concept` → `aangekondigd` → `open` → `gesloten`, plus eerder beginnen (zie de keuzes hierboven) en eerder sluiten. Elke overgang wordt een voorwaardelijke `UpdateItem` op de huidige status, zodat een taak die later of dubbel afgaat niets doet.
- **Momenten:** `openVan` vóór `openTot`, en bij aankondigen ligt `openVan` minstens een minuut in de toekomst. Anders volgt `ongeldig_moment`. De controle op `veilingBegin` en `eindtijd` komt met de veiling.
- **De levering van een lijst** gebruikt `bestelling.valideer_lijst_levering`, die al bestaat.
- **Op tafel:** alleen bij een open avond, en alleen een wijn van die avond met soort `vast` zonder `opTafelSinds`. Zet `opTafelSinds` en `partij` (de voorraad op dat moment), en schrijft een `wijn`-rij in `feed`, in één transactie.
- **Een rij in de feed:** `tijdstipId` is `<tijdstip>#<6 willekeurige tekens>`. Nooit een `lidId` of naam. Een `bericht` is hoogstens 280 tekens, op één regel, zonder link.
- **Het aanbod opbouwen** is één pure functie: lijst, wijnen, feedrijen, veiling, het lid en `sinds` erin, en de vorm uit hoofdstuk 5 en `contract/aanbod.schema.json` eruit.
  - Bij `aangekondigd` alle wijnen die klaarstaan; daarna alleen wat op tafel staat of stond.
  - De veiling via het bestaande `bieding.openbaar()`. `biedlog` blijft een lege lijst tot het plan voor de veiling.
  - `herinnerMij` is `false` tot de meldingen in week 7.
  - Met `sinds` alleen de nieuwe feedrijen, maar wel de actuele voorraad en stand.

### 1.2 Tabellen: `feed`

Een nieuwe tabel in `data_stack.py`: `feed`, met sleutel `lijstId` + `tijdstipId`, zoals hoofdstuk 2. Daar komt niets bij en er verandert geen sleutel. `tests/infra/test_stacks.py` legt de sleutel vast. De integratietests maken de tabel uit het sjabloon.

### 1.3 Aanroepen

| Aanroep | Handler | Let op |
| --- | --- | --- |
| `GET /api/aanbod` en `?sinds=` | `handlers/aanbod.py` | Nieuwe vorm. De avond: één query op `status-index` voor `open`, dan `aangekondigd`, en anders de laatste `gesloten` (aflopend, `Limit` 1). De feed: één query met `tijdstipId >= sinds` |
| `GET /api/beheer/lijsten`, `GET /api/beheer/lijsten/{lijstId}` | `handlers/beheer_lijsten.py` | Ook `concept`. De tellers komen in deel 2 |
| `POST /api/beheer/lijsten`, `PUT /api/beheer/lijsten/{lijstId}` | `handlers/beheer_lijsten.py` | Aankondigen zet de taken (1.4). `409` als er al een avond aangekondigd of open is |
| `POST /api/beheer/lijsten/{lijstId}/feed` | `handlers/beheer_lijsten.py` | |
| `POST /api/beheer/wijnen`, `PUT /api/beheer/wijnen/{wijnId}` | `handlers/beheer_wijnen.py` | Alleen soort `vast` in dit deel. `letter` en `volgorde` geeft de app. Nog geen `foto`: die verwijst naar een `uploadId` uit het etiket (gebouwd, zie Uploads zijn een risico in hoofdstuk 5 van de [bouwspecificatie](../bouwspecificatie.md)). Neemt de wijn een foto over, controleer dan de foto zoals daar staat: `is_upload_id` en `herken_type` uit `domein/uploads.py` |
| `POST /api/beheer/wijnen/{wijnId}/op-tafel` | `handlers/beheer_wijnen.py` | |

- **Eén controle voor beheer** (punt C3): `antwoord.vereis_beheer(event)`, die elke beheerhandler als eerste aanroept. Elke route onder `/api/beheer` krijgt een test waarin een gewoon lid `403` met `geen_toegang` krijgt.
- Elke aanvraag en elk antwoord krijgt een schema in `contract/`, getoetst in `tests/contract/`. Haal de xfail-markering van het aanbod weg: de test moet nu slagen.
- Sluiten met `status` `gesloten` schrijft "Marc sloot de avond" in de feed. De controle `veiling_loopt` komt met de veiling.

### 1.4 Taken: EventBridge Scheduler

- **Eén schemagroep per omgeving,** `wijnclub-<omgeving>`, en één rol die alleen `lambda:InvokeFunction` mag op de functie `Taak`.
- **Bij aankondigen** maakt de handler twee eenmalige taken: `<lijstId>-open` op `openVan` en `<lijstId>-sluit` op `openTot`, met `at(...)` in UTC en `ActionAfterCompletion` `DELETE`. Wijzigt Marc daarna de tijden, dan zet dezelfde code de taken opnieuw (bijwerken, of aanmaken als ze er niet zijn). Dit is de enige plek die taken voor een avond maakt, zoals hoofdstuk 3 zegt.
- **De functie die taken zet,** krijgt `scheduler:CreateSchedule`, `UpdateSchedule` en `DeleteSchedule` alleen op die groep, en `iam:PassRole` alleen op die ene rol.
- **`handlers/taak.py`** krijgt `{ "soort": "open" | "sluit", "lijstId": … }` en voert de overgang uit met de voorwaarde op de status. Zo doet een taak die te laat of twee keer afgaat niets. Het melden aan leden (`begin`) komt met de meldingen.
- `boto3` in de runtime kent de client `scheduler`. Er komt geen pakket bij.

### 1.5 De stack

- Nieuwe functies in `api_stack.py`, elk met alleen de rechten die hij nodig heeft. `aanbod` krijgt leesrecht op `feed` erbij.
- De begrenzing gaat naar 50 per seconde, met een piek van 100.
- Stacktests voor de nieuwe routes, de autorisatie op elke route, de rechten van de rol en de schemagroep.

### 1.6 Tests van deel 1

- **Domein:** elke overgang, ook de verboden; momenten; op tafel; feedrijen zonder persoonsgegevens; het aanbod per status en met `sinds`.
- **Integratie (moto):** aankondigen terwijl er al een avond open is (`409`); dezelfde taak twee keer; op tafel zetten bij een gesloten avond; het aanbod met feed en `sinds`. Moto kent EventBridge Scheduler; lukt dat niet, boots de client dan na met de `Stubber` van botocore.
- **Contract:** het aanbod past bij het schema, ook in elke status.

## Deel 2: bestellen en betalen

### 2.1 De bestaande regels aanvullen: `domein/bestelling.py`

- **De prijs komt uit de opslag,** nooit uit de aanvraag. De handler leest de wijnen eerst (sterk consistent) en zet `naam` en `prijs` op de regels.
- **Op tafel:** de voorwaarde per wijn in `reserveer_transactie` krijgt `attribute_exists(opTafelSinds)`. Die controle ontbreekt nu.
- **De laatste fles:** geeft een regel de wijn op 0, dan wordt de voorwaarde `voorraad = :aantal`. Dezelfde transactie zet dan `opSinds` en schrijft "de … is op" in `feed`. Anders wordt de voorwaarde `voorraad > :aantal`. Faalt een voorwaarde, dan leest de handler de wijnen opnieuw. Is er echt te weinig, dan volgt `uitverkocht`; anders probeert hij het opnieuw, samen hoogstens drie keer, zoals bij een botsing in de tijd. Pas `uitverkocht()` hierop aan, en onderscheid `niet_op_tafel` van `avond_dicht`.
- **Verlopen:** kwam een wijn door de vervallen bon weer boven 0, dan wist `verloop_transactie` `opSinds` en schrijft hij "de … is weer te bestellen" in `feed`.
- **De tijdlijn:** een functie die een rij maakt (`stap`, `poging`, `mollieStatus`, `vervaltOp` na 180 dagen), zonder `lidId`, naam, adres of bedrag. Hoofdstuk 3 noemt de stappen.

### 2.2 Mollie: `functions/wijnclub/mollie.py`

- `maak_betaling(bestelling, poging) -> (id, betaalUrl)` en `haal_betaling(id) -> (status, terugbetaald)`.
- **Vaste adressen:** alleen `https://api.mollie.com/v2/payments` en `/v2/payments/{id}`. Een `id` komt uit een melding van buiten, dus eerst het patroon `^tr_[A-Za-z0-9]{1,32}$` controleren, en pas daarna in het pad zetten. Zo kan een melding de functie niet laten verbinden met een ander adres. *Let op: een URL met invoer van buiten aan de serverkant is een SSRF-risico; het patroon en de vaste host zijn de maatregel, met een test.*
- **Time-out:** 5 seconden per aanroep. Geen herhaling binnen dezelfde aanroep; de taak voor verlopen vraagt de status later toch zelf op.
- **De sleutel** staat in Secrets Manager, één keer gelezen per opstart. Alleen de vier functies die Mollie aanroepen, krijgen leesrecht op dat ene geheim.
- **`description`:** "Wijnclub, bon <eerste 8 tekens van het bestellingId>". Er komt geen naam van een lid in, want de omschrijving staat op het bankafschrift. Vraag Marc of hij een andere tekst wil. Dat is een label, geen tekst in zijn stem.
- **Het logboek:** bij een fout alleen de HTTP-status en het veld `title` uit het antwoord van Mollie, nooit de sleutel of het hele antwoord.
- De tests bootsen `urllib` na. Er gaat nooit een aanroep naar Mollie in `pytest`.

### 2.3 Aanroepen

| Aanroep | Handler | Let op |
| --- | --- | --- |
| `POST /api/bestellingen` | `handlers/bestellen.py` | Zoals "Bestellen van de lijst" in hoofdstuk 3. Leest het lid voor `geen_adres` en `niet_bevestigd`. Bewaart `leveringVoorkeur` op het lid met `attribute_exists(lidId)`, zodat er geen halve rij in `leden` ontstaat |
| `GET /api/bestellingen/{id}` | `handlers/bestellingen.py` | Alleen een eigen bestelling, anders `404` |
| `POST /api/bestellingen/{id}/terug` | `handlers/bestellingen.py` | Hoogstens één `terug-van-betalen` per betaalpoging |
| `POST /api/mijn/betalingen` | `handlers/betalen.py` | `mag_betalen`, dan Mollie, `betalingen`, `betaalpogingen` |
| `GET /api/mijn/bestellingen` | `handlers/bestellingen.py` | Via `lid-index`, voor de laatste avond |
| `POST /api/webhooks/mollie` | `handlers/mollie_melding.py` | Zonder token, met een eigen lage grens. Altijd `200` |
| Taak, elke minuut | `handlers/verlopen.py` | Zoals "Verlopen" in hoofdstuk 3, via `betaal-index` |

- **De melding van Mollie:** het formulier bevat alleen `id`. Controleer het patroon, zoek de bestelling op in `betalingen`, haal de status op bij Mollie, en laat `besluit_na_melding` beslissen. Bij `betaald` komt "een lid nam 2 × …" in de feed, met de `korteNaam`. Bij `controleNodig` komt er een vaste regel in het logboek (`signaal=controle-nodig`, met alleen het `bestellingId`); het alarm in CloudWatch komt met de alarmen in week 7.
- **De taak voor verlopen** draait elke minuut via een vaste taak in EventBridge Scheduler, in dezelfde groep. Een bestelling namens een lid en de herinnering na 24 uur horen bij week 7.
- `GET /api/beheer/lijsten` krijgt de tellers: verkochte flessen, aantal bonnen en het betaalde bedrag.
- Elke aanvraag en elk antwoord krijgt een schema in `contract/`.

### 2.4 De stack

- Een nieuwe tabel `tijdlijn` (`bestellingId` + `tijdstipId`, TTL op `vervaltOp`).
- De route `POST /api/webhooks/mollie` zonder autorisatie, en met de grens op de route. Een stacktest legt vast dat dit de enige route zonder autorisatie is.
- De SSM-parameter met het adres van de site, geschreven in `web_stack.py`.
- Leesrecht op het geheim van Mollie alleen voor `bestellen`, `betalen`, `mollie_melding` en `verlopen`.

### 2.5 Tests van deel 2

- **Domein:** de prijs uit de opslag, de laatste fles, op tafel, `niet_op_tafel` en `avond_dicht`, opnieuw proberen, de tijdlijnrij zonder persoonsgegevens.
- **Integratie (moto):** twee leden kopen samen meer dan er is; de laatste fles met "is op"; dezelfde sleutel twee keer; verlopen met de voorraad terug en "weer te bestellen"; dezelfde melding twee keer; dubbel betaald; betaald na verlopen.
- **Mollie, nagebootst:** geen sleutel, time-out, een `id` met een verkeerd patroon (geen aanroep), een onbekend `id` (`200`, gelogd).
- **Logboek:** geen e-mailadres, adres, naam of bedrag per lid in de regels die een test opvangt.

## Deel 3: de web-app aan de API

Na deel 2, na [inloggen](inloggen-cognito.md) (`api.ts`, `apiBron`) en na [leden en profiel](leden-en-profiel.md) (de bevestiging van 18 jaar, anders geeft bestellen `403`).

- **`apiBron`** krijgt `aanbod`, `bestel`, `startBetaling`, `mijnBestellingen` en de bon (`bestelling`, `terug`). De voorbeeldbron blijft de standaard; de vlag in `config.json` kiest.
- **Pollen:** elke 3 seconden zolang `document.visibilityState` `visible` is, met `sinds` het `tijdstip` van de laatste rij. De app laat rijen vallen waarvan ze de `tijdstipId` al kent. Bij terugkomst in de app vraagt ze meteen. Eén plek, een hook `usePollen`.
- **Betalen:** na `201` stuurt de app het lid naar `betaalUrl`, met `window.location.assign`. Op `#/bon/{id}` roept ze één keer `terug` aan en vraagt ze daarna elke 3 seconden de status, tot die niet meer `open` is of er 2 minuten voorbij zijn. Daarna toont ze open met Betaal, betaald, niet betaald of vervallen, zoals het prototype nu.
- **Fouten** toont de app in de je-vorm, met de bestaande meldingen. `uitverkocht` noemt welke wijn op is.
- **Marcs knoppen op de avond** gaan via de bron: begin de avond, zet op tafel, een bericht, sluit de avond, een nieuwe wijn klaarzetten, de avond wijzigen. Het scherm om een avond te plannen is niet getekend in design-v4. Gebruik wat het prototype heeft (`wijzigLijst`) en bouw geen nieuw scherm.
- `bestelduur` meten van het openen van het aanbod tot de tik op Betaal, en meesturen.
- **Tests:** vitest voor `usePollen` (zichtbaar en onzichtbaar, dubbele rijen) en de bon na terugkomst. In `tests/web` de stroom bestellen, betalen, terug en betaald, met de API onderschept door Playwright, in Chromium en WebKit op telefoonformaat. De bestaande browsertests blijven tegen de voorbeeldbron draaien.

## Documenten, per deel in dezelfde PR

- [bouwspecificatie.md](../bouwspecificatie.md):
  - **Hoofdstuk 1:** de feiten over Mollie onder "Nagezocht" (deel 2).
  - **Hoofdstuk 3 en 5:** eerder beginnen; de `webhookUrl` rechtstreeks naar API Gateway; de SSM-parameter; de foutcodes (deel 1).
  - **Hoofdstuk 7:** de nieuwe handlers, `mollie.py`, `domein/avond.py`, de schemagroep en de begrenzing.
  - **Hoofdstuk 8:** zet de rijen op Gebouwd: de avond, het aanbod in de nieuwe vorm, taken, lijst sluiten, de koppeling met Mollie, de tijdlijn (zonder signalen), en de web-app.
  - **Hoofdstuk 9:** haal "Foutcodes: document en code verschillen" weg (deel 1). Werk "Dubbele betaling voorkomen" en "Live bijwerken" bij.
- [Pilotplan](../../pilotplan-marcs-wijnclub.md), onder Testen: de integratietests van deel 2 als gebouwd.
- Haal het gebouwde deel uit dit bestand; na deel 3 verdwijnt het hele bestand.

## Niet in dit plan

- De veiling: openen, bieden, de hamer, de taken op `veilingBegin` en `eindtijd`, en `veiling_loopt` (week 6, een eigen plan).
- Meldingen en e-mail: `aankondiging`, `begin`, `nog-beschikbaar`, de herinnering na 24 uur en het bericht aan Marc (week 7).
- Namens een lid, de betaallink, afleveren, de afleverlijst en "ik ben onderweg" (week 7).
- De signalen en "Vraagt aandacht" (week 7). Deel 2 schrijft alleen de tijdlijn.
- Een grens per lid op bestellen (punt B4), WAF en de alarmen in CloudWatch.
- Twintig echt gelijktijdige bestellingen tegen de teststack, en de handtest op echte telefoons.
- Een bestelling annuleren door Marc (open punt in hoofdstuk 9).
- Uitrollen. Geen `cdk deploy`, en geen live-sleutel van Mollie.

## Controleren

```bash
source .venv/bin/activate && ruff check . && pytest
```

```bash
cd app && npm ci && npm test && npm run build
```

```bash
cd infra && npx aws-cdk@2.1149.0 synth -c afzender_email=noreply@voorbeeld.nl
```

Op Python 3.10 of hoger, zoals de pipeline:

```bash
mypy && WIJNCLUB_INTEGRATIE=verplicht pytest --cov=wijnclub --cov-fail-under=95
```

Bewijs dat de vangnetten werken. Elke wijziging hieronder moet een test laten falen; zet ze daarna terug:

| Tijdelijke wijziging | Moet laten falen |
| --- | --- |
| De prijs uit de aanvraag overnemen in plaats van uit de opslag | Domein- en handlertest bestellen |
| `attribute_exists(opTafelSinds)` weghalen | Integratietest op tafel |
| De laatste fles zonder `opSinds` | Integratietest laatste fles |
| `vereis_beheer` weglaten in één beheerhandler | De `403`-test van die route |
| Autorisatie weghalen van een andere route dan de melding | Stacktest |
| Een `lidId` in een feed- of tijdlijnrij | Domeintest |
| Een `id` zonder patroon doorgeven aan Mollie | Test van `mollie.py` |

**Na de uitrol door Aidan, in `test`:** plan een avond die over twee minuten begint, en kijk of hij vanzelf opengaat. Zet een wijn op tafel, bestel hem en betaal op de testbetaalpagina:

1. met `paid`: de bon wordt betaald, en "een lid nam" staat in de feed;
2. met `failed`: de bon blijft open en je kunt opnieuw betalen;
3. zonder betalen: na 15 minuten vervalt de bon en komt de voorraad terug.

Sluit daarna de avond en kijk of de taak op `openTot` niets meer doet.

## Parallel met andere worktrees

De drie delen komen na elkaar. Elk deel raakt `api_stack.py`, `tests/infra/test_stacks.py`, `contract/` en de bouwspecificatie. Deel 2 raakt ook `web_stack.py`. Deel 3 raakt `bron.ts`, `staat.tsx`, de schermen voor leden, `Beheer.tsx` en `tests/web`.

- **Niet tegelijk met:**
  - [leden en profiel](leden-en-profiel.md), want dat raakt ook `api_stack.py`;
  - in deel 2: [inloggen](inloggen-cognito.md), want beide raken `web_stack.py`;
  - in deel 3: [beheer op de pc](21-beheer-op-de-pc.md), want dat raakt `Beheer.tsx`.
- **Wel tegelijk met:** deel 1 met [inloggen](inloggen-cognito.md), dat `auth_stack.py`, `web_stack.py` en de app raakt, maar niet `api_stack.py`. Beide raken `tests/infra/test_stacks.py`; dat geeft hoogstens een klein conflict bij het samenvoegen.
