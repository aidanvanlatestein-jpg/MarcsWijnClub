# Marcs wijnclub

## Waar dit over gaat

Een besloten web-app voor de wijnverkoop van Marc, een privéchef in Roermond (marckookt.com). Marc verkoopt nu wijn via een WhatsApp-groep van ongeveer 120 mensen. De app vervangt het bestellen in die groep door twee vormen:

- **De lijst:** wijnen tegen vaste prijs, op een avond die enkele uren duurt. Marc zet ze een voor een op tafel. Een lid bestelt meerdere wijnen in één keer, kiest brengen of halen en betaalt meteen met iDEAL.
- **De veiling** (in code: de bieding): één bijzondere fles aan het eind van de avond, het hoogste bod op de eindtijd wint.

Het doel is een pilot met 20 tot 30 leden. Het is geen marktplaats tussen leden en geen product voor andere verkopers.

## Dit is een privéproject

Dit project is van Aidan persoonlijk. Het heeft niets te maken met een werkgever of een klant van een werkgever.

- Gebruik geen accounts, e-mailadressen, organisaties, repositories of gegevens van een werkgever. Dat geldt ook voor Jira, Confluence, gedeelde schijven en interne vaardigheden of sjablonen.
- De code staat op Aidans persoonlijke GitHub-account, in `aidanvanlatestein-jpg/MarcsWijnClub`. De git-identiteit is alleen voor deze repository ingesteld, met een noreply-adres. Stel geen identiteit in voor de hele machine.
- **De repository is openbaar.** Alles wat je vastlegt, is voor iedereen zichtbaar en blijft in de geschiedenis staan. Marc heeft ingestemd met het openbaar maken van het plan en het prototype.
- AWS draait in een privé-account van Aidan dat hij deelt met zijn eigen andere projecten. Test en productie staan er samen in. Raak niets aan wat niet bij de wijnclub hoort: alleen stacks en onderdelen die met `Wijnclub-` of `wijnclub-` beginnen. Laat de CDK-bootstrap en de OIDC-koppelingen van andere projecten met rust. Zie "Een gedeeld account" in de README.
- De beveiligingsregels die op deze machine gelden, blijven van kracht. Bedrijfseigen voorzieningen zijn hier niet beschikbaar; dit project gebruikt de beheerde diensten van AWS: Cognito voor inloggen en Secrets Manager voor sleutels.

## Marc en zijn leden zijn echte mensen

- Marc is een echte persoon met een echt bedrijf. Leg hem geen woorden in de mond: voorbeeldteksten in zijn stem zijn altijd als voorbeeld gemarkeerd, zoals in het prototype.
- Publiceer niets onder zijn naam of in zijn huisstijl zonder dat Aidan daar uitdrukkelijk om vraagt.
- Namen, telefoonnummers en adressen van leden komen nooit in de repository, in testgegevens of in logbestanden. Gebruik verzonnen leden, zoals `lid-1`.

## Waar alles staat

| Bestand of map | Inhoud |
| --- | --- |
| `pilotplan-marcs-wijnclub.md` | Het plan: begrippen, besluiten, scope, schermen, architectuur, CI/CD, planning, succescriteria. Begint met wat je leest om de app opnieuw te bouwen |
| `docs/bouwspecificatie.md` | Bouwniveau: tabellen en sleutels, levensloop van een avond en een bestelling, bieding, API. Hoofdstuk 8 zegt wat al gebouwd is |
| `docs/roadmap.md` | Wat er na de pilot kan komen, onderwerp 1 tot en met 26 |
| `docs/beveiliging.md` | Verbeterpunten uit de beveiligingsscan, A1 tot en met E10 |
| `docs/marktonderzoek.md` | Wie hetzelfde doet en wat dat betekent |
| `docs/bouwplannen/` | Eén plan per feature die in een eigen worktree wordt gebouwd. Het plan verdwijnt in de PR die de feature bouwt; de feiten staan dan in de bouwspecificatie |
| `design-v4/` | Het ontwerp sinds 20 november 2026: `DESIGN.md` en de schermen. De specificatie van de schermen; wat V4 niet tekent, staat in `design-v3/` |
| `docs/pencilontwerp-v5.md` | De opdracht voor ontwerp V5, het volgende ontwerp, met eigen schermnummers. Tot de schermen er zijn, blijft V4 de specificatie |
| `wijnclub-prototype.html` | Het eerste klikbare prototype, achterhaald. Het klikbare prototype is nu de web-app in `app/` |
| `functions/wijnclub/` | Lambda-functies in Python. `domein/` bevat de regels zonder AWS |
| `infra/` | AWS CDK in Python, vier stacks per omgeving (`test`, `prod`), plus `Wijnclub-GitHub` voor de toegang van GitHub |
| `contract/` | De vorm van elke aanvraag en elk antwoord, als JSON Schema. Getoetst in `tests/contract` en `app/src/contract.test.ts` |
| `app/` | De web-app: React met Vite. Bouwt naar `app/dist`. De schermen vragen gegevens aan `app/src/bron.ts`; daarachter zit nu de voorbeeldserver |
| `tests/` | pytest: de functies, de transacties tegen DynamoDB in het geheugen (`integratie/`), de handlers tegen het contract (`contract/`), de stacks, de browsertests en de rooktest (`smoke/`). `gedeeld/regels.json` bevat gevallen die ook de web-app moet halen |
| `app/src/*.test.ts` | vitest: de voorbeeldserver, de schermstaat, de voorbeeldbron tegen het contract, de hulpjes en de gedeelde regels |
| `promo/` | Filmpjes voor de WhatsApp-groep, met de bron in `promo/bron/`. Geen deel van de app |

Lees het plan en de bouwspecificatie voordat je iets ontwerpt. Wijkt een wijziging ervan af, pas dan het document aan in dezelfde wijziging.

## Werken in dit project

```bash
source .venv/bin/activate
```

```bash
pytest
```

```bash
cd app && npm ci && npm run lint && npm test && npm run build
```

De integratietests en mypy vragen Python 3.10 of hoger. Op de lokale Python 3.9 slaat pytest de integratietests over en draait mypy niet; in de pipeline draaien ze altijd.

```bash
cd infra && npx aws-cdk@2.1149.0 synth -c afzender_email=noreply@voorbeeld.nl
```

- Draai de tests voordat je zegt dat iets werkt. `cdk synth` bouwt de sjablonen lokaal en verandert niets in AWS.
- **Rol nooit uit zonder uitdrukkelijke toestemming.** `cdk deploy`, `cdk bootstrap` en `cdk destroy` maken of verwijderen echte onderdelen en kosten geld. Noem eerst het actieve AWS-account en de omgeving, en wacht op een ja.
- Commit en push alleen als erom gevraagd wordt.
- **Stel vragen altijd interactief.** Heb je een vraag aan Aidan of moet hij een keuze maken, stel die dan met het vragenvenster (`AskUserQuestion`), met keuzes om aan te klikken. Stel geen vragen in lopende tekst.
- **Auto-fix staat altijd aan.** Zet na elke push naar een branch met een PR, en na het openen van een PR, meteen Auto-fix aan voor die PR. Zo worden falende CI, conflicten en reviewcommentaar vanzelf opgepakt. Vraag hier niet eerst om toestemming.

### AWS via MCP

- De MCP-server `aws-docs` in `.mcp.json` doorzoekt alleen de documentatie van AWS. Hij heeft geen inloggegevens en geen toegang tot het account.
- Voeg geen MCP-server met AWS-inloggegevens toe zonder een uitdrukkelijk ja van Aidan. Een MCP-server met toegang tot `prod` komt er nooit.
- Zoekvragen gaan naar een dienst buiten het project. Zet er geen persoonsgegevens, geheimen of gegevens van leden in.

## Afspraken in de code

- **Taal:** documenten, schermteksten en namen in het domein zijn Nederlands (`lid`, `lijst`, `wijn`, `bod`, `bestelling`), in de je-vorm voor leden.
- **Bedragen** zijn hele centen, nooit kommagetallen. **Tijden** zijn UTC-tekst, zoals `2026-11-19T15:40:00Z`.
- **Het lid komt uit het token**, nooit uit de aanvraag. Een lid ziet alleen zijn eigen gegevens.
- **Regels zonder AWS** staan in `functions/wijnclub/domein/` en hebben tests. De handlers voeren alleen uit.
- **Fouten naar de web-app zijn algemeen.** Details staan alleen in het logboek, zonder persoonsgegevens.
- **Geen geheimen in de code** of in omgevingsvariabelen. De sleutel van Mollie staat in Secrets Manager; in `test` is dat de testsleutel.
- **Vaste versies** voor elke afhankelijkheid. Meld bekende kwetsbaarheden bij een nieuw pakket.
- **Inloggen wordt niet zelf gebouwd.** Het loopt via Cognito, alleen op uitnodiging.
- **Er wordt nooit echt betaald tijdens bouwen en testen.** Gebruik de testmodus van Mollie.

### Een feature toevoegen

Bij een feature horen, in dezelfde PR:

- de regel in het document (het plan of de bouwspecificatie);
- een domeintest in `tests/functions`;
- een integratietest in `tests/integratie` als er een transactie bij komt;
- het schema in `contract/` als er een aanroep bij komt, getoetst in `tests/contract` en, als de web-app hem naspeelt, in `app/src/contract.test.ts`;
- een browsertest in `tests/web` voor wat een lid ziet.

Raakt een feature bestellen, betalen of bieden, dan komt eerst de test van die stroom, dan de feature. Tabellen worden alleen uitgebreid, nooit van sleutel veranderd. Eén onderwerp per PR.
