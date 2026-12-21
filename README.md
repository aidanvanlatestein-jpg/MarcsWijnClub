# Marcs wijnclub

Een besloten web-app waarin leden van Marcs WhatsApp-groep wijn kopen op een avond bij Marc: van de lijst tegen vaste prijs, of in een veiling van een bijzondere fles.

| Document | Inhoud |
| --- | --- |
| [pilotplan-marcs-wijnclub.md](pilotplan-marcs-wijnclub.md) | Wat er komt, voor wie, de besluiten, planning en succescriteria. Begint met wat je leest om de app opnieuw te bouwen |
| [docs/bouwspecificatie.md](docs/bouwspecificatie.md) | Hoe het in elkaar zit: tabellen, levensloop van een avond en een bestelling, API, indeling |
| [docs/roadmap.md](docs/roadmap.md) | Wat er na de pilot kan komen |
| [docs/beveiliging.md](docs/beveiliging.md) | Verbeterpunten uit de beveiligingsscan van 20 november 2026 |
| [docs/marktonderzoek.md](docs/marktonderzoek.md) | Wie hetzelfde doet, van 19 november 2026 |
| [design-v4/DESIGN.md](design-v4/DESIGN.md) | Het ontwerp sinds 20 november 2026, met de schermen in `design-v4/schermen/`: de specificatie van de schermen. Wat V4 niet tekent, staat in `design-v3/` |
| [docs/pencilontwerp-v5.md](docs/pencilontwerp-v5.md) | De opdracht voor ontwerp V5, het volgende ontwerp, met eigen schermnummers. Tot de schermen er zijn, blijft V4 de specificatie |
| [docs/bouwplannen/](docs/bouwplannen/) | Eén plan per feature die in een eigen worktree wordt gebouwd. Het plan verdwijnt in de PR die de feature bouwt |
| [wijnclub-prototype.html](wijnclub-prototype.html) | Het eerste klikbare prototype, van vóór de ontwerpen. Achterhaald: het klikbare prototype is nu de web-app in `app/` |

## Wat er staat

| Map | Inhoud |
| --- | --- |
| `functions/wijnclub/domein` | De regels zonder AWS: geld, tijd, bestelling en levering, bieding, een bericht herkennen, tekstvoorstellen, kenmerken, de teller voor het taalmodel en de omzetting naar DynamoDB |
| `functions/wijnclub/handlers` | Eén bestand per Lambda-functie. Nu `GET /api/aanbod`, `POST /api/beheer/herken` en `POST /api/beheer/teksten` |
| `infra` | De omgeving als code, in AWS CDK met Python: vier stacks per omgeving, plus `Wijnclub-GitHub` voor de toegang van GitHub |
| `app` | De web-app. Nu een klikbaar prototype van de schermen uit `design-v4`, nog zonder koppeling met de API |
| `tests` | Tests voor de functies en de stacks, integratietests tegen DynamoDB in het geheugen, browsertests, de rooktest en de gedeelde regelgevallen (`gedeeld/regels.json`) |
| `promo` | Filmpjes voor de WhatsApp-groep, met de bron in `promo/bron/`. Geen deel van de app |

Dit is de basis van week 3 uit het plan, plus het prototype en de regels voor herkennen en tekstvoorstellen van week 4, en de regels van week 5 en 6. Hoofdstuk 8 van de bouwspecificatie zegt wat er nog niet is.

## Beginnen

Je hebt Python en Node.js nodig. Python 3.15 is de versie die op Lambda draait.

```bash
python3 -m venv .venv
```

```bash
source .venv/bin/activate
```

```bash
pip install -r requirements-dev.txt
```

Werk je met Claude Code, dan vraagt die de eerste keer of je de projectserver `aws-docs` uit `.mcp.json` toestaat. Die server zoekt alleen in de documentatie van AWS en kan niet bij het account.

## Testen

```bash
pytest
```

De tests draaien lokaal en raken AWS niet. Ze controleren de regels voor bestellen en bieden, de eerste API-functie, en wat de stacks opleveren. De integratietests in `tests/integratie` voeren de transacties uit tegen DynamoDB in het geheugen (moto); die vragen Python 3.10 of hoger en slaan zich op 3.9 over. Op 3.10 of hoger controleert `mypy` ook de typen van de functies.

De web-app heeft eigen unit-tests (vitest), naast de code in `app/src`:

```bash
cd app && npm run lint && npm test
```

Een paar regels staan zowel in `functions/wijnclub/domein` als in `app/src/regels.ts`. De gevallen in `tests/gedeeld/regels.json` toetsen beide kanten; verandert zo'n regel, voeg dan eerst daar een geval toe.

De browsertests in `tests/web` lopen de web-app door op een telefoonscherm van 375 × 667 en 320 × 568 px, in Chromium en in WebKit, de motor van Safari op de iPhone. `test_telefoon.py` meet de eisen uit hoofdstuk 10 van de bouwspecificatie; `test_uitkomsten.py` controleert wat er op het scherm staat: het totaal op de bon, de voorraad en het bod. Ze testen de gebouwde app in `app/dist` en slaan zich over als die of een browser ontbreekt. Is `app/dist` ouder dan de broncode van de web-app, dan falen ze: bouw dan opnieuw. Eenmalig de browsers installeren:

```bash
playwright install chromium-headless-shell webkit
```

Daarna, na elke wijziging in de web-app:

```bash
cd app && npm run build && cd .. && pytest tests/web
```

Eén browser kiezen kan met `WIJNCLUB_BROWSERS=chromium`. De dekking van de functies meet je zoals de pipeline dat doet:

```bash
pytest --cov=wijnclub --cov-report=term-missing:skip-covered --cov-fail-under=95
```

## De web-app lokaal

```bash
cd app && npm ci
```

```bash
cd app && npm run dev
```

Vite toont het adres, standaard `http://localhost:5173`. De web-app is nu een prototype met voorbeeldgegevens in de browser: hij roept de API niet aan en leest `config.json` niet. `npm run build` schrijft naar `app/dist`, en `npm run preview` toont die gebouwde versie. De pipeline bouwt met Node.js 24; er staat geen vaste versie in `app/`.

Ontwerp V10, de ledenschermen als een gesprek met Marc (`design-v10/DESIGN.md`), staat alleen aan in een build met `VITE_V10=aan`, ook in test nog niet. De kenmerken per wijn (licht tot vol) staan uit. Ze staan alleen aan in een build met `VITE_KENMERKEN=aan`. De knop Zoek op het web bij een nieuwe fles (Over deze wijn) staat alleen aan in een build met `VITE_OVER_WIJN=aan`; de uitrol naar test bouwt zo (`test.yml`), productie niet. De voorraad die flessen telt en een prijs draagt (roadmap onderwerp 30, stap A) staat alleen aan in een build met `VITE_VOORRAAD_TELT=aan`, ook in test nog niet. Het voorstel en de huisregels (stap B) staan alleen aan in een build met `VITE_VOORSTEL=aan` én `VITE_VOORRAAD_TELT=aan`. De avond die vanzelf loopt (stap C) staat alleen aan in een build met `VITE_AVOND_VANZELF=aan`. Vanzelf plannen (stap D: Vraag mij eerst of Doe maar, de klok die een voorstel aankondigt en Houd tegen) staat alleen aan in een build met `VITE_VANZELF=aan`, samen met de drie schakelaars van stap A, B en C.

## De omgeving opbouwen zonder uit te rollen

De stack voor de web-app leest `app/dist`. Bouw dus eerst de web-app; zonder `app/dist/index.html` stopt elke `cdk`-opdracht met een melding. Draai `cdk` met de virtuele omgeving actief.

```bash
cd app && npm ci && npm run build
```

```bash
cd infra && npx aws-cdk@2.1149.0 synth -c afzender_email=naam@jouwdomein.nl
```

Dit maakt de sjablonen in `infra/cdk.out` en verandert niets in AWS.

## Voor de eerste uitrol

Uitrollen maakt echte onderdelen aan in AWS en kost geld. Regel eerst dit:

- [ ] Een AWS-account voor de wijnclub. Dat mag een privé-account zijn dat je deelt met je eigen andere projecten; lees dan eerst "Een gedeeld account" hieronder. Test en productie staan er samen in. Zet tweestapsverificatie op de hoofdgebruiker en een budgetalarm van € 20 per maand. In een gedeeld account filter je dat alarm op de tag `project=wijnclub`, die elke stack van de wijnclub krijgt; activeer die tag eerst als kostentag onder Billing, Cost allocation tags. In het huidige account lukt dat niet en is er nog geen alarm; zie punt E1 en E4 in [docs/beveiliging.md](docs/beveiliging.md).
- [ ] De AWS CLI geïnstalleerd, met een profiel `wijnclub` voor dat account. Loopt de toegang via IAM Identity Center, dan maak je het profiel met `aws configure sso --profile wijnclub` en log je in met `aws sso login --profile wijnclub`. Geef het profiel mee aan elke opdracht hieronder, of zet `AWS_PROFILE=wijnclub` in je terminal.
- [ ] Een geverifieerd afzenderadres of domein in Amazon SES, in dezelfde regio. Vraag ook toegang buiten de proefomgeving van SES aan; daarbinnen komt de inlogcode alleen aan op adressen die je zelf hebt geverifieerd.
- [ ] Het afzenderadres bij de hand. Geef het mee met `-c afzender_email=...` en zet het niet in `infra/cdk.json`: de repository is openbaar. De pipeline haalt het uit het geheim `AFZENDER_EMAIL`. Is het adres niet geverifieerd in SES, dan faalt de uitrol van de stack Inloggen.
- [ ] De web-app gebouwd, zoals onder "De omgeving opbouwen zonder uit te rollen".
- [ ] De regio gekozen bij `regio` in `infra/cdk.json`. Nu staat er Ierland (`eu-west-1`).

Controleer vóór elke uitrol op welk account je bent ingelogd:

```bash
aws sts get-caller-identity --profile wijnclub
```

Eenmalig per account en regio:

```bash
cd infra && npx aws-cdk@2.1149.0 bootstrap --profile wijnclub -c afzender_email=naam@jouwdomein.nl
```

Sla dit over als er in de regio al een bootstrap staat; zie "Een gedeeld account".

De testomgeving uitrollen:

```bash
cd infra && npx aws-cdk@2.1149.0 deploy "Wijnclub-test-*" --profile wijnclub -c omgeving=test -c afzender_email=naam@jouwdomein.nl
```

Voor productie gebruik je `-c omgeving=prod`. Daar blijven tabellen en bestanden staan als je een stack verwijdert; in test verdwijnen ze.

### Een gedeeld account

De wijnclub draait in een privé-account dat ook andere eigen projecten bevat. Test en productie staan er samen in. Een eigen account per omgeving beschermt vooral tegen een tweede ontwikkelaar; die is er niet.

**Het risico, bewust genomen.** De pipeline rolt uit met de rollen van CDK, en CloudFormation voert daarbij uit met `AdministratorAccess`. Wie de pipeline in handen krijgt, via een overgenomen GitHub-account of een gekaapt pakket, kan dus alles in het account, ook in je andere projecten. Wat dat beperkt:

- Tweestapsverificatie of een passkey op het GitHub-account. Dat is de sleutel tot de pipeline.
- Elke Action staat vast op een commit-hash, en elke afhankelijkheid op een vaste versie.
- Pull requests uit een fork krijgen geen toegang tot AWS, en de rol voor pull requests leest alleen sjablonen.
- Alleen `main` rolt uit naar test, en alleen een tag `v*` met jouw goedkeuring naar productie.

**Afspraken in een gedeeld account.**

- Alles van de wijnclub begint met `Wijnclub-` (stacks) of `wijnclub-` (rollen en namen). Raak niets anders aan, ook niet bij opruimen.
- De CDK-bootstrap (`CDKToolkit`) geldt per account en regio. Staat er in de regio van de wijnclub al een bootstrap van een ander project, gebruik die dan en bootstrap niet opnieuw. Verwijder `CDKToolkit` nooit zolang een ander project hem gebruikt.
- Een account heeft maar één OIDC-koppeling met GitHub. Heeft een ander project er al een, dan faalt de uitrol van `Wijnclub-GitHub`; meld het dan, want dan moet de stack de bestaande koppeling gebruiken. Koppelingen met andere diensten staan er los van.
- Controleer vóór elke uitrol met `aws sts get-caller-identity --profile wijnclub` dat je in het goede account en de goede regio zit.

**Wanneer toch een eigen account.** Komen er een tweede ontwikkelaar, echte leden met betalingen in productie of andere mensen met toegang tot de pipeline bij, verhuis de wijnclub dan naar een eigen account. Een kleiner alternatief is een eigen bootstrap met een beperkt uitvoerbeleid (`cdk bootstrap --qualifier` met `--cloudformation-execution-policies`), zodat de pipeline alleen onderdelen van de wijnclub kan aanraken. Dat is nog niet gebouwd.

### Verhuizen naar een eigen account

Verhuis het liefst vóór de eerste uitrol naar productie. Er staan dan nog geen leden of bestellingen in, dus er hoeft niets mee.

1. Maak het nieuwe account aan, met het budgetalarm en de tweestapsverificatie van hierboven.
2. Laat het profiel `wijnclub` naar het nieuwe account wijzen en controleer dat met `aws sts get-caller-identity --profile wijnclub`. Geef het oude account een eigen profielnaam, zodat je ze niet verwisselt.
3. Verifieer het afzenderadres opnieuw in Amazon SES en vraag opnieuw toegang buiten de proefomgeving aan. Dat geldt per account.
4. Doe in het nieuwe account `cdk bootstrap` en volg daarna "Eenmalig instellen" onder Pipeline. Zet het nieuwe accountnummer in het geheim `AWS_ACCOUNT_ID` in GitHub.
5. Rol test uit en draai de rooktest. Het adres van CloudFront is nieuw.
6. Verwijder pas daarna in het oude account de stacks `Wijnclub-test-*`, met het profiel van het oude account. Verwijder `CDKToolkit` in die regio alleen als geen ander project hem gebruikt; de bucket met bouwbestanden blijft dan staan en leeg je zelf.

Sleutels in Secrets Manager, zoals die van Mollie, zet je in het nieuwe account opnieuw. Ze verhuizen niet mee. Vul in het nieuwe account ook opnieuw het formulier voor de modellen van Anthropic in, in de console van Bedrock in de regio van de stacks; dat geldt per account.

## Pipeline

De pipeline draait in GitHub Actions. De workflows staan in `.github/workflows`. Elke Action staat vast op een commit-hash.

| Workflow | Wanneer | Wat |
| --- | --- | --- |
| `controles.yml` | Vanuit de andere workflows | ruff, pip-audit, mypy en pytest met de integratietests en de dekking van de functies (ondergrens 95%); npm audit, oxlint, vitest en het bouwen van de web-app; de browsertests in Chromium en WebKit; `cdk synth` voor test en productie. Raakt AWS niet |
| `pull-request.yml` | Elke pull request naar `main` | De controles, en `cdk diff` tegen productie in de samenvatting. Een pull request uit een fork krijgt geen toegang tot AWS |
| `test.yml` | Elke push naar `main` | De controles, uitrol van `Wijnclub-test-*` met de vlag `api_aan` aan (echt inloggen via Cognito), en de rooktest uit `tests/smoke` |
| `productie.yml` | Elke tag die met `v` begint | Of de commit van de tag in `main` zit, de controles, jouw goedkeuring, uitrol van `Wijnclub-prod-*` en de rooktest. Bij een fout zet hij de vorige tag terug |
| `wekelijks.yml` | Maandag 06:00 UTC | De controles, voor nieuw bekende kwetsbaarheden |

GitHub logt via OIDC in op AWS met een tijdelijke rol. Er staan geen AWS-sleutels in GitHub. De rollen staan in de stack `Wijnclub-GitHub` (`infra/wijnclub_infra/github_stack.py`):

| Rol | Alleen vanuit | Mag |
| --- | --- | --- |
| `wijnclub-github-lezen` | Een pull request | Alleen de sjablonen van de stacks `Wijnclub-*` lezen, voor `cdk diff`. Geen gegevens uit tabellen, buckets of Cognito |
| `wijnclub-github-test` | De branch `main` | De uitrolrollen van CDK aannemen |
| `wijnclub-github-prod` | De GitHub-omgeving `productie` | De uitrolrollen van CDK aannemen |

De rol voor een pull request neemt de leesrol van CDK niet aan: die heeft `ReadOnlyAccess` op het hele account en kan daarmee ook de ledentabel lezen. De CLI meldt bij de diff dat hij de leesrol niet kan aannemen en gaat verder met de rol zelf. Dat is de bedoeling.

**Bekende beperking.** Test en productie staan in hetzelfde account en delen de uitrolrollen van CDK. De testrol kan daardoor in AWS hetzelfde als de productierol. De goedkeuring in de omgeving `productie` beschermt tegen een uitrol per ongeluk, niet tegen een commit op `main` die de workflow voor test aanpast. Met één ontwikkelaar is dat een bewuste keuze. Omdat het account gedeeld is, kan de pipeline via die rollen ook bij je andere projecten; zie "Een gedeeld account". De toegang tot de pipeline is het GitHub-account: zet daar tweestapsverificatie of een passkey op. Komt er een tweede ontwikkelaar bij, dan is een eigen account voor productie de volgende stap.

De rollen vergelijken het onderwerp (sub) van het token van GitHub. Deze repository gebruikt het onveranderlijke onderwerp, met de vaste ID's van eigenaar en repository; daarom staat `github_repo` in `infra/cdk.json` als `eigenaar@id/naam@id`. Een repository die later dezelfde naam krijgt, komt zo niet binnen. Het juiste voorvoegsel zie je met `gh api repos/<eigenaar>/<naam>/actions/oidc/customization/sub`. Klopt het niet, dan faalt de workflow met `Not authorized to perform sts:AssumeRoleWithWebIdentity`.

Wijzigt `github_stack.py` of `github_repo`, dan rol je `Wijnclub-GitHub` zelf opnieuw uit; tot dan gelden de oude rechten.

### Eenmalig instellen

Doe dit na de stappen onder "Voor de eerste uitrol".

1. Rol de stack met de rollen zelf uit; de pipeline doet dat nooit. Controleer eerst met `aws sts get-caller-identity --profile wijnclub` dat je in het goede account zit: de rollen uit deze stack geven GitHub toegang tot alles in dat account, ook tot je andere projecten. Staat er in het account al een OIDC-koppeling met GitHub, dan faalt deze stap; meld het dan.

    ```bash
    cd infra && npx aws-cdk@2.1149.0 deploy Wijnclub-GitHub --profile wijnclub -c afzender_email=naam@jouwdomein.nl
    ```

2. Zet in GitHub onder Settings, Secrets and variables, Actions twee geheimen: `AWS_ACCOUNT_ID` en `AFZENDER_EMAIL`. De repository is openbaar, dus ook de logs; als geheim maskeert GitHub ze. Een andere regio dan Ierland zet je als variabele `AWS_REGIO`.
3. Maak onder Settings, Environments de omgeving `productie` aan. Zet jezelf bij Required reviewers, en beperk Deployment branches and tags tot tags met het patroon `v*`. Doe dit vóór de eerste tag: zonder die beveiliging kan elke workflow in de repository de productierol krijgen.
4. Zet de geheimen in Secrets Manager, per omgeving, als platte tekst. Doe dat in de console van AWS (Secrets Manager, Store a new secret, Other type of secret, Plaintext), zodat de sleutel niet in de geschiedenis van je terminal komt. De namen staan onder Afspraken. De functies krijgen alleen de naam en lezen de waarde zelf.
5. Maak de eerste beheerder aan; dat kan nog niet in de app. Het nummer van de gebruikerspool staat in de console van Cognito, bij de pool van de stack `Wijnclub-<omgeving>-Inloggen`.

    ```bash
    aws cognito-idp admin-create-user --profile wijnclub --user-pool-id <pool> --username <e-mailadres> --user-attributes Name=email,Value=<e-mailadres> Name=email_verified,Value=true --message-action SUPPRESS
    ```

    ```bash
    aws cognito-idp admin-add-user-to-group --profile wijnclub --user-pool-id <pool> --username <e-mailadres> --group-name beheer
    ```

    Zet de beheerder daarna in de tabel `leden`. Elke aanroep van de API zoekt het lid op met de `sub` uit het token; zonder die rij kan de beheerder wel inloggen, maar toont de app "Geen lid" en gaat het beheer niet open. Een lid dat Marc in de app uitnodigt, krijgt die rij vanzelf; alleen de eerste beheerder niet. Haal eerst de `sub` op:

    ```bash
    aws cognito-idp admin-get-user --profile wijnclub --user-pool-id <pool> --username <e-mailadres> --query "UserAttributes[?Name=='sub'].Value" --output text
    ```

    De tabel heeft een gegenereerde naam die begint met `Wijnclub-<omgeving>-Data-Leden`; je vindt hem in de console van DynamoDB of bij de stack `Wijnclub-<omgeving>-Data`. Zet het tijdstip in UTC, zoals `2026-12-20T13:00:00Z`. De voorwaarde zorgt dat een bestaande rij niet wordt overschreven.

    ```bash
    aws dynamodb put-item --profile wijnclub --table-name <ledentabel> --item '{"lidId":{"S":"<sub>"},"naam":{"S":"<naam>"},"email":{"S":"<e-mailadres>"},"uitgenodigdOp":{"S":"<tijdstip>"},"volwassenVolgensMarc":{"BOOL":true}}' --condition-expression "attribute_not_exists(lidId)"
    ```

    Log daarna opnieuw in, zodat het token de groep `beheer` meekrijgt. De app vraagt dan nog één keer of je 18 of ouder bent. Geoefend in `test` op 20 december 2026.
6. De instellingen van de repository die de pipeline beschermen (regels voor `main` en voor tags, toegestane Actions, Dependabot, het scannen op geheimen) staan nog als open punten A2, A3 en D1 tot en met D5 in [docs/beveiliging.md](docs/beveiliging.md). Ze zijn geen deel van deze stappen tot ze daar zijn afgehandeld.

**Een nieuwe of hernoemde repository.** De rollen laten alleen deze repository toe, op de vaste nummers in `github_repo`. Bij een andere repository lees je het nieuwe voorvoegsel met de opdracht `gh api` hierboven, zet je het in `infra/cdk.json` en rol je `Wijnclub-GitHub` opnieuw uit.

### Wat de workflows nog meer doen

- `test.yml` en `wekelijks.yml` zijn ook met de hand te starten (`workflow_dispatch`). De uitrol naar test lukt alleen vanaf `main`: de testrol laat geen andere branch toe.
- Per omgeving loopt er één uitrol tegelijk (`uitrol-test`, `uitrol-productie`). Een nieuwe run op dezelfde pull request breekt de vorige af.
- De uitrol begint met `.github/actions/voorbereiden`: Node.js 24, Python 3.15, de pakketten en het bouwen van de web-app. Pas daarna haalt de job de rol op bij AWS.
- De rooktest krijgt het adres uit de uitvoer `Adres` van de stack Web.
- De `cdk diff` op een pull request slaat zichzelf over als de geheimen ontbreken of als de pull request uit een fork komt; de run blijft dan groen.
- **Productie krijgt elke tag die met `v` begint**, na jouw goedkeuring. Niets controleert dat die commit eerst op test heeft gedraaid (punt A5). Zet een tag daarom alleen op een commit van `main` waarvan `test.yml` geslaagd is.
- **Terugzetten** in `productie.yml` rolt de code van de hoogste andere tag `v*` opnieuw uit. Het draait de rooktest daarna niet nog eens, het doet niets bij de allereerste release, en het zet geen gegevens terug: een wijziging aan tabellen of aan de gebruikerspool blijft staan. Test heeft geen terugzetten.

### Een release naar productie

```bash
git tag v2026.12.1
```

```bash
git push origin v2026.12.1
```

De workflow wacht daarna op jouw goedkeuring in GitHub.

## Beheer

Wat je doet als er iets misgaat. Geen van deze stappen is geoefend; oefen ze in `test` vóór de eerste uitnodiging, en pas dit hoofdstuk aan op wat je dan vindt. Bewaking is er nog niet: alarmen en toegangslogboeken staan als punt B8 en B9 in [docs/beveiliging.md](docs/beveiliging.md).

**Een uitrol mislukt.** CloudFormation zet de stack zelf terug naar de vorige stand; de workflow faalt en GitHub mailt je. Lees de oorzaak in de console van CloudFormation, bij Events van de stack. Blijft een stack hangen in `UPDATE_ROLLBACK_FAILED`, dan kies je daar Continue update rollback. Verwijder in `prod` nooit een stack om hem los te krijgen. In productie rolt de workflow daarna de vorige tag uit; zie hierboven wat dat niet doet.

**Gegevens terugzetten.** Elke tabel kan terug naar een tijdstip in de laatste 35 dagen. Dat maakt altijd een nieuwe tabel; de bestaande verandert niet.

1. Zoek de echte naam van de tabel in de console van DynamoDB: CloudFormation maakt die, met `Wijnclub-<omgeving>-Data` erin.
2. Zet hem terug onder een nieuwe naam, met Restore to point in time.
3. Vergelijk de rijen en kopieer wat je nodig hebt terug naar de bestaande tabel. Wissel de tabellen niet om: de functies kennen de tabel bij zijn naam uit de stack, en een andere sleutel of naam betekent voor CloudFormation een nieuwe, lege tabel.
4. Verwijder de teruggezette tabel als je klaar bent; hij kost geld en bevat gegevens van leden.

**Een sleutel vervangen** (Mollie; het taalmodel heeft geen sleutel). Maak de nieuwe sleutel bij Mollie, zet hem in Secrets Manager als nieuwe waarde van hetzelfde geheim, en trek daarna de oude in. Een functie leest het geheim één keer per opstart, dus een draaiende functie houdt de oude sleutel tot hij opnieuw start. Rol opnieuw uit met een wijziging aan de functies, of wacht tot Lambda ze ververst, voordat je de oude sleutel intrekt. Lekt een sleutel, trek hem dan meteen in: betalen faalt dan tot de functies de nieuwe hebben. Wat een lid dan ziet, ligt vast zodra betalen gebouwd is.

**Een omgeving afbreken.** In `test` verdwijnt alles met de stacks:

```bash
cd infra && npx aws-cdk@2.1149.0 destroy "Wijnclub-test-*" --profile wijnclub -c omgeving=test -c afzender_email=naam@jouwdomein.nl
```

In `prod` blijven de tabellen, de gebruikerspool en de bucket staan als je de stacks verwijdert, en de tabellen en de pool zijn beschermd tegen verwijderen. De stacks van `prod` en `Wijnclub-GitHub` hebben zelf ook beëindigingsbeveiliging: zet die per stack uit in de console van CloudFormation voordat je ze verwijdert. Wie productie echt opruimt, haalt die bescherming er per onderdeel af in de console en verwijdert ze daarna met de hand. Dat wist alle leden en bestellingen en is niet terug te draaien. `Wijnclub-GitHub` verwijder je als laatste; de `CDKToolkit`-stack laat je staan zolang een ander project hem gebruikt.

## Afspraken

- **Geen geheimen in de code.** De sleutel van Mollie komt in AWS Secrets Manager onder `wijnclub/<omgeving>/mollie-api-sleutel`. Gebruik in test de testsleutel van Mollie.
- **Het taalmodel** is Claude via Bedrock, met het EU-profiel uit de CDK-context `taalmodel` (standaard `eu.anthropic.claude-haiku-5-5`). Er is geen sleutel: de functies hebben alleen een recht in IAM. Toegang vraagt één keer per account het formulier voor de modellen van Anthropic in de console van Bedrock; tot dan antwoorden `herken` en `teksten` met `503` en vult Marc zelf in. De test met het echte model (`tests/model/`) kost geld en draait alleen met `WIJNCLUB_ECHT_MODEL=ja` en `AWS_PROFILE` van je eigen inlog via SSO, nooit tegen `prod`.
- **Vaste versies.** Elke afhankelijkheid staat op een exacte versie in `infra/requirements.txt` en `requirements-dev.txt`.
- **Bedragen in hele centen**, tijden als UTC-tekst.
- **Het lid komt uit het token**, nooit uit de aanvraag.
- **Fouten naar de web-app zijn algemeen.** Details staan alleen in het logboek, zonder persoonsgegevens.

## Bekende punten

- CDK waarschuwt dat Node.js 26 nog niet getest is. De ondersteunde versies zijn 22 en 24. Synthese en tests werken op 26.
- Op Python 3.9 installeert `requirements-dev.txt` oudere versies van pytest en boto3 met bekende kwetsbaarheden. Die draaien alleen lokaal. Met Python 3.10 of hoger krijg je de actuele versies.
