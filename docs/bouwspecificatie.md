# Bouwspecificatie: Marcs wijnclub

19 november 2026, bijgewerkt op 8 december 2026 · hoort bij [pilotplan-marcs-wijnclub.md](../pilotplan-marcs-wijnclub.md)

Dit document werkt het pilotplan uit tot bouwniveau: sleutels in DynamoDB, de levensloop van een avond en een bestelling, de bieding, de API-aanroepen en de indeling van het project. Het plan zegt wat er komt; dit document zegt hoe het in elkaar zit.

Het document heeft twee lagen. Hoofdstuk 1 tot en met 6 en hoofdstuk 10 zijn de specificatie: wat de app moet doen, los van wat er al staat. Daar toetsen de tests tegen, en dat neem je mee bij een herbouw. Hoofdstuk 7 tot en met 9 en de stand van het prototype onderaan hoofdstuk 10 beschrijven de huidige opzet: wat er gebouwd is, met welke versies, en wat nog open is. Die delen verouderen met de code.

In schermteksten en in het plan heet het de avond, de veiling, de bon en vervallen; in gegevens en in dit document de lijst (`lijsten`), de bieding, de bestelling en `verlopen`. De volledige lijst staat in het plan onder Begrippen.

## 1. Uitgangspunten

| Onderdeel | Keuze |
| --- | --- |
| Taal backend | Python, Lambda-runtime `python3.15` |
| Omgeving als code | AWS CDK in Python (`aws-cdk-lib` 2.255.0) |
| Web-app | React met Vite, in TypeScript. `npm run build` in `app/` schrijft statische bestanden naar `app/dist`; die staan op S3 achter CloudFront. Eén pagina met adressen achter een hekje, zoals `#/wijn/{wijnId}`, zodat CloudFront geen paden hoeft te kennen. Node 24 |
| Apparaat | De telefoon eerst: vrijwel elk lid gebruikt de app op zijn telefoon. De eisen staan in hoofdstuk 10 |
| API | API Gateway HTTP API, bereikbaar via CloudFront onder `/api/*` |
| Live bijwerken | Pollen: de web-app vraagt `GET /api/aanbod` elke 3 seconden zolang het scherm zichtbaar is. Besloten op 21 november 2026; een WebSocket is onderwerp 17 op de [roadmap](roadmap.md) |
| Inloggen | Cognito, eenmalige code per e-mail, alleen op uitnodiging. Een passkey valt buiten de pilot ([roadmap, onderwerp 22](roadmap.md)) |
| Betalen | Mollie, iDEAL |
| Omgevingen | `test` en `prod`, elk een eigen set stacks, samen in één privé-AWS-account dat ook andere eigen projecten bevat; alles van de wijnclub begint met `Wijnclub-` |

De API loopt via CloudFront, zodat web-app en API hetzelfde adres hebben. Daardoor is geen CORS-instelling nodig en hangen de stacks niet in een kring van elkaar af.

Bedragen staan overal als **hele centen** (`950` voor € 9,50), nooit als kommagetal. Tijden staan als UTC-tekst in de vorm `2026-11-19T15:40:00Z`, zodat ze als tekst te sorteren en te vergelijken zijn.

### Adressen van de web-app

Elk scherm heeft een eigen adres achter een hekje. Een link uit een melding krijgt `?b=<berichtId>` vóór het hekje, zie Tellingen voor de roadmap.

| Adres | Scherm |
| --- | --- |
| `#/welkom` | Inloggen, V4 01 tot en met 03 |
| `#/` | Het aanbod: aankondiging, de avond of de terugblik, naar de status van de avond |
| `#/wijn/{wijnId}` | Wijn van de lijst |
| `#/bestelling` | De bon, vóór het betalen |
| `#/bon/{bestellingId}` | Een bon na het bestellen: open met Betaal, betaald, niet betaald of vervallen. Hierheen wijst de betaallink |
| `#/net-op` | Net op |
| `#/veiling/{wijnId}/fles` | Bijzondere fles |
| `#/veiling/{wijnId}` | De veiling: de zaal, eenmaal andermaal, verkocht of afgelopen |
| `#/veiling/{wijnId}/gewonnen` | Na een gewonnen veiling: betalen, daarna brengen of halen |
| `#/mijn-bestelling` | Je bestellingen |
| `#/marc` | Marc, met voorwaarden en privacy |
| `#/beheer` | Beheer: de avond |
| `#/beheer/voorraad` | Beheer: de voorraad, alle wijnkaarten. Alleen in het prototype |
| `#/beheer/nieuw` en `#/beheer/nieuw/{lijstId}` | Beheer: nieuwe fles. Maakt een wijnkaart; met `lijstId` biedt het klaarscherm aan hem op die avond te zetten |
| `#/beheer/afleveren` | Beheer: afleveren |
| `#/beheer/namens` | Beheer: namens een lid |
| `#/beheer/plannen` en `#/beheer/plannen/{lijstId}` | Beheer: de avonden in voorbereiding, en één concept in vier stappen. Alleen in het prototype |
| `#/beheer/leden` | Beheer: leden. Uitnodigen, opnieuw uitnodigen, het adres wijzigen en verwijderen. Breed in het zijmenu; op de telefoon via een link bij Afleveren, want een vijfde ingang past niet in de rij |

### Nagezocht op 19 november 2026

| Feit | Bron |
| --- | --- |
| Een code per e-mail vraagt het Essentials-plan van Cognito, de inlogstroom `USER_AUTH` en verzending via Amazon SES | [Cognito: authentication flows](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-authentication-flow-methods.html), [Cognito: e-mail](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-email.html) |
| Een beheerder kan gebruikers zonder wachtwoord aanmaken | Zelfde pagina |
| Een refresh-token kan maximaal 10 jaar geldig zijn | [Cognito: refresh tokens](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-refresh-token.html) |
| `python3.15` is de nieuwste algemeen beschikbare Lambda-runtime, ondersteund tot 30 juni 2029. cdk-nag 3 (regel AwsSolutions-L1) eist de nieuwste runtime die aws-cdk-lib kent | [Lambda runtimes](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html) |
| Een open iDEAL-betaling verloopt bij Mollie na 15 minuten | [Mollie: handling payment status](https://docs.mollie.com/docs/handling-payment-status) |
| De melding van Mollie is een POST met alleen `id=tr_…`. De status moet je zelf ophalen. Er is geen handtekening om te controleren | [Mollie: webhooks](https://docs.mollie.com/reference/webhooks) |
| Mollie probeert een melding 10 keer, verspreid over 26 uur, en verwacht `200 OK` binnen 15 seconden | Zelfde pagina |
| Mollie roept de melding ook aan bij een terugbetaling | Zelfde pagina |
| Eindstatussen van een betaling: `paid`, `canceled`, `expired`, `failed` | [Mollie: handling payment status](https://docs.mollie.com/docs/handling-payment-status) |

### Nagezocht op 17 december 2026

Voor deel 2 van de avond, de koppeling met Mollie. Wat niet letterlijk in de documentatie staat, is gemarkeerd, met wat het ontwerp ermee doet.

| Feit | Bron |
| --- | --- |
| Een betaling aanmaken: `amount` met `currency` en `value` als tekst met precies het juiste aantal decimalen (`"10.00"`), `description` (hoogstens 255 tekens, langer wordt afgekapt), `redirectUrl`, `webhookUrl` en `method` (`ideal` is geldig). De betaalpagina staat in het antwoord onder `_links.checkout.href` | [Mollie: create payment](https://docs.mollie.com/reference/create-payment) |
| De `webhookUrl` moet bereikbaar zijn vanaf het internet; een adres op `localhost` werkt niet | Zelfde pagina |
| Elke `POST` van de API accepteert een kop `Idempotency-Key`. Mollie bewaart de sleutel een uur: dezelfde sleutel geeft het eerdere antwoord terug, met de kop `Idempotent-Replayed: true`. Is de eerste aanroep nog bezig, dan `409`; andere parameters met dezelfde sleutel geven `400`. Een maximale lengte staat er niet; Mollie raadt een UUID4 aan | [Mollie: API idempotency](https://docs.mollie.com/reference/api-idempotency) |
| `amountRefunded` staat in het antwoord van een betaling, "alleen als terugbetalen beschikbaar is". Een betaling kan ook gedeeltelijk worden terugbetaald | [Mollie: create payment](https://docs.mollie.com/reference/create-payment), [Mollie: refunds](https://docs.mollie.com/docs/refunds) |
| **Niet letterlijk bevestigd:** of de status van een terugbetaalde betaling `paid` blijft. Het ontwerp leest daarom alleen `amountRefunded` en telt een terugbetaling ook bij een andere status (`besluit_na_melding`). Alleen een volledige terugbetaling (`amountRefunded` ≥ `amount`) maakt de bestelling `terugbetaald`; een gedeeltelijke verandert niets | [Mollie: refunds](https://docs.mollie.com/docs/refunds), [Mollie: handling payment status](https://docs.mollie.com/docs/handling-payment-status) |
| De testmodus gedraagt zich als de live-modus, "ook het aanroepen van je webhook". De melding gaat dus ook in `test` naar het openbare adres van API Gateway | [Mollie: testing](https://docs.mollie.com/docs/testing) |
| **Niet letterlijk beschreven:** hoe je op de testbetaalpagina kiest tussen `paid`, `failed`, `canceled` en `expired`. Aidan kijkt dat na bij de proef in `test`; het ontwerp hangt er niet van af | Zelfde pagina |

## 2. Tabellen en sleutels

Dertien tabellen, en één gepland (`instellingen`, onderwerp 30 stap B), alle met betalen naar gebruik en herstel naar een tijdstip. `betalingen` is erbij gekomen om een melding van Mollie aan een bestelling te koppelen, `tellers` voor de grens op het taalmodel (sinds 21 november 2026, zie Kosten en grenzen van het model in hoofdstuk 5), `weergaven`, `berichten` en `tikken` voor de tellingen in hoofdstuk 5, `feed` voor de avond, en `tijdlijn` voor het volgen van een bestelling (sinds 21 november 2026, zie Tijdlijn en signalen in hoofdstuk 3). Negen zijn gebouwd: sinds 17 december 2026 ook `feed` en `tijdlijn`; `weergaven`, `berichten` en `tikken` nog niet. De tabel `oordelen` is op 19 november 2026 vervallen: de eigen collectie van een lid is uit de pilot gehaald en staat als onderwerp 14 op de [roadmap](roadmap.md).

| Tabel | Sleutel | Extra index | Waarvoor de index dient |
| --- | --- | --- | --- |
| `leden` | `lidId` | geen | |
| `lijsten` | `lijstId` | `status-index`: `status` + `openTot` | De avond die nu aangekondigd of open is, en de laatst gesloten avond voor de terugblik |
| `wijnen` | `wijnId` | `lijst-index`: `lijstId` + `volgorde` | Wijnen van één avond, in Marcs volgorde, ook de veiling |
| | | `bieding-index`: `biedingStatus` + `eindtijd` | Biedingen die nu open staan. Alleen wijnen met een bieding hebben `biedingStatus` |
| `biedingen` | `wijnId` + `tijdstipLid` | `lid-index`: `lidId` + `tijdstip` | Biedingen van één lid |
| `bestellingen` | `bestellingId` | `lid-index`: `lidId` + `aangemaakt` | Je bestellingen |
| | | `lijst-index`: `lijstId` + `aangemaakt` | Marcs overzicht per lijst |
| | | `betaal-index`: `status` + `betaalVoor` | Open bestellingen waarvan de termijn voorbij is, voor de taak die ze laat verlopen |
| `betalingen` | `mollieBetalingId` | geen | Melding van Mollie naar de bestelling van die betaling |
| `weergaven` | `wijnId` + `lidId` | geen | Per bieding tellen hoeveel leden hem openden |
| `berichten` | `berichtId` | geen | Per melding vastleggen wanneer hij verstuurd is. Bij enkele honderden berichten is alles doorlopen geen probleem |
| `tikken` | `berichtId` + `lidId` | geen | Per melding tellen hoeveel leden erop tikten |
| `feed` | `lijstId` + `tijdstipId` | geen | De feed van één avond, op volgorde. Met `sinds` alleen wat nieuw is |
| `tijdlijn` | `bestellingId` + `tijdstipId` | geen | De stappen van één bestelling, op volgorde |
| `tellers` | `tellerId` | geen | De aanroepen van het taalmodel per dag, voor de grens van 100 |
| `wijnkaarten` | `kaartId` | geen | Marcs voorraad: elke wijn die hij ooit invoerde. Bij enkele honderden kaarten is alles doorlopen geen probleem. Nog niet gebouwd |
| `instellingen` | `instellingId` | geen | Instellingen van de club, nu alleen de rij `huisregels` voor het voorstel (onderwerp 30, stap B). Nog niet gebouwd |

**Sleutels veranderen niet.** Een andere sleutel van een tabel betekent voor CloudFormation een nieuwe, lege tabel. In `prod` blijft de oude met de gegevens als wees staan, in `test` is hij weg, en er is geen migratie. Tabellen worden daarom alleen uitgebreid: een nieuw veld, een nieuwe index (één per uitrol per tabel), of een nieuwe tabel. `tests/infra/test_stacks.py` legt de sleutels van elke tabel en index vast, en de integratietests maken hun tabellen uit hetzelfde sjabloon.

`lidId` is de `sub` uit Cognito. Abonnementen op meldingen staan als lijst op het lid; bij 120 leden is alle leden doorlopen voor een melding geen probleem.

### Velden per tabel

- **`leden`**: `lidId`, `naam`, `email`, `telefoon`, `adres` (het afleveradres: `straat` met huisnummer, `postcode`, `plaats`; ontbreekt als het lid geen adres heeft), `leveringVoorkeur` (`brengen` of `halen`), `volwassenBevestigdOp`, `meldingen` (lijst van abonnementen), `herinneren` (de `lijstId`'s waarvoor het lid "herinner mij" koos), `uitgenodigdOp`, `volwassenVolgensMarc` (Marc bevestigde bij de uitnodiging dat het lid 18 jaar of ouder is), `voorwaardenVersie` en `voorwaardenGeaccepteerdOp` (bij de eerste login), `eersteLoginOp` (de eerste `GET /api/mijn/profiel`). De postcode staat er altijd als `1234 AB`. De huidige versie van de voorwaarden is `VOORWAARDEN_VERSIE` in `domein/leden.py` en `app/src/regels.ts`, getoetst in `tests/gedeeld/regels.json`. Het adres is er alleen voor brengen. Alleen het lid zelf en de groep `beheer` zien het (design-v4 toont het op scherm 10); een ander lid nooit. Het komt niet op de bestelling en nooit in het logboek.
- **`lijsten`**: één rij per avond. `lijstId`, `titel`, `inleiding` (Marcs aankondiging), `status` (`concept`, `aangekondigd`, `open`, `gesloten`), `openVan` (de begintijd), `openTot` (de eindtijd), `aangekondigdOp`, `geslotenOp`, `herinnerdOp` (wanneer "nog beschikbaar" verstuurd is), `onderwegOp`, `levering`. In `levering` staat wat Marc voor deze lijst aanbiedt: `brengen` met `van` en `tot` (het tijdvak waarin hij aan huis brengt), en `halen` met `van`, `tot` en `waar` (waar en wanneer het lid ophaalt). Wat hij niet aanbiedt, ontbreekt; minstens één van de twee staat er. Bijvoorbeeld:

  ```json
  {
    "brengen": { "van": "2026-11-26T17:00:00Z", "tot": "2026-11-26T19:00:00Z" },
    "halen": { "van": "2026-11-28T09:00:00Z", "tot": "2026-11-28T12:00:00Z", "waar": "Bij Marc" }
  }
  ```

- **`wijnkaarten`** (besloten op 8 december 2026, nog niet gebouwd): één rij per wijn in Marcs voorraad, los van een avond. `kaartId`, `naam`, `korteNaam`, `producent`, `jaargang`, `druif`, `streek`, `kleur`, `land`, `volheid`, `kenmerkenBron`, `tekst`, `tekstBron`, `over`, `spijs`, `drinken`, `foto`, `flessen`, `prijs`, `geteldOp`, `aangemaakt`, `gewijzigd`. Geen avond. Sinds 20 december 2026 (onderwerp 30, stap A, op de [roadmap](roadmap.md)) telt de voorraad mee: `flessen` is hoeveel flessen Marc nog vrij heeft, een heel getal van 0 tot en met 999 (`MAX_VOORRAAD`); `prijs` is de prijs per fles in hele centen, 1 tot en met 100.000 (`MAX_PRIJS`); `geteldOp` is wanneer Marc het aantal voor het laatst zelf zette. Alle drie zijn optioneel: een kaart zonder `flessen` telt niet, en dat is nooit een fout. Flessen die op een avond klaarstaan, tellen niet meer op de kaart. De regels staan in `domein/voorraad.py` en `app/src/voorraad.ts`, met de gedeelde gevallen onder `voorraad` in `tests/gedeeld/regels.json`; zie Een avond in hoofdstuk 3. Gebouwd in het prototype, achter de schakelaar `VOORRAAD_TELT`; de velden op de tabel komen met de tabel zelf (deel 2 van stap A). Sinds stap B (20 december 2026, in het prototype achter de schakelaar `VOORSTEL`) is er `voorkeur`: "Deze wil ik erop", een vinkje van Marc. Het voorstel kiest zo'n kaart eerst; het vinkje gaat vanzelf uit als de kaart op een avond is aangekondigd.
- **`instellingen`** (onderwerp 30, stap B, nog niet gebouwd): één rij `huisregels` (`instellingId` = `huisregels`) met de huisregels voor het voorstel. `aan` (de schakelaar van Marc; uit: geen voorstel en geen geplande taak), `weekdag` (`maandag` tot en met `zondag`), `begintijd` (`19:30`, Nederlandse tijd), `duurMinuten` (30 tot en met 720), `titel` (zoals op een avond), `levering` (`brengen` en `halen` als waar of onwaar, minstens één waar, en `waar` voor halen; de tijden volgen uit het begin: brengen twee dagen later van 17:00 tot 19:00, halen vier dagen later van 9:00 tot 11:00, Nederlandse tijd), `aantalWijnen` (1 tot en met 12), `minimumWijnen` (1 tot en met `aantalWijnen`), `mix` (het aantal per kleur, samen `aantalWijnen`), `minFlessen` (1 tot en met 999), `prijsgrens` (hele centen, 1 tot en met 100.000) en `dagenVooraf` (1 tot en met 6). Alle velden zijn verplicht; alles daarbuiten, ook een onbekend veld, is een fout. De controle staat in `domein/huisregels.py` en `app/src/huisregels.ts`, met de gedeelde gevallen onder `controleerHuisregels`. In het prototype staan de huisregels in de voorbeeldserver (`ServerStaat.huisregels`), standaard uit.
- **Het voorstel op `lijsten`** (onderwerp 30, stap B): `voorstel` met `gemaaktOp`, de gekozen `kaartIds` (in de volgorde van het voorstel), per kaart de `reden`, en `tekort` bij een korter voorstel; en `gewisseld`, hoeveel kaarten bij het aankondigen anders waren dan het voorstel: het grootste van wat eruit ging en wat erbij kwam, dus één wijn wisselen is 1. Beide alleen bij een avond die met Stel een avond voor begon. In het prototype staan ze op het concept en, na het aankondigen, op de avond in de voorbeeldserver; de tabel krijgt ze in deel 2.
- **`wijnen`**: `wijnId`, `lijstId`, `kaartId` (de kaart waar de wijn van komt; ontbreekt bij wijnen van vóór de voorraad), `volgorde`, `soort` (`vast` of `bieding`), `naam`, `korteNaam` (voor de bon en de feed), `producent`, `jaargang`, `streek`, `kleur` (`rood`, `wit`, `rosé`, `bubbels` of `zoet`), `land`, `volheid` (`licht`, `midden` of `vol`; optioneel), `kenmerkenBron` (`model` of `marc`; gaat niet naar leden), `tekst`, `tekstBron` (`bericht`, `voorstel`, `voorstel-aangepast` of `zelf`), `foto`, `opTafelSinds` (wanneer Marc de wijn op tafel zette; leeg is "staat klaar" en dan is hij niet te koop). Optioneel: `druif`, `spijs`, `drinken`, en `over` (sinds 17 december 2026): de tekst die de app op het web opzocht en Marc goedkeurde, met `tekst` (hoogstens 1500 tekens) en `bronnen` (één tot vijf, elk `titel` en `url`). Zie Over deze wijn in hoofdstuk 5.
  - Bij `vast`: `letter`, `prijs`, `voorraad`, `partij` (het aantal flessen waarmee de wijn op tafel kwam; de flessenrij tekent daarmee wat al weg is), `opSinds` (wanneer de laatste fles weg was). De letter is die uit Marcs WhatsApp-bericht: A voor de eerste wijn van de avond.
  - Bij `bieding`: `biedingStatus` (`klaar`, `open`, `gesloten`), `startbod`, `minimaleVerhoging`, `minimaalVolgendBod`, `veilingBegin` (wanneer de zaal vanzelf opengaat), `geopend` (wanneer hij echt openging), `eindtijd`, `herkomst`, `bewaring`, `spraakbericht`, `hoogsteBod`, `hoogsteBieder`, `aantalBiedingen`. Een veiling hoort bij één avond, hoogstens één per avond.
- **`biedingen`**: `wijnId`, `tijdstipLid` (`<tijdstip>#<lidId>`), `tijdstip`, `lidId`, `bedrag`, `bieder` (het vaste nummer van dit lid in deze veiling, voor "Bieder 7"), `verlengd` (waar als dit bod de eindtijd verschoof).
- **`bestellingen`**: `bestellingId`, `lidId`, `soort` (`lijst`, `bieding`, `namens`), `lijstId`, `regels` (lijst van `wijnId`, `naam`, `aantal`, `prijs`), `totaal`, `status`, `voorraadGereserveerd`, `betaalVoor`, `levering` (`brengen` of `halen`; bij een gewonnen bieding leeg tot het lid na het betalen kiest), `afgeleverdOp`, `ingevoerdDoor`, `aangemaakt`, `betaalpogingen` (lijst van `mollieBetalingId`: elke betaling die voor deze bestelling is gestart), `betaaldOp`, `mollieBetalingId` (de betaling waarmee de bestelling op betaald is gezet), `verlopenOp`, `herinnerdOp`, `controleNodig`, `bestelduur` (seconden van het openen van het aanbod tot de tik op Betaal, door de web-app meegestuurd; alleen voor de succescriteria).
- **`betalingen`**: `mollieBetalingId`, `bestellingId`, `lidId`, `bedrag`, `aangemaakt`. Een betaling hoort bij precies één bestelling.
- **`weergaven`**: `wijnId`, `lidId`, `eerst`, `vervaltOp`. Eén rij per lid per bieding, alleen voor de tellingen.
- **`berichten`**: `berichtId`, `soort` (`aankondiging`, `begin` (aan wie "herinner mij" koos), `nog-beschikbaar`, `veiling-begint`, `overboden`, `gewonnen`, `betaallink` (bij een bestelling namens een lid), `betaalherinnering`, `onderweg`), `kanaal` (`melding`, `email`, `groep`), `lijstId` of `wijnId`, `verzondenOp`, `ontvangers` (aantal). Er staat geen `lidId` in, ook niet bij een bericht aan één lid.
- **`tikken`**: `berichtId`, `lidId`, `eerst`, `vervaltOp`. Eén rij per lid per bericht, alleen voor de tellingen.
- **`feed`**: `lijstId`, `tijdstipId` (`<tijdstip>#<korte willekeurige tekst>`, zodat twee rijen in dezelfde seconde niet botsen), `tijdstip`, `soort` (`wijn`: Marc zette een wijn op tafel; `bericht`: Marc zei iets; `gebeurtenis`: iets wat gebeurde), en `wijnId` of `tekst`. Gebeurtenissen zijn "een lid nam 2 × Janasse", "de Verdejo is op", "de veiling begint", "de Barolo ging voor € 380" en "Marc sloot de avond". Een rij bevat nooit een `lidId` of een naam. Wie schrijft wat: `wijn` bij het op tafel zetten; `bericht` bij `POST /api/beheer/lijsten/{lijstId}/feed`; "een lid nam" bij de melding van Mollie die de bestelling op `betaald` zet, zodat een bon die vervalt niet in de feed komt; "is op" in de bestel-transactie als de voorraad 0 wordt, samen met `opSinds`. Komt er door een vervallen bon weer voorraad, dan wist de taak voor verlopen `opSinds` en schrijft hij "de … is weer te bestellen". De veiling schrijft bij openen en sluiten, en "Marc sloot de avond" komt bij eerder sluiten. Gebouwd op 17 december 2026: `wijn`, `bericht` en "Marc sloot de avond", elk in dezelfde transactie als de schrijfactie waar ze bij horen (`domein/avond.py`). De korte willekeurige tekst is zes kleine letters of cijfers uit `secrets`. Een `bericht` is één regel van hoogstens 280 tekens, zonder link. Ook gebouwd op 17 december 2026, met deel 2: "de … is op" in de bestel-transactie, "de … is weer te bestellen" in de transactie van verlopen (alleen als de avond nog `open` is) en "een lid nam 2 × …" in de transactie die de bestelling op `betaald` zet, één rij per regel. De naam in de feed is de `korteNaam`, en anders de `naam`.
- **`tijdlijn`**: `bestellingId`, `tijdstipId` (zoals bij `feed`), `tijdstip`, `stap`, bij `betaling-gestart` de `poging` (1, 2, 3), bij `melding-mollie` de `mollieStatus`, en `vervaltOp` (180 dagen na `tijdstip`, in seconden sinds 1970, zoals bij `weergaven`). Een rij bevat nooit een `lidId`, een naam, een adres of een bedrag. De stappen staan onder Tijdlijn en signalen in hoofdstuk 3. In de code (sinds 17 december 2026) is de tekst na het `#` in `tijdstipId` de klok in nanoseconden (19 cijfers) plus zes tekens uit `secrets`, zodat stappen in dezelfde seconde op volgorde blijven.
- **`tellers`**: `tellerId` (`model#<dag>`, bijvoorbeeld `model#2026-11-21`; de dag in UTC), `aantal` en `vervaltOp` (drie dagen na het eerste tellen, in seconden sinds 1970). Herkennen, teksten en straks het etiket tellen in dezelfde rij. Er staat geen `lidId` in en niets van de invoer.

`minimaalVolgendBod` bestaat omdat DynamoDB in een voorwaarde niet kan rekenen. Bij het klaarzetten is het `startbod`; na elk bod wordt het `bod + minimaleVerhoging`.

**Herkomst van de velden voor de avond.** `aangekondigd` als status, `opTafelSinds`, `opSinds`, `partij`, `kleur`, `land`, `korteNaam`, `veilingBegin`, `geopend`, `bieder` en de tabel `feed` komen uit design-v3 en V4 en staan sinds 21 november 2026 in dit hoofdstuk, als voorlopige bouwkeuze uit de besluiten in het plan. Het prototype in `app/` noemt de status van de avond nog `fase` (`aangekondigd`, `live`, `gesloten`); `live` is hier `open`.

**Vastgelegd uit de code op 30 november 2026.** Deze details stonden alleen in `functions/wijnclub/domein/`; een herbouw neemt ze over.

- **Het nummer van een bestelling van de lijst** is `b-` gevolgd door de eerste 32 tekens van de SHA-256 (hexadecimaal) van `<lidId>:<sleutel>` in UTF-8 (`bestelling.bestelling_id_uit_sleutel`). Een sleutel die niet aan de vorm voldoet, geeft `ongeldige_sleutel`.
- **`ingevoerdDoor`** is `lid` bij een bestelling van de lijst en bij een gewonnen fles. De waarde bij een bestelling namens een lid wordt vastgelegd als die aanroep gebouwd wordt.
- **`voorraadGereserveerd`** is waar bij `lijst` en `namens`, en onwaar bij `bieding`: een gewonnen fles houdt geen voorraad vast.
- **Een bestelling uit een veiling** heeft één regel met `aantal` 1 en als `prijs` het hoogste bod, geen `lijstId` en `ingevoerdDoor` `lid`. Zonder `lijstId` staat hij niet in `lijst-index`; Marcs overzicht van een avond haalt de gewonnen fles daarom uit de wijn. Hoe het `bestellingId` van zo'n bestelling wordt gemaakt, ligt nog niet vast: de tests gebruiken een vaste tekst. Leg het vast bij de bouw van de veiling.
- **Lege velden.** Een veld zonder waarde wordt niet opgeslagen (`dynamo.item`). Binnen een lijst of een samengesteld veld wordt een lege waarde wel opgeslagen, als `NULL`. De API laat een veld zonder waarde weg en stuurt geen `null`.
- **`aantalBiedingen`** begint te tellen bij het eerste bod; vóór dat bod ontbreekt het veld.
- **`signalen` en `signaalGemeldOp`** op een bestelling horen bij Tijdlijn en signalen in hoofdstuk 3 en staan nog niet in de lijst van velden hierboven; ze zijn niet gebouwd.

## 3. Levensloop van een avond en een bestelling

### Een avond

```mermaid
stateDiagram-v2
    [*] --> concept: Marc maakt de avond aan
    concept --> aangekondigd: Marc kondigt aan
    aangekondigd --> open: openVan bereikt
    open --> gesloten: openTot bereikt of Marc sluit
    gesloten --> [*]
```

- **`concept`.** Marc plant de avond en zet wijnen klaar. Leden zien niets. `POST /api/beheer/lijsten` controleert de levering, zoals onder Levering. Er mogen meerdere concepten naast elkaar staan. Een wijn klaarzetten kopieert de velden van de kaart naar `wijnen` en voegt prijs, aantal, `volgorde` en letter toe; een latere wijziging van de kaart verandert een geplande wijn niet. In het prototype plant Marc een concept in vier stappen: gegevens, wijnen uit de voorraad, volgorde en veiling, controleren. "+ Uit de voorraad", bij een concept en op de avond van nu, kiest meerdere wijnen in één keer (sinds 18 december 2026, roadmap onderwerp 29, O1): een tik op een kaart kiest hem en klapt prijs en aantal eronder open, nog een tik haalt hem weg, en één knop zet alles klaar in de volgorde van het kiezen. Klopt een prijs of aantal niet, dan noemt de melding de wijn en staat er nog niets klaar. Op de avond van nu gaat elke wijn apart via `POST /api/beheer/wijnen`, na elkaar; mislukt er een, dan blijft het paneel open met de melding en gaat wat al klaarstaat uit de keuze. De veiling blijft één fles.
- **De voorraad telt mee** (onderwerp 30, stap A; gebouwd in het prototype op 20 december 2026, achter de schakelaar `VOORRAAD_TELT`, `VITE_VOORRAAD_TELT=aan`, standaard uit tot Marc ja zegt). Heeft de kaart `flessen` en `prijs`, dan vult klaarzetten ze in, met "Van de kaart" erbij: het aantal is alles wat er ligt. Marc kan beide overschrijven, maar het aantal niet hoger dan er ligt (`mag_klaarzetten`); dan noemt de melding de wijn en hoeveel er liggen, en staat er niets klaar. Klaarzetten haalt het aantal van de kaart (`na_klaarzetten`), het aantal van een klaargezette wijn wijzigen boekt het verschil (`na_wijzigen`, en hoger dan wat klaarstaat plus wat er ligt kan niet), en een wijn van de avond halen of een concept weggooien zet het terug (`na_weghalen`). Het aantal op een kaart gaat nooit onder 0. Een kaart zonder `flessen` werkt zoals eerst: Marc typt het aantal en er wordt niets geteld. Bij een nieuwe fles staan Hoeveel heb je er? en Prijs per fles op het nakijkscherm, ingevuld uit het WhatsApp-bericht als dat ze noemt; beide mogen leeg blijven. In de voorraad toont elke kaart "24 flessen · € 12,50" of "niet geteld"; Wijzig de kaart heeft beide velden, en Tel opnieuw zet het aantal recht, bijvoorbeeld na een fles die Marc buiten de app verkocht. Alleen als het aantal verandert, schuift `geteldOp` mee. In AWS komt dit met `wijnkaarten` en `/api/beheer/kaarten` (deel 2): een stap `SET flessen = flessen - :aantal` met de voorwaarde `flessen >= :aantal` in dezelfde transactie als het klaarzetten, anders `409` met `te_weinig_flessen`.
- **Het voorstel** (onderwerp 30, stap B; gebouwd in het prototype op 20 december 2026, achter de schakelaar `VOORSTEL`, `VITE_VOORSTEL=aan`, die alleen aan gaat als ook `VOORRAAD_TELT` aan staat; standaard uit). Op Plannen staat het blok Voorstel van de app met de knop Stel een avond voor. Staan de huisregels uit, dan zegt het blok dat. Anders maakt de app een gewoon `concept`: de titel en de levering uit de huisregels, de eerstvolgende vaste weekdag en begintijd in Nederlandse tijd na nu (en na het begin van de avond die loopt), en de wijnen die `stel_voor(kaarten, huisregels, vorige_avond, nu)` kiest (`domein/voorstel.py` en `app/src/voorstel.ts`, met de gedeelde gevallen onder `stelVoor`). Die wijnen worden klaargezet zoals Marc dat doet, met de prijs van de kaart en alles wat er ligt, dus de kaarten tellen af. De vorige avond is de avond die leden het laatst zagen. Geen willekeur: dezelfde invoer geeft hetzelfde voorstel. De stappen:
  1. **Wat mag.** Een kaart met `kleur`, `prijs`, `foto`, `tekst` en minstens `minFlessen` flessen. Niet als het jaar van nu buiten "drinken" valt, voor zover Marc daar jaartallen in schreef: twee jaartallen zijn van en tot, één jaartal is tot, behalve na "vanaf" of "na".
  2. **Wat voorgaat.** Eerst `voorkeur`, dan een restant (op de vorige avond en daar uitverkocht), dan wat het langst ligt (`aangemaakt`), en achteraan wat op de vorige avond stond en niet uitverkocht raakte. Bij gelijke stand beslist `aangemaakt`, daarna `kaartId`.
  3. **De mix.** Per kleur het aantal uit `mix`, in de volgorde bubbels, wit, rosé, rood, zoet. Hoogstens één wijn per producent (zonder hoofdletters en spaties eromheen), tenzij een kleur anders niet vol komt. Een kaart zonder producent telt als een eigen producent.
  4. **De prijzen.** Ligt alles onder de `prijsgrens`, of alles erop of erboven, dan wisselt de laatst gekozen wijn voor de eerstvolgende van dezelfde kleur aan de andere kant. Is die er niet, of heeft de laatst gekozen wijn `voorkeur`, dan blijft het voorstel staan.
  5. **De volgorde.** Bubbels, wit, rosé, rood, zoet; binnen een kleur van licht naar vol als elke gekozen wijn van die kleur een `volheid` heeft, anders van goedkoop naar duur.
  6. **Te weinig.** Minder dan `aantalWijnen`: een korter voorstel met `tekort` (`nodig`, `gevonden` en per kleur wat ontbreekt). Minder dan `minimumWijnen`: geen concept, alleen het tekort, in gewone taal met een knop naar de voorraad.

  Elke wijn krijgt een vaste reden: `voorkeur`, `restant`, `ligt_het_langst` of `vult_de_mix` (gekozen om een kleur vol te krijgen, de prijzen te spreiden, of achteraan uit de vorige avond). In de stap Wijnen staat bij elke voorgestelde wijn de zin voor Marc, en bovenaan Voorstel van de app tot Marc een wijn weghaalt of toevoegt. Wisselen gaat zoals altijd: Wijzig, Haal van de avond en + Uit de voorraad. Aankondigen telt `gewisseld` en zet `voorkeur` uit op de kaarten die nu op de avond staan. Met de API-bron gaan `voorstel` en `gewisseld` nog niet mee naar de server: concepten staan nog alleen in de browser. Het scherm Huisregels (`#/beheer/huisregels`, vanuit Plannen en op een breed scherm in het zijmenu) heeft de velden van `instellingen` en het vinkje Stel avonden voor. Zonder de schakelaar is er geen knop, geen vinkje en geen scherm, en opent `#/beheer/huisregels` Plannen. Geen veiling in het voorstel.
- **Aankondigen mag** als `waarom_niet_aankondigen` in `domein/avond.py` geen redenen geeft. Die geeft ze in deze volgorde: `andere_avond` (er is al een avond aangekondigd of open), `geen_titel`, `geen_tijd`, `tijd_omgekeerd`, `begin_voorbij`, `geen_levering`, `geen_wijn` (geen wijn op de lijst), `hamer_buiten_avond` (de hamer van de veiling valt niet binnen de avond: na het begin en uiterlijk op het einde). De gevallen staan in `tests/gedeeld/regels.json` en gelden ook voor `waaromNietAankondigen` in de web-app, die bij Controleren elke reden in gewone taal toont.
- **`aangekondigd`.** Met `PUT /api/beheer/lijsten/{lijstId}` en `status` `aangekondigd` gaat er een melding `aankondiging` naar alle leden met meldingen aan, en komen er eenmalige taken in EventBridge Scheduler op `openVan` en `openTot`, en op `veilingBegin` en `eindtijd` als er een veiling is. Worden na het aankondigen de tijden gewijzigd of komt de veiling er later bij, dan zet `PUT /api/beheer/lijsten/{lijstId}` of `POST /api/beheer/wijnen` de taken opnieuw. Dit is de enige plek die taken voor een avond en zijn veiling aanmaakt. Er kan hoogstens één avond tegelijk aangekondigd of open zijn. De tijden moeten kloppen: `openVan` vóór `openTot`, en bij een veiling `openVan` ≤ `veilingBegin` < `eindtijd` ≤ `openTot`; anders `400` met `ongeldig_moment`. Het aanbod toont de aankondiging met alle wijnen die klaarstaan; geen ervan is te bestellen. Gebouwd op 17 december 2026, zonder de melding en zonder de taken van de veiling: zie Zo staat de avond in de code hieronder.
- **`open`.** De taak op `openVan` zet de status op `open`, op voorwaarde dat die nog `aangekondigd` is, en stuurt de melding `begin` aan de leden met de `lijstId` in `herinneren`. Besloten op 30 november 2026: Marc mag de avond ook eerder openen, met de knop Begin de avond. Dat is `PUT /api/beheer/lijsten/{lijstId}` met `status` `open`, alleen vanuit `aangekondigd`; de aanroep zet `openVan` op nu en stuurt dezelfde melding. De taak op `openVan` doet daarna niets meer, door zijn voorwaarde. Gebouwd op 17 december 2026, zonder de melding. Marc zet wijnen op tafel met `POST /api/beheer/wijnen/{wijnId}/op-tafel`: dat zet `opTafelSinds` en `partij` (de voorraad op dat moment) en schrijft een rij in `feed`. Alleen een wijn op tafel is te bestellen. Wat Marc zegt, komt met `POST /api/beheer/lijsten/{lijstId}/feed` in de feed.
- **`gesloten`.** Zie De lijst sluiten. Het aanbod toont dan de terugblik, uit de wijnen en de feed van deze avond, tot er een nieuwe avond aangekondigd is. Wat nooit op tafel kwam, staat niet in de terugblik; de veiling wel, met de uitkomst.
- **De veiling en het sluiten.** De taak op `openTot` sluit de avond niet zolang de veiling open is: hij plant zichzelf opnieuw op de `eindtijd` en sluit de avond na de hamer. Eerder sluiten kan niet zolang de veiling open is (`409` met `veiling_loopt`). Staat de veiling nog op `klaar` als de avond sluit, dan gaat hij naar `gesloten` zonder winnaar en vervallen zijn taken.

**Pollen.** De web-app roept `GET /api/aanbod?sinds=<tijdstip>` elke 3 seconden aan zolang het scherm zichtbaar is (`document.visibilityState`), met het `tijdstip` van de laatste rij uit de feed die ze al heeft. `sinds` is inclusief; de web-app laat rijen vallen waarvan ze de `tijdstipId` al kent. Het antwoord bevat de status van de avond, de voorraad van elke wijn op tafel, de stand van de veiling en alleen de nieuwe rijen uit de feed. Bij terugkomst in de app vraagt ze meteen. Bij 30 leden is dat ongeveer 10 aanroepen per seconde; de begrenzing van de API ligt daarom op 50 per seconde met een piek van 100 (sinds 17 december 2026). Een eigen grens per lid voor bieden en bestellen is er nog niet (punt B4).

**Zo staat de avond in de code** (`domein/avond.py`, `domein/wijnen.py`, `handlers/beheer_lijsten.py`, `handlers/beheer_wijnen.py`, `handlers/taak.py` en `taken.py`, gebouwd op 17 december 2026):

- **Wat Marc met `PUT /api/beheer/lijsten/{lijstId}` mag.** Naar `aangekondigd` alleen vanuit `concept`, naar `open` alleen vanuit `aangekondigd`, naar `gesloten` alleen vanuit `open`; anders `409` met `ongeldige_overgang`. Beginnen en sluiten gaan zonder andere velden. Een gesloten avond verandert niet meer (`409` met `avond_dicht`). Het begin van een open avond ligt vast; het einde mag nog, als het minstens een minuut na nu ligt.
- **Aankondigen** gebruikt `waarom_niet_aankondigen` met nu plus een minuut, zodat de taak op `openVan` in de toekomst ligt. Geeft die redenen, dan volgt `409` met `niet_aan_te_kondigen` en de redenen in `redenen`, in dezelfde volgorde. Zo dekt `andere_avond` de `409` "er is al een avond aangekondigd of open". Twee keer tegelijk aankondigen wordt niet tegengehouden door een voorwaarde: de controle op een andere avond is een query vooraf.
- **Elke overgang is een voorwaardelijke schrijfactie** op de status die de handler net las. Veranderde die intussen, bijvoorbeeld door een taak, dan `409` met `ongeldige_overgang`. Eerder sluiten schrijft "Marc sloot de avond" in de feed in dezelfde transactie.
- **Eerst de taken, dan de avond.** Mislukt het schrijven van de avond daarna, dan doet een taak niets, want zijn voorwaarde is de status. Verzet Marc een tijd en mislukt dan het schrijven, dan kan de taak op een andere tijd staan dan de avond; Marc zet hem goed door opnieuw te bewaren.
- **Een taak** zet `open` op voorwaarde dat de status `aangekondigd` is en `openVan` niet later ligt dan nu plus een minuut, en `gesloten` (met `geslotenOp`) op voorwaarde dat de status `open` is en `openTot` niet later ligt dan nu plus een minuut. Zo doet een taak die te laat, te vroeg of twee keer afgaat niets, ook als Marc de avond al eerder begon, sloot of verzette.
- **Op tafel** is één transactie: de avond is `open`, de wijn hoort bij die avond, is van de soort `vast`, staat nog niet op tafel en heeft nog de voorraad die gelezen is; dan `opTafelSinds`, `partij` en de rij `wijn` in de feed. Een wijn van een andere avond of de veiling geeft `404`, een avond die niet open is `409` met `avond_dicht`, een wijn die al op tafel staat `409` met `al_op_tafel`.
- **Een wijn klaarzetten** kan op een avond in `concept`, `aangekondigd` of `open`; de transactie controleert dat. `letter` is de eerste vrije letter na de wijnen van de lijst (A, B, … Z, AA), tenzij Marc er een meestuurt; `volgorde` is één na de hoogste. Wijzigen kan zolang de wijn niet op tafel staat (`409` met `al_op_tafel`). De veiling klaarzetten en een foto bij een wijn bewaren zijn er nog niet.

### Een bestelling

Eén regel bepaalt alles: **een bestelling blijft open tot `betaalVoor`, en alleen een geslaagde betaling of het verstrijken van die tijd verandert de status.** Een mislukte of afgebroken betaling verandert niets; het lid kan binnen de termijn opnieuw betalen.

**Elke bestelling wordt apart betaald**, met iDEAL via Mollie. Van de lijst betaalt het lid meteen bij het bestellen: Marc houdt de flessen 15 minuten vast. De voorraad gaat bij het bestellen omlaag; is er na 15 minuten niet betaald, dan verloopt de bestelling en komt de voorraad terug. Bijbestellen is een nieuwe bestelling, met een eigen betaling. Er is geen gezamenlijke betaling bij het sluiten van de lijst.

```mermaid
stateDiagram-v2
    [*] --> open: besteld, voorraad gereserveerd
    open --> betaald: Mollie meldt paid
    open --> verlopen: betaalVoor verstreken zonder betaling
    betaald --> terugbetaald: Mollie meldt een terugbetaling
    verlopen --> [*]
    terugbetaald --> [*]
```

| Soort bestelling | Ontstaat als | `betaalVoor` | Voorraad gereserveerd |
| --- | --- | --- | --- |
| `lijst` | Een lid bestelt van de lijst | 15 minuten na het bestellen | Ja |
| `namens` | Marc een bestelling voor een lid invoert | 48 uur na het invoeren | Ja |
| `bieding` | Een bieding sluit met een winnaar | 48 uur na sluiten van de bieding | Nee, de fles is al van de lijst af |

Het sluiten van de lijst verandert geen enkele `betaalVoor`. De regels staan in `domein/bestelling.py`.

### Levering

Een bestelling wordt gebracht of gehaald:

- **`brengen`**: Marc brengt de flessen aan huis, in het tijdvak dat hij voor de lijst instelt, zoals donderdagavond van 18:00 tot 20:00.
- **`halen`**: het lid haalt de flessen bij Marc op, op het moment en de plek die hij voor de lijst instelt.

Per lijst kiest Marc of hij brengen, halen of beide aanbiedt, met `van` en `tot` en bij halen `waar` (zie `lijsten` in hoofdstuk 2). De app controleert dat er minstens één is, dat `van` vóór `tot` ligt en dat halen een plek heeft, van hoogstens 200 tekens.

Bij bestellen controleert de app de levering met wat in de opslag staat, nooit met wat de aanvraag zegt:

- Geen levering gekozen: `geen_levering`. Iets anders dan `brengen` of `halen`: `onbekende_levering`.
- Een levering die de lijst niet aanbiedt: `levering_niet_aangeboden`.
- Brengen terwijl het lid geen afleveradres heeft: `geen_adres`.

Het adres komt niet op de bestelling. De afleverlijst leest het uit `leden`, zodat er geen kopieën van ontstaan. Bewaren bij Marc is uit de pilot en staat op de [roadmap](roadmap.md), onderwerp 9.

### Bestellen van de lijst

1. De app controleert de regels: minstens één wijn, elk aantal tussen 1 en 24, elke wijn één keer, hoogstens 25 regels. Daarna de levering, zoals hierboven.
2. De web-app stuurt per bestelpoging een `sleutel` mee: een willekeurige tekst van 8 tot 64 letters, cijfers en streepjes, zoals een UUID. Ze maakt die aan als het lid op Bestel tikt en stuurt dezelfde sleutel mee als ze de aanroep herhaalt. Het `bestellingId` wordt afgeleid van het lid en de sleutel, zodat dezelfde poging altijd hetzelfde nummer geeft.
3. Eén transactie in DynamoDB doet alles of niets:
   - controleer dat de lijst `open` is en `openTot` niet voorbij;
   - controleer per wijn dat hij op tafel staat (`opTafelSinds` gezet);
   - verlaag per wijn de `voorraad`, op voorwaarde dat er genoeg is;
   - schrijf de bestelling met status `open` en `betaalVoor` 15 minuten na nu, op voorwaarde dat het `bestellingId` nog niet bestaat.
4. Mislukt de transactie, dan kijkt de app in deze volgorde naar de reden:
   - **Een botsing in de tijd.** Bestellen twee leden op hetzelfde moment dezelfde wijn, dan breekt DynamoDB één van de twee af zonder dat er iets op is. De app probeert het hoogstens drie keer opnieuw, met een korte willekeurige pauze. Lukt het dan nog niet, dan krijgt het lid `503` en probeert de web-app het opnieuw met dezelfde sleutel.
   - **De bestelling stond er al.** Dezelfde poging kwam twee keer binnen, bijvoorbeeld na een time-out of een dubbele tik. Het lid krijgt de bestaande bestelling terug met `201`, zonder nieuwe betaling; er komt geen tweede bestelling. Is hij nog open, dan start de web-app de betaling met Betaal.
   - **Een voorwaarde faalde.** De app leest de avond en de wijnen opnieuw en beslist met `waarom_niet_bestellen`: `409` met `avond_dicht`, `niet_op_tafel` of `uitverkocht` met de wijnen die op zijn. Is er toch genoeg, dan was de stand die hij las verouderd en probeert hij het opnieuw, binnen dezelfde drie keer. Er is niets gereserveerd.
5. Gelukt: de app start meteen de betaling, zoals onder Betalen, en het lid krijgt `201` met de bestelling en de `betaalUrl`. De web-app stuurt het lid door naar de betaalpagina. Lukt het starten bij Mollie niet, dan blijft de bestelling staan zonder `betaalUrl`; het lid kan binnen de 15 minuten op Betaal tikken.
6. Bestelt het lid opnieuw van dezelfde lijst, met een nieuwe sleutel, dan ontstaat een tweede bestelling met een eigen houdtijd en een eigen betaling. Bestellingen worden nooit achteraf gewijzigd.
7. De gekozen levering wordt als voorkeur op het lid bewaard, in `leveringVoorkeur`.

**Zo staat het in de code** (`domein/bestelling.py`, vastgelegd op 30 november 2026):

- **De voorwaarde op een wijn** hangt af van de voorraad die de handler net las (sterk consistent). Neemt een regel de laatste flessen, dan is de voorwaarde `voorraad = :aantal`, en zet dezelfde transactie `opSinds` en schrijft hij "de … is op" in `feed`. Anders is de voorwaarde `voorraad > :aantal`. Daarnaast altijd: `attribute_exists(opTafelSinds)`, de wijn hoort bij deze `lijstId` en is van de soort `vast` (sinds 17 december 2026).
- **Vóór de transactie** beslist `waarom_niet_bestellen` op de gelezen stand, in deze volgorde: `avond_dicht` (geen avond `open`, of `openTot` niet na nu), een wijn die er niet is, van een andere avond of de veiling (`onbekende_wijn`, naar de web-app als `ongeldige_regels`), `niet_op_tafel` (de eerste wijn die niet op tafel staat), en `uitverkocht` met alle wijnen waarvan te weinig is. Een wijn van een andere avond telde vroeger als op; nu is het een fout in de regels.
- **De volgorde van de stappen** in de transactie: de avond, de wijnen in de volgorde van de regels, de bestelling, en daarna de rijen voor de feed. Zo blijft de bestelling op de plek na de wijnen, waar `bestaat_al` hem zoekt.
- Een fout in de regels gaat als `ongeldige_regels` naar de web-app; de preciezere code (`geen_regels`, `te_veel_regels`, `ongeldige_regel`, `ongeldig_aantal`, `dubbele_wijn`, `ongeldige_sleutel`, `onbekende_wijn`) alleen naar het logboek. Dat doet `code_voor_web`; de codes van de levering gaan ongewijzigd door, en `onbekende_soort`, die een aanvraag niet kan veroorzaken, wordt `fout`.
- De redenen van een mislukte transactie staan in de volgorde van de stappen: eerst de lijst, dan de wijnen in de volgorde van de regels, dan de bestelling zelf.
- Opnieuw proberen gebeurt alleen bij `TransactionConflict`, `ThrottlingError` en `ProvisionedThroughputExceeded` (`dynamo.TIJDELIJK`), en alleen als geen enkele voorwaarde faalde.
- Betalen kan zolang de status `open` is en nu vóór `betaalVoor` ligt; op `betaalVoor` zelf niet meer.

### Namens een lid

1. Marc voert regels en levering in voor een lid, bijvoorbeeld na een bericht in de groep. De controles en de transactie zijn dezelfde als bij bestellen van de lijst; de adrescontrole gaat over het lid voor wie hij bestelt. `betaalVoor` is 48 uur na het invoeren.
2. Het antwoord bevat een `betaalLink`: een link naar de bon in de app (`#/bon/{bestellingId}`), en geen link van Mollie, want een betaling bij Mollie verloopt na 15 minuten. De app stuurt het lid een melding met die link (`betaallink` in `berichten`), en Marc kan dezelfde link kopiëren om in WhatsApp te sturen. Met `POST /api/beheer/bestellingen/{id}/betaallink` stuurt Marc hem opnieuw. Het lid opent hem, logt zo nodig in en tikt op Betaal.
3. Tot het lid betaalt of de termijn voorbij is, blijft de voorraad vast.

### De lijst sluiten

1. Een eenmalige taak in EventBridge Scheduler staat op `openTot`. Marc kan de lijst ook eerder sluiten.
2. De taak, of `PUT /api/beheer/lijsten/{lijstId}` met `status` `gesloten`, zet de status van de lijst op `gesloten`, op voorwaarde dat die nog `open` is, schrijft `geslotenOp` en zet "Marc sloot de avond" in de feed als Marc eerder sloot. Een taak die daarna afgaat, doet niets. Gebouwd op 17 december 2026, zonder de controle `veiling_loopt`.
3. Er volgt geen betaling achteraf: elke bestelling is al betaald of heeft een eigen termijn. Een bestelling van vlak voor het sluiten blijft binnen zijn 15 minuten te betalen. Verloopt hij toch, dan komt de voorraad terug op een gesloten lijst en is hij niet meer te bestellen.
4. **De voorraad telt mee** (onderwerp 30, stap A, in het prototype achter `VOORRAAD_TELT`): wat van een wijn met een kaart die telt niet verkocht is, ook wat nooit op tafel kwam, gaat bij het sluiten terug naar de kaart (`na_sluiten`). Op De avond staat dan het blok Terug in de voorraad, met per wijn "6 flessen terug in de voorraad" en de vraag "Klopt dit nog?", die de kaart opent met Tel opnieuw. Verloopt een bon na het sluiten, dan gaan zijn flessen in het prototype ook naar de kaart in plaats van naar de gesloten lijst. In AWS is dat het open punt uit deel 2: het terugboeken wacht tot er geen open bon meer is, of `verlopen` boekt bij een wijn met `terugOp` naar de kaart; `terugOp` op de wijn zorgt dat twee keer terugboeken niets doet.

### Betalen

1. Het lid komt van Bestel of tikt op Betaal bij een open bestelling. Elke betaling hoort bij precies één bestelling.
2. De app controleert dat de bestelling van het lid is, `open` is en dat `betaalVoor` niet voorbij is. Of de lijst open of gesloten is, doet er niet toe.
3. De app maakt bij Mollie een betaling aan voor het `totaal`, schrijft die met het `bestellingId` in `betalingen`, zet het nummer bij `betaalpogingen` op de bestelling en stuurt het lid naar de betaalpagina. Een iDEAL-betaling verloopt bij Mollie na 15 minuten; binnen de termijn kan het lid een nieuwe starten.

4. Na de betaalpagina komt het lid terug op `#/bon/{bestellingId}`. De bon meldt dat, vraagt de status tot hij betaald of vervallen is en biedt opnieuw betalen; zie Terug op de bon in hoofdstuk 5.

Een betaling die vlak voor het einde van de houdtijd start, kan bij Mollie nog tot 15 minuten later slagen. De taak voor verlopen wacht daarop, dus de flessen staan hoogstens ongeveer een half uur vast.

### Melding van Mollie

1. De melding bevat alleen het nummer van de betaling. De app zoekt de bestelling op in `betalingen` en haalt de status op bij Mollie.
2. `paid`: de bestelling gaat van `open` naar `betaald`, op voorwaarde dat hij nog `open` is. Het nummer van de betaling komt als `mollieBetalingId` op de bestelling.
3. Faalt die voorwaarde, dan leest de app de bestelling opnieuw en beslist:
   - `betaald` met hetzelfde `mollieBetalingId`: dezelfde melding kwam nog eens. Er gebeurt niets.
   - `betaald` of `terugbetaald` met een ander `mollieBetalingId`: het lid heeft **dubbel betaald**, bijvoorbeeld door twee betalingen tegelijk te starten. De status blijft staan, `controleNodig` gaat aan en er gaat een alarm af. Marc betaalt de tweede betaling terug.
   - `verlopen`: de status blijft `verlopen`, `controleNodig` gaat aan en er gaat een alarm af. Marc levert alsnog of betaalt terug.
4. Een terugbetaling van de betaling waarmee de bestelling betaald is: de status wordt `terugbetaald`. De voorraad komt niet vanzelf terug; dat beslist Marc. Een terugbetaling van een andere betaling, de dubbele, verandert de status niet.
5. Elke andere status van de betaling: geen wijziging.
6. De app antwoordt `200`, ook als het nummer onbekend is of niet aan het patroon voldoet; dat wordt gelogd, zonder het nummer. Lukt het ophalen bij Mollie of het lezen van de opslag niet, dan antwoordt de app `503`, zodat Mollie het later opnieuw probeert (sinds 17 december 2026; eerder stond hier altijd `200`).

### Verlopen

Een taak in EventBridge Scheduler draait elke minuut. Hij zoekt via `betaal-index` de bestellingen met status `open` waarvan `betaalVoor` voorbij is, en vraagt per bestelling bij Mollie de status op van alle betalingen in `betaalpogingen`. Alleen de laatste is niet genoeg: een eerdere betaling kan nog slagen nadat een latere is afgebroken.

- Eén ervan betaald: verwerken als een melding.
- Geen betaald, maar één nog bezig (`open`, `pending`, `authorized`): niets doen. De volgende ronde kijkt opnieuw.
- Anders: één transactie zet de status op `verlopen`, schrijft `verlopenOp` en geeft de voorraad terug, op voorwaarde dat de status nog `open` is. Bij een bestelling van de lijst krijgt Marc geen bericht: de flessen zijn meteen weer te bestellen. Was er wel een betaalpoging, dan volgt een signaal; zie Tijdlijn en signalen. Bij een bestelling namens een lid krijgt hij wel bericht.

Bij een verlopen bestelling uit een bieding komt er geen voorraad terug. Marc krijgt bericht en beslist of de fles naar de volgende bieder gaat.

**Bericht aan Marc** is een melding aan de leden van de groep `beheer`, met e-mail als terugval, en de bestelling staat bij Afleveren als vervallen. Het telt niet in `berichten`.

Dezelfde taak stuurt bij een bestelling `namens` of `bieding` die 24 uur vóór `betaalVoor` nog open is één herinnering, en zet `herinnerdOp` zodat het bij één blijft. Bij een bestelling van de lijst is er geen herinnering: het lid betaalt meteen.

### Zo staan bestellen en betalen in de code

Gebouwd op 17 december 2026, deel 2 van de avond: `domein/bestelling.py`, `mollie.py`, `betaling.py`, `lidaanroep.py` en de handlers `bestellen`, `bestellingen`, `betalen`, `mollie_melding` en `verlopen`.

- **Bestellen** (`handlers/bestellen.py`) controleert in deze volgorde: `401`, de regels en de sleutel (`400`), de rij van het lid (`leden.mag_bestellen` onwaar: `403` met `niet_bevestigd`), een bestelling die er al is (`201`, zonder nieuwe betaling), en dan hoogstens drie keer: de avond die `open` is, de wijnen (sterk consistent), de levering en het adres, `waarom_niet_bestellen`, de transactie. Na drie botsingen of verouderde standen: `503` met `fout`. `bestelduur` wordt alleen bewaard als het een heel getal van 0 tot en met 86400 is. Daarna `leveringVoorkeur` op het lid (met `attribute_exists(lidId)`), de stap `gemaakt` en meteen de betaling.
- **Een betaling starten** (`betaling.start`): poging *n* is één meer dan het aantal in `betaalpogingen`, met de `Idempotency-Key` `<bestellingId>#<n>`. De `redirectUrl` is `<site>/#/bon/<bestellingId>`, met het adres van de site uit de SSM-parameter in `SITE_ADRES_PARAMETER`, gelezen met `gebruikers.site_adres()` (één keer per opstart, alleen `https://`). De `webhookUrl` is `https://<api-domein>/api/webhooks/mollie`, met het domein uit `API_DOMEIN`. Daarna één transactie: een rij in `betalingen` (met `attribute_not_exists`) en het nummer achter aan `betaalpogingen`. Faalt die omdat de rij er al is (dezelfde poging twee keer, en Mollie gaf dezelfde betaling terug), dan gaat de `betaalUrl` toch terug. Lukt Mollie niet, dan de stap `betaling-niet-gestart` en geen `betaalUrl`.
- **De omschrijving bij Mollie** is "Wijnclub, bon " met de eerste 8 tekens na `b-`. Er komt geen naam van een lid in, want de omschrijving staat op het bankafschrift. Of Marc een andere tekst wil, is nog niet gevraagd.
- **`mollie.py`** praat met Mollie via `urllib`, alleen met `https://api.mollie.com/v2/payments` en `/v2/payments/{id}`, met 5 seconden per aanroep, zonder herhaling en zonder omleidingen te volgen. Een `id` komt pas in het pad als hij aan `^tr_[A-Za-z0-9]{1,32}$` voldoet (SSRF). De sleutel komt uit Secrets Manager (`MOLLIE_GEHEIM`), één keer per opstart; in `test` moet hij met `test_` beginnen en in `prod` met `live_`, anders gaat er geen aanroep uit. Bij een fout staat alleen de HTTP-status en het veld `title` in het logboek.
- **De melding** (`handlers/mollie_melding.py`) leest één `id` uit het formulier (ook in base64, hoogstens 1000 tekens), zoekt de rij in `betalingen` en de bestelling, haalt de status op, schrijft `melding-mollie` en laat `besluit_na_melding` beslissen. Faalt een voorwaarde, dan leest hij de bestelling opnieuw en beslist nog eens, hoogstens drie keer. `controleNodig` zet hij zonder voorwaarde op de status, met de regel `signaal=controle-nodig bestellingId=…` in het logboek.
- **Verlopen** (`handlers/verlopen.py`) draait elke minuut via een vaste taak in de schemagroep van de omgeving, zonder speling en zonder herhaling. Per bestelling uit `betaal-index` haalt hij de status van elke betaalpoging op; mislukt dat, dan blijft de bestelling tot de volgende ronde. Bij verlopen leest hij de wijnen: stond een wijn op 0, dan is de voorwaarde `voorraad = 0` en wist hij `opSinds`, met "weer te bestellen" in de feed als de avond nog `open` is; anders is de voorwaarde `voorraad > 0`. Hij geeft terug hoeveel bonnen verliepen, betaald werden, wachten of mislukten.
- **Je bestellingen** (`handlers/bestellingen.py`): een bestelling van een ander is `404`. `terug` schrijft `terug-van-betalen` alleen als die stap nog niet na de laatste `betaling-gestart` staat, en geeft de bestelling terug.
- **De tellers voor Marc** in `GET /api/beheer/lijsten` tellen alleen bonnen met de status `betaald`: `flessen`, `bonnen` en `betaald` (het bedrag in centen). Een terugbetaalde bon telt niet meer mee.

### Tijdlijn en signalen

Besloten op 21 november 2026: stap A van onderwerp 19 op de [roadmap](roadmap.md) zit in de pilot. Elke bestelling krijgt een tijdlijn in de tabel `tijdlijn`, en een regel over die tijdlijn kan een signaal geven aan Marc of Aidan.

| `stap` | Wie schrijft hem |
| --- | --- |
| `gemaakt` | Bestellen van de lijst, namens een lid, en het sluiten van een bieding |
| `betaling-gestart`, met `poging` | Betalen |
| `betaling-niet-gestart` | Betalen, als Mollie geen betaling teruggeeft |
| `terug-van-betalen` | `POST /api/bestellingen/{id}/terug`, als het lid van de betaalpagina terugkomt op de bon |
| `melding-mollie`, met `mollieStatus` | De melding van Mollie |
| `betaald`, `verlopen`, `terugbetaald` | De overgang van de status |
| `herinnerd`, `betaallink-verstuurd` | De taak voor verlopen, en Marc |
| `afgeleverd` | Afleveren. Haalt Marc het vinkje weg, dan komt er `niet-afgeleverd` bij |

- **Schrijven mag een bestelling nooit raken.** De rij wordt na de transactie geschreven, niet erin. Mislukt het schrijven, dan staat dat in het logboek en gaat de bestelling of betaling gewoon door. Een tijdlijn kan dus een stap missen; de status op de bestelling blijft de waarheid.
- **`terug-van-betalen` heeft geen velden.** Het lid komt uit het token; een bestelling van een ander geeft `404`. De stap wordt hoogstens één keer per betaalpoging geschreven.
- **Geen persoonsgegevens.** Geen `lidId`, naam, adres of bedrag in de rij. Wie het lid is, staat op de bestelling.

**Gebouwd op 17 december 2026:** de tabel en de stappen `gemaakt` (alleen bij bestellen van de lijst), `betaling-gestart`, `betaling-niet-gestart`, `terug-van-betalen`, `melding-mollie`, `betaald`, `verlopen` en `terugbetaald` (`domein/bestelling.tijdlijn_rij`, `opslag.schrijf_tijdlijn`). `herinnerd`, `betaallink-verstuurd`, `afgeleverd` en `niet-afgeleverd` komen met week 7, net als de signalen.

**Signalen.** De regels komen in `domein/signalen.py`, met tests; dat bestand is er nog niet, zie hoofdstuk 8. De taak voor verlopen rekent ze elke minuut uit voor de bestellingen van de lopende en de laatst gesloten avond, en zet het resultaat als `signalen` op de bestelling. Die schrijfactie raakt de status niet en heeft geen voorwaarde op de status.

| Signaal | Regel | Voor | Ingrijpen |
| --- | --- | --- | --- |
| `betaalpoging-vervallen` | Soort `lijst`, status `verlopen`, en minstens één `betaling-gestart` | Marc | De bestelling opnieuw invoeren namens het lid |
| `veel-betaalpogingen` | Drie of meer keer `betaling-gestart`, en nog `open` | Marc | Het lid een bericht sturen, of de betaallink |
| `betaling-niet-gestart` | De stap staat in de tijdlijn | Aidan | De storing nakijken. Het lid kan opnieuw op Betaal tikken |
| `melding-blijft-uit` | `terug-van-betalen`, en twee minuten later geen `melding-mollie` | Aidan | De taak voor verlopen vraagt de status zelf op, dus de bestelling komt goed. De oorzaak nakijken |
| `controle-nodig` | `controleNodig` staat aan | Marc | Terugbetalen in Mollie, of alsnog leveren |
| `niet-afgeleverd` | Status `betaald`, geen `afgeleverdOp`, en het moment van brengen of halen is een dag voorbij | Marc | Afleveren of afvinken |
| `niet-ingelogd` | Een lid met `uitgenodigdOp` van drie dagen of langer geleden en zonder `eersteLoginOp` | Marc | Het e-mailadres nakijken en opnieuw uitnodigen |

- **Bericht.** Een signaal voor Marc gaat als melding naar de groep `beheer`, met e-mail als terugval, één keer per signaal per bestelling; `signaalGemeldOp` op de bestelling houdt dat bij. Het telt niet in `berichten`. Een signaal voor Aidan is een regel in het logboek met een alarm in CloudWatch.
- **`niet-ingelogd` gaat over een lid, niet over een bestelling.** Het komt uit `leden` en gebruikt de tijdlijn niet. De taak rekent het één keer per dag uit, en Marc krijgt hoogstens één bericht per lid.
- **Waar Marc het ziet.** Bovenaan Beheer: afleveren staat "Vraagt aandacht", met per signaal één regel in gewone taal. Een tik opent de tijdlijn van die bestelling in een paneel. Er komt geen beheerscherm bij.
- **Ingrijpen is een handeling die al bestaat:** namens een lid bestellen, de betaallink sturen, afleveren, of terugbetalen in Mollie. Er is geen aanroep die een status met de hand zet.
- **`betaalpoging-vervallen` is een voorlopige bouwkeuze.** Eerder kreeg Marc bij een bon van de lijst nooit bericht. Marc moet zeggen of hij dit bericht wil; zie de besluiten in het plan.

### Levering kiezen na een bieding

Een gewonnen bieding ontstaat zonder levering. Na het betalen kiest de winnaar brengen of halen met `PUT /api/bestellingen/{id}/levering`, tot de fles is afgeleverd. Een veiling hoort bij een avond (voorlopige bouwkeuze, zie de besluiten in het plan): de winnaar kiest uit wat die avond aanbiedt, brengen alleen met een afleveradres, en krijgt de fles op het moment van die avond. Is dat moment voorbij, dan spreekt Marc het met hem af. De fout `levering_niet_aangeboden` geldt hier net als bij bestellen.

## 4. De bieding

In schermteksten heet dit de veiling; in gegevens en code de bieding.

### De veiling openen

1. Bij het aankondigen van de avond komt er een eenmalige taak op `veilingBegin`. Tot dan is `biedingStatus` `klaar`.
2. De taak, of `POST /api/beheer/wijnen/{wijnId}/veiling-starten` als Marc eerder start, zet `biedingStatus` op `open` en schrijft `geopend`, op voorwaarde dat de status nog `klaar` is en de avond `open` is. De eindtijd blijft staan. Daarna komt "de veiling begint" in de feed en gaat de melding `veiling-begint` naar alle leden met meldingen aan.

### Een bod plaatsen

1. De app leest de wijn en controleert: `biedingStatus` is `open`, `eindtijd` is niet voorbij, het lid is niet zelf de hoogste bieder, en het bod is minstens `minimaalVolgendBod` en hoogstens drie keer dat bedrag. De bovengrens vangt een tikfout op: een bod is bindend en zet het minimum voor iedereen vast.
2. Valt het bod in de laatste twee minuten, dan wordt de nieuwe eindtijd het moment van bieden plus twee minuten. Een bod op precies twee minuten voor de eindtijd verlengt ook.
3. Eén transactie schrijft het bod, met `verlengd` als stap 2 de eindtijd verschoof en met `bieder`, en werkt de wijn bij, op voorwaarde dat `minimaalVolgendBod` en `eindtijd` nog zijn zoals gelezen. Faalt de transactie, dan leest de app de wijn opnieuw en beoordeelt het bod nog eens, hoogstens drie keer. Was iemand net eerder, dan krijgt het lid `409` met het nieuwe minimum. Botsten twee biedingen alleen in de tijd, dan gaat het bod bij de volgende poging gewoon door.
4. De vorige hoogste bieder krijgt een melding dat hij overboden is.

Leden zien `hoogsteBod` en of hun eigen bod het hoogste is, en in de biedlog per bod het bedrag, de tijd en `bieder`. Wie de hoogste bieder is, gaat nooit naar de web-app, en een `lidId` ook niet.

**Het nummer van een bieder.** Bij zijn eerste bod in een veiling krijgt een lid een willekeurig nummer van 1 tot 99 dat in die veiling nog niet gebruikt is; bij volgende biedingen hetzelfde nummer. Het komt alleen uit de eigen rijen in `biedingen`. Staat de instelling Wie bood uit (zie de besluiten in het plan), dan stuurt de API het nummer niet mee.

**Het biedpaneel** is een ladder met hoogstens drie treden: `minimaalVolgendBod`, het eerstvolgende veelvoud van € 50 daarboven, en dat plus € 50. Wat boven drie keer het minimum komt, valt weg. Besloten op 30 november 2026: de ladder van het prototype geldt, niet drie losse knoppen. De hogere bedragen staan boven, het gekozen bod staat groot, het hoogste bod onderaan. Een lid kiest een trede door te vegen (28 px per trede, het bod loopt mee met de vinger), met het muiswiel of de trackpad (24 px per trede, hoogstens één trede per 100 ms) of met de pijltjestoetsen. De ladder heeft `touch-action: none`, zodat vegen de pagina niet meeneemt. De API kent de ladder niet: elk heel bedrag in centen tussen het minimum en het maximum is een geldig bod.

**De volgorde van de controles** in `domein/bieding.py` (`beoordeel_bod`), vastgelegd op 30 november 2026. De eerste die faalt, bepaalt de foutcode:

1. De wijn is geen veiling of `biedingStatus` is niet `open`: `bieding_gesloten`. Dat geldt ook voor een wijn van de lijst; die geeft geen `404`.
2. Nu is op of na `eindtijd`: `bieding_gesloten`.
3. Het lid is zelf de hoogste bieder: `al_hoogste`.
4. Het bedrag is geen heel getal van nul of meer: `ongeldig_bedrag`. Nul is dus een geldig bedrag en valt bij stap 5 af.
5. Lager dan `minimaalVolgendBod`: `bod_te_laag`.
6. Hoger dan drie keer `minimaalVolgendBod`: `bod_te_hoog`.

Vanaf stap 3 gaan het minimum en het maximum mee in het antwoord. De rij in `biedingen` wordt geschreven op voorwaarde dat hij nog niet bestaat: biedt hetzelfde lid twee keer in dezelfde seconde, dan mislukt het tweede bod.

### Een bieding sluiten

1. Bij het aankondigen van de avond komt er een eenmalige taak op `eindtijd`, zie Een avond in hoofdstuk 3.
2. De taak leest de wijn. Is de eindtijd verlengd, dan plant hij zichzelf opnieuw op de nieuwe eindtijd en stopt.
3. Anders zet hij `biedingStatus` op `gesloten`, op voorwaarde dat die nog `open` is en dat `eindtijd` en `minimaalVolgendBod` nog zijn zoals gelezen. Is er een hoogste bieder, dan schrijft dezelfde transactie een bestelling van soort `bieding` met `betaalVoor` over 48 uur en zonder levering. Zo is er nooit een gesloten bieding met een winnaar zonder bestelling.
4. Daarna komt "de … ging voor € …" in de feed, en krijgt de winnaar een melding met een link naar zijn fles in de app. Hij betaalt en kiest daarna brengen of halen, zie "Levering kiezen na een bieding" in hoofdstuk 3.

## 5. API-aanroepen

Alle paden beginnen met `/api`. Elke aanroep vraagt een geldig token van Cognito, behalve de melding van Mollie. Paden onder `/api/beheer` vragen daarnaast de groep `beheer`.

| Aanroep | Doet | Antwoord |
| --- | --- | --- |
| `GET /api/aanbod` | De avond die aangekondigd of open is, of anders de laatst gesloten avond: `status`, `openVan`, `openTot`, de inleiding, de `levering` die Marc aanbiedt (`brengen` met `van` en `tot`, `halen` met `van`, `tot` en `waar`; wat hij niet aanbiedt ontbreekt), de wijnen (bij `aangekondigd` alle wijnen die klaarstaan, daarna alleen wat op tafel staat of stond), de veiling van de avond met stand en biedlog, en de feed. Met `?sinds=<tijdstip>` alleen de rijen uit de feed na dat tijdstip, met de actuele voorraad en stand. Zie Pollen in hoofdstuk 3 | `200` |
| `GET /api/wijnen/{wijnId}` | Eén wijn. Legt vast dat het lid een bieding opende, zie Tellingen voor de roadmap | `200`, `404` |
| `POST /api/bestellingen` | Bestellen van de lijst: `regels`, `levering` (`brengen` of `halen`), `sleutel` (per bestelpoging), `bestelduur`. Houdt de voorraad 15 minuten vast en start meteen de betaling. Dezelfde sleutel nog eens geeft dezelfde bestelling terug, zonder nieuwe betaling | `201` met de bestelling en `betaalUrl`, `400` met `geen_levering`, `onbekende_levering`, `levering_niet_aangeboden` of `geen_adres`, `400` met `ongeldige_regels`, `403` met `niet_bevestigd`, `409` met `uitverkocht` en de wijnen die op zijn, `niet_op_tafel` of `avond_dicht`, of `503` bij aanhoudende drukte |
| `GET /api/bestellingen/{id}` | Status, na terugkomst van de betaalpagina | `200`, `404` met `niet_gevonden` |
| `POST /api/bestellingen/{id}/terug` | Het lid kwam terug van de betaalpagina. Zonder velden. Schrijft `terug-van-betalen` in de tijdlijn, zie Tijdlijn en signalen | altijd `200` voor een eigen bestelling, `404` voor een andere |
| `POST /api/mijn/betalingen` | Een betaling starten voor één open bestelling: `bestellingId`. Voor elke soort, ook als de lijst nog open staat | `201` met `betaalUrl`, `404` met `niet_gevonden`, `409` met `niet_open` als de bestelling niet open is of `betaalVoor` voorbij is |
| `PUT /api/bestellingen/{id}/levering` | `brengen` of `halen`, voor een gewonnen fles na het betalen | `200`, `400` met `geen_levering`, `onbekende_levering`, `levering_niet_aangeboden` of `geen_adres`, `409` met `niet_betaald` of `al_afgeleverd` |
| `POST /api/wijnen/{wijnId}/biedingen` | Een bod: `bedrag` | `201`, `400` met `ongeldig_bedrag` als het bedrag geen heel aantal centen is, of `409` met `minimaalVolgendBod` en het hoogste toegestane bod. De fout zegt waarom: `bod_te_laag`, `bod_te_hoog`, `al_hoogste` of `bieding_gesloten` |
| `GET /api/mijn/bestellingen` | Alle bestellingen van het lid op de laatste avond (aangekondigd, open of de laatst gesloten), ook afgeleverde en vervallen, plus gewonnen flessen die nog niet zijn afgeleverd. Met bedrag, levering, status, `betaalVoor` en `afgeleverdOp`, als `{ "bestellingen": […] }` | `200` |
| `GET` en `PUT /api/mijn/profiel` | Naam, telefoon, levering van voorkeur, bevestiging 18 jaar met de versie van de voorwaarden (`voorwaardenVersie`), en het eigen afleveradres (`adres`). De eerste aanroep zet `eersteLoginOp`. `GET` geeft ook `magBestellen`. Een lid ziet en wijzigt alleen zijn eigen adres. `volwassen: true` alleen met de huidige `voorwaardenVersie`; `volwassen: false` verandert niets. `email`, `uitgenodigdOp`, `volwassenVolgensMarc` en `eersteLoginOp` kan het lid nooit zelf zetten | `200` met het profiel, `400` met `ongeldig_profiel`, `403` met `geen_lid` als er geen rij in `leden` is |
| `POST` en `DELETE /api/mijn/meldingen` | Abonnement op meldingen | `200` |
| `POST /api/mijn/herinneringen` | "Herinner mij": `lijstId` van een aangekondigde avond. Zet hem in `herinneren` op het lid | `200`, `409` als de avond niet aangekondigd is |
| `POST /api/mijn/tikken` | Een tik op een melding: `berichtId`. Telt één keer per lid, zie Tellingen voor de roadmap | altijd `200` |
| `POST /api/beheer/herken` | Velden uit Marcs WhatsApp-bericht: `bericht` erin; `naam`, `producent`, `jaargang`, `aantal`, `prijs` in centen, `tekst` en `ontbreekt` eruit. Zie "Een bericht herkennen" | `200`, `400` met `ongeldig_bericht`, `429` met `te_veel`, `503` met `model_niet_beschikbaar` |
| `POST /api/beheer/uploads` | Tijdelijke uploadlink: `soort` (nu alleen `foto`; `spraak` volgt met het spraakbericht) en `type` erin; `uploadId`, `url` en `velden` van een ondertekende `POST` naar S3 eruit. Zie "Uploads zijn een risico" | `200`, `400` met `ongeldig_bestand` |
| `POST /api/beheer/etiket` | Velden van de foto van het etiket: `uploadId` erin; `naam`, `producent`, `jaargang`, `druif`, `streek`, `kleur`, `land` en `ontbreekt` eruit. `volheid` komt erbij met stap A van onderwerp 16. Zie "Een etiket lezen" en "Kenmerken voorstellen" | `200`, `400` met `ongeldig_bestand`, `429` met `te_veel`, `503` met `model_niet_beschikbaar` |
| `POST /api/beheer/teksten` | Drie tekstvoorstellen: `notitie`, optioneel `overTekst` (de tekst van Over deze wijn) en, ernaast, de velden van de wijn (`naam`, `producent`, `jaargang`, `streek`, `druif`) erin; `voorstellen` eruit, elk met `tekst` en `nieuw`. Zie "Een tekst voorstellen" | `200`, `400` met `ongeldige_notitie`, `429` met `te_veel`, `503` met `model_niet_beschikbaar` |
| `POST /api/beheer/over` | Een tekst over de wijn uit wat het web erover zegt: de velden van de wijn (`naam` verplicht, verder `producent`, `jaargang`, `streek`, `druif`, `kleur`, `land`) erin; `tekst` en `bronnen` eruit, of `tekst: null` met lege `bronnen` als er niets bruikbaars is. Zie "Over deze wijn" | `200`, `400` met `ongeldige_wijn`, `429` met `te_veel`, `503` met `zoeken_niet_beschikbaar` of `model_niet_beschikbaar` |
| `GET /api/beheer/lijsten` en `GET /api/beheer/lijsten/{lijstId}` | De avonden, ook in `concept`, de nieuwste voorop; per avond de wijnen, ook die klaarstaan, en de tellers: flessen verkocht, bonnen en betaald bedrag. De tellers tellen alleen betaalde bonnen (sinds 17 december 2026) | `200`, `404` |
| `POST /api/beheer/lijsten` en `PUT /api/beheer/lijsten/{lijstId}` | Een avond aanmaken (altijd als `concept`) of wijzigen met titel (hoogstens 120 tekens, één regel), inleiding (de aankondiging, hoogstens 2000 tekens), begintijd, eindtijd en `levering` (brengen, halen of beide, met `van` en `tot`, en bij halen `waar`); aankondigen (`status` `aangekondigd`), eerder beginnen (`status` `open`) en eerder sluiten (`status` `gesloten`). Elk veld is optioneel. Zie Een avond in hoofdstuk 3 | `200`, `201`, `400` met `ongeldige_avond`, `geen_levering_aangeboden`, `ongeldige_levering`, `ongeldig_moment` of `geen_ophaalplek`, `404`, `409` met `niet_aan_te_kondigen` en `redenen` (ook als er al een avond aangekondigd of open is: `andere_avond`), `ongeldige_overgang`, `avond_dicht` voor een gesloten avond, of `veiling_loopt` bij eerder sluiten |
| `POST /api/beheer/lijsten/{lijstId}/feed` | Iets tegen de tafel zeggen: `tekst`, één regel van hoogstens 280 tekens, zonder link. Komt als `bericht` in de feed, en in de biedlog als de veiling loopt. Het antwoord is de rij uit de feed | `201`, `400` met `ongeldig_bericht`, `404`, `409` met `avond_dicht` als de avond niet open is |
| `POST /api/beheer/lijsten/{lijstId}/onderweg` | "Ik ben onderweg": één melding `onderweg` aan de leden met een betaalde bestelling om te brengen van deze avond. Kan één keer per avond | `200`, `409` |
| `POST /api/beheer/lijsten/{lijstId}/herinnering` | Eén melding "nog beschikbaar" aan alle leden. Kan één keer per lijst | `200`, `409` |
| `GET /api/beheer/lijsten/{lijstId}/afleverlijst` | Per levering: wat Marc brengt, met naam en adres, en wat er gehaald wordt, met naam. Per bestelling de wijnen en of hij betaald is | `200` |
| `GET /api/beheer/kaarten` | De voorraad: alle wijnkaarten, met per kaart op welke avonden hij staat. Nog niet gebouwd | `200` |
| `POST /api/beheer/kaarten` en `PUT /api/beheer/kaarten/{kaartId}` | Een wijnkaart maken of wijzigen. Wijzigen verandert geen wijn die al klaarstaat. Nog niet gebouwd | `200`, `201`, `400`, `404` |
| `POST /api/beheer/wijnen` en `PUT /api/beheer/wijnen/{wijnId}` | Met `kaartId`: de kaart klaarzetten op een avond in `concept`, `aangekondigd` of `open`; dezelfde kaart staat hoogstens één keer op een avond (`409` met `kaart_staat_er_al`). Een wijn klaarzetten voor een avond, op de lijst of als de veiling, of wijzigen: een wijn van de lijst zolang hij niet op tafel staat, een veiling zolang hij `klaar` is. Foto en spraakbericht verwijzen naar een `uploadId`; de functie controleert dan het type aan de inhoud van elk bestand. Gebouwd op 17 december 2026: alleen een wijn van de lijst, zonder `kaartId`, foto en spraakbericht; `letter` en `volgorde` geeft de app (zie Zo staat de avond in de code in hoofdstuk 3) | `200`, `201`, `400` met `ongeldige_wijn` of `ongeldig_bestand`, `404`, `409` met `avond_dicht` als de avond gesloten is, `al_op_tafel` als de wijn niet meer te wijzigen is, of als de avond al een veiling heeft |
| `POST /api/beheer/wijnen/{wijnId}/op-tafel` | Een wijn van de lijst op tafel zetten. Zonder velden; het antwoord is de wijn. Zie Een avond in hoofdstuk 3 | `200`, `404` als het geen wijn van de lijst is, `409` met `avond_dicht` als de avond niet open is of `al_op_tafel` als de wijn al op tafel staat |
| `POST /api/beheer/wijnen/{wijnId}/veiling-starten` | De veiling eerder openen dan `veilingBegin` | `200`, `409` als de avond niet open is of de veiling al open is |
| `GET /api/beheer/bestellingen` | Overzicht per lijst, per bestelling met `signalen` | `200` |
| `GET /api/beheer/bestellingen/{id}/tijdlijn` | De stappen van één bestelling, op volgorde: `tijdstip`, `stap`, en `poging` of `mollieStatus` | `200`, `404` |
| `GET /api/beheer/signalen` | Wat aandacht vraagt op de lopende en de laatst gesloten avond: per signaal de bestelling of het lid, en sinds wanneer. Voor "Vraagt aandacht" bij afleveren | `200` |
| `POST /api/beheer/bestellingen` | Bestelling namens een lid: `lidId`, `regels`, `levering`. De web-app zet "C2 D2" om in regels. Het lid heeft 48 uur om te betalen | `201` met `betaalLink` (naar de bon in de app), `400` zoals bij bestellen, `409` |
| `POST /api/beheer/bestellingen/{id}/betaallink` | De betaallink van een open bestelling opnieuw als melding sturen | `200`, `409` als de bestelling niet open is |
| `PUT /api/beheer/bestellingen/{id}/afgeleverd` | Afvinken, of het vinkje weghalen | `200`, `409` met `niet_betaald` |
| `GET /api/beheer/leden` | Alle leden met `lidId`, naam, e-mail, `heeftAdres`, `uitgenodigdOp` en `ingelogd`, op naam, als `{ "leden": […] }`. Het adres zelf staat er niet in. Eén `Scan`. Voor uitnodigen, namens een lid en afleveren | `200` |
| `POST /api/beheer/leden` | Lid uitnodigen met naam, e-mail en `volwassen` (verplicht: Marc bevestigt dat het lid 18 jaar of ouder is), eventueel met `adres`. Cognito maakt de gebruiker aan zonder iets te sturen; de functie stuurt een eigen mail via SES met de link naar de app, zie hoofdstuk 6 | `201` met het lid en `uitnodigingVerstuurd` (`false` als de mail niet weg kon), `400` met `ongeldig_lid`, `409` met `al_lid` |
| `POST /api/beheer/leden/{lidId}/uitnodiging` | Dezelfde mail opnieuw, en `uitgenodigdOp` op nu. Voor het signaal `niet-ingelogd` | `200` met het lid en `uitnodigingVerstuurd`, `404` |
| `DELETE /api/beheer/leden/{lidId}` | Een lid verwijderen: de gebruiker in Cognito, de rij in `leden` en de rijen in `weergaven` en `tikken`. Bestellingen en biedingen blijven voor de boekhouding; hun `lidId` wijst dan naar niemand meer. Herhalen mag; een lid dat al weg is, telt als gelukt | `200` met `lidId`, `409` met `lid_is_beheer` voor iemand in de groep `beheer` |
| `PUT /api/beheer/leden/{lidId}/adres` | Afleveradres zetten of wissen: `{ "adres": { straat, postcode, plaats } }`, of `null` of drie lege velden | `200` met het lid, `400` met `ongeldig_adres`, `404` |
| `POST /api/beheer/berichten` | Vastleggen dat Marc iets in de WhatsApp-groep deelt: `soort`, `lijstId` of `wijnId`. Geeft de link met het `berichtId` terug | `201` |
| `GET /api/beheer/tellingen` | De tellingen voor de roadmap, alleen aantallen | `200` |
| `POST /api/webhooks/mollie` | Melding van Mollie, zonder token, met een eigen grens van 5 per seconde en een piek van 10 | `200`, ook bij een onbekend nummer; `503` als Mollie of de opslag niet antwoordt, zodat Mollie het opnieuw probeert |

Een lid ziet alleen zijn eigen bestellingen en biedingen. De app neemt het `lidId` altijd uit het token en nooit uit de aanvraag.

**Het contract.** De precieze vorm van elke aanvraag en elk antwoord staat in `contract/`, als JSON Schema (draft 2020-12); deze tabel is de uitleg. Bedragen zijn er `integer` met minimum 0, tijden tekst met het patroon van UTC, en elk object heeft `additionalProperties: false`, zodat een veld dat er niet hoort (zoals `hoogsteBieder`) een test laat falen. `gedeeld.schema.json` bevat wat meerdere schema's delen. Er zijn schema's voor de aanroepen die de web-app nu naspeelt:

| Schema | Aanroep |
| --- | --- |
| `fout.schema.json` | Elke fout, met de foutcodes als `enum`; `redenen` alleen bij `niet_aan_te_kondigen` |
| `aanbod.schema.json` | Antwoord van `GET /api/aanbod`, in de vorm hieronder |
| `bestelling-aanvraag.schema.json` en `bestelling.schema.json` | `POST /api/bestellingen` (met `betaalUrl`), `GET /api/bestellingen/{id}` en het antwoord van `PUT /api/bestellingen/{id}/levering`. Zonder `lidId` |
| `betaling-aanvraag.schema.json` en `betaling.schema.json` | `POST /api/mijn/betalingen` |
| `levering-aanvraag.schema.json` | `PUT /api/bestellingen/{id}/levering` |
| `bod-aanvraag.schema.json` | `POST /api/wijnen/{wijnId}/biedingen`; het antwoord `201` heeft geen velden |
| `mijn-bestellingen.schema.json` | `GET /api/mijn/bestellingen` |
| `herken-aanvraag.schema.json`, `herkend.schema.json` | `POST /api/beheer/herken`: het bericht erin; de zes velden, elk `null` als het model het niet vond, en `ontbreekt` eruit |
| `lijst-aanvraag.schema.json`, `beheer-lijst.schema.json`, `beheer-lijsten.schema.json` | `POST`, `PUT` en `GET` op `/api/beheer/lijsten` (sinds 17 december 2026) |
| `feed-aanvraag.schema.json` | `POST /api/beheer/lijsten/{lijstId}/feed`; het antwoord is `aanbod.schema.json#/$defs/feedItem` |
| `wijn-aanvraag.schema.json` (met `$defs/wijziging` voor `PUT`), `beheer-wijn.schema.json` | `POST` en `PUT` op `/api/beheer/wijnen` en `POST /api/beheer/wijnen/{wijnId}/op-tafel` |
| `lid-uitnodiging.schema.json`, `leden.schema.json`, `adres-aanvraag.schema.json`, `lid-verwijderd.schema.json` | De aanroepen onder `/api/beheer/leden`. `leden.schema.json` heeft `$defs/lid` (één lid in de lijst) en `$defs/uitgenodigd` (met `uitnodigingVerstuurd`) |
| `profiel.schema.json`, `profiel-aanvraag.schema.json` | `GET` en `PUT /api/mijn/profiel`. Het adres staat als `$defs/adres` in `gedeeld.schema.json` |

pytest toetst de handlers aan het contract (`tests/contract`), vitest de voorbeeldbron en de API-bron van de web-app (`app/src/contract.test.ts`). Een nieuwe aanroep krijgt zijn schema in dezelfde PR als zijn handler; de andere aanroepen onder `/api/beheer` krijgen er een als de web-app ze gaat gebruiken.

**De gegevensbron.** De schermen van de web-app vragen gegevens aan één bron (`app/src/bron.ts`) met de namen en vormen uit het contract: `aanbod`, `bestel`, `startBetaling`, `bestelling`, `terugVanBetalen`, `mijnBestellingen`, `bied`, `kiesLevering`, `herken`, `leesEtiket`, `zoekOver`, het profiel, de leden, en voor Marc op de avond `beheerAvond`, `kondigAan`, `beginAvond`, `zetOpTafel`, `zegTegenTafel`, `zetKlaar`, `wijzigKlaargezet` en `sluitAvond`. Elke methode geeft een `Promise`; een fout komt terug als `{ ok: false, fout }` in de vorm van `fout.schema.json`, en het scherm toont hem als melding in de je-vorm. Is een wijn net op, dan gaat het lid naar het scherm dat zegt welke.

- **De voorbeeldbron** roept de voorbeeldserver aan (`app/src/voorbeeldserver.ts`): pure functies op een `ServerStaat` met wat de server doet, met dezelfde foutcodes als de API. Het nagebootste betalen houdt zijn eigen pagina; `startBetaling` geeft een adres binnen de app. Dezelfde `sleutel` geeft dezelfde bestelling terug. `herken` leest het bericht met een eenvoudige regel in plaats van het taalmodel (`herkenMetRegel`), met dezelfde grenzen en dezelfde vorm als de handler. `leesEtiket` weigert wat de handler weigert, wacht even en geeft het voorbeeldetiket (`voorbeeldEtiketUitkomst`).
- **De API-bron** (`maakApiBron`) praat met de API onder het pad `api` uit `config.json`. Hij kent elke methode behalve `bied` en `kiesLevering`: die geven een fout uit het contract tot de veiling aan de API hangt (week 6). `aanbod(sinds)` is `GET /api/aanbod?sinds=`, `bestel` `POST /api/bestellingen`, `startBetaling` `POST /api/mijn/betalingen`, `bestelling` `GET /api/bestellingen/{id}`, `terugVanBetalen` `POST /api/bestellingen/{id}/terug`, `mijnBestellingen` `GET /api/mijn/bestellingen`, `beheerAvond` `GET /api/beheer/lijsten` (de avond die open is, anders aangekondigd, anders de laatst gesloten), `beginAvond` en `sluitAvond` `PUT /api/beheer/lijsten/{lijstId}` met `status`, `zetOpTafel` `POST /api/beheer/wijnen/{wijnId}/op-tafel`, `zegTegenTafel` `POST /api/beheer/lijsten/{lijstId}/feed`, `zetKlaar` `POST /api/beheer/wijnen` en `wijzigKlaargezet` `PUT /api/beheer/wijnen/{wijnId}` met prijs en voorraad. `kondigAan` maakt van een concept uit Plannen eerst de avond (`POST /api/beheer/lijsten`), dan elke wijn, dan `PUT` met `aangekondigd`; mislukt een stap, dan gaat opnieuw verder waar hij stopte. Een concept met een veiling kondigt hij niet aan zolang de veiling niet aan de API hangt. Een id gaat gecodeerd in het pad. Elke aanroep gaat via `vraag()` in `app/src/api.ts`: die stuurt het access-token uit het [inloggen](#6-inloggen-en-rechten) mee als `Authorization: Bearer …`, ververst bij een `401` één keer het token en probeert opnieuw, en logt uit als het daarna nog `401` is. Zonder token stuurt hij er geen mee en geeft de API `401`. Een fout van de handler gaat ongewijzigd naar het scherm. De `401` van API Gateway zelf wordt `niet_ingelogd`. Geen netwerk of een antwoord zonder JSON wordt `fout`, zonder details. `aanbod()` en `mijnBestellingen()` weigeren hun `Promise` bij een fout, zoals de voorbeeldbron. Een fout houdt alleen de velden uit `fout.schema.json`: `wijnen`, `redenen`, `minimaalVolgendBod` en `hoogstToegestaan`.
- **De spiegel.** De schermen lezen alles uit één staat in de vorm van de voorbeeldserver (`ServerStaat` in `staat.tsx`); zo weten ze niet welke bron er achter zit. Met de vlag aan speelt de app niets na (`staat.spiegel`): de API-bron zet elk antwoord met `app/src/spiegel.ts` in die staat. Een bon krijgt het lid uit het token en als nummer de eerste acht tekens na `b-`, zoals op het bankafschrift. Na een knop van Marc haalt de bron zijn avond en het hele aanbod opnieuw; na `uitverkocht`, `niet_op_tafel` of `avond_dicht` het aanbod, zodat Net op zegt welke wijn op is. Wat er nog niet aan de API hangt, verdwijnt met de vlag aan: de veiling, de proefacties van de voorbeeldbalk (alleen Log uit blijft), de klok die bonnen laat verlopen, en de tellers per lid in de terugblik. De voorraad en de concepten van Plannen staan nog alleen in de browser; aankondigen zet ze op de server. Een andere avond, of een avond die dichtgaat, leegt het mandje. Na uitloggen blijven er geen bonnen op het toestel.
- **Pollen** (`app/src/pollen.ts`, zie Pollen in hoofdstuk 3) draait in `StaatProvider` zolang het lid een token heeft. De eerste vraag is zonder `sinds`; daarna `sinds` het tijdstip van de laatste rij. Een andere avond: meteen alles opnieuw. Zonder rijen in de feed vraagt hij alles. Tot het eerste antwoord toont het aanbod "Even kijken", lukt het niet "Even geen verbinding" met Probeer opnieuw (M12); valt hij later weg, dan zegt de live-balk "Verbinding herstellen…". Je bestellingen vraagt de app bij het inloggen en bij het openen van het scherm.
- **Naar de betaalpagina.** Na `201` gaat de app naar de `betaalUrl`, met `window.location.assign`, en onthoudt welke bon dat was. Alleen een adres van Mollie over `https` (`mollie.com` of een subdomein) volgt ze; een adres binnen de app (`#/…`) is de nagebootste betaalpagina van de voorbeeldbron, die op de bon opengaat. Zonder `betaalUrl` (Mollie lukte net niet) opent de bon met Betaal. De app meet de `bestelduur` van het openen van het aanbod tot de tik op Betaal (`app/src/bestelduur.ts`) en stuurt hem mee.
- **Terug op de bon** (`#/bon/{bestellingId}`, de `redirectUrl`): de bon meldt één keer `terugVanBetalen` als hij open of nog onbekend is, en vraagt daarna elke 3 seconden `bestelling`, tot hij niet meer open is of 2 minuten voorbij zijn. Na terugkomst van Mollie zegt hij 10 seconden "Even kijken."; is hij dan nog open, dan "Niet betaald." met Probeer opnieuw, wat een nieuwe betaling start. Betaald en Vervallen komen uit de status die de API geeft. Zonder login toont `#/bon/…` het scherm Terug van betalen: geen bedragen, wijnen of gegevens van het lid, en zonder token geen aanroep naar de API; Log in opent daarna de bon zelf.
- **Een tekst voor elke foutcode.** `FOUTTEKSTEN` in `bron.ts` geeft elke code uit `fout.schema.json` een kop en een tekst in de je-vorm met een weg verder; `contract.test.ts` houdt vast dat de lijst compleet is. Bij een code waarvan de handler meer weet (welke wijn op is, de grenzen van een bod, waarom een lid niet uit te nodigen is) staat het bericht van de handler op het scherm. `niet_bevestigd` bij bestellen stuurt het lid terug naar de stap 18 of ouder.
- **Welke bron:** één plek, `kiesBron`. De API alleen als `config.json` een `api` heeft én `"apiAan": true`. Anders de voorbeeldbron. `app/public/config.json` zet de vlag uit voor de browsertests en `npm run dev`; bij een uitrol overschrijft de web-stack dat bestand, met de vlag uit tenzij `-c api_aan=true` meegaat. De pipeline geeft die mee bij de uitrol naar test (`test.yml`, sinds 4 december 2026), niet bij productie: de test-site logt dus echt in en toont geen voorbeeldgegevens meer, productie toont het prototype tot de pilot begint. `tests/infra/test_pijplijn.py` houdt dat vast. Met de vlag aan geven `bied` en `kiesLevering` een fout in plaats van voorbeeldgegevens.
- Bestellen, betalen, de bon, je bestellingen, Marcs knoppen op de avond, bieden en brengen of halen kiezen na een gewonnen veiling lopen via de bron. Bestellen namens een lid, afleveren en de voorraad werken nog alleen op de voorbeeldserver.
- **`leesEtiket` in de API-bron** doet drie stappen: een link vragen (`POST /api/beheer/uploads`), de foto met de velden van de link als `multipart/form-data` rechtstreeks naar S3 sturen, zonder token, en lezen (`POST /api/beheer/etiket`). De foto gaat alleen naar een adres van de vorm `https://<bucket>.s3.<regio>.amazonaws.com/`; een ander adres uit het antwoord weigert de bron. Een fout bij S3 wordt `fout` met "De foto kwam niet aan. Vul zelf in.", zonder de foutmelding van S3, en dan leest de bron niet.
- **Nieuwe fles** leest het geplakte bericht via `herken` en de foto via `leesEtiket`, tegelijk. Een gekozen of gemaakte foto krijgt eerst een ruwe controle: een afbeelding van hoogstens 20 MB, geen SVG. Daarna maakt `verklein()` in `app/src/foto.ts` er een JPEG van hoogstens 1600 px aan de lange kant van, met `createImageBitmap` (`imageOrientation: 'from-image'`, zodat de fles rechtop blijft) en een canvas. Alleen die verkleinde foto gaat naar de bron en staat op het nakijkscherm. Kan de browser de foto niet openen, bijvoorbeeld een HEIC, dan zegt de app dat in de je-vorm en kan Marc opnieuw. Tijdens het lezen staat de foto waar de zoeker stond, met "Ik lees het etiket…". Lukt het lezen niet (geen model, de grens van de dag, de upload, niet ingelogd), dan gaat Marc toch naar Nakijken, met lege velden en de melding van de bron, en vult hij zelf in. Het bericht wint, het etiket vult aan. Met een foto gaat het bericht alleen mee als Marc het eerder in deze nieuwe fles zelf liet lezen via Plak tekst; de voorbeeldtekst die in het veld klaarstaat, gaat nooit mee met een foto. "Klopt dit?" staat bij de jaargang, bij de naam als bericht en etiket verschillen, en bij kleur, land en licht tot vol van het etiket. De letter ("Wijn J") leest de app zelf uit het bericht. De voorbeeldfoto gaat door dezelfde stappen, maar houdt op het scherm zijn vaste adres. Het fotovak op het nakijkscherm is zelf een bestandsveld (sinds 18 december 2026, roadmap onderwerp 29, B3): een eerste foto na het bericht, of een betere foto, gaat door dezelfde controle en verkleining en alleen via `leesEtiket`. Het etiket vult dan alleen velden die nog leeg zijn, met "Klopt dit?" bij jaargang, kleur, land en licht tot vol; wat er al stond, uit het bericht of van Marc, blijft staan. Lukt het lezen niet, dan staat de foto er toch. Alleen Opnieuw begint van voren af aan. Druif en streek zijn twee velden (B2); het etiket geeft de streek, de druif vult Marc in.

Een fout heeft altijd dezelfde vorm, zonder interne details:

```json
{ "fout": "uitverkocht", "bericht": "Een van de wijnen is net op.", "wijnen": ["w-1"] }
```

Extra velden staan er alleen bij `uitverkocht` (`wijnen`, verplicht), bij een geweigerd bod (`minimaalVolgendBod` en `hoogstToegestaan`, verplicht bij `bod_te_laag`, `bod_te_hoog` en `al_hoogste`) en bij `niet_aan_te_kondigen` (`redenen`, verplicht). Een aanroep naar iets wat er niet is of niet van het lid is, geeft `404` met `niet_gevonden`.

Details staan in het logboek, zonder namen, adressen of bedragen per persoon.

**Grenzen en algemene fouten.** Een aanroep zonder geldig token geeft `401` met `niet_ingelogd`. Bestellen en bieden zonder `volwassenBevestigdOp` op het lid geeft `403` met `niet_bevestigd`. Elke functie onder `/api/beheer` geeft een gewoon lid `403` met `geen_toegang`; de functies van de avond en van de leden doen dat met één gedeelde controle, `antwoord.vereis_beheer`, als eerste stap (punt C3), en elke route heeft een test die dat vastlegt. Bestellen en bieden hebben een grens per lid; voorstel: 20 aanroepen per minuut, daarboven `429` met `te_veel`. Een fout die niet bij een aanroep staat, is `500` met `fout` (tot 17 december 2026 `interne_fout`).

**Meldingen en e-mail.** Een melding gaat naar elk abonnement van het lid. Meldingen over een eigen bon of bod (`betaallink`, `betaalherinnering`, `overboden`, `gewonnen`) en `onderweg` gaan per e-mail als het lid geen abonnement heeft, of als de pushdienst het abonnement weigert; dat abonnement wordt dan verwijderd. Meldingen aan iedereen (`aankondiging`, `begin`, `nog-beschikbaar`, `veiling-begint`) gaan alleen als melding: Marc deelt de avond toch in de groep.

**Vorm van `GET /api/aanbod`.** De velden van de andere antwoorden volgen de namen in hoofdstuk 2. Dit antwoord is het grootste en wordt het vaakst gevraagd:

```json
{
  "avond": {
    "lijstId": "l-1", "titel": "…", "inleiding": "…", "status": "open",
    "openVan": "2026-11-26T18:30:00Z", "openTot": "2026-11-26T21:00:00Z",
    "levering": { "brengen": { "van": "…", "tot": "…" } }, "herinnerMij": false
  },
  "wijnen": [
    { "wijnId": "w-1", "naam": "…", "korteNaam": "Janasse", "producent": "…", "jaargang": 2022,
      "streek": "…", "kleur": "rood", "land": "Frankrijk", "druif": "…", "tekst": "…",
      "spijs": "…", "drinken": "…", "foto": "…", "prijs": 1450, "voorraad": 4, "partij": 12,
      "opTafelSinds": "2026-11-26T18:41:00Z", "opSinds": null }
  ],
  "veiling": {
    "wijnId": "w-9", "naam": "…", "foto": "…", "spraakbericht": "…", "herkomst": "…", "bewaring": "…",
    "biedingStatus": "open", "startbod": 30000, "minimaalVolgendBod": 37000, "hoogstToegestaan": 111000,
    "hoogsteBod": 36000, "veilingBegin": "…", "eindtijd": "…", "mijnBodIsHoogste": false,
    "biedlog": [ { "tijdstip": "…", "bedrag": 36000, "bieder": 7, "jij": false } ]
  },
  "feed": [ { "tijdstipId": "2026-11-26T18:41:00Z#k3", "tijdstip": "2026-11-26T18:41:00Z", "soort": "wijn", "wijnId": "w-1" } ]
}
```

`avond`, `veiling` en `feed` ontbreken als er niets is. Berichten van Marc staan in `feed`; de web-app toont die van na `geopend` ook in de biedlog. `bieder` ontbreekt als de instelling Wie bood uit staat.

**Een bericht herkennen.** Claude leest het bericht, via Amazon Bedrock in het eigen AWS-account (zie De route naar het model). De regels staan in `domein/herkennen.py`; de handler roept alleen het model aan.

- Het bericht is hoogstens 2000 tekens, anders `400` zonder aanroep van het model. Het gaat tussen `<bericht>` en `</bericht>` naar het model, als tekst om te lezen en nooit als opdracht.
- Het model geeft JSON terug. De prijs komt terug zoals Marc hem schreef, zoals `10,5`. De app rekent hem om naar centen, niet het model.
- Alleen wat in het bericht staat, wordt overgenomen. Naam en producent staan er woord voor woord in. Elk woord van de tekst staat in het bericht, dus geen verzonnen smaken. Jaargang, aantal en prijs staan er als los getal in: 18 telt niet als het alleen in 2018 voorkomt.
- Daarnaast gelden grenzen: naam en producent hoogstens 120 tekens, de tekst hoogstens 1000 tekens, jaargang 1900 tot 2100, aantal 1 tot 999, prijs boven nul en hoogstens € 1000.
- Opmaak van WhatsApp om een veld, zoals sterretjes voor vet, valt weg. Geeft het model de JSON in een codeblok terug, dan wordt die ook gelezen.
- Klopt een veld niet, of is het antwoord geen leesbare JSON, dan blijft dat veld leeg en staat het in `ontbreekt`. Marc vult het dan zelf in. Geeft het model zelf geen antwoord, dan volgt `503` met `model_niet_beschikbaar` (zie Kosten en grenzen van het model); Marc kan dan alles zelf invullen.
- De letter wordt niet herkend: de app geeft de volgende letter van de lijst.
- Het bericht en het antwoord komen niet in het logboek, alleen of het lukte en welke velden ontbraken.

**Een etiket lezen.** Besloten op 20 november 2026: dit komt in de pilot, in week 4. Gebouwd op 8 december 2026. Hetzelfde taalmodel als bij een bericht, Claude Haiku 5.5, kijkt naar de foto. De regels staan in `domein/etiket.py`; de handler (`handlers/etiket.py`) haalt de foto uit de bucket en roept het model aan.

- De handler controleert in deze volgorde: `401`, `403` (geen `beheer`), `400` met `ongeldig_bestand` als `uploadId` geen UUID is, `429` (de grens van 100, samen met herkennen en teksten), `400` met `ongeldig_bestand` als het bestand er niet is of groter is dan 5 MB, `400` met `ongeldig_bestand` als de eerste bytes niet bij JPEG, PNG of WebP horen, en dan het model: `503` met `model_niet_beschikbaar` als het geen antwoord geeft. Een bestand dat niet klopt, gaat niet naar het model.
- De foto gaat als blok `image` (`source` met `type: "base64"` en het `media_type` dat bij de inhoud hoort) en de vraag als tekst in hetzelfde bericht, via `vraag_model_met_foto()` in `model.py`. Dezelfde aanroep, het vaste schema, de tijden en de fouten als bij tekst; de code is gedeeld.
- De instructie vraagt zeven velden en zegt uitdrukkelijk: laat een veld leeg in plaats van te raden. De druif kwam erbij op 20 december 2026, op verzoek van Aidan, na een etiket met alleen "Chardonnay" als naam: is de naam van de wijn een druif, dan hoort die druif ook in `druif`. Laat het model `druif` toch leeg, dan vult een vaste lijst in `domein/druiven.py` hem aan uit de naam: een druif die als heel woord in de naam staat, met de spelling van de lijst, en bij twee druiven beide ("Cabernet Sauvignon, Merlot"). Wat het model als druif las, wint. De lijst laat namen weg die op een etiket vaak iets anders zijn, zoals Montepulciano, Muscadet en een losse Pinot of Sauvignon. Ze legt het verschil uit tussen maker (domein, château of bedrijf) en streek (herkomstbenaming). Aantal en prijs vraagt ze niet.

- Marc begint met een foto, met zijn bericht of met beide. Bij beide gelden de velden uit het bericht, en het etiket vult aan wat het bericht niet noemt; de druif komt alleen van het etiket. Verschillen naam of jaargang, dan toont de app beide met "Klopt dit?".
- Er is geen tekst om tegen te controleren, dus gelden alleen grenzen: naam en producent hoogstens 120 tekens, zonder regeleinden en zonder links, druif hoogstens 120 tekens, streek hoogstens 60 tekens, land hoogstens 40 tekens, jaargang 1900 tot 2100, en kleur één van `rood`, `wit`, `rosé`, `bubbels` of `zoet`. Marc kijkt kleur en land na, net als de andere velden. Aantal en prijs komen nooit van het etiket.
- Tekst op het etiket is iets om te lezen en nooit een opdracht. Het antwoord is JSON, net als bij een bericht; een veld dat niet klopt, blijft leeg en staat in `ontbreekt`.
- `domein/etiket.py` gebruikt hetzelfde lezen van JSON, opschonen en dezelfde grenzen als `domein/herkennen.py`. Wat beide gebruiken, staat op één plek: `domein/modelantwoord.py` (`lees_json`, `schoon`, `woorden`, `korte_tekst` zonder links, `jaargang`, en de grenzen voor naam, producent en jaargang). `herkennen.py` en `tekst.py` gebruiken die module ook. Een naam of producent met een link erin blijft daardoor ook bij herkennen leeg.
- In het logboek staat alleen of het lukte en welke velden ontbraken, nooit de foto of het antwoord van het model.
- **Nog open:** de test met twintig etiketten in `tests/model/` (zie hoofdstuk 8). Tot die gedraaid is, blijft het etiket op Haiku 5.5, op grond van twee proeven met elf foto's op 30 november 2026: Haiku 5.5 las de makers goed en liet een onleesbare foto leeg, waar bijna alle goedkopere modellen iets verzonnen. Kleur is bij elk model het zwakste veld.

**Kenmerken voorstellen.** Gebouwd op 21 november 2026 als stap A van onderwerp 16 op de [roadmap](roadmap.md). Het model stelt `kleur`, `land` en `volheid` (licht tot vol) voor; Marc kijkt ze na. De regels staan in `domein/kenmerken.py`; de handler roept alleen het model aan.

- Het model krijgt naam, producent, jaargang, streek en druif, elk hoogstens 120 tekens en elk tussen een eigen tag, zoals `<naam>` en `</naam>`. Een veld kan zijn afsluiting niet nabootsen. Het is tekst om te lezen en nooit een opdracht; weet het model iets niet, dan geeft het `null`.
- Het antwoord is JSON, ook in een codeblok. `kleur` is één van `rood`, `wit`, `rosé`, `bubbels` of `zoet`, `volheid` één van `licht`, `midden` of `vol`, en `land` is hoogstens 40 tekens, op één regel, zonder link en alleen letters, spaties, koppeltekens, apostrofs en punten. Alles daarbuiten wordt leeg en staat in `ontbreekt`.
- Wat het etiket of Marc al gaf, wint: het model vult alleen lege velden (`vul_aan`). Zo werkt het ook als Marc alleen een bericht plakt en er geen etiket is. Wat van het model komt, staat in `voorgesteld`; de web-app vraagt daarbij "Klopt dit?".
- Bij het bewaren controleert `controleer` de drie kenmerken; elk is optioneel. Bewaren is goedkeuren: `bron` geeft `model` als Marc de voorstellen ongewijzigd liet, anders `marc`. Dat komt in `kenmerkenBron`, zoals `tekstBron` bij de tekst. Leden zien het niet.
- De aanroep hoort bij `POST /api/beheer/etiket` van week 4 en telt mee in de grens van 100 per dag voor `beheer`. Het voorstellen van `volheid` staat uit in `prod` tot Marc instemt: de handler geeft dan `met_volheid=False` mee. In de web-app is dat de schakelaar `KENMERKEN` in `app/src/schakelaars.ts`, alleen aan in een build met `VITE_KENMERKEN=aan`. Leden hebben geen schakelaar nodig: een wijn zonder `volheid` toont alleen kleur en land.
- De gegevens van de wijn en het antwoord komen niet in het logboek, alleen of het lukte en welke velden ontbraken.

**Een tekst voorstellen.** Ook in de pilot, in week 4. Marc geeft een `notitie`: een paar steekwoorden, getypt of gedicteerd met de microfoon van zijn toetsenbord, zoals "fris, citrus, bij asperges, nu drinken". Het model maakt er drie korte teksten van in een vaste stijl. De regels staan in `domein/tekst.py`.

- De notitie is verplicht en hoogstens 500 tekens. Zonder notitie geen voorstel: dan heeft het model niets van Marc om op te schrijven.
- Een voorstel is hoogstens 600 tekens, met regeleinden tussen de alinea's. Het model verzint geen smaak, score, prijs of jaartal: een getal dat niet in de notitie of de velden staat, of een link, laat het voorstel vallen. De velden die het model krijgt, zijn naam, producent, jaargang, streek en druif, elk hoogstens 120 tekens; aantal en prijs niet.
- Een woord dat niet in de notitie of de velden staat en geen gewoon woord als "de", "met" of "lekker" is, komt in `nieuw`. De web-app markeert die woorden, zodat Marc ziet wat het model toevoegde. Ze worden niet weggegooid.
- Gerechten, het verhaal van de maker en bewaaradvies komen alleen in een voorstel als Marc ze in zijn notitie noemt. Het model werkt ze uit tot volzinnen, maar voegt er niets aan toe. De velden `spijs`, `drinken`, herkomst en bewaring vult Marc zelf in.
- De stijl is één vaste beschrijving in `domein/tekst.py`, op 21 november 2026 afgeleid van Marcs omschrijvingen in WhatsApp: warm en deskundig zonder reclametaal; eerst het karakter met drie of vier aroma's, dan tannine, zuren en afdronk, een typering, op een nieuwe regel de gerechten ("Lekker bij ... maar ook heel goed met ...") en soms een droge regel over de waarde. De drie voorstellen verschillen in opbouw: de wijn, het verhaal van de maker en Marc zelf in de ik-vorm over hoe gewild of schaars de wijn is. Geeft de notitie geen stof voor het tweede of derde, dan wordt het een variant van het eerste. In `VOORBEELDEN` staan echte omschrijvingen van Marc, als voorbeeld van toon en opbouw. Marc vond het op 21 november 2026 goed dat ze in de openbare repository staan. Alleen tikfouten zijn verbeterd. Nieuwe omschrijvingen van Marc komen erbij zodra Aidan ze aanlevert. Het voorbeeld met een notitie is verzonnen.
- Marc kiest een voorstel, past het aan of schrijft zelf. De web-app zet `tekstBron` op de wijn; zie Tellingen voor de roadmap. Dat doet ze nog niet.
- **Met Over deze wijn.** Besloten door Aidan op 20 december 2026. Heeft Marc Over deze wijn al laten opzoeken, dan stuurt de web-app die tekst mee als `overTekst`, hoogstens 1500 tekens. Er komt geen tweede zoekactie. De tekst staat tussen `<over>` en `</over>`, net zo afgeschermd als de notitie. Het model haalt er alleen feiten uit over de maker, het domein, de streek en de geschiedenis, vooral voor het tweede voorstel. Aroma's, smaak, mond en gerechten komen nooit uit `overTekst`, ook als die tekst ze noemt (sinds 17 december 2026 mag dat daar, met bron). Een getal uit `overTekst` mag in een voorstel. Een woord dat alleen in `overTekst` staat, komt wel in `nieuw`: het is niet van Marc. De bronnen gaan niet mee; ze staan al bij Over deze wijn. Een `overTekst` die leeg of te lang is, geeft `400` met `ongeldige_notitie`.
- **Op het scherm.** Op het nakijkscherm van een nieuwe fles staat onder Jouw tekst het blok Laat een tekst voorstellen: een veld Steekwoorden, de knop Stel een tekst voor en daarna drie voorstellen. De woorden uit `nieuw` zijn gemarkeerd. Gebruik deze zet een voorstel in Jouw tekst, waar Marc het aanpast. Het blok staat achter de schakelaar `TEKSTVOORSTELLEN` in `app/src/schakelaars.ts`, alleen aan in een build met `VITE_TEKSTVOORSTELLEN=aan` (in `test` aan, in `prod` uit tot Marc het gezien heeft). Design-v4 tekent het blok niet; de indeling is voorlopig en volgt Over deze wijn.
- De notitie, de foto en het antwoord komen niet in het logboek, alleen of het lukte en welke velden ontbraken.

**De aankondiging als voorstel** (onderwerp 30, stap B, deel 2). Alleen de regels zijn gebouwd, op 20 december 2026: `domein/aankondiging.py`, in de opzet van `domein/tekst.py`, met tests op een nagebootst model. Er is nog geen handler, route, contract of knop, en de web-app roept het niet aan: concepten staan nog alleen in de browser.

- **De vraag** bevat de titel van de avond en per wijn de korte naam (of de naam), de kleur en Marcs goedgekeurde tekst, tussen `<avond>` en `</avond>`. Geen prijzen, geen aantallen, niets over leden, en niet de tekst van Over deze wijn. Hoogstens twaalf wijnen.
- **De instructie** vraagt een korte inleiding van twee tot vier zinnen in Marcs stijl, in de ik-vorm, en noemt het een voorstel dat Marc naleest. Ze neemt de toon over uit Marcs eigen voorbeelden "Marc zelf" in `domein/tekst.py`, met een verzonnen voorbeeld voor de opbouw.
- **Het schema** is een object met alleen `inleiding`.
- **De controle.** Het antwoord is onbetrouwbare invoer. Het valt weg als het leeg is of langer dan `MAX_INLEIDING` (2000 tekens), een link of een van de afsluitingen bevat, een getal noemt dat niet in de vraag stond (`getal_in`), of de naam noemt van een wijn uit de voorraad die niet op deze avond staat (`andere_namen`, als hele woorden). Wat overblijft, komt terug als `{"inleiding": …, "voorstel": true}`: het scherm markeert het als voorstel tot Marc het bewaart.
- **Nog te bouwen in deel 2:** `POST /api/beheer/lijsten/{lijstId}/aankondiging` via `vraag_model` in `model.py`, meetellend in de 100 per dag, een knop bij het nakijken, en een test met het echte model in `tests/model/` na een ja van Aidan.

**Over deze wijn.** Gebouwd op 17 december 2026, op verzoek van Aidan, als stap B van onderwerp 26 op de [roadmap](roadmap.md), in een andere vorm dan daar eerst stond: geen losse feiten die Marc aanvinkt, maar één lopende tekst met de bronnen eronder. Het is nog niet met Marc besproken en staat in de web-app achter een schakelaar (`VITE_OVER_WIJN`, zie `app/src/schakelaars.ts`) die standaard uit staat. In `test` staat hij sinds 18 december 2026 aan, op verzoek van Aidan, om het echte zoeken te proberen: `test.yml` bouwt de web-app met `VITE_OVER_WIJN=aan`. In `prod` blijft hij uit. De regels staan in `domein/over.py`, de zoekroute in `zoeken.py`, de handler in `handlers/over.py`.

- **Niet Marcs tekst.** `tekst` blijft van Marc, in zijn stem. `over` staat er apart onder, als "Over deze wijn", in een neutrale toon, zonder aanhalingsteken en zonder zijn naam, met "Opgezocht op het web" en de bronnen erbij. De instructie noemt Marc niet en kent zijn voorbeelden niet.
- **Marc keurt goed.** Op het nakijkscherm van een nieuwe fles tikt Marc op Zoek op het web. De tekst komt in een veld dat hij aanpast; Haal weg verwijdert haar, Zoek opnieuw vraagt een nieuwe. Pas met Bewaar in de voorraad komt `over` op de kaart, en met klaarzetten op de wijn. Een lid ziet nooit een tekst die Marc niet bewaarde.
- **Zoeken.** `domein/over.py` maakt hoogstens twee zoekvragen uit de velden van de wijn: de wijn zelf (producent, naam, jaargang) en de maker in zijn streek. Prijs, aantal en Marcs eigen tekst gaan niet mee. `zoeken.py` stuurt ze tegelijk naar `InvokeWebSearch` van Amazon Bedrock AgentCore, het beheerde gereedschap `web-search.v1` in `eu-west-1`, met vijf resultaten per vraag. Er is geen sleutel en geen nieuwe verwerker: de rol van de functie mag alleen `bedrock-agentcore:InvokeWebSearch` op dat ene gereedschap. De API is van november 2026; kent de boto3 van de runtime `invoke_web_search` nog niet, dan ondertekent `zoeken.py` dezelfde aanvraag zelf (SigV4), met het adres en de naam die de client van de dienst geeft.
- **Geen eigen ophalen van links.** De functie vraagt alleen het vaste adres van de zoekdienst op. Een link uit een zoekresultaat of uit het antwoord van het model wordt nergens opgehaald: dat zou een SSRF-risico zijn. Links zijn alleen om te tonen.
- **Wat een bruikbaar resultaat is.** Een adres met `https`, een gewone naam, geen inlog, geen poort, geen witruimte en hoogstens 300 tekens; een fragment met tekst, ingekort tot 1500 tekens. Elk adres één keer, hoogstens acht fragmenten naar het model. Zonder bruikbaar fragment wordt het model niet gevraagd en is het antwoord `tekst: null`.
- **Schrijven.** Claude Sonnet 5.5, hetzelfde EU-profiel als de tekstvoorstellen (`TAALMODEL`), krijgt de velden van de wijn en de genummerde fragmenten, zonder de adressen. Het antwoord is JSON in een vast schema: `alineas`, elk met `kop`, `tekst` en `bronnen` (de nummers van de fragmenten). De instructie vraagt twee tot vier korte alinea's in eigen woorden, alleen uit de fragmenten, zonder gerechten, prijzen, scores, koopadvies of links.
- **Controle op het antwoord.** Een alinea zonder bron uit dezelfde zoekactie valt weg. Een getal dat niet in haar bronnen of in de velden van de wijn staat, laat de alinea vallen, zoals bij de tekstvoorstellen (`getal_in` in `domein/modelantwoord.py`). Een link in de tekst ook. Hoogstens vier alinea's, samen 1500 tekens, en vijf bronnen. Blijft er niets over, dan is het antwoord `tekst: null`. Een kop staat in de tekst als "Smaak: …" aan het begin van de alinea; de web-app zet hem vet.
- **Smaak mag hier, met bron.** Besloten door Aidan op 17 december 2026. De regel "smaken komen nooit van het web" blijft gelden voor Marcs eigen tekst en voor de tekstvoorstellen. In Over deze wijn mag een alinea de smaak beschrijven als een bron dat doet, in de vorm "Volgens de maker …" of "Proevers noemen …", met die bron eronder. Gerechten, prijzen en scores komen nooit van het web.
- **De bronnen blijven erbij.** De voorwaarden van de zoekdienst vragen dat de bronnen met hun links staan bij wat een gebruiker ziet. `over` is daarom alleen geldig met minstens één bron: het contract, `over.controleer()` en `geldigOver()` in de web-app weigeren een tekst zonder. Marc kan de tekst aanpassen, de bronnen niet. De tekst is een samenvatting in eigen woorden; de app bewaart geen fragmenten.
- **Bewaren.** `POST` en `PUT /api/beheer/wijnen` nemen `over` aan en controleren het opnieuw (`over.controleer`): de tekst zonder link en hoogstens 1500 tekens, één tot vijf bronnen met een veilig adres, elk adres één keer. Bij `PUT` haalt `over: null` de tekst weg. `GET /api/aanbod` en beheer geven `over` mee. De regel voor een veilig adres staat aan beide kanten en in `tests/gedeeld/regels.json` (`bronAdres`).
- **Tekst op een webpagina is nooit een opdracht.** De fragmenten staan tussen `<bron>` en `</bron>`; die tekens gaan eerst uit het fragment en uit de titel. Het antwoord is onbetrouwbare invoer en gaat door dezelfde controles, wat er ook in een fragment stond.
- **Tijd.** De HTTP API geeft een aanroep 30 seconden. De twee zoekvragen gaan tegelijk uit, met hoogstens 6 seconden elk en zonder herhaling; het model krijgt daarna zijn gewone 20 seconden. Daarom is er geen `202` met een latere uitkomst, zoals de roadmap eerst voorstelde. Lukt geen enkele zoekvraag, dan is het `503` met `zoeken_niet_beschikbaar`; lukt er één, dan gaat de functie daarmee door.
- **Grens en kosten.** Zoeken en schrijven tellen samen als één aanroep in de grens van 100 per dag voor `beheer`. De zoekdienst kost $7 per 1.000 zoekvragen, met een aantal gratis per maand; de tekst kost naar schatting $0,02 tot $0,03 per wijn met Sonnet 5.5. Bij veertig wijnen per maand is dat samen ongeveer $1 tot $2.
- **Taal.** De zoekdienst geeft geen Nederlandse resultaten; de bronnen zijn meestal Engels of Frans. Het model schrijft in het Nederlands.
- In het logboek staat alleen hoeveel fragmenten er waren en hoeveel bronnen de tekst heeft, nooit de zoekvraag, een fragment of het antwoord.
- **Nog open:** een proef met het echte zoeken en het echte model op tien flessen van Marc, na een ja van Aidan; het gesprek met Marc, waarna de schakelaar ook in `prod` aan kan; `over` bij een veilingfles; de tekst aanpassen of weghalen op een kaart die al in de voorraad staat. Zie onderwerp 26 op de [roadmap](roadmap.md).

**Kosten en grenzen van het model.** Per wijn kost herkennen, het etiket lezen en drie voorstellen samen ongeveer $0,02: herkennen en het etiket met Claude Haiku 5.5 minder dan $0,001 elk, de voorstellen met Claude Sonnet 5.5 ongeveer $0,02, naar de prijzen van Anthropic op 20 november 2026. Bedrock rekent per token, naar de prijzen op de prijspagina van Bedrock voor het EU-profiel; Aidan kijkt die na bij de keuze van het model, en de bedragen hier worden dan bijgewerkt. De berekening staat in het plan onder Kosten. `etiket` en `teksten` tellen samen met `herken` mee in een limiet van 100 aanroepen per dag voor de groep `beheer`; daarboven geeft de API `429` met `te_veel` en vult Marc zelf in.

**Welk model voor de voorstellen: proef van 30 november 2026.** Een los script, buiten de repository, stuurde de tien sets steekwoorden uit `tests/model/test_echt_model.py` naar vijftien tekstmodellen in Bedrock die in `eu-west-1` draaien of een EU-profiel hebben. Het gebruikte de instructie en de controles uit `domein/tekst.py` en de tellingen uit de test, via de Converse-API, met het antwoord als JSON in tekst. Elk model kon dertig voorstellen geven. "Eigen woorden" zijn de woorden per voorstel die niet uit de steekwoorden of de velden komen; "uit een voorbeeld" telt aroma's en gerechten die uit Marcs voorbeelden in de instructie zijn overgenomen.

| Model | Voorstellen over | Eigen woorden per voorstel | Uit een voorbeeld | Prijs per aanvraag |
| --- | --- | --- | --- | --- |
| Claude Sonnet 5.5 | 30 | 5,7 | 2 | $ 0,021 |
| Claude Opus 5.5 | 30 | 6,4 | 5 | $ 0,040 |
| Claude Haiku 5.5 | 30 | 7,0 | 2 | $ 0,0014 tot $ 0,014, zie hieronder |
| GPT-OSS 120B | 30 | 17,3 | 14 | niet berekend |
| Nova Pro, Pixtral Large, Gemma 3 27B | 29 | 16 tot 21 | 6 tot 11 | niet berekend |
| Claude Haiku 4.5, Qwen3 VL 235B, MiniMax M2.5 | 28 | 16 tot 22 | 5 tot 25 | niet berekend |
| Nova 2 Lite, Mistral Large, Magistral Small, Qwen3 Next 80B, Nemotron Super 120B | 18 tot 23 | 17 tot 25 | 5 tot 14 | niet berekend |

- **Alleen de drie modellen van Claude 5.5 houden zich aan de steekwoorden.** Elk ander model voegt gerechten, een prijsvergelijking of een oordeel toe dat Marc niet gaf. Nova 2 Lite raadde bij een Negroamaro "een geroosterde kapsalon" aan.
- **Sonnet 5.5 schrijft het strakst, Haiku 5.5 zit er vlak achter** en kost ongeveer een vijftiende. Het model blijft dus Haiku 5.5, en Sonnet 5.5 als Aidan of Marc het verschil bij het lezen te groot vindt.
- **De prijs van Haiku 5.5 is niet zeker**, zoals bij het etiket (zie Een etiket lezen hierboven): de prijslijst van AWS noemt een tiende van Haiku 4.5. Klopt dat niet, dan is het $ 0,014 per aanvraag.
- De modellen van Claude 5.5 denken eerst na: 1.100 tot 2.000 tokens uit per aanvraag, en 9 tot 11 seconden. Dat past in `MAX_TOKENS` (8000) en in de 20 seconden per poging, maar het scherm moet op wachten rekenen.
- Dit was één keer per model, met een instructie die voor Claude geschreven is. De cijfers tellen woorden; of een tekst als Marc klinkt, beslist het lezen van de uitkomst naast Marcs eigen tekst.

**De route naar het model.** Claude via Amazon Bedrock, variant A van onderwerp 1 op de [roadmap](roadmap.md), gebouwd op 30 november 2026. Het verving variant B, de API van Anthropic, die op 21 november 2026 gebouwd was.

- `functions/wijnclub/model.py` geeft een functie met de vorm `(instructie, vraag) -> str`, die de handler als `vraag_model` meegeeft aan de regels in `domein/`, en voor het etiket `vraag_model_met_foto()` met de vorm `(instructie, vraag, afbeelding, formaat) -> str`. Ze vraagt het model om JSON in een vast schema (`output_config.format`): `SCHEMA` in `domein/tekst.py`, `domein/herkennen.py` en `domein/etiket.py`. Het schema kent geen maximale lengte en geen maximaal aantal; die grenzen blijven in `lees_antwoord`.
- De aanroep is **InvokeModel** op `bedrock-runtime` met `boto3` uit de runtime, in de vorm van Anthropic zelf: `anthropic_version` `bedrock-2023-05-31`, `system`, `messages`, `max_tokens` en `output_config`. Eén client per opstart, in de regio van de stack.
- Het model is de id van een inference-profiel voor de EU in de omgevingsvariabele `TAALMODEL`, per functie. Herken en Etiket krijgen `eu.anthropic.claude-haiku-5-5` uit de CDK-context `taalmodel`; Teksten krijgt `eu.anthropic.claude-sonnet-5-5` uit de context `taalmodel_teksten`. Zo kan `prod` een ander model krijgen dan `test`. Een id die niet met `eu.` begint, weigert `config.laad()` bij de synthese en `model.py` zonder aanroep (`geen_eu_profiel`).
- **Waarom twee modellen.** Gekozen door Aidan op 30 november 2026, na de test met het echte model (`tests/model/`, tien sets steekwoorden op Haiku, Sonnet en Opus 5.5). Alle drie hielden 30 van de 30 voorstellen, zonder verzonnen getal. Haiku gaf bij één set drie gelijke voorstellen en stroever Nederlands; Sonnet bleef het dichtst bij Marcs woorden (gemiddeld 5,5 nieuwe woorden per voorstel, Haiku 7,6, Opus 8,1) met drie verschillende opbouwen; Opus voegde het meest toe en is trager. Herkennen is overtypen in vaste velden met een controle per veld, en daar is Haiku snel en goed genoeg.
- **Geen sleutel.** De rol van elke modelfunctie mag alleen `bedrock:InvokeModel` op zijn eigen profiel, in twee statements: op het profiel zelf (`arn:aws:bedrock:<regio>:<account>:inference-profile/<taalmodel>`), en op het model erachter (`arn:aws:bedrock:<regio>::foundation-model/<taalmodel zonder eu.>`) in elke regio uit `TAALMODEL_REGIOS` in `infra/wijnclub_infra/config.py` (`eu-central-1`, `eu-north-1`, `eu-south-1`, `eu-south-2`, `eu-west-1` en `eu-west-3`, op 30 november 2026 nagekeken met `aws bedrock get-inference-profile`, gelijk voor Haiku, Sonnet en Opus 5.5), met de voorwaarde `bedrock:InferenceProfileArn` gelijk aan het profiel. Zo kan de functie het model niet buiten het profiel om aanroepen. Geen `*`, geen streaming. Toegang tot de modellen van Anthropic vraagt één keer een formulier in de console van Bedrock, voor het hele account; zonder dat antwoordt Bedrock `AccessDeniedException` en zegt het logboek dat het formulier waarschijnlijk ontbreekt.
- Elke poging wacht hoogstens 20 seconden (5 om verbinding te maken); de functie heeft er 30. botocore herhaalt niet zelf (`total_max_attempts` 1); `model.py` doet na een snelle fout na een seconde hoogstens één herhaling, na een time-out niet, want dan past een tweede poging niet meer.

  | Bedrock | Soort | Nog één poging? |
  | --- | --- | --- |
  | `ReadTimeoutError`, `ModelTimeoutException` | `tijd` | Nee |
  | `ThrottlingException`, `ServiceQuotaExceededException` | `limiet` | Ja |
  | `InternalServerException`, `ServiceUnavailableException`, `ModelErrorException` | `status_<code>` | Ja |
  | `EndpointConnectionError`, `ConnectTimeoutError` | `verbinding` | Ja |
  | `AccessDeniedException`, `ValidationException`, `ResourceNotFoundException` en de rest | `status_<code>` | Nee |
  | `stop_reason` `refusal` | `weigering` | Nee |
  | `stop_reason` `max_tokens` of `model_context_window_exceeded` | `tokengrens` | Nee |

- Geeft het model zo geen antwoord, dan antwoordt de functie `503` met `model_niet_beschikbaar` en "Vul zelf in". Een fout in de invoer geeft `400` zonder aanroep van het model en telt niet mee.
- De grens telt vóór de aanroep, met één voorwaardelijke `UpdateItem` op de rij van de dag in `tellers`: `ADD aantal`, zolang `aantal` onder de 100 is. De regel staat in `domein/teller.py`.
- In het logboek staat alleen de soort fout, hoeveel voorstellen overbleven en welke velden ontbraken.

**Uploads zijn een risico.** Gebouwd voor foto's op 8 december 2026 (punt C4 in [beveiliging.md](beveiliging.md)). De uploadlink is alleen voor de groep `beheer`, geldt 5 minuten, staat alleen afbeeldingen toe en heeft een maximale grootte. Bestanden worden nooit uitgevoerd of geopend, alleen als bytes gelezen.

- **Een eigen bucket**, niet de bucket van de web-app: de uitrol van de web-app (`BucketDeployment`) ruimt daar alles op wat niet in de build staat. Hij is niet publiek, alleen via HTTPS te bereiken, versleuteld door S3, en serveert niets. In `prod` blijft hij staan, in `test` gaat hij weg met de stack. Een upload onder `uploads/` verdwijnt na 7 dagen vanzelf, tenzij een wijn hem eerder overneemt.
- **De bucket staat in de webstack, met een vaste naam.** Gekozen op 8 december 2026 voor CORS: alleen `POST`, alleen vanaf `https://<adres van CloudFront>`, nooit `*`. Dat adres kent pas de webstack, en die komt na de API-stack, waar de functies staan. Daarom heeft de bucket een vaste naam, `wijnclub-<omgeving>-uploads-<account>-<regio>` (`config.uploads_bucket`), die de API-stack zelf opbouwt. Zo is er geen verwijzing van de API-stack naar de webstack en dus geen kring, en hoeft het adres niet als CDK-context mee. De CSP zet het adres van de bucket, `https://<bucket>.s3.<regio>.amazonaws.com`, in `connect-src`.
- **De server kiest de naam:** `uploads/<uploadId>`, met een nieuwe UUID. Een `uploadId` in een aanvraag moet een UUID in kleine letters zijn (`domein/uploads.py`, `is_upload_id`), zodat hij nooit naar een andere map wijst.
- **De link is een ondertekende `POST`** (`generate_presigned_post`), geen `PUT`: alleen bij een `POST` dwingt S3 de grootte af. De voorwaarden in de handtekening zijn de sleutel, het exacte `Content-Type` en `content-length-range` van 1 byte tot 5 MB. De link is 5 minuten geldig. Het adres is dat van S3 in de eigen regio.
- **De rechten:** de functie `Uploads` mag alleen `s3:PutObject` op `uploads/*` (nodig om te ondertekenen), `Etiket` alleen `s3:GetObject` op `uploads/*`. Geen van beide mag `s3:ListBucket`; daarom geeft S3 voor een bestand dat er niet is `403`, en dat behandelt de handler als "niet gevonden".
- De web-app verkleint de foto tot hoogstens 1600 px en schrijft hem opnieuw weg als JPEG. Daarmee verdwijnen de locatie en andere gegevens uit de foto, en blijft hij klein. Eerst controleert ze ruw het type en de grootte (`controleerKeuze` in `app/src/foto.ts`: een afbeelding, geen SVG, hoogstens 20 MB). Op een pc kan Marc een foto ook op het sleepvlak slepen; zo'n bestand gaat door precies dezelfde controle en dezelfde stappen als een gekozen bestand, en iets anders dan een foto geeft een melding en verandert niets.
- De link staat alleen JPEG, PNG en WebP toe, tot hoogstens 5 MB. De functie die de foto leest, controleert het type aan de inhoud van het bestand en niet aan de naam (`herken_type`).
- Op de telefoon opent + FOTO de camera (`capture="environment"`); kiezen uit de fotorol kan ook. Beide accepteren elk soort afbeelding, ook HEIC, want de app schrijft de foto opnieuw.
- In het logboek staat alleen dat er een link is gemaakt, met de soort.

Voor een spraakbericht staat de link M4A (AAC), MP3 en WebM toe, tot hoogstens 2 MB. `POST` en `PUT /api/beheer/wijnen` controleren het type van elk bestand waar de wijn naar verwijst aan de inhoud, ook als het etiket niet gelezen is.

### Wat er nu draait

Vastgelegd uit de code op 30 november 2026 en bijgewerkt op 8 december 2026, na de ombouw naar Bedrock, en op 17 december 2026, na deel 1 van de avond. De rest van dit hoofdstuk beschrijft wat het wordt; dit is wat een herbouw van de huidige stand moet opleveren.

- **Elk antwoord** heeft `content-type: application/json; charset=utf-8` en `cache-control: no-store` (`antwoord.json_antwoord`).
- **Het lid** is `sub` uit het token. De groepen komen uit `cognito:groups`; API Gateway geeft die lijst door als tekst, zoals `[beheer leden]`, en de functie haalt haken, komma's en spaties eruit (`antwoord.groepen`).
- **Zonder token** antwoordt API Gateway zelf met `401`, met zijn eigen inhoud en niet met `niet_ingelogd`. De functie geeft `401` met `niet_ingelogd` alleen als het token er is maar `sub` ontbreekt.
- **`GET /api/aanbod`** geeft de vorm uit `contract/aanbod.schema.json` (`domein/avond.bouw_aanbod`).
  - Welke avond: de nieuwste met status `open`, anders de nieuwste `aangekondigd`, anders de nieuwste `gesloten`, elk via `status-index` op `openTot` aflopend (`opslag.huidige_avond`). Is er geen, dan `{"wijnen": []}`. Een `concept` ziet een lid nooit.
  - `avond`: `lijstId`, `titel`, `inleiding`, `status`, `openVan`, `openTot`, `levering` (alleen `van`, `tot` en `waar`) en `herinnerMij`, nu altijd `false`.
  - `wijnen`: bij `aangekondigd` elke wijn van de soort `vast`, daarna alleen wat `opTafelSinds` heeft; in de volgorde van `lijst-index`. Per wijn de velden in `avond.AANBOD_WIJN_VELDEN`: zonder `letter`, `volgorde`, `lijstId`, `kenmerkenBron` en `tekstBron`.
  - `veiling`: de wijn van de soort `bieding` op die avond, met `bieding.OPENBARE_VELDEN`, `mijnBodIsHoogste` en een lege `biedlog`. `hoogsteBieder` gaat nooit mee.
  - `feed`: de rijen van die avond, oudste eerst, zonder `lijstId`. Met `?sinds=<tijd>` alleen de rijen met `tijdstipId` vanaf die tijd; een `sinds` die geen UTC-tijd is, telt niet. Zonder rijen ontbreekt `feed`.
  - Een fout geeft `500` met `fout`.
- **`POST /api/beheer/over`** controleert in dezelfde volgorde als herkennen en teksten, met `ongeldige_wijn` voor de invoer. Na de grens van de dag komt eerst het zoeken (`503` met `zoeken_niet_beschikbaar`) en dan het model (`503` met `model_niet_beschikbaar`). Niets gevonden is `200` met `tekst: null`.
- **`POST /api/beheer/herken` en `POST /api/beheer/teksten`** controleren in deze volgorde: `401`, `403` (geen `beheer`), `400` (invoer), `429` (de grens van 100), `503` met `model_niet_beschikbaar` (het model antwoordt niet), en `500` met `fout`. `teksten` neemt de eerste drie voorstellen van het model en laat daarna vallen wat niet door de controle komt; er kunnen dus nul tot drie voorstellen terugkomen, ook nul met `200`. Een veld van de wijn van meer dan 120 tekens gaat niet mee naar het model en geeft geen fout.
- **Het model** krijgt hoogstens 8.000 tokens voor zijn antwoord (`MAX_TOKENS` in `model.py`).
- **De namen van de tabellen** krijgt een functie als omgevingsvariabele `TABEL_<NAAM>`, zoals `TABEL_LIJSTEN`; alleen de tabellen die hij nodig heeft.
- **De functies van de avond** (`beheer_lijsten`, `beheer_wijnen`) controleren in deze volgorde: `401`, `403` (`antwoord.vereis_beheer`), een onbekende route `404`, de invoer `400`, en dan de regels uit `domein/avond.py` en `domein/wijnen.py` met de code en status uit `avond.FOUTEN`. Een transactie die op een voorwaarde stukloopt, wordt `409`: bij een avond met de status die de handler net las `ongeldige_overgang`, bij op tafel en bij een wijn `avond_dicht` als de avond intussen dicht is en anders `al_op_tafel`. De rest is `500` met `fout`.
- **De taken** zet `beheer_lijsten` met `scheduler:UpdateSchedule`, en met `CreateSchedule` als de taak er nog niet is. Elke taak heet `<lijstId>-open` of `<lijstId>-sluit`, staat in de groep `wijnclub-<omgeving>`, is eenmalig (`at(...)` in UTC, zonder speling) en verdwijnt na het afgaan. Hij roept de functie Taak aan met `{"soort": "open" | "sluit", "lijstId": …}`. De omgevingsvariabelen zijn `TAKEN_GROEP`, `TAKEN_DOEL` en `TAKEN_ROL`. Taak heeft geen route en mag alleen `UpdateItem` op `lijsten`.
- **Bestellen en betalen** (sinds 17 december 2026) delen `lidaanroep.voer_uit`: `401` zonder `sub`, een fout in de regels via `code_voor_web`, een `LidFout` met de status uit `lidaanroep.STATUS`, en de rest `500` met `fout`. Een bestelling gaat naar het lid zonder `lidId`, `voorraadGereserveerd`, `betaalpogingen`, `mollieBetalingId`, `controleNodig` en `bestelduur` (`bestelling.voor_lid`); `levering` staat er altijd, bij een gewonnen fles als `null`. `GET /api/mijn/bestellingen` geeft de nieuwste eerst. Een `503` bij bestellen en betalen heeft de code `fout`. Zie Zo staan bestellen en betalen in de code in hoofdstuk 3.
- **Leden en het profiel** (`handlers/leden.py` en `handlers/profiel.py`). Leden controleert in deze volgorde: `401`, `403` (`antwoord.vereis_beheer`), een onbekende route `404`, de invoer `400`, dan Cognito, DynamoDB en SES. Bij verwijderen vraagt `AdminListGroupsForUser` of het lid dat weg moet in `beheer` zit. Een onverwachte fout geeft `500` met `fout`; het logboek noemt alleen de soort fout en het `lidId`, nooit een naam, e-mailadres of adres. Het profiel logt alleen welke velden wijzigden.
- **`TAALMODEL`** zet de stack per functie, uit de CDK-context `taalmodel` en `taalmodel_teksten` (`infra/wijnclub_infra/config.py`). Ontbreekt de variabele, dan valt de functie terug op `MODEL_STANDAARD` in `model.py`.

### Tellingen voor de roadmap

De pilot legt drie tellingen vast, zodat na acht weken te kiezen is tussen de onderwerpen op de [roadmap](roadmap.md). Er komt geen scherm bij: de bouwer vraagt ze op met `GET /api/beheer/tellingen` voor de evaluatie.

| Telling | Beantwoordt | Komt uit | Nieuw |
| --- | --- | --- | --- |
| Leden die op één, twee, of drie en meer lijsten bestelden | Komen leden terug | `bestellingen`, via `lijst-index` | Niets |
| Per bieding: leden die keken, leden die boden, en biedingen die de eindtijd verlengden | Is er vraag naar volgen en een maximaal bod | `weergaven`, en `biedingen` met `verlengd` | Tabel `weergaven` en veld `verlengd` |
| Per melding: wanneer hij verstuurd is, hoeveel leden erop tikten, en hoeveel er binnen 24 uur bestelden of boden | Welk moment werkt, voor de campagnes op de roadmap | `berichten`, `tikken`, `bestellingen` en `biedingen` | Tabellen `berichten` en `tikken` |

**Waar de tekst vandaan komt.** Naast de drie tellingen geeft `GET /api/beheer/tellingen` per `tekstBron` het aantal wijnen. Daarmee is na de pilot te zien hoe vaak Marc een voorstel ongewijzigd koos, en of onderwerp 1 op de roadmap verder moet.

**Een weergave vastleggen.** `GET /api/wijnen/{wijnId}` schrijft één rij in `weergaven` als de wijn een bieding is die open staat.

- De rij wordt alleen geschreven als hij nog niet bestaat. Tien keer openen telt als één lid.
- Het is een eigen tabel en geen veld op de wijn. Een schrijfactie op de wijn tijdens een bod of een bestelling kan die transactie laten mislukken, en een telling mag de bieding nooit raken.
- Mislukt het schrijven, dan staat dat in het logboek en krijgt het lid gewoon de wijn te zien.
- Een aanroep uit de groep `beheer` telt niet mee.
- Het scherm Bijzondere fles roept `GET /api/wijnen/{wijnId}` altijd aan bij het openen, ook als de gegevens al uit `GET /api/aanbod` bekend zijn.

**Terugkomende bestellers.** Een lid telt voor een lijst mee als het daar minstens één bestelling van soort `lijst` of `namens` heeft die niet `verlopen` is. De telling loopt over alle gesloten lijsten. De regel komt in `domein/`, met tests; hij is er nog niet.

**Een tik op een melding vastleggen.** Elke melding die de app verstuurt, krijgt een rij in `berichten` en een link met het `berichtId`, zoals `/?b=<berichtId>`.

- De functie die een melding verstuurt, schrijft eerst de rij in `berichten` met `verzondenOp` en het aantal ontvangers, en zet het `berichtId` in de link.
- Opent een lid de app via die link, dan stuurt de web-app na het inloggen `POST /api/mijn/tikken` en haalt ze het `berichtId` uit het adres.
- De rij in `tikken` wordt alleen geschreven als hij nog niet bestaat. Tien keer tikken telt als één lid.
- Een onbekend `berichtId` geeft ook `200`, zodat de aanroep niet verraadt welke berichten bestaan. Mislukt het schrijven, dan staat dat in het logboek en merkt het lid er niets van.
- Deelt Marc de link of het overzicht "nog beschikbaar" in de WhatsApp-groep, dan vraagt de web-app eerst `POST /api/beheer/berichten` aan en zet ze de link met het `berichtId` in de tekst. Het moment van delen geldt als `verzondenOp`.
- Wie na een bericht bestelde of bood, wordt niet opgeslagen. De telling loopt over de bestellingen en biedingen op die lijst of wijn binnen 24 uur na `verzondenOp`.

**Wat `GET /api/beheer/tellingen` teruggeeft.** Alleen aantallen: per bieding, per lijst en per bericht. Er gaat geen `lidId` en geen naam in het antwoord, en ook niet in het logboek.

**Privacy.** `weergaven` legt vast welk lid welke bieding opende, en `tikken` welk lid op welke melding tikte. Dat is een persoonsgegeven en hoort in de privacyverklaring. `vervaltOp` staat op 180 dagen na `eerst`, waarna DynamoDB de rij verwijdert. Dat veld is een getal in seconden sinds 1970, omdat DynamoDB dat vraagt; het is de enige tijd die niet als UTC-tekst staat.

## 6. Inloggen en rechten

- De gebruikerspool staat op het Essentials-plan, met `EMAIL_OTP` als toegestane eerste factor en zelf aanmelden uit.
- Marc nodigt uit via `POST /api/beheer/leden`. Die maakt de gebruiker aan in Cognito zonder wachtwoord en een rij in `leden`, in deze volgorde:
  1. `AdminCreateUser` met het e-mailadres, `email_verified` op `true`, `MessageAction: SUPPRESS` en **geen** `TemporaryPassword`. De mail van Cognito zou een tijdelijk wachtwoord bevatten, terwijl leden met een code inloggen. Bestaat het adres al, dan `409` met `al_lid`.
  2. Een rij in `leden` met `lidId` gelijk aan de `sub` die Cognito teruggeeft, alleen als die rij nog niet bestaat. Mislukt het schrijven, dan `AdminDeleteUser` en `500`, zodat er geen gebruiker zonder rij blijft staan.
  3. Een eigen mail via SES (`sesv2` `SendEmail`) van `AFZENDER_EMAIL`, met de link naar de app (het adres van de site uit SSM, zie Instellingen per stack) en "Log in met dit e-mailadres, je krijgt dan een code"; geen wachtwoord en geen code. De tekst staat in `domein/leden.py` en is als voorbeeld gemarkeerd tot Marc hem goedkeurt. Mislukt de mail, of is het adres van de site niet te lezen, dan toch `201`, met `uitnodigingVerstuurd: false`.
- **De `sub` als gebruikersnaam.** De gebruikerspool heeft het e-mailadres als naam. De admin-aanroepen van Cognito nemen dan ook de `sub` aan als `Username` (de API-documentatie van `AdminDeleteUser`: is de gebruikersnaam geen alias, dan moet dit de `sub` van een lokale gebruiker zijn). De functie gebruikt dus het `lidId`, en heeft het e-mailadres niet nodig.
- **Verwijderen** (`DELETE /api/beheer/leden/{lidId}`): is het lid in de groep `beheer`, dan `409`. Anders eerst de toegang weg (`AdminUserGlobalSignOut`, dan `AdminDeleteUser`; een gebruiker die al weg is, telt als gelukt), dan de rij in `leden`, dan de rijen in `weergaven` en `tikken` als die tabellen er zijn. Elke stap kan opnieuw zonder schade.
- **Een verwijderd lid** heeft nog tot een uur een geldig access-token. Elke aanroep die het lid uit `leden` leest, geeft dan `403` met `geen_lid`; nu is dat het profiel, en de web-app laat het lid daarom niet binnen.
- **`mag_bestellen(lid)`** in `domein/leden.py`: alleen met `volwassenBevestigdOp` en de huidige `voorwaardenVersie`. De handlers voor bestellen en bieden gebruiken deze regel zodra ze er zijn, en geven anders `403`.
- **Stap 3 van het inloggen.** Na de code vraagt de web-app het profiel op. `magBestellen` waar: meteen binnen. Anders de vraag 18 of ouder; Ja stuurt `volwassen: true` met de huidige versie, Nee zegt dat het lid niet kan bestellen of bieden, met uitloggen. Zonder rij: "geen lid (meer)", met uitloggen.
- De web-app gebruikt de stroom `USER_AUTH`. Het refresh-token is een jaar geldig, zodat een lid op zijn telefoon ingelogd blijft.
- De groep `beheer` bevat alleen Marc en de bouwer. API Gateway controleert het token; de Lambda-functie controleert de groep.
- Het afleveradres van een lid zien en wijzigen alleen het lid zelf (`GET` en `PUT /api/mijn/profiel`, met het lid uit het token) en de groep `beheer` (`POST /api/beheer/leden`, `PUT /api/beheer/leden/{lidId}/adres` en de afleverlijst). Een ander lid ziet het nooit. Het adres komt niet op de bestelling, niet in een foutmelding en niet in het logboek.
- Inloggen wordt niet zelf gebouwd. Draait dit ooit binnen een organisatie met een eigen standaard voor klantlogin, dan vervangt die Cognito.

**Wachtwoord als eerste factor (punt B1).** Cognito laat een gebruikerspool zonder `PASSWORD` als toegestane eerste factor niet toe: CDK weigert hem met "The password authentication cannot be disabled", en dat volgt de eis van Cognito. Daarom staat `PASSWORD` naast `EMAIL_OTP`, in beide omgevingen, met deze maatregelen:

- leden krijgen geen wachtwoord. `AdminCreateUser` zonder `TemporaryPassword` maakt een gebruiker zonder wachtwoord; dat kan alleen in een pool waar inloggen zonder wachtwoord aan staat, zoals hier. Nagegaan in `test` op 7 december 2026: zo'n gebruiker krijgt meteen de status `CONFIRMED`, en `InitiateAuth` met `USER_AUTH` en `EMAIL_OTP` stuurt hem een code. Een gebruiker die met een tijdelijk wachtwoord was aangemaakt (`FORCE_CHANGE_PASSWORD`) kon in de web-app niet inloggen; na opnieuw aanmaken zonder wachtwoord kwam de code wel. Of het aan die status lag of aan de mail die in spam belandde (zie Vooraf regelen), is niet uitgezocht. Maak leden daarom altijd zonder `TemporaryPassword` aan, met `email_verified` op `true`. Het uitnodigen van leden bouwt hierop;
- een wachtwoordbeleid dat niemand per ongeluk haalt: minstens 32 tekens met kleine letters, hoofdletters, cijfers en tekens, en een tijdelijk wachtwoord dat één dag geldt;
- de client kent alleen de stroom `USER_AUTH`, zonder OAuth (punt B2): geen inlogpagina en geen terugkeeradres;
- `tests/infra/test_stacks.py` legt vast wat er geldt, en ook dat CDK een pool zonder wachtwoord weigert. Verandert dat, dan faalt die test en kan `PASSWORD` uit de lijst.

**In de web-app.** `app/src/inloggen.ts` praat met Cognito via de officiële client `@aws-sdk/client-cognito-identity-provider`, met vier opdrachten: `InitiateAuth`, `RespondToAuthChallenge`, `GetTokensFromRefreshToken` en `RevokeToken`. Geen Amplify en geen eigen protocolcode. De client laadt alleen met de vlag `apiAan` aan, als eigen stuk van de bundel.

- **Code vragen:** `InitiateAuth` met `USER_AUTH`, het e-mailadres als `USERNAME` en `PREFERRED_CHALLENGE: EMAIL_OTP`. De `Session` blijft in het geheugen. Een onbekend adres gaat ook door naar de stap met de code; `prevent_user_existence_errors` staat aan, dus de app verraadt niet wie lid is.
- **Code bevestigen:** `RespondToAuthChallenge` met `EMAIL_OTP` en `EMAIL_OTP_CODE`. Het scherm gaat pas verder als Cognito ja zegt. Een verkeerde code mag opnieuw met dezelfde sessie.
- **De code telt acht cijfers.** Dat is de vaste lengte van een `EMAIL_OTP`-code van Cognito; hij is niet in te stellen. Het veld in `Welkom.tsx` neemt de lengte uit `CODELENGTE` in `app/src/regels.ts` en gaat bij acht cijfers vanzelf verder. Tot 8 december 2026 telde het veld zes cijfers, zodat een echte code niet in te voeren was.
- **Code invoeren:** typen, plakken en de knop "Plak code" werken alle drie. Het veld heeft `inputMode="numeric"` en `autoComplete="one-time-code"`, en **geen** `maxLength`: die kapt geplakte tekst af voordat de app de code eruit haalt. `leesCode` in `regels.ts` haalt de code uit wat er binnenkomt: een los getal van precies acht cijfers als dat erin staat (zo werkt het plakken van de hele zin uit de mail), anders alle cijfers op volgorde, afgekapt op acht (zo vallen spaties en streepjes weg). Plakken vervangt wat er al in het veld stond. De knop "Plak code" leest het klembord met `navigator.clipboard.readText` en staat er alleen als de browser dat kent. Getoetst in `app/src/hulpjes.test.ts` en `tests/web/test_inloggen.py` (`test_de_code_plakken`).
- **Waar de tokens staan (punt C1):** het refresh-token in `localStorage` onder de sleutel `wijnclub-sessie`, het access- en id-token alleen in het geheugen. Daar hoort de strenge Content-Security-Policy bij (punt B6). Verder staat alleen `wijnclub-achttien` in `localStorage`: dat het profiel de stap 18 of ouder bevestigd had, zodat de app bij het openen met een refresh-token meteen naar binnen gaat. Het profiel beslist; uitloggen wist de sleutel.
- **Verversen:** bij het openen van de app, als het access-token binnen 5 minuten verloopt, en na een `401` van de API. De client heeft rotatie van het refresh-token aan, met 30 seconden speling: elke verversing via `GetTokensFromRefreshToken` geeft een nieuw refresh-token en maakt het oude ongeldig. Met rotatie bestaat `REFRESH_TOKEN_AUTH` niet meer op de client. De app ververst één keer tegelijk. Wijst Cognito het refresh-token af, dan is het lid uitgelogd. Zonder netwerk is het lid nu niet binnen, maar blijft het refresh-token staan voor de volgende keer.
- **Uitloggen:** `RevokeToken` en de sleutels uit `localStorage`. Lukt het intrekken niet, bijvoorbeeld zonder netwerk, dan toch lokaal uitgelogd. Uitloggen staat in de voorbeeldbalk, waar het prototype het al nabootste.
- **Beheer:** de app toont het beheer alleen als `cognito:groups` in het id-token `beheer` bevat. Anders toont hij het aanbod. De API controleert de groep zelf.
- **Fouten:** een verkeerde of verlopen code geeft "Deze code klopt niet of is verlopen. Vraag een nieuwe aan.", te veel pogingen "Even wachten, probeer het over een paar minuten opnieuw.", al het andere een algemene fout. Nooit de foutcode van Cognito op het scherm, en nooit een token of e-mailadres in de console.
- **Bij het openen** met een refresh-token ververst de app en gaat ze meteen naar binnen; anders opent het inloggen. Een diepe link, zoals `#/wijn/…` uit een melding, opent na het inloggen alsnog.
- **iPhone op het beginscherm:** een app op het beginscherm heeft een eigen opslag, los van Safari. Een lid logt daar dus één keer opnieuw in.
- **Met de vlag uit** blijft het inloggen nagebootst zoals in het prototype: elke code van acht cijfers werkt en er gaat niets naar Cognito.

**Vooraf regelen:** een geverifieerd domein of adres in Amazon SES, en toegang buiten de proefomgeving van SES. In de proefomgeving kan SES alleen mailen naar adressen die je zelf hebt geverifieerd. Voorlopig is de afzender één los geverifieerd adres en draait de app op het adres van CloudFront. In `test` is dat een gmail-adres: SES verstuurt de code en Gmail neemt hem aan, maar zet hem buiten de inbox, omdat een mail van een `@gmail.com`-afzender niet via Amazon hoort te komen (gezien op 7 december 2026). Leden zouden de code dan niet vinden; het eigen domein is onderwerp 13 op de [roadmap](roadmap.md) en moet af vóór de eerste uitnodiging (week 8 in het plan).

## 7. Projectindeling

```text
wine/
├── README.md
├── pilotplan-marcs-wijnclub.md      het plan
├── docs/
│   ├── bouwspecificatie.md          dit document
│   ├── roadmap.md                   na de pilot
│   ├── beveiliging.md               verbeterpunten uit de beveiligingsscan
│   └── marktonderzoek.md            wie hetzelfde doet
├── design-v4/                       het ontwerp: DESIGN.md en de schermen, de specificatie van de schermen
├── design-v2/, design-v3/           eerdere ontwerpen; wat V4 niet tekent, komt uit design-v3
├── wijnclub-prototype.html          het eerste klikbare prototype, achterhaald
├── contract/                        de vorm van elke aanvraag en elk antwoord, als JSON Schema
├── app/                             de web-app: React met Vite, gebouwd naar app/dist. Nu een klikbaar prototype
│   └── src/
│       ├── bron.ts                  de gegevensbron: de voorbeeldbron en de API-bron
│       ├── api.ts                   vraag(): een aanroep naar de API met het token, verversen bij een 401
│       ├── foto.ts                  een foto verkleinen tot een JPEG van hoogstens 1600 px
│       ├── inloggen.ts              inloggen via Cognito: code vragen en bevestigen, tokens, verversen, uitloggen
│       ├── leden.ts                 stap 3 na het profiel, en het formulier van uitnodigen
│       ├── voorbeeldserver.ts       wat de server doet, nagespeeld in de browser
│       └── staat.tsx                wat het scherm onthoudt, en de proefacties van de voorbeeldbalk
├── functions/wijnclub/
│   ├── domein/                      regels zonder AWS: geld, bestelling en levering, bieding, avond (levensloop, feed,
│   │                                op tafel, aanbod), wijnen (klaarzetten), herkennen, etiket, tekst, uploads, leden en
│   │                                profiel, en modelantwoord.py voor wat herkennen, etiket en tekst delen
│   ├── handlers/                    één bestand per Lambda-functie
│   ├── model.py                     de route naar het taalmodel: Claude via Bedrock, met of zonder foto
│   ├── modelaanroep.py              beheer, grens per dag en fouten voor de aanroepen naar het model
│   ├── uploadopslag.py              de bucket voor uploads: de ondertekende link, grootte en lezen
│   ├── gebruikers.py                Cognito (aanmaken, verwijderen, groep beheer) en de mail via SES
│   ├── opslag.py                    lezen en schrijven in DynamoDB
│   ├── taken.py                     de taken van een avond zetten in EventBridge Scheduler
│   ├── beheer.py                    wat de functies onder /api/beheer delen: de controle, de route, de fouten
│   ├── mollie.py                    de API van Mollie via urllib: een betaling aanmaken en ophalen
│   ├── betaling.py                  een betaling starten en de status verwerken, met de tijdlijn
│   ├── lidaanroep.py                wat de functies voor leden delen: de route, de fouten en hun status
│   └── antwoord.py                  antwoorden en gegevens uit het token
├── promo/                           filmpjes voor de groep, met de bron in promo/bron/; geen deel van de app
├── infra/
│   ├── app.py                       de CDK-app
│   ├── cdk.json
│   └── wijnclub_infra/              vier stacks per omgeving (data, inloggen, api, web) en Wijnclub-GitHub
└── tests/
    ├── functions/                   tests voor de regels en de functies
    ├── integratie/                  de transacties uitgevoerd tegen DynamoDB in het geheugen (moto)
    ├── gedeeld/                     regels.json: gevallen die domein/ en app/src/regels.ts allebei moeten halen
    ├── contract/                    de handlers en domein/bieding.py openbaar() tegen de schema's in contract/
    ├── infra/                       tests voor de stacks
    ├── web/                         browsertests op telefoonformaat, tegen app/dist
    └── smoke/                       rooktest na een uitrol
```

De unit-tests van de web-app staan naast de code in `app/src/*.test.ts` en draaien met vitest.

De regels in `domein/` gebruiken geen AWS en zijn daardoor los te testen. De functies daar bouwen de transacties op; de handlers voeren ze uit.

Het prototype speelt de server na en heeft daarom een paar regels ook: euro-invoer, het totaal, de houdtijd en betaaltermijn, de bovengrens en de verlenging van een bod. Die staan in de app alleen in `app/src/regels.ts`, en `tests/gedeeld/regels.json` bevat de gevallen die beide kanten moeten halen. Verandert zo'n regel, dan komt er eerst een geval bij in dat bestand.

| Stack | Bevat |
| --- | --- |
| `Wijnclub-<omgeving>-Data` | De tabellen uit hoofdstuk 2 |
| `Wijnclub-<omgeving>-Inloggen` | Gebruikerspool, groep `beheer`, client voor de web-app |
| `Wijnclub-<omgeving>-Api` | HTTP API en de Lambda-functies. De functies draaien op `arm64`, het logboek blijft 30 dagen, en de API begrenst op 50 aanroepen per seconde met een piek van 100, voor iedereen samen (zie Pollen in hoofdstuk 3). Ook de schemagroep `wijnclub-<omgeving>` van EventBridge Scheduler, met een eigen rol die alleen de functie Taak mag aanroepen; de functie voor de avonden mag daarin alleen taken `l-*` maken en bijwerken. Daarin ook de vaste taak `verlopen`, elke minuut, met een eigen rol die alleen de functie Verlopen mag aanroepen |
| `Wijnclub-<omgeving>-Web` | Bucket, CloudFront, uitrol van de web-app, en de bucket voor uploads |
| `Wijnclub-GitHub` | Eén keer per account, niet per omgeving: de OIDC-koppeling en de rollen voor GitHub Actions (`github_stack.py`). Aidan rolt hem zelf uit; zie de README |

In `test` worden tabellen en bucket weggegooid als je de stack verwijdert. In `prod` blijven ze staan.

### Instellingen per stack

Vastgelegd uit `infra/wijnclub_infra/` op 30 november 2026. Wat hier niet staat, is de standaard van CDK.

```mermaid
flowchart LR
    data["Data: tabellen"] --> api["Api: HTTP API en functies"]
    inloggen["Inloggen: gebruikerspool"] --> api
    inloggen --> web["Web: bucket en CloudFront"]
    api --> web
    github["Wijnclub-GitHub: OIDC en drie rollen"] -. rolt uit .-> web
```

Een pijl betekent: de rechter stack gebruikt iets van de linker. Uitrollen gaat dus in de volgorde Data en Inloggen, Api, Web. De vier stacks van een omgeving krijgen de labels `project=wijnclub` en `omgeving=<omgeving>`; `Wijnclub-GitHub` krijgt geen label.

- **Data.** De index-projectie is `ALL`. De tabelnamen maakt CloudFormation; de namen in hoofdstuk 2 zijn de namen in de code. Versleuteling is de standaard van AWS.
- **Inloggen.**
  - Inloggen is niet hoofdlettergevoelig, e-mail is verplicht en wordt vanzelf geverifieerd, MFA staat uit, herstel gaat alleen per e-mail.
  - De mail komt via SES van `afzender_email`, met de naam "Wijnclub".
  - Naast `EMAIL_OTP` staat ook een wachtwoord als eerste factor toe; dat is punt B1 in [beveiliging.md](beveiliging.md).
  - De client heeft geen geheim, meldt niet of een adres bestaat (`prevent_user_existence_errors`) en kan tokens intrekken. Het toegangstoken en het id-token zijn 1 uur geldig, het refresh-token 365 dagen.
  - **In `prod` blijft de gebruikerspool staan en is hij beschermd tegen verwijderen.** Een wijziging die CloudFormation dwingt de pool te vervangen, maakt een nieuwe, lege pool: alle leden zijn dan hun login kwijt. Lees bij elke wijziging aan `auth_stack.py` eerst `cdk diff` op het woord "replacement".
- **Api.**
  - Geen standaardstage; één stage `$default` die vanzelf uitrolt. Elke route vraagt een token, behalve `POST /api/webhooks/mollie` (punt C2). Die route heeft een eigen grens van 5 per seconde met een piek van 10, via `RouteSettings` op de stage; `tests/infra/test_stacks.py` legt vast dat het de enige route zonder token is.
  - Alleen de vier functies die Mollie aanroepen (`Bestellen`, `Betalen`, `MollieMelding`, `Verlopen`) mogen het geheim van Mollie lezen, op naam, en krijgen `MOLLIE_GEHEIM` en `OMGEVING`. Alleen `Bestellen` en `Betalen`, die een betaling starten, mogen daarnaast de SSM-parameter met het adres van de site lezen (zoals `Leden`) en krijgen `SITE_ADRES_PARAMETER` en `API_DOMEIN`. `Verlopen` heeft 60 seconden.
  - Elke functie: Python 3.15, `arm64`, 256 MB, 10 seconden. De functies voor het taalmodel 30 seconden, zonder laag: ze gebruiken `boto3` uit de runtime. `Etiket` heeft 512 MB, voor de foto in het geheugen.
  - `Leden` mag in Cognito alleen `AdminCreateUser`, `AdminDeleteUser`, `AdminUserGlobalSignOut` en `AdminListGroupsForUser`, op de eigen gebruikerspool; in `leden` lezen, schrijven en verwijderen, en verwijderen in `weergaven` en `tikken` als die er zijn; en `ses:SendEmail` op `identity/*` met de voorwaarde `ses:FromAddress` gelijk aan `afzender_email`. Op `identity/*` en niet op de afzender alleen, omdat SES in de proefomgeving ook de ontvanger als identiteit controleert; cdk-nag AwsSolutions-IAM5 staat daarvoor met de reden in `nag.py`. Verder `ssm:GetParameter` op alleen de parameter met het adres van de site. Omgevingsvariabelen: `TABEL_LEDEN`, `USER_POOL_ID`, `AFZENDER_EMAIL` en `SITE_ADRES_PARAMETER`.
  - `Profiel` mag alleen `GetItem` en `UpdateItem` op `leden`; geen Cognito en geen SES.
  - Het adres van de site staat in de SSM-parameter `/wijnclub/<omgeving>/site-adres` (`Omgeving.site_adres_parameter`). De webstack schrijft hem met het adres van CloudFront; een functie leest hem één keer per opstart (`gebruikers.site_adres()`). Een omgevingsvariabele kan niet: AWS kiest het adres van CloudFront, en de API-stack komt vóór de webstack. Zolang de parameter er niet is, gaat er geen uitnodiging weg (`uitnodigingVerstuurd: false`). Betalen gebruikt dezelfde parameter voor de `redirectUrl` van Mollie (Zo staan bestellen en betalen in de code, hoofdstuk 3).
  - `Uploads` en `Etiket` krijgen de naam van de bucket voor uploads als `BUCKET_UPLOADS`, opgebouwd met `config.uploads_bucket`; zie "Uploads zijn een risico" in hoofdstuk 5.
  - Het logboek blijft 30 dagen en verdwijnt met de stack, ook in `prod`.
  - De API is ook rechtstreeks bereikbaar op zijn eigen adres, buiten CloudFront om (punt B5).
- **Web.**
  - De bucket is niet publiek, versleuteld door S3 en alleen via TLS te lezen; alleen CloudFront mag erbij, via origin access control.
  - CloudFront: `index.html` als beginpagina, HTTP naar HTTPS, de beheerde koppen `SECURITY_HEADERS`, minimaal `TLS_V1_2_2021`, HTTP/2 en HTTP/3, prijsklasse 100. Er zijn geen eigen foutpagina's, want die zouden ook de fouten van de API vervangen.
  - `/api/*` gaat naar de API: alle methoden, niets in de cache, alle koppen van de bezoeker behalve `Host`, alleen HTTPS.
  - De bucket voor uploads (`Uploads`) heeft een vaste naam, blokkeert publieke toegang, eist TLS, is versleuteld door S3, ruimt `uploads/` na 7 dagen op en staat CORS alleen toe voor `POST` vanaf het adres van de distributie. In `test` verdwijnt hij met zijn bestanden, in `prod` blijft hij staan.
  - Bij elke uitrol gaat `app/dist` naar de bucket en wordt `/*` in CloudFront ongeldig gemaakt.
  - De uitrol schrijft `config.json` naast de web-app: `{"regio", "userPoolId", "clientId", "api": "/api"}`. Dat zijn geen geheimen. Het prototype leest het bestand nog niet.
  - De stack geeft `Adres` terug, het adres van CloudFront. De workflows lezen dat uit `--outputs-file` voor de rooktest.
  - `app/dist/index.html` moet bestaan vóór `cdk synth`, `cdk diff`, `cdk bootstrap` en `cdk deploy`; anders stopt de stack met een melding. Bouw dus eerst de web-app.
- **Beëindigingsbeveiliging** staat aan voor de vier stacks van `prod` en voor `Wijnclub-GitHub`, niet voor `test` (punt A7).
- **cdk-nag.** `cdk synth` past de regels van `AwsSolutionsChecks` toe en faalt op een fout. Elke uitzondering staat met de reden in `wijnclub_infra/nag.py` (punt D3).
- **Wijnclub-GitHub.** Een sessie duurt hoogstens 1 uur. De rollen mogen de rollen `deploy`, `file-publishing`, `image-publishing` en `lookup` van de CDK-bootstrap aannemen, met de standaardaanduiding `hnb659fds`. Een eigen bootstrap met `--qualifier` werkt pas als die aanduiding ook in `github_stack.py` staat.

### Afhankelijkheden

Alle versies staan vast. De Lambda-functies gebruiken alleen `boto3`, dat in de runtime zit, ook voor het taalmodel via Bedrock. Er is geen Lambda-laag.

| Pakket | Versie | Waarvoor |
| --- | --- | --- |
| `aws-cdk-lib` | 2.255.0 | Omgeving als code |
| `constructs` | 10.6.0 | Hoort bij CDK |
| `cdk-nag` | 2.38.2 | De regels van AwsSolutions bij `cdk synth` (punt D3 in [beveiliging.md](beveiliging.md)). Uitgebracht op 27 april 2026; PyPI meldde op 16 december 2026 geen bekende kwetsbaarheden en het pakket is niet verouderd verklaard. Versie 3 vraagt `aws-cdk-lib` 2.257.0 of hoger en Python 3.10; die komt mee met de volgende stap van CDK |
| `aws-cdk` (npm, via `npx`) | 2.1149.0 | Het programma `cdk` |
| `react`, `react-dom` | 19.3.1 | Web-app |
| `vite` | 8.3.8 | Bouwen van de web-app. Sinds 16 december 2026: 8.3.0 tot en met 8.3.6 hebben een kritieke kwetsbaarheid in de ontwikkelserver (GHSA-p4f5-76q4-ffq7); 8.3.8 is uitgebracht op 11 november 2026 en heeft de fix |
| `@vitejs/plugin-react` | 6.2.1 | Bouwen van de web-app |
| `typescript` | 7.0.2 | Typecontrole van de web-app |
| `@types/react`, `@types/react-dom` | 19.3.0 | Typecontrole van de web-app |
| `lucide-react` | 1.68.0 | Iconen, dezelfde als in het ontwerp |
| `@fontsource/barlow-condensed` | 5.3.0 | Lettertype, vanaf het eigen domein in plaats van Google Fonts |
| `@aws-sdk/client-cognito-identity-provider` | 3.1169.0 | Inloggen via Cognito in de web-app. Uitgebracht op 13 november 2026; `npm audit` meldde op 30 november 2026 geen kwetsbaarheden. Laadt alleen met de vlag `apiAan`, als eigen stuk van 168 kB (53 kB met gzip); het hoofdstuk van de bundel groeide 5 kB |
| `vitest` | 5.1.0 | Unit-tests van de web-app |
| `oxlint` | 1.96.0 | Stijl en fouten in de web-app, in de pipeline (`app/.oxlintrc.json`). Gekozen boven ESLint met typescript-eslint, dat TypeScript 7 nog niet ondersteunt. `npm audit` meldde bij het toevoegen geen kwetsbaarheden |
| `ajv` | 8.20.0 | Alleen voor ontwikkeling: de voorbeeldbron toetsen aan `contract/`. Uitgebracht op 24 april 2026; de bekende kwetsbaarheid zit alleen in 6.x van vóór 6.12.3 |
| `jsonschema` | 4.26.0 (niet op Python 3.9) | Alleen voor ontwikkeling: de handlers toetsen aan `contract/`. Op Python 3.9 slaat pytest de contracttests over, behalve met `WIJNCLUB_INTEGRATIE=verplicht` |
| `moto` | 5.2.5 (niet op Python 3.9) | DynamoDB in het geheugen voor de integratietests |
| `mypy` | 2.4.1 (niet op Python 3.9) | Typecontrole van de functies in de pipeline |
| `pytest` | 9.2.0 (8.4.2 op Python 3.9) | Tests |
| `pytest-cov` | 7.1.0 | Dekking van de functies, ondergrens 95% |
| `playwright` (Python) | 1.64.1 (1.60.0 op Python 3.9) | Browsertests op telefoonformaat, in Chromium en WebKit |
| `ruff` | 0.17.6 | Stijl en fouten in de pipeline |
| `pip-audit` | 2.10.1 (2.9.0 op Python 3.9) | Bekende kwetsbaarheden in de pipeline |
| Node | 24 | Bouwen van de web-app en het programma `cdk`, vastgezet in de workflows |
| `boto3` | 1.44.6 (1.42.97 op Python 3.9) | Alleen lokaal, voor tests |

Van de web-app is steeds de nieuwste versie gekozen die minstens twee weken oud was. `npm audit` meldde bij het vastleggen geen kwetsbaarheden.

Dependabot (`.github/dependabot.yml`) stelt wekelijks nieuwe versies voor van de pakketten van pip, npm en de Actions, met een `cooldown` van 14 dagen: dezelfde regel van twee weken. Updates voor een bekende kwetsbaarheid komen meteen.

Komt er later een pakket bij dat niet in de runtime zit, zoals Powertools, dan gaat dat als Lambda-laag mee, vast met hashes en gecontroleerd met `pip-audit` in de pipeline.

## 8. Wat de opzet bevat

| Onderdeel | Staat | Hoort bij |
| --- | --- | --- |
| Negen tabellen met indexen, met `tellers` voor de grens op het taalmodel, `feed` voor de avond en `tijdlijn` voor een bestelling | Gebouwd | Week 3 tot en met 5 |
| Gebruikerspool met code per e-mail | Gebouwd | Week 3 |
| HTTP API met `GET /api/aanbod` in de vorm uit hoofdstuk 5 (sinds 17 december 2026): `avond`, `wijnen`, `veiling` en `feed`, met `?sinds=` voor alleen de nieuwe rijen in de feed. Welke avond het lid ziet, staat bij De avond van nu in hoofdstuk 3. `herinnerMij` is altijd `false` en `biedlog` leeg tot de veiling en de meldingen er zijn | Gebouwd | Week 3 en 4 |
| Configuratie van de web-app (`config.json`): regio, gebruikerspool, client en het adres van de API. Marcs WhatsApp-nummer en de instellingen Rust en Wie bood staan er nog niet in | Deels | Week 3 en 7 |
| Bucket, CloudFront, uitrol van `app/dist` | Gebouwd | Week 3 |
| Regels voor geld, bestelling en bieding, met tests | Gebouwd | Week 5 en 6 |
| Regels voor betalen bij het bestellen en levering (V4), met tests in `domein/bestelling.py`: 15 minuten houdtijd voor een bestelling van de lijst en 48 uur namens een lid of na een bieding, één betaling per bestelling, bijbestellen als nieuwe bestelling, verlopen met de voorraad terug, brengen of halen controleren tegen wat de lijst aanbiedt en of het lid een adres heeft, de levering van een lijst controleren, en levering kiezen na een gewonnen bieding. `GET /api/aanbod` geeft de levering van de lijst mee. Deze regels vervangen die voor afhaalpunten en één betaling per lid per lijst | Gebouwd | Week 5 |
| Regels na de review van 19 november: dubbele betaling herkennen, alle betalingen meewegen op de termijn, een herhaalde bestelpoging herkennen, een botsing in de tijd onderscheiden van uitverkocht, bovengrens op een bod, niet jezelf overbieden, bieding sluiten en bestelling schrijven in één transactie. Met tests; de handlers die ze uitvoeren zijn er nog niet | Gebouwd | Week 5 en 6 |
| Regels voor het herkennen van een bericht (`domein/herkennen.py`): vraag aan het model en controle van het antwoord, met tests op een nagebootst model. De test met twintig echte berichten is er nog niet | Gebouwd | Week 4 |
| Regels voor tekstvoorstellen (`domein/tekst.py`): de instructie met Marcs stijl, de vraag aan het model en de controle van het antwoord, met tests op een nagebootst model | Gebouwd | Week 4 |
| De route naar het taalmodel (variant A van onderwerp 1, sinds 30 november 2026): `model.py` op Bedrock met het vaste JSON-schema en het EU-profiel uit `TAALMODEL`, `POST /api/beheer/herken` en `POST /api/beheer/teksten`, de grens van 100 per dag in `tellers`, `bedrock:InvokeModel` per functie op alleen zijn eigen EU-profiel en het model erachter (Haiku voor herkennen, Sonnet voor teksten), schrijfrecht op alleen `tellers`, geen geheim en geen laag. Met tests op de `Stubber` van botocore en stacktests op het recht. De test met het echte model (`tests/model/`, tien sets steekwoorden op drie EU-profielen) is op 30 november 2026 gedraaid; zie De route naar het model in hoofdstuk 5. Het formulier voor de modellen van Anthropic in Bedrock is ingevuld. Nieuwe fles roept `herken` aan via de API-bron, achter de vlag `apiAan`; `teksten` sinds 20 december 2026 ook, zie de volgende regel | Gebouwd | Week 4 |
| Tekstvoorstellen in de web-app (20 december 2026): `overTekst` in `domein/tekst.py` en de handler, de schema's `teksten-aanvraag` en `teksten` in `contract/`, `stelTekstenVoor` in de voorbeeldbron en de API-bron, en het blok Laat een tekst voorstellen op het nakijkscherm van een nieuwe fles (achter `VITE_TEKSTVOORSTELLEN`, standaard uit). Met domeintests, contracttests aan beide kanten en een browsertest. Nog open: `tekstBron` bij het bewaren, de proef met het echte model en `overTekst`, en het ontwerp | Gebouwd, staat uit | Week 4 |
| Kenmerken per wijn, stap A van roadmap onderwerp 16 (`domein/kenmerken.py`): de vraag aan het model, de controle van het antwoord, aanvullen wat het etiket niet gaf, controleren bij het bewaren en `kenmerkenBron`, met tests op een nagebootst model. `GET /api/aanbod` geeft `kleur`, `land` en `volheid` mee. In het prototype: Kleur, Land en Licht tot vol op het nakijkscherm van een nieuwe fles, en de regel "ROOD · ITALIË · VOL" bij de wijn. Licht tot vol staat achter de schakelaar `VITE_KENMERKEN`, standaard uit. De aanroep van het model komt met het etiket in week 4 | Gebouwd, staat uit | Week 4 |
| Een etiket lezen, van camera tot velden: `domein/etiket.py` en `domein/uploads.py` met tests op een nagebootst model, de gedeelde module `domein/modelantwoord.py`, `POST /api/beheer/uploads` en `POST /api/beheer/etiket` met hun schema's in `contract/`, de foto als blok `image` in `model.py`, de bucket voor uploads in de webstack met CORS en CSP, het verkleinen in `app/src/foto.ts`, `leesEtiket` in de voorbeeldbron en de API-bron, en Nieuwe fles die de bron gebruikt. Browsertest in `tests/web/test_etiket_scherm.py` | Gebouwd op 8 december 2026, niet uitgerold | Week 4 |
| Over deze wijn, stap B van roadmap onderwerp 26 (17 december 2026): `domein/over.py` (zoekvragen, de zoekresultaten, de vraag aan het model, de controle van het antwoord en van `over` bij het bewaren), `zoeken.py` (de Web Search API van Bedrock AgentCore), `POST /api/beheer/over` met zijn schema's in `contract/`, het veld `over` op een wijn in `POST` en `PUT /api/beheer/wijnen`, `GET /api/aanbod` en beheer, de functie Over in de API-stack met alleen `bedrock-agentcore:InvokeWebSearch` op `web-search.v1`, het model van de tekstvoorstellen en de teller. In de web-app: `zoekOver` in de bron, Over deze wijn op het nakijkscherm van een nieuwe fles (achter `VITE_OVER_WIJN`, standaard uit) en het blok met bronnen op de wijnpagina van het lid. Met tests op een nagebootste zoekdienst en een nagebootst model, de gedeelde gevallen voor een bronadres, contracttests, stacktests en een browsertest | Gebouwd, staat uit | Na de pilot |
| Over deze wijn, wat nog open is: de proef met het echte zoeken en het echte model op tien flessen, het gesprek met Marc, `over` bij een veilingfles en op een kaart die al in de voorraad staat | Nog niet | Na de pilot |
| Een etiket lezen, wat nog open is: de test met twintig etiketten in `tests/model/` (Marcs foto's buiten de repository, na een ja van Aidan, minstens 95% van de velden goed), en het veld `tekstBron` bij het bewaren van een wijn | Nog niet | Week 4 |
| Lijst sluiten (deel 1) en de taak die onbetaalde bestellingen laat verlopen, met de voorraad terug en "weer te bestellen" (deel 2, 17 december 2026) | Gebouwd | Week 5 |
| Herinnering na 24 uur bij een bestelling namens een lid of een gewonnen bieding | Nog niet | Week 7 |
| Leden en het profiel (`domein/leden.py`, `handlers/leden.py`, `handlers/profiel.py`, `gebruikers.py`): uitnodigen met een eigen mail via SES, opnieuw uitnodigen, het adres zetten of wissen, verwijderen, `GET` en `PUT /api/mijn/profiel` met de bevestiging van 18 jaar, `mag_bestellen()`. Met schema's in `contract/`, de gedeelde gevallen voor postcode en adres, integratietests, stacktests, het scherm `#/beheer/leden` en stap 3 van het inloggen via het profiel. Nog niet getest tegen de echte pool en SES in `test` | Gebouwd | Week 3 en 8 |
| Brengen en halen per lijst in beheer, afleverlijst, herinnering "nog beschikbaar", het scherm waarin een lid zelf zijn adres invult | Nog niet | Week 4 en 7 |
| De avond zonder veiling (deel 1 van de avond, 17 december 2026): plannen, aankondigen, eerder beginnen, wijnen klaarzetten en op tafel, berichten in de feed, sluiten door Marc of door de taak. `domein/avond.py`, `domein/wijnen.py`, `handlers/beheer_lijsten.py`, `handlers/beheer_wijnen.py` en `handlers/taak.py`, met hun schema's in `contract/`. Zie Zo staat de avond in de code in hoofdstuk 3. Het beheer in de web-app gebruikt ze sinds deel 3 | Gebouwd | Week 5 en 6 |
| De voorraad telt mee, stap A van roadmap onderwerp 30, deel 1 (20 december 2026): `flessen`, `prijs` en `geteldOp` op een kaart, de regels in `domein/voorraad.py` en `app/src/voorraad.ts` met de gedeelde gevallen onder `voorraad` in `tests/gedeeld/regels.json`, het tellen in de voorbeeldserver (klaarzetten, wijzigen, weghalen, een concept weggooien, sluiten en een bon die na het sluiten verloopt), en de schermen: aantal en prijs bij een nieuwe fles, de telling en Tel opnieuw in de voorraad, prijs en aantal van de kaart bij klaarzetten, en Terug in de voorraad na het sluiten. Met domeintests aan beide kanten, tests van de voorbeeldserver en browsertests in `test_plannen.py`. Gebouwd in het prototype, achter de schakelaar `VITE_VOORRAAD_TELT`, standaard uit; in `prod` pas na een ja van Marc. Deel 2 (de velden op `wijnkaarten`, de stap in `klaarzet_stappen`, het terugboeken na het sluiten, `te_weinig_flessen` in het contract en een integratietest) wacht op `wijnkaarten` en `/api/beheer/kaarten` | Gebouwd in het prototype, achter de schakelaar | Na de pilot |
| Het voorstel, stap B van roadmap onderwerp 30, deel 1 (20 december 2026): `domein/voorstel.py` en `app/src/voorstel.ts` met de gedeelde gevallen onder `stelVoor`, `domein/huisregels.py` en `app/src/huisregels.ts` met de gedeelde gevallen onder `controleerHuisregels`, `stelVoor`, `zetHuisregels`, `zetVoorkeur` en het tellen van `gewisseld` in de voorbeeldserver, en de schermen: het blok Voorstel van de app op Plannen met de redenen in de stap Wijnen en de tekst bij een tekort, het scherm Huisregels en het vinkje Deze wil ik erop. Van deel 2 alleen `domein/aankondiging.py`, met tests op een nagebootst model. Met domeintests aan beide kanten, tests van de voorbeeldserver en de browsertest `test_voorstel.py`. Gebouwd in het prototype, achter de schakelaar `VITE_VOORSTEL` (met `VITE_VOORRAAD_TELT`), standaard uit; in `prod` pas na een ja van Marc. Deel 2 (de tabel `instellingen`, `GET` en `PUT /api/beheer/huisregels`, `POST /api/beheer/voorstel`, de geplande taak, de aanroep van de aankondiging en de schema's in `contract/`) wacht op concepten op de server en op de meldingen van week 7 | Gebouwd in het prototype, achter de schakelaar | Na de pilot |
| De avond, wat nog open is: de veiling bij een avond met `veilingBegin` en `bieder`, de controle `veiling_loopt` bij eerder sluiten, de kaart (`kaartId`) en de foto bij een wijn. `domein/bestelling.py` controleert de levering na een gewonnen bieding nog niet tegen wat de avond aanbiedt | Nog niet | Week 5 en 6 |
| Overige API-aanroepen | Nog niet | Week 4 tot en met 7 |
| Bestellen en betalen (deel 2 van de avond, 17 december 2026): `POST /api/bestellingen`, `GET /api/bestellingen/{id}`, `POST /api/bestellingen/{id}/terug`, `POST /api/mijn/betalingen`, `GET /api/mijn/bestellingen`, de melding van Mollie en de tellers in `GET /api/beheer/lijsten`. Mollie in testmodus via `mollie.py`; in de tests nagebootst. Zie Zo staan bestellen en betalen in de code in hoofdstuk 3. Nog niet uitgerold en niet geprobeerd op de testbetaalpagina; de web-app gebruikt ze sinds deel 3 | Gebouwd | Week 5 |
| Taken in EventBridge Scheduler voor het openen en sluiten van de avond: de schemagroep, de rol en de functie Taak (`taken.py`, `handlers/taak.py`) | Gebouwd | Week 5 en 6 |
| De vaste taak in EventBridge Scheduler voor het verlopen, elke minuut | Gebouwd | Week 5 |
| Taken in EventBridge Scheduler voor de veiling | Nog niet | Week 6 |
| Meldingen | Nog niet | Week 7 |
| Tellingen voor de roadmap: tabel `weergaven`, veld `verlengd`, `GET /api/beheer/tellingen` | Nog niet | Week 6 en 7 |
| Meting per melding: tabellen `berichten` en `tikken`, `POST /api/mijn/tikken`, `POST /api/beheer/berichten` | Nog niet | Week 7 |
| Web-app: klikbaar prototype van de schermen uit `design-v4`, aangevuld uit `design-v3` waar V4 niets tekent. Leden: inloggen in drie stappen, aankondiging, de avond als live feed, wijn, de bon met brengen of halen, betalen via een nagebootste betaalpagina, betaald, niet betaald en vervallen, bijzondere fles, de veiling met biedlog, biedpaneel, eenmaal andermaal, hamerslag met terugblik, je bestellingen, Marc. Beheer, met een vast menu (De avond, Voorraad, Plannen, Afleveren): de avond, de voorraad als kaartenbak, een avond plannen in vier stappen tot aankondigen, nieuwe fles (camera, nakijken, in de voorraad, daarna op een avond zetten), afleveren, namens een lid. Vanaf 900 px breed heeft het beheer een zijmenu en per scherm een brede indeling, alleen in CSS (M1, tweede deel; gebouwd op 17 december 2026); een foto kan Marc daar ook op een sleepvlak slepen. Verder de toestanden. Met voorbeeldinhoud en proefacties. Alles staat in de browser: de schermstaat in `app/src/staat.tsx`, wat de server doet in `app/src/voorbeeldserver.ts`, en de schermen bestellen en bieden via de voorbeeldbron in `app/src/bron.ts`. Er gaat niets naar de API, en "live", de betaalpagina van Mollie en het lezen van het etiket zijn nagebootst. Een foto wordt wel echt verkleind | Gebouwd | Week 4 |
| Naden voor de koppeling: het contract in `contract/` (JSON Schema per aanvraag en antwoord, met de foutcodes), getoetst in pytest (`tests/contract`: elke foutcode van de handlers, de `401` en `500` van `aanbod`, `openbaar()` tegen de veiling, het aanbod in elke status en de aanroepen van de avond) en in vitest (`app/src/contract.test.ts`: elk antwoord en elke fout van de voorbeeldbron). De voorbeeldserver (`app/src/voorbeeldserver.ts`) los van de schermstaat in `staat.tsx`, met de gevallen uit de oude `staat.test.ts` ongewijzigd in `voorbeeldserver.test.ts`. De gegevensbron `app/src/bron.ts` met de keuze uit `config.json` (`apiAan`, standaard uit). Zie Het contract en De gegevensbron in hoofdstuk 5 | Gebouwd | Vóór week 4 |
| De API-bron in de web-app (`maakApiBron` in `bron.ts`) met `herken`, en Nieuwe fles die het bericht via de bron laat lezen. Met het contract voor `POST /api/beheer/herken` en tests op een nagebootste `fetch`. Werkt pas echt met een token, dus na het inloggen | Gebouwd | Week 4 |
| Web-app: echt inloggen via Cognito met de code per e-mail, achter de vlag `apiAan` (`app/src/inloggen.ts`): code vragen en bevestigen, het refresh-token in `localStorage` met rotatie, verversen, uitloggen met intrekken, beheer alleen voor de groep `beheer`. `vraag()` in `app/src/api.ts` met het token en één keer verversen bij een `401`; de API-bron kent nu ook `aanbod`. De authstack dicht (B1, B2) en een eigen headerbeleid met CSP op CloudFront (B6). Met vitest op een nagebootste client en browsertests met een nagebootste Cognito, met de CSP. In `test` uitgerold met de vlag aan; een gebruiker zonder wachtwoord krijgt daar een code (B1, 7 december 2026). Op 17 december 2026 nagegaan op een telefoon: inloggen met een echte code als lid en als beheer, ingelogd blijven na opnieuw openen, uitloggen, en de rooktest met een token op `GET /api/aanbod` | Gebouwd | Week 4 |
| Web-app aan de API (deel 3 van de avond, 17 december 2026): het aanbod met pollen (`app/src/pollen.ts`), bestellen, naar de betaalpagina van Mollie en terug op de bon, de bon die zijn status volgt, je bestellingen, Marcs knoppen op de avond (aankondigen, beginnen, op tafel, iets zeggen, klaarzetten en wijzigen, sluiten), een tekst voor elke foutcode en het scherm Terug van betalen zonder login. Wat de API geeft, spiegelt `app/src/spiegel.ts` in de staat van de schermen. Getoetst in vitest (`pollen.test.ts`, `spiegel.test.ts`, `contract.test.ts`) en in `tests/web/test_avond_api.py` met een nagebootste API en betaalpagina. Zie De gegevensbron in hoofdstuk 5. Nog niet uitgerold en niet op echte telefoons geprobeerd | Gebouwd | Week 5 |
| Web-app: de veiling aan de API (bieden, brengen of halen na een gewonnen fles), bestellen namens een lid, afleveren en betaallinks, de foto bij een wijn bewaren en tonen (`POST /api/beheer/wijnen` neemt hem over uit `uploads/` en serveert hem via CloudFront met `nosniff`), spraakbericht | Nog niet | Week 4 tot en met 7 |
| Web-app: eisen voor de telefoon uit hoofdstuk 10. Het prototype voldoet aan M1, M2 en M6 en deels aan tien andere; de stand per eis staat in dat hoofdstuk | Deels | Week 4 tot en met 7 |
| Web-app: manifest en een voorlopig icoon voor het beginscherm (`app/public/manifest.webmanifest`, `app/public/iconen/`). Geen service worker | Gebouwd | Week 4 |
| Browsertests op telefoonformaat tegen het prototype: `tests/web`, Playwright in pytest, in Chromium en WebKit, op 375 × 667 en 320 × 568 px; voor het beheer ook op een laptop van 1280 × 720 px, in Chromium, WebKit en Firefox (`test_breed.py`: elk beheerscherm met het zijmenu, het menu met muis en toetsenbord, een nieuwe fles met een gekozen en een gesleept bestand, een gesleept bestand dat geen foto is, afleveren in kolommen, een paneel als venster in het midden, en een ledenscherm dat een kolom blijft), en een eigen stap in de pipeline (`controles.yml`, job `telefoon`). Is `app/dist` ouder dan de broncode, dan falen ze. Ze meten M1, M2, M3, M4 (de bon, de bijzondere fles en het biedpaneel), M5, M6, M9, M10 en M11, controleren de uitkomsten (`test_uitkomsten.py`: het totaal op de bon, de voorraad die daalt en terugkomt, net op, het bod in de stand, de prijs van een gewonnen fles) en lopen de stromen van V4 door: inloggen, bestellen en betalen, niet betaald en vervallen, uitloggen en opnieuw inloggen, en een nieuwe fles klaarzetten. `test_kenmerken_scherm.py` controleert kleur, land en licht tot vol op het nakijkscherm en in het aanbod, bij de stand van de schakelaar in de build (`data-kenmerken` op `.app`) | Gebouwd | Week 4 |
| Unit-tests van de web-app (`app/src/*.test.ts`, vitest): de voorbeeldserver (bestellen alles of niets, voorraad nooit onder nul, betalen, vervallen na 15 minuten, bieden met minimum, bovengrens, verlenging en hamer, elk met de foutcode), de schermstaat en de proefacties, de voorbeeldbron tegen het contract, de adressen, bedragen en tijden, en het lezen van wat Marc intypt | Gebouwd | Week 4 |
| Gedeelde regelgevallen (`tests/gedeeld/regels.json`) voor de regels die in `domein/` en in `app/src/regels.ts` staan, getoetst aan beide kanten. `leesEuro` in de app las `10,-` niet en doet nu hetzelfde als `lees_euro` | Gebouwd | Week 4 |
| Integratietests tegen DynamoDB in het geheugen (`tests/integratie`, moto), met de tabellen uit het sjabloon van de datastack: reserveren, uitverkocht, dezelfde poging twee keer, gesloten lijst, betaald zetten en dezelfde melding twee keer, verlopen, bieden en twee biedingen op dezelfde stand, verlenging, sluiten met de bon van de winnaar, een bod vlak voor de hamer, de avond (aankondigen terwijl er al een open is, dezelfde taak twee keer, op tafel bij een avond die net sloot, het aanbod van aankondiging tot terugblik, met de taken in Scheduler in het geheugen), en de leesquery's in `opslag.py` met paginering. Gelijktijdigheid is nagespeeld als twee keer dezelfde stand lezen; twintig echt gelijktijdige biedingen en Mollie in testmodus volgen tegen de teststack | Gebouwd | Week 5 en 6 |
| Typecontrole van de functies met mypy (`mypy.ini`), in de pipeline | Gebouwd | Week 4 |
| Linting van de web-app met oxlint (`app/.oxlintrc.json`): de regels voor fouten, met de plug-ins voor React, hooks, toegankelijkheid (jsx-a11y) en vitest, in de pipeline. Een bewuste uitzondering staat in de code met de reden erbij | Gebouwd | Week 4 |
| Tijdlijn per bestelling, de stappen van bestellen en betalen (17 december 2026) | Gebouwd | Week 5 |
| De andere stappen van de tijdlijn, de signalen en "Vraagt aandacht" bij afleveren | Nog niet | Week 7 |
| End-to-end-tests tegen de teststack en de handtest op echte telefoons (M14) | Nog niet | Week 4 tot en met 7 |

## 9. Open punten

- **Gebruikers zonder wachtwoord.** De documentatie zegt dat een beheerder gebruikers zonder wachtwoord kan aanmaken. Of zo'n gebruiker direct met een code kan inloggen, zonder tussenstap, is niet letterlijk bevestigd. Test dit als eerste in week 3.
- **Eigen gegevens bij een Mollie-betaling.** Het ontwerp gebruikt de tabel `betalingen` en is niet afhankelijk van het veld `metadata` van Mollie, omdat de werking daarvan niet letterlijk is nagelezen.
- **Dubbele betaling voorkomen.** Opgelost op 17 december 2026: Mollie ondersteunt de kop `Idempotency-Key` (zie Nagezocht in hoofdstuk 1). Elke betaalpoging gebruikt `<bestellingId>#<poging>`, dus een herhaalde aanroep binnen een uur geeft dezelfde betaling; de rij in `betalingen` met `attribute_not_exists` vangt de rest op. Twee pogingen na elkaar blijven twee betalingen; betaalt het lid ze allebei, dan zet de melding `controleNodig` aan.
- **Betalen bij het bestellen.** Besloten op 20 november 2026, met ontwerp V4: het lid betaalt meteen, per bon, en Marc houdt de flessen 15 minuten vast. Dat maakt bestellen een stap langer dan een bericht in WhatsApp. Of leden afhaken bij het betalen, laat de pilot zien: hoeveel bonnen vervallen. Of 15 minuten past bij de tijd die een lid in de app van zijn bank nodig heeft, is een schatting; test het in week 5 op echte telefoons.
- **Bovengrens op een bod.** Een bod mag hoogstens drie keer het minimum zijn. De factor drie is een keuze van de bouwer na de review, geen wens van Marc. Hij staat in `domein/bieding.py` en in de app alleen in `app/src/regels.ts` (`HOOGSTE_FACTOR`). Vraag Marc of dit past bij hoe er nu geboden wordt.
- **Jezelf overbieden.** De hoogste bieder kan niet opnieuw bieden tot hij overboden is. Komt er later een maximaal bod waarbij de app namens het lid meebiedt (onderwerp 6 op de [roadmap](roadmap.md)), dan moet deze regel opnieuw bekeken worden.
- **Een bestelling annuleren.** Een bestelling wordt nooit gewijzigd. Vergist een lid zich op de bon, dan betaalt het niet en vervalt de bon na 15 minuten. Een betaalde bestelling kan alleen Marc terugdraaien, met een terugbetaling in Mollie; de voorraad komt dan niet vanzelf terug. Een bestelling namens een lid houdt de voorraad 48 uur vast, en ook Marc kan dat nu niet eerder vrijgeven. Vraag Marc of hij in beheer een open bestelling wil kunnen annuleren, met de voorraad terug. Dat is dan een nieuwe status `geannuleerd` en een aanroep onder `/api/beheer`.
- **Wie niet betaalt.** Een bon van de lijst vervalt na 15 minuten en de flessen zijn meteen weer te bestellen; Marc krijgt geen bericht. Een bestelling namens een lid en een gewonnen fles vervallen na 48 uur, met bericht aan Marc. Of Marc dat wil, of liever zelf beslist per lid, moet hij aangeven. Sinds 21 november 2026 krijgt hij als voorlopige bouwkeuze wel een signaal als een bon van de lijst vervalt na een betaalpoging; zie Tijdlijn en signalen in hoofdstuk 3.
- **Volgen en ingrijpen.** "Vraagt aandacht" en het paneel met de tijdlijn zijn niet getekend in design-v4; Aidan levert een tekening. Of een `bestellingId` in het logboek mag staan, is open: het is via de tabel te herleiden tot een lid. Tot dat beslist is, noemt het logboek bij een signaal voor Aidan alleen de soort en het tijdstip, en zoekt Aidan de bestelling op via `GET /api/beheer/signalen`. Uitzondering sinds 17 december 2026, zoals het bouwplan voor de avond koos: de regel `signaal=controle-nodig` noemt het `bestellingId`, omdat er nog geen `GET /api/beheer/signalen` is. Valt het besluit anders uit, dan gaat het nummer eruit.
- **Meldingen op de iPhone.** Werken alleen als de app op het beginscherm staat. De precieze eisen moeten in week 7 nagezocht worden.
- **Route naar het model.** Gesloten op 30 november 2026: Claude via Bedrock met het EU-profiel, variant A van onderwerp 1 op de [roadmap](roadmap.md); gebouwd, zie De route naar het model in hoofdstuk 5. Het model draait in regio's in de EU, kan een foto lezen en moet goed Nederlands schrijven. De test met tien sets steekwoorden is gedraaid: de voorstellen gaan naar Claude Sonnet 5.5, herkennen blijft op Claude Haiku 5.5 (zie hoofdstuk 5). Het etiket blijft op Haiku tot de test met twintig etiketten. Wat Aidan zelf nog doet, vóór productie: de prijzen van het EU-profiel; en de jurist laten bevestigen dat invoer en uitvoer van Bedrock niet naar Anthropic gaan en niet voor training worden gebruikt. Wijst AWS de toegang af, dan kiest Aidan opnieuw; Amazon Nova is dan de kandidaat.
- **Stijl van de tekstvoorstellen.** Aangeleverd op 21 november 2026 en beschreven in `domein/tekst.py`, met zeven echte omschrijvingen van Marc als voorbeeld (21 november 2026). Aidan levert er meer aan: er zijn al meer omschrijvingen van Marc uit de WhatsApp-groep beschikbaar, maar die staan nog niet in de repository. Marc moet elke extra tekst eerst als openbaar voorbeeld goedkeuren, en de uitlezing van de groep is nog niet compleet. Of de voorbeelden genoeg zijn, moet de test met tien sets steekwoorden laten zien. Let daarbij op dat het model geen aroma's of gerechten uit de voorbeelden overneemt.
- **Nieuwe woorden markeren.** Of het markeren van woorden die niet van Marc komen in het Nederlands goed genoeg werkt, bijvoorbeeld bij "fris" en "frisse", moet de test met tien sets steekwoorden uitwijzen. Werkt het niet, vergelijk dan op de stam van een woord.
- **Tekstvoorstellen in het ontwerp.** Design-v4 tekent nog niet waar Marc steekwoorden geeft en uit drie voorstellen kiest. Het hoort bij scherm 16, nakijken. Sinds 20 december 2026 heeft de web-app een voorlopige indeling, achter een schakelaar; zie Een tekst voorstellen in hoofdstuk 5. Aidan levert het ontwerp.
- **Rijen automatisch verwijderen.** `weergaven` en `tikken` gaan ervan uit dat DynamoDB een rij verwijdert op het tijdstip in `vervaltOp`. Dat is uit het hoofd opgeschreven en niet nagelezen. Zoek bij het bouwen in week 6 op hoe het werkt en hoe snel na het tijdstip de rij echt weg is.
- **Grondslag voor de tellingen.** Of het vastleggen van welk lid welke bieding opende of op welke melding tikte onder het gerechtvaardigd belang van Marc valt, of toestemming vraagt, hoort bij de juridische check.
- **Web-app.** Gekozen: React met Vite. De schermen staan in `design-v4/DESIGN.md` en `design-v4/schermen/`; het bestand in pen.dev is alleen de bron van die beelden. Het volgende ontwerp, V5, wordt beschreven in [pencilontwerp-v5.md](pencilontwerp-v5.md); tot het er is, blijft V4 de specificatie. Het prototype laat het gedrag zien; bij een verschil winnen het plan en dit document.
- **Waar het prototype afwijkt van design-v4.** Op 20 november 2026 koos Aidan om V4 te volgen, ook waar het van het plan afweek; het plan en dit document zijn daarop aangepast. Wat nu nog afwijkt, staat in `design-v4/DESIGN.md` onder "Hoe het prototype afwijkt van de schermen": de min- en plusknop naast de flessen (zie de flessenrij hieronder), verzonnen leden en adressen in plaats van de namen in de schermen, Marcs woorden als voorbeeld gemarkeerd, een nagebootste camera en herkenning, en een menu bovenaan de beheerschermen (De avond, Voorraad, Plannen, Afleveren), omdat V4 daar geen weg tekent; vanaf 900 px breed is dat een zijmenu, met een brede indeling die V4 niet tekent.
- **Nog niet getekend in design-v4.** Je bestellingen, de pagina van Marc met voorwaarden en privacy, het adres invullen of wijzigen, brengen voor een lid zonder adres, betaling mislukt en een vervallen bon (het prototype gebruikt de stijl van scherm 10), AFGELOPEN. voor wie de veiling niet won, brengen of halen kiezen na een gewonnen fles, nee bij 18 jaar of ouder, een bestelling namens een lid in de stijl van V4, de voorraad, en een avond plannen met de momenten van brengen en halen. Het prototype heeft voor deze schermen een eigen invulling; Aidan levert de ontwerpen.
- **Mijn flessen en bewaren zijn uit de pilot.** Besloten op 19 november 2026: de pilot gaat alleen over verkopen en bieden. Scherm 12 uit `design-v3` (mijn flessen: tellers, in bewaring, eerder gekocht met een oordeel) en de keuze BEWAAR op scherm 11 zijn niet meer gebouwd. In het prototype staat daarvoor in de plaats het scherm Je bestellingen (`#/mijn-bestelling`): wat je besteld of gewonnen hebt en de status. Je komt er via de terugblik na de avond; er is geen tabbalk meer. Het oude adres `#/flessen` opent Je bestellingen. De eigen collectie is onderwerp 14 op de [roadmap](roadmap.md), bewaren onderwerp 9.
- **Kleur, land en korte naam van een wijn.** Voorlopige bouwkeuze van 21 november 2026: `kleur`, `land`, `korteNaam` en `partij` staan in `wijnen` (hoofdstuk 2) en in `GET /api/aanbod`. Het etiket en het model stellen kleur en land voor, Marc kijkt ze na op scherm 16 en vult de korte naam in; `partij` zet de app als de wijn op tafel komt. Kleur en land staan sinds 21 november 2026 op het nakijkscherm van het prototype en gaan mee in `GET /api/aanbod`; `korteNaam` en `partij` nog niet. Onderwerp 16 op de [roadmap](roadmap.md) (Mijn smaak) voegt één kenmerk toe, licht tot vol (`volheid`). Dat is gebouwd en staat uit in productie tot Marc instemt; zie Kenmerken voorstellen in hoofdstuk 5. Marc moet nog twee vragen beantwoorden: mag het model licht tot vol schatten als hij het nakijkt, en passen "licht, midden, vol" bij hoe hij over wijn praat. Daarna vult het model twintig wijnen van eerdere lijsten in en kijkt Marc ze na; verbetert hij er meer dan één op de vijf, dan vult hij `volheid` zelf in en vervalt het voorstel. De schakelaar in de build voor `test` aanzetten (`VITE_KENMERKEN=aan`) moet nog in de workflow.
- **Het adres invullen door het lid zelf.** De API laat het lid zijn eigen adres zetten met `PUT /api/mijn/profiel`, en de groep `beheer` met `POST /api/beheer/leden` en `PUT /api/beheer/leden/{lidId}/adres`. Design-v4 tekent nog niet hoe een lid zijn adres invult of wijzigt, of wat er gebeurt als een lid zonder adres op BRENG tikt. De aanroep is `PUT /api/mijn/profiel` met `adres` (hoofdstuk 5); het scherm ontbreekt nog.
- **De momenten van brengen en halen.** De API en het prototype vragen per lijst een begin- en eindtijd, `van` en `tot`, en bij halen `waar`. Design-v4 toont alleen een moment in woorden ("Ik breng ze donderdagavond", "Jij haalt ze zaterdag op"), en het scherm om een avond te plannen is nog niet getekend. Of Marc een tijdvak opgeeft of alleen een dag, volgt uit dat ontwerp.
- **Etiket lezen.** Besloten op 20 november 2026: het etiket lezen en tekstvoorstellen komen in de pilot, in week 4, met een eigen aanroep naast `POST /api/beheer/herken`. Zie hoofdstuk 5, "Een etiket lezen" en "Een tekst voorstellen". Het bericht blijft de bron voor aantal en prijs.
- **Ik ben onderweg.** Sinds 21 november 2026 een soort in `berichten` (`onderweg`) met de aanroep `POST /api/beheer/lijsten/{lijstId}/onderweg`, één keer per avond, aan de leden met een betaalde bestelling om te brengen.
- **Passkey ("Face ID").** Besloten op 21 november 2026: de pilot logt alleen in met de code per e-mail. Een passkey zit vast aan het adres van de site en zou vervallen bij de overstap naar een eigen domein. Schermen 04 en 05 van design-v4 zijn uit het prototype gehaald. Zie [roadmap, onderwerp 22](roadmap.md) en punt B3 in [beveiliging.md](beveiliging.md).
- **Open beslissingen uit design-v3.** Sinds 21 november 2026 staan de vijf punten (rust, wie bood, live, de rol van Marc, de avond sluiten) als besluit of voorlopige bouwkeuze in de besluiten van het plan, met wie ze nog moet bevestigen. Rust en Wie bood zijn elk met één instelling uit te zetten. In het prototype staan ze in de voorbeeldbalk (`levendig` en `bijnamen` in `app/src/staat.tsx`); in de echte app komen ze uit de configuratie van de web-app. Wat nog open is: of een wijn zonder Marc op de begintijd vanzelf op tafel komt.
- **De veiling loopt altijd, alleen in het prototype.** Om bieden te kunnen testen zonder op de avond te wachten, heeft de voorbeeldbalk onder "Voor het testen" de instelling "De veiling loopt altijd". Die staat aan: er staat altijd een veiling open, ook vóór en na de avond, en valt de hamer, dan begint er een nieuwe ronde met dezelfde voorbeeldfles onder een eigen nummer. De afgelopen ronde blijft staan, met de winnaar, de betaling en brengen of halen. Uit: de veiling begint op de avond, zoals het plan. Dit is geen regel van de club en geen open beslissing. Met de vlag `apiAan` aan staat de veiling stil (sinds 17 december 2026, deel 3 van de avond); de instelling werkt alleen nog in het prototype. Wil Aidan dit ook in de teststack met de echte API, dan is dat een aparte taak die alleen in `test` biedingen aanmaakt.
- **Live bijwerken.** Besloten op 21 november 2026: pollen elke 3 seconden zolang het scherm zichtbaar is, zie Pollen in hoofdstuk 3. Design-v3 vraagt de stand van de veiling binnen 1 seconde; dat haalt pollen niet altijd, en dat is aanvaard. Een WebSocket is onderwerp 17 op de [roadmap](roadmap.md). De begrenzing van de API staat sinds 17 december 2026 op 50 aanroepen per seconde met een piek van 100, voor iedereen samen; een eigen grens per lid is er nog niet (punt B4 in [beveiliging.md](beveiliging.md)).
- **Marcs portret en foto's.** Het ontwerp toont Marcs portret als avatar bij elk bericht en een sfeerfoto van zijn site op de aankondiging. Het prototype gebruikt zijn portret van marckookt.com (`app/public/marc/portret.jpg`, 360 × 424 px) als avatar en op zijn pagina; Marc levert nog een groter origineel. Op de aankondiging staat zijn sfeerfoto van dezelfde site (`app/public/marc/sfeer.jpg`); Marc levert nog twee of drie eigen sfeerfoto's voor aankondigingen. De berichten van Marc in de feed, de biedlog, de snelle zinnen en de aantallen leden zijn verzonnen en als voorbeeld gemarkeerd.
- **Foto's uploaden.** Gebouwd op 8 december 2026, zie "Uploads zijn een risico" in hoofdstuk 5: een ondertekende `POST` naar een eigen bucket, alleen voor de groep `beheer`, met een vaste lijst bestandstypen en een maximale grootte, en een controle van het type aan de inhoud voordat de foto naar het model gaat. Leden zien een foto pas als een wijn hem heeft overgenomen; dat is nog niet gebouwd. Een bestand van een gebruiker is een risico; neem dit mee in de review van week 4. De foto gaat ook naar het taalmodel. Sinds de ombouw naar Bedrock (zie De route naar het model in hoofdstuk 5) is dat AWS, dat al verwerker is.
- **De flessenrij op de telefoon.** Twaalf flessen van 44 px passen niet naast elkaar op een telefoon. Design-v4 laat je op de flessen tikken, en dat kan in het prototype ook. Een fles is alleen te smal om zeker met een duim te raken, dus de min- en de plusknop van 44 × 44 px blijven de echte bediening, en voor een schermlezer is de rij een tekening. Zo staat het ook in `design-v4/DESIGN.md`. Aidan en Marc beslissen of de knoppen blijven; daarna moet het ontwerp worden aangepast.
- **Andere aanpassingen voor de telefoon die van het ontwerp afwijken.** De foto van een wijn en de poster van een bijzondere fles zijn niet vast 430 en 640 px hoog, maar schalen mee met de hoogte van het scherm. In het biedpaneel staat naast Bevestig een knop om te stoppen. Op een lage telefoon is de bon compacter, zodat brengen of halen, het totaal en Betaal zonder scrollen in beeld staan (M4). Het ontwerp moet hierop worden aangepast, of het prototype als Aidan en Marc anders kiezen.
- **Spookwoorden in koppen.** Een deel van een grote kop staat in `--ghost` met een contrast van 1,4:1. In het prototype van 20 november 2026: "Namens" bij een bestelling namens een lid, de dag van de avond in beheer ("van dinsdag"), "Niets open." en de kop van een vervallen bon. Dat is het beeldmerk van het ontwerp, maar de woorden horen bij de kop en halen M5 niet. Kies: lichter grijs (minstens 3:1), of de eis voor deze woorden laten vallen.
- **"Wanneer op tafel" op scherm 17.** Design-v4 vraagt bij een wijn van de lijst wanneer hij op tafel komt. In gegevens is dat `volgorde`: de volgorde waarin de hoofdknop van scherm 20 de wijnen voorstelt. Een geplande tijd bestaat niet, zolang het besluit "Zonder Marc op de avond" open is.
- **De biedladder.** Besloten op 30 november 2026: de ladder geldt. Hij staat in hoofdstuk 4 en in het plan; `tests/web/test_telefoon.py` toetst hem (`test_bod_loopt_mee_met_vegen`, `test_bod_scrollt_met_het_wiel`). Design-v4 scherm 12 en scherm 32 van de V5-opdracht tekenen nog drie knoppen; het ontwerp moet volgen.
- **De feed: nieuw bovenaan.** Bevestigd op 30 november 2026 en sindsdien zo in het prototype: de nieuwste rij staat bovenaan, en wie omlaag gescrold is, krijgt de knop "Nieuw van Marc" die naar boven brengt. `tests/web/test_uitkomsten.py` toetst het (`test_nieuwste_wijn_staat_bovenaan`).
- **Net op.** Besloten op 30 november 2026: de knoppen van het prototype gelden. Blijft er iets over in het mandje: "Bestel wat er nog is", of "Verder zonder" als de wijnen die op zijn helemaal weg zijn. Blijft er niets over: "Terug naar het aanbod". Het plan is aangepast.
- **Naar de pagina van Marc.** De link staat onderaan het aanbod, in elke toestand, zoals in het plan en de V5-opdracht; in het prototype sinds 30 november 2026. De link op Je bestellingen is gebleven. `test_link_naar_marc_onderaan_het_aanbod` toetst het.
- **Wat een bod nog niet schrijft.** `domein/bieding.py` schrijft bij een bod geen `verlengd` en geen `bieder`, kent de status `klaar` niet, en stuurt `bewaring`, `veilingBegin`, `geopend` en `hoogstToegestaan` niet naar de web-app. Dat hoort bij de avond en de tellingen in hoofdstuk 8.
- **Vorm van de antwoorden.** Alleen `GET /api/aanbod` heeft een voorbeeld in hoofdstuk 5; de andere antwoorden gebruiken de veldnamen uit hoofdstuk 2. Schrijf per aanroep de vorm uit in de week waarin hij gebouwd wordt, met een test die hem vastlegt.
- **Voorlopig icoon.** Het icoon voor het beginscherm is een gouden W op zwart, getekend zonder Marcs logo. Vervang het zodra Marc het logo aanlevert.
- **De link uit WhatsApp en de app op het beginscherm.** Uit het hoofd opgeschreven en niet nagezocht: op een iPhone opent een link uit WhatsApp in de browser en niet in de app op het beginscherm, en die twee delen mogelijk geen login. Een lid dat de app heeft geïnstalleerd, zou dan na een tik op Marcs link opnieuw moeten inloggen. Zoek dit op en test het op een echte iPhone en een echte Android-telefoon vóór de eerste uitnodiging; het bepaalt of "zet de app op je beginscherm" de juiste tip is.
- **Terug van de bank.** Gebouwd op 17 december 2026: zonder login toont de bon het scherm Terug van betalen, zonder persoonsgegevens en zonder aanroep naar de API, en na het inloggen opent de bon met de status van de API (Terug op de bon in hoofdstuk 5). Nog niet nagezocht: of het lid na de app van de bank in de app op het beginscherm terugkomt of in de browser. Test dit na de uitrol met Mollie in testmodus op echte telefoons, op iOS en Android.
- **Zichtbare hoogte in de browser.** De maat 375 × 667 px in hoofdstuk 10 is een schatting van wat een gangbare telefoon in de browser overhoudt met de adresbalk in beeld. Meet dit na op echte toestellen en pas de maat aan als hij niet klopt.
- **Lokale Python.** Op de machine waarop deze opzet is gemaakt staat Python 3.9, dat niet meer wordt ondersteund. De code en de tests werken ermee, maar pip installeert er oudere versies van pytest en boto3 op, met bekende kwetsbaarheden (pytest: PYSEC-2026-1845; urllib3 1.26, via boto3: meerdere). Die draaien alleen lokaal en komen niet in Lambda. Installeer Python 3.15: dan lopen de versies gelijk met Lambda en zijn de kwetsbaarheden weg. Lokaal zijn de tests op 3.9 gedraaid; de pipeline draait ze op 3.15, met de integratietests en mypy.

## 10. Eisen voor de telefoon

Vrijwel elk lid gebruikt de app op zijn telefoon: de link komt uit de WhatsApp-groep. De telefoon is daarom het uitgangspunt en geen variant. De eisen gelden voor elk scherm, ook voor beheer, en zijn zo geschreven dat je ze kunt meten. Maten zijn CSS-pixels.

Er zijn twee referentiematen, beide staand. **375 × 667 px** is de maat waarop alles moet kloppen: een kleine iPhone, en naar schatting ook wat een grotere telefoon in de browser overhoudt met de adresbalk in beeld. **320 × 568 px** is de ondergrens: daar mag je meer moeten scrollen, maar alles blijft bruikbaar.

Voor het beheer is er een derde maat: **1280 × 720 px**, een laptop met muis en toetsenbord (M1, tweede deel). Het is een verwachting van Aidan dat Marc zijn voorraad en planning ook achter de pc doet; nog niet met Marc besproken. Zie onderwerp 21 op de [roadmap](roadmap.md).

| Nr | Eis | Hoe je het toetst |
| --- | --- | --- |
| M1 | **Schermmaat.** Elk scherm werkt van 320 tot 430 px breed, zonder horizontaal scrollen. Boven 430 px blijft een ledenscherm één gecentreerde kolom. **Beheer op een breed scherm:** vanaf 900 px heeft het beheer een zijmenu van 220 px en een werkvlak, samen hoogstens 1200 px, gecentreerd. Het zijmenu (De avond, Voorraad, Plannen, Afleveren) is dan de weg tussen de beheerschermen; tot 900 px is dat hetzelfde menu als rij bovenaan. Elk scherm houdt één opmaak: de brede indeling is alleen CSS, en de eisen voor de telefoon blijven gelden. De indeling per scherm staat in `design-v4/DESIGN.md`, "Breed scherm, alleen beheer" | Browsertest op beide referentiematen: de pagina is niet breder dan het scherm. Voor beheer ook op 1280 × 720 px, in Chromium, WebKit en Firefox: geen horizontaal scrollen, het zijmenu links, een werkvlak breder dan 430 px |
| M2 | **Tikvlakken.** Alles wat je kunt aantikken is minstens 44 × 44 px. Tussen twee tikvlakken naast elkaar zit minstens 8 px, of ze zijn samen één vlak | Browsertest meet elk bedienbaar onderdeel |
| M3 | **Eén hand.** De hoofdknop staat onderaan. Een paneel sluit ook met een knop onderaan of door omlaag te vegen, niet alleen met het kruisje rechtsboven. De vaste onderkant neemt op 375 × 667 px hoogstens een kwart van de hoogte in | Browsertest meet de onderkant; de rest in de handtest |
| M4 | **Zonder scrollen in beeld** op 375 × 667 px, boven de vaste onderkant. Aanbod: de eerste wijn met naam, prijs en flessenrij. De bon: het totaal, brengen of halen, en de knop Betaal. Bijzondere fles: het hoogste bod en de eindtijd. Biedpaneel: het gekozen bod, de melding dat het bindend is en de knop Bevestig. Je bestellingen: wat je nog moet betalen. Op 320 × 568 px staat in het biedpaneel de knop Bevestig nog steeds in beeld | Browsertest per scherm |
| M5 | **Leesbaar.** Lopende tekst is minstens 16 px, een label in hoofdletters minstens 13 px. Tekst die je moet kunnen lezen heeft een contrast van minstens 4,5:1, of 3:1 vanaf 24 px. Dat geldt ook voor een keuze die nog niet gekozen is en voor een jaargang of bedrag. Alleen versiering mag lichter, en is dan verborgen voor schermlezers | Browsertest meet grootte en contrast; de handtest buiten in daglicht |
| M6 | **Invoer.** Een veld heeft tekst van minstens 16 px, zodat een iPhone niet inzoomt. Elk veld vraagt het juiste toetsenbord: cijfers voor een code, een aantal of een bedrag. De code uit de e-mail kun je plakken en laten invullen door de telefoon. Een lid hoeft niets te typen om te bestellen of te bieden | Browsertest op de kenmerken van elk veld |
| M7 | **Inzoomen en grote tekst.** Inzoomen is niet geblokkeerd. Met de tekstgrootte van de telefoon op de grootste stand blijft elke stroom bruikbaar: niets valt weg of over elkaar | Handtest |
| M8 | **Veilige randen.** Niets wat je moet lezen of aantikken valt onder de inkeping, de statusbalk of de veegbalk onderaan, ook niet als de app schermvullend vanaf het beginscherm draait. Dat geldt boven en onder, ook in een paneel | Handtest op een iPhone, vanaf het beginscherm |
| M9 | **Terugknop en vegen.** De terugknop of het teruggebaar van de telefoon sluit eerst een open paneel en gaat daarna naar het vorige scherm. Vegen in het biedpaneel scrolt de pagina niet mee en ververst de pagina niet | Browsertest voor terug; handtest voor vegen |
| M10 | **Geen vergissing.** Vóór Betaal en Bevestig bod staan aantal, bedrag en brengen of halen in beeld. De knop werkt één keer: dubbel tikken of een trage verbinding geeft één bestelling, één bod of één betaling. Een stap in beheer die niet terug te draaien is, zoals de lijst sluiten, vraagt een bevestiging | Browsertest met dubbel tikken; integratietest op de API |
| M11 | **Onderbreking.** Het mandje, de keuze brengen of halen en een half ingevulde login blijven staan na herladen en na wisselen naar een andere app en terug, ook naar de app van de bank. Komt het lid terug in de app, dan zijn voorraad en hoogste bod binnen twee seconden ververst | Browsertest met herladen; handtest met wisselen van app |
| M12 | **Trage verbinding.** Elk scherm heeft een toestand voor laden en voor "het lukte niet, probeer opnieuw". Op een gemiddelde telefoon met 4G staat het aanbod er binnen drie seconden. Een foto is niet groter dan nodig voor het scherm en hoogstens 150 kB, heeft vaste afmetingen zodat de pagina niet verspringt, en laadt pas als hij in beeld komt | Lighthouse in de pipeline, met de instelling voor mobiel |
| M13 | **Op het beginscherm.** De app heeft een manifest met naam en iconen en opent schermvullend en staand. De app werkt ook volledig in de browser, zonder installeren. Een link uit WhatsApp, een melding of een e-mail opent het juiste scherm | Handtest op iPhone en Android |
| M14 | **Testen.** De end-to-end-tests draaien op beide referentiematen. Elke release wordt met de hand nagelopen op een echte iPhone, in Safari en vanaf het beginscherm, en op een echte Android-telefoon in Chrome. De bestelstroom wordt één keer per release met de schermlezer doorlopen: VoiceOver en TalkBack | Pipeline en een afvinklijst per release |

### Stand van het prototype op 20 november 2026

Het prototype in `app/` volgt sinds 20 november 2026 `design-v4`. De browsertests in `tests/web` zijn die dag gedraaid op 375 × 667 en 320 × 568 px, tegen de gebouwde app in `app/dist`: 35 tests, alle geslaagd. Op 21 november 2026 zijn Face ID en terugkomen eruit gehaald; daarna is de hele suite opnieuw gedraaid (`pytest`, met de 116 gevallen in `tests/web`): 445 geslaagd, 3 overgeslagen. Op 30 november 2026, lokaal op Python 3.9: `pytest` 610 geslaagd, 7 overgeslagen, en vitest 98 geslaagd. Na het inloggen via Cognito, dezelfde dag: `pytest` 653 geslaagd, 8 overgeslagen, en vitest 198 geslaagd. Na het beheer op de pc, op 17 december 2026, lokaal op Python 3.9: `pytest` zonder `tests/web` 648 geslaagd en 8 overgeslagen; `tests/web` in Chromium 111 geslaagd en in WebKit 111 geslaagd (in delen gedraaid: lokaal loopt WebKit na zo'n negentig tests in één sessie vast, ook op `main`); vitest 271 geslaagd. Firefox stond lokaal niet geïnstalleerd; `test_breed.py` draait daarin in de pipeline. De maten bij M4 zijn daarna met de hand nagemeten in dezelfde browser, op 375 × 667 px. Het gaat om een nagebootst telefoonscherm, geen echte telefoon: vegen, het toetsenbord, de schermlezer en de app op het beginscherm zijn niet getest. De stand van 19 november, met design-v3, staat in de geschiedenis van dit bestand.

| Nr | Stand | Bevinding |
| --- | --- | --- |
| M1 | Voldoet | Geen horizontaal scrollen op 320 en 375 px breed, op elk scherm dat de browsertests openen: de stappen van het inloggen, de aankondiging, de avond, de bon, betaald, Je bestellingen, Marc, de avond in beheer, elke stap van een nieuwe fles, afleveren en namens een lid. Tweede deel, sinds 17 december 2026: op 1280 × 720 px hebben De avond, Voorraad, Plannen, Nieuwe fles, Afleveren en Namens een lid het zijmenu en een eigen indeling, zonder horizontaal scrollen en met M2, M5 en M6 (`test_breed.py`); een ledenscherm blijft daar de kolom van 430 px. Lokaal in Chromium en WebKit gedraaid; Firefox draait in de pipeline. De handtest op een echte pc moet nog |
| M2 | Voldoet | Elk tikvlak op die schermen is minstens 44 × 44 px. Kiezen gaat met een min- en een plusknop van 44 × 44 px; op de flessen tikken kan ook, maar is niet de bediening die de eis haalt. De ruimte van 8 px tussen twee tikvlakken meet de test niet; die is op 19 november nagemeten. De gouden voorbeeldbalk telt niet mee; die verdwijnt in de echte app |
| M3 | Deels | Er is geen tabbalk meer. De hoofdknop staat onderaan, ook in beheer. De vaste onderkant van de bon is 90 px: 13% van 667 px; `test_onderkant_hoogstens_een_kwart` meet het aanbod met een gevuld mandje, de bon en de zaal. Het biedpaneel heeft onderaan een knop om te stoppen, naast Bevestig. Een gewoon paneel sluit met het kruisje in de kop van het paneel, een tik ernaast of de terugknop van de telefoon, maar niet met een knop onderaan of door omlaag te vegen |
| M4 | Deels | Gemeten op 375 × 667 px, na "Spring naar de lopende avond" in de voorbeeldbalk. De bon: het totaal staat op 216 tot 263 px, brengen of halen op 358 tot 463 px, en Betaal op 589 tot 651 px in de vaste onderkant vanaf 577 px. Biedpaneel: het gekozen bod en Bevestig staan in beeld, ook op 320 × 568 px. Beide bewaakt een browsertest. Aanbod: de eerste wijn in de feed is uitverkocht en staat met naam en prijs in beeld (214 tot 412 px); van de eerste wijn die te koop is, staan de flessenrij en de plusknop onder de vouw (680 tot 750 px). Bijzondere fles en Je bestellingen zijn niet opnieuw gemeten |
| M5 | Deels | Alle geteste schermen halen de eis op tekstgrootte en contrast, ook de nieuwe schermen van V4. De overtredingen van 19 november (het label "Startbod", de afzender bij een bericht van Marc, een uitverkochte wijn in de avond) meldt de test niet meer. Uitzondering blijven de spookwoorden in grote koppen (1,4:1, zie de open punten); de browsertests slaan ze voorlopig over. De wijnpagina, de bijzondere fles, de zaal van de veiling en het biedpaneel worden sinds 20 november gemeten (`test_ook_deze_schermen`) |
| M6 | Voldoet | Alle velden hebben tekst van 16 px of meer en het juiste toetsenbord. Het e-mailadres heeft `autocomplete="email"`, de code `inputmode="numeric"` en `one-time-code`, en na de code gaat het lid vanzelf verder. Bestellen en bieden gaan zonder typen |
| M7 | Deels | Inzoomen is niet geblokkeerd. Alle maten zijn vaste pixels; grote tekst is niet getest |
| M8 | Deels | De app, de melding en het biedpaneel houden boven rekening met de inkeping, en de onderkant en de panelen onder met de veegbalk. Niet getest op een echte iPhone |
| M9 | Deels | De terugknop sluit eerst een open paneel; getest in de browser. De ladder heeft `touch-action: none` en een paneel `overscroll-behavior: contain`, zodat vegen de pagina niet meeneemt. Het vegen zelf is niet op een echte telefoon getest |
| M10 | Deels | Betaal werkt pas als brengen of halen gekozen is, en brengen of halen, het totaal en Betaal staan samen in beeld. Dubbel tikken op Betaal geeft in het prototype één bestelling (`test_dubbel_tikken_geeft_een_bestelling`). Een bod vraagt een bevestiging met het bedrag, en dubbel tikken op Bevestig geeft één bod (`test_het_bod_staat_in_de_stand`). In WebKit sluit de tweede tik van een dubbele tik op Betaal de nagebootste betaalpagina weer; de bestelling staat er dan, en de knop op de bon opent de betaalpagina opnieuw. Met de echte betaalpagina van Mollie opnieuw toetsen. De avond sluiten vraagt een bevestiging die zegt dat het niet terug te draaien is; Toch niet laat de avond open (`test_sluit_de_avond_na_bevestigen`, `test_sluit_de_avond_annuleren_laat_hem_open`). Tegen de API is dubbel tikken nog niet te toetsen |
| M11 | Deels | Het mandje, de keuze brengen of halen en een bon die nog niet betaald is, overleven herladen (opslag in de browser, per tabblad; `test_herladen_bewaart_mandje_en_keuze`); de bon vervalt daarna gewoon op zijn tijd (`test_niet_betaald_en_vervallen`). Het nagebootste inloggen begint na herladen weer bij het e-mailadres. Met de vlag `apiAan` blijft een lid na herladen ingelogd (het refresh-token; `test_opnieuw_openen_en_ingelogd_blijven`); een half ingevulde code begint na herladen opnieuw. In de echte app opnieuw toetsen, ook na het sluiten van de app en na de app van de bank. Met de vlag aan vraagt de app het aanbod meteen bij terugkomst (pollen), en de bon zijn status bij het openen |
| M12 | Deels | Met de vlag aan heeft het aanbod een toestand voor laden ("Even kijken") en voor mislukken ("Even geen verbinding" met Probeer opnieuw), je bestellingen een melding met Probeer opnieuw, en de bon "Even kijken" tot de status er is. De andere schermen nog niet. Niet gemeten op 4G. Foto's onder de vouw laden pas als ze in beeld komen. De app laadt vijf gewichten van het lettertype. De foto's van de voorbeeldwijnen zijn 70 tot 90 kB |
| M13 | Deels | Er is een manifest met een voorlopig icoon; de app opent schermvullend en staand. Niet getest vanaf het beginscherm van een echte telefoon. Schermen hebben een eigen adres, ook de beheerschermen (`/beheer`, `/beheer/voorraad`, `/beheer/plannen`, `/beheer/nieuw`, `/beheer/afleveren`, `/beheer/namens`). Oude adressen, zoals `#/flessen` en `#/beheer/bestellingen`, openen het scherm dat ervoor in de plaats kwam. Een diepe link opent met de vlag aan na het inloggen alsnog (`test_een_diepe_link_opent_na_het_inloggen`). Wat een link uit WhatsApp doet, staat bij de open punten |
| M14 | Deels | De browsertests in `tests/web` draaien bij elke pull request op beide referentiematen, in Chromium en in WebKit, tegen het prototype in `app/dist`. Ze lopen door: inloggen, uitloggen en opnieuw beginnen (`test_uitloggen_begint_opnieuw`), bestellen en meteen betalen, een betaling die mislukt en een bon die vervalt (`test_niet_betaald_en_vervallen`), dubbel tikken, Je bestellingen, een bod met bevestiging, de veiling die altijd loopt, een paneel met de terugknop, en een nieuwe fles klaarzetten (`test_nieuwe_fles`). `test_inloggen.py` loopt het echte inloggen door met de vlag aan en een nagebootste Cognito: drie stappen, een verkeerde code, opnieuw openen en ingelogd blijven, uitloggen met intrekken, een diepe link en het beheer alleen voor de groep `beheer`. Alle browsertests draaien met de CSP van CloudFront als header, en een overtreding faalt de test. Op elk scherm meten ze tikvlakken, horizontaal scrollen, contrast, tekstgrootte en de tekst in invoervelden, ook in de zaal. `test_uitkomsten.py` rekent na wat er op het scherm staat: de regels en het totaal op de bon, de voorraad na betalen en na een vervallen bon, niets besteld als een wijn net op is, het bod in de stand en de prijs van een gewonnen fles. Bieden is te testen doordat er in het prototype altijd een veiling loopt (zie de open punten). WebKit van Playwright is de motor van Safari, geen echte iPhone: de handtest blijft nodig. Tegen de teststack en op echte telefoons is nog niets getest |
