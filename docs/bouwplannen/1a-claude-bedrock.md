# Bouwplan 1A: van de API van Anthropic naar Claude via Bedrock

Gemaakt op 30 november 2026. Dit is het bouwplan voor variant A van onderwerp 1 op de [roadmap](../roadmap.md): de route naar het taalmodel via Amazon Bedrock. Aidan koos die variant op 30 november 2026, omdat hij geen account bij Anthropic kon aanmaken. Het plan is bedoeld voor een eigen sessie in een eigen worktree.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

## Het vertrekpunt

Variant B is op 21 november 2026 gebouwd en staat op `main` (PR #17). Dit plan bouwt die route om; het bouwt niets opnieuw.

| Onderdeel op `main` | Wat ermee gebeurt |
| --- | --- |
| `domein/tekst.py`, `domein/herkennen.py`, met `SCHEMA` | Blijft. Het schema gaat ongewijzigd mee naar Bedrock |
| `handlers/teksten.py`, `handlers/herken.py` | Blijft |
| `modelaanroep.py`: beheer, invoer, grens, fouten | Blijft. Vangt nog steeds `model.ModelNietBeschikbaar` |
| `domein/teller.py`, de tabel `tellers`, de grens van 100 per dag | Blijft |
| `model.py` | **Ombouw**: Bedrock in plaats van het pakket `anthropic` |
| `infra/wijnclub_infra/laag.py`, `functions/laag/requirements.txt` | **Weg** |
| `anthropic_geheim` in `config.py`, het geheim en het leesrecht erop | **Weg** |
| Het recht op het model in IAM, `taalmodel` in `config.py` | **Nieuw** |
| `tests/functions/test_model.py` | **Herschreven** met de `Stubber` van `botocore` |
| `tests/model/test_echt_model.py` | **Aangepast**: Bedrock met Aidans eigen inlog |
| De stap `pip-audit` voor de laag in `controles.yml` | **Weg** |

De vorm `(instructie, vraag) -> str` blijft. `domein/` en de handlers weten dus niets van de wissel.

## 0. Vooraf: Aidan doet dit zelf, niet de bouwsessie

- In de console van Bedrock, in `eu-west-1`, het formulier over het gebruik van de modellen van Anthropic invullen. Dat geldt één keer voor het hele gedeelde account, en raakt geen andere projecten.
- Nagaan dat `eu.anthropic.claude-haiku-5-5` in `eu-west-1` aan te roepen is, en welke regio's in het profiel zitten: `aws bedrock get-inference-profile --inference-profile-identifier eu.anthropic.claude-haiku-5-5`. Die lijst is nodig voor stap 3.
- De prijzen van Claude op de prijspagina van Bedrock, voor het EU-profiel.
- Wijst AWS de toegang tot Claude af, dan stopt dit plan en kiest Aidan opnieuw. Amazon Nova is dan de kandidaat, met een eigen vorm van vragen.

De bouwsessie kan alles bouwen en testen zonder deze stap; alleen de test met het echte model (stap 7) wacht erop.

## 1. `model.py` op Bedrock

Het model komt via **InvokeModel** met de eigen vraag van Anthropic (`anthropic_version: "bedrock-2023-05-31"`). Dan blijven `system`, `messages`, `max_tokens`, `output_config.format` met het vaste JSON-schema, `stop_reason` en de blokken in het antwoord precies zoals nu. Converse kan ook (`outputConfig.textFormat`), maar dan verandert de vorm van vraag en antwoord zonder dat het iets oplevert.

Geen gereedschap met een gedwongen keuze: Claude Sonnet 5.5 en Opus 5.5 weigeren dat, en het vaste JSON-schema doet hetzelfde werk.

- Eén client voor `bedrock-runtime` per opstart, in de regio van de stack. `botocore.config.Config` met 20 seconden lezen, 5 verbinden en `retries={"total_max_attempts": 1}`; `model.py` herhaalt zelf, zoals nu.
- Het model is de id van het inference-profiel uit `TAALMODEL`, standaard `eu.anthropic.claude-haiku-5-5`. Een id die niet met `eu.` begint, geeft `ModelNietBeschikbaar("geen_eu_profiel")` zonder aanroep.
- `_sleutel()`, `GEHEIM_ANTHROPIC` en het uitgestelde `import anthropic` vervallen. `boto3` werkt ook op de lokale Python 3.9.
- Fouten houden de soorten die `modelaanroep.py` en het logboek nu kennen:

  | Bedrock | Soort | Nog één poging? |
  | --- | --- | --- |
  | `ReadTimeoutError`, `ModelTimeoutException` | `tijd` | Nee |
  | `ThrottlingException`, `ServiceQuotaExceededException` | `limiet` | Ja |
  | `InternalServerException`, `ServiceUnavailableException`, `ModelErrorException` | `status_<code>` | Ja |
  | `EndpointConnectionError`, `ConnectTimeoutError` | `verbinding` | Ja |
  | `AccessDeniedException`, `ValidationException`, `ResourceNotFoundException` en de rest | `status_<code>` | Nee |
  | `stop_reason` `refusal` | `weigering` | Nee |
  | `stop_reason` `max_tokens` of `model_context_window_exceeded` | `tokengrens` | Nee |

  Vang ze per soort af, met de code uit `ClientError.response["Error"]["Code"]`, niet met één brede vangst.
- Het logboek houdt alleen de soort. `AccessDeniedException` krijgt één regel extra, omdat het meestal betekent dat stap 0 nog niet gedaan is.

## 2. `config.py`

- `anthropic_geheim` gaat weg.
- `taalmodel`: de id van het profiel, uit de CDK-context `taalmodel`, standaard `eu.anthropic.claude-haiku-5-5`. Zo kan `prod` een ander model krijgen dan `test` zonder codewijziging.
- `taalmodel_regios`: de regio's van het EU-profiel uit stap 0, als vaste lijst in de code met de datum waarop hij is nagekeken. Een profiel is onveranderlijk, dus de lijst verandert niet zolang het model hetzelfde blijft.
- `laad()` weigert een `taalmodel` dat niet met `eu.` begint, met een test.

## 3. De stack

In [api_stack.py](../../infra/wijnclub_infra/api_stack.py):

- `anthropic_laag`, `aws_secretsmanager` en het geheim gaan weg; `lagen=[laag]` en `GEHEIM_ANTHROPIC` ook. `_functie()` houdt de optionele tijdslimiet; de parameter `lagen` mag blijven of weg, wat de code het eenvoudigst houdt. De uitzondering `"laag"` in `Code.from_asset` gaat weg.
- `TAALMODEL` komt als omgevingsvariabele mee.
- Het recht, alleen `bedrock:InvokeModel`, in twee statements, zoals de documentatie van Bedrock voor een profiel per gebied voorschrijft:
  1. het profiel zelf: `arn:aws:bedrock:<regio>:<account>:inference-profile/<taalmodel>`;
  2. het model achter het profiel, in elke regio uit `taalmodel_regios`: `arn:aws:bedrock:<regio>::foundation-model/<taalmodel zonder "eu.">`, met de voorwaarde `bedrock:InferenceProfileArn` gelijk aan het profiel uit 1. Zo kan de functie het model niet buiten het profiel om aanroepen.
- Geen `*` in actie of bron, geen `bedrock:*`, geen `InvokeModelWithResponseStream`.
- `tellers` en het schrijfrecht erop blijven zoals ze zijn.

Verwijder [laag.py](../../infra/wijnclub_infra/laag.py) en `functions/laag/`. In [controles.yml](../../.github/workflows/controles.yml) gaat de stap "Bekende kwetsbaarheden in de laag met anthropic" weg.

## 4. Stacktests

In `tests/infra/test_stacks.py`, in plaats van de tests op het geheim en de laag:

- de twee modelfuncties hebben precies twee statements voor Bedrock, met alleen `bedrock:InvokeModel` en zonder `*`;
- het profiel in het recht en in `TAALMODEL` is hetzelfde en begint met `eu.`;
- het tweede statement heeft de voorwaarde `bedrock:InferenceProfileArn`;
- geen enkele functie mag een geheim lezen, en er is geen `AWS::Lambda::LayerVersion` meer;
- de twee modelfuncties houden 30 seconden en het schrijfrecht op alleen `tellers`; de andere functies 10 seconden;
- `laad()` weigert een profiel zonder `eu.`.

De opmerking over de laag bovenaan het bestand vervalt.

## 5. Tests voor `model.py`

`tests/functions/test_model.py` opnieuw, met de `Stubber` van `botocore` in plaats van het nagebootste pakket `anthropic`. Geen nieuwe afhankelijkheid. Minstens:

- een goed antwoord, met een denkblok en een tekstblok, geeft alleen de tekst;
- de vraag stuurt `TAALMODEL`, `anthropic_version`, `system`, `max_tokens` en `output_config.format` met het schema mee;
- een id zonder `eu.` wordt geweigerd zonder aanroep;
- `refusal`, `max_tokens` en `model_context_window_exceeded`;
- elke rij uit de tabel in stap 1: de soort, en of er een tweede poging komt;
- na een time-out geen tweede poging;
- de client wordt één keer per opstart gemaakt.

`tests/functions/test_modelaanroepen.py` blijft groen zonder wijziging; anders is de vorm van `model.py` veranderd. De dekking blijft minstens 95 procent.

## 6. Documenten, in dezelfde PR

- [bouwspecificatie.md](../bouwspecificatie.md):
  - Hoofdstuk 5, De route naar het model: Bedrock, het EU-profiel, het recht in IAM en de tabel met fouten. Geen sleutel. "Een bericht herkennen" noemt Bedrock. In Kosten en grenzen de prijzen van Bedrock.
  - Hoofdstuk 7: de projectindeling zonder `functions/laag/`; Afhankelijkheden zonder laag en zonder `anthropic`. "De Lambda-functies gebruiken alleen `boto3`" is weer waar.
  - Hoofdstuk 8: de regel over de route naar het model.
  - Hoofdstuk 9, open punten: "Route naar het model" wordt gesloten.
- [Pilotplan](../../pilotplan-marcs-wijnclub.md): volgt de keuze al sinds 30 november 2026 (architectuur, sleutels, privacy, kosten). Alleen nakijken of het klopt met wat gebouwd is.
- [README.md](../../README.md): de alinea over de sleutel van Anthropic gaat weg; bij een nieuw account komt het formulier van stap 0.
- [beveiliging.md](../beveiliging.md), C6: volgt de keuze al. Zet het punt op gebouwd als de stacktests van stap 4 er zijn.
- [Roadmap](../roadmap.md), onderwerp 1: bij variant A "gebouwd" zetten.
- Verwijder dit bouwplan.

## 7. De test met het echte model

`tests/model/test_echt_model.py` blijft dezelfde test: tien sets steekwoorden, Marcs eigen tekst ernaast, de uitkomst in `tests/model/uitkomsten/`, niet vastgelegd.

- Hij gebruikt `model.py` zelf, met Aidans eigen inlog via SSO op het account. Nooit in de pipeline, nooit met `prod`.
- Overgeslagen tenzij `WIJNCLUB_ECHT_MODEL=ja` staat en er een AWS-profiel is. De eis van Python 3.10 en `ANTHROPIC_API_KEY` vervallen.
- `MODELLEN` worden de EU-profielen van Claude Haiku 5.5, Sonnet 5.5 en Opus 5.5, voor zover stap 0 ze in het EU-profiel vond.
- Het kost enkele centen. Draai het alleen na een ja van Aidan, en pas na stap 0.

### Proef vooraf, 30 november 2026: vijftien modellen

Vóór dit plan stuurde een los script dezelfde tien sets naar vijftien tekstmodellen in Bedrock die in `eu-west-1` draaien of een EU-profiel hebben. Het gebruikte de instructie en de controles uit `domein/tekst.py` en de tellingen uit `test_echt_model.py`, via de Converse-API, met het antwoord als JSON in tekst. Het script stond buiten de repository. Elk model kon dertig voorstellen geven. "Eigen woorden" zijn de woorden per voorstel die niet uit de steekwoorden of de velden komen; "uit een voorbeeld" telt aroma's en gerechten die uit Marcs voorbeelden in de instructie zijn overgenomen.

| Model | Voorstellen over | Eigen woorden per voorstel | Uit een voorbeeld | Prijs per aanvraag |
| --- | --- | --- | --- | --- |
| Claude Sonnet 5.5 | 30 | 5,7 | 2 | $ 0,021 |
| Claude Opus 5.5 | 30 | 6,4 | 5 | $ 0,040 |
| Claude Haiku 5.5 | 30 | 7,0 | 2 | $ 0,0014 tot $ 0,014, zie hieronder |
| GPT-OSS 120B | 30 | 17,3 | 14 | niet berekend |
| Nova Pro, Pixtral Large, Gemma 3 27B | 29 | 16 tot 21 | 6 tot 11 | niet berekend |
| Claude Haiku 4.5, Qwen3 VL 235B, MiniMax M2.5 | 28 | 16 tot 22 | 5 tot 25 | niet berekend |
| Nova 2 Lite, Mistral Large, Magistral Small, Qwen3 Next 80B, Nemotron Super 120B | 18 tot 23 | 17 tot 25 | 5 tot 14 | niet berekend |

Wat dat voor dit plan betekent:

- **Alleen de drie modellen van Claude 5.5 houden zich aan de steekwoorden.** Elk ander model voegt gerechten, een prijsvergelijking of een oordeel toe dat Marc niet gaf. Nova 2 Lite raadde bij een Negroamaro "een geroosterde kapsalon" aan.
- **Sonnet 5.5 schrijft het strakst, Haiku 5.5 zit er vlak achter** en kost ongeveer een vijftiende. De poort naar productie hieronder blijft dus: Haiku 5.5, en Sonnet 5.5 als Aidan of Marc het verschil bij het lezen te groot vindt.
- **De prijs van Haiku 5.5 is niet zeker**, zoals bij [het etiket](etiket-lezen.md): de prijslijst noemt een tiende van Haiku 4.5. Klopt dat niet, dan is het $ 0,014 per aanvraag.
- De modellen van Claude 5.5 denken eerst na: 1.100 tot 2.000 tokens uit per aanvraag, en 9 tot 11 seconden. Dat past in `MAX_TOKENS` (8000) en in de tijdslimiet van 20 seconden, maar het scherm moet op wachten rekenen.
- Dit was één keer per model, met een instructie die voor Claude geschreven is. De cijfers tellen woorden; of een tekst als Marc klinkt, beslist het lezen van de uitkomst naast Marcs eigen tekst.

## Niet in deze sessie

- Het etiket lezen ([bouwplan](etiket-lezen.md)), en de kenmerken van onderwerp 16 aan het model koppelen. Beide gaan later over dezelfde route.
- Feiten opzoeken, stap B van onderwerp 26 op de [roadmap](../roadmap.md). Op Bedrock is die route nog open.
- De web-app aan de API koppelen.
- Uitrollen. Geen `cdk deploy`. De pipeline rolt na het samenvoegen uit naar `test`; dan verdwijnen de laag en het leesrecht op het geheim uit `Wijnclub-test-Api`. Heeft Aidan het geheim `wijnclub/test/anthropic-api-sleutel` ooit zelf aangemaakt, dan verwijdert hij het zelf.

## De poort naar productie

1. Stap 0 is gedaan en de test met het echte model is gedraaid. Aidan kiest het model; valt Haiku 5.5 tegen, dan Sonnet 5.5.
2. De jurist bevestigt in de voorwaarden van AWS dat invoer en uitvoer van Bedrock niet naar Anthropic gaan en niet voor training worden gebruikt.
3. `prod` krijgt hetzelfde recht met het gekozen profiel. Er is geen sleutel om aan te maken.

## Controleren

```bash
source .venv/bin/activate && pytest
```

```bash
cd infra && npx aws-cdk@2.1149.0 synth -c afzender_email=noreply@voorbeeld.nl
```

Kijk in het sjabloon van de API-stack of de twee modelfuncties alleen `bedrock:InvokeModel` hebben op het ene EU-profiel en het model erachter, geen geheim mogen lezen, geen laag hebben en alleen in `tellers` schrijven. `grep -rn anthropic_laag infra functions tests` geeft niets meer.

## Parallel met andere worktrees

Dit plan raakt `model.py`, `infra/` (`api_stack.py`, `config.py`, `laag.py`), `tests/infra/test_stacks.py`, `tests/functions/test_model.py`, `tests/model/`, de workflow en vier documenten.

- **Niet tegelijk met** ander werk aan de stacks, de workflow of `model.py`, zoals het etiket lezen.
- **Wel tegelijk met** werk in `domein/` en `app/` dat het model niet aanroept.
