# Bouwplan 31: het beheer via Claude (MCP)

Gemaakt op 21 december 2026, met Aidan. Dit is het bouwplan voor onderwerp 31 op de [roadmap](../roadmap.md): een MCP-server op de back-end, zodat Aidan en Marc vanuit Claude (claude.ai, de desktop-app of de telefoon) naar de voorraad en de avonden kijken en het beheer doen, zonder gegevens van leden. Het is bedoeld voor eigen sessies in eigen worktrees, één fase per PR.

Is een fase gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dat deel uit dit plan; na de laatste fase verdwijnt het bestand.

## Besluiten van 21 december 2026

| Vraag | Besluit |
| --- | --- |
| Welke back-end | Wine, nu. Wine-next neemt de MCP-server over als eis: dezelfde tools en hetzelfde contract (zie Wine-next onderaan) |
| Wat is "voorraad" | Gefaseerd: eerst de wijnen per avond (bestaat in AWS), daarna de wijnkaarten zodra `wijnkaarten` in AWS staat (bouwplan [30A](30a-voorraad-telt.md), deel 2) |
| Lezen of schrijven | Beide: alles wat het beheer in de app kan, behalve wat over leden gaat |
| Verbinding | Een remote MCP-server (HTTP) als custom connector in claude.ai, ingelogd via OAuth op de bestaande Cognito |
| OAuth | Een tweede app-client in Cognito, alleen voor de MCP-server. De client van de web-app blijft zonder OAuth (B2) |
| Omgevingen | Eerst `test`. `prod` pas na Aidans ja, via een tag `v*`. Een uitzondering op "geen MCP-server met toegang tot `prod`" staat in `CLAUDE.md` |
| Gebruikers | Iedereen in de groep `beheer`: Aidan en Marc |
| Leden | Geen namen, e-mail, adressen of `lidId` in een antwoord. Bestellingen alleen als totalen |
| Acties die leden bereiken of niet terug te draaien zijn | Tweestaps-bevestiging op de server, bovenop de goedkeuring in claude.ai |

## De poort vooraf

1. **Aidan: ja op 21 december 2026** voor bovenstaande.
2. **Nog te doen: Marc.** Wil hij het beheer ook via Claude doen? Hij heeft dan een eigen Claude-account nodig, en wat hij vraagt (wijnen, aantallen, teksten) gaat naar Anthropic. Zonder zijn ja krijgt alleen Aidan toegang: dan komt er een groep `mcp` naast `beheer`.
3. **Fase 4 wacht op `wijnkaarten` en `/api/beheer/kaarten` in AWS** (30A, deel 2).

## Hoe het werkt

```
claude.ai ──OAuth (code + PKCE)──▶ Cognito, managed login, client "Mcp"
    │
    └── POST /mcp  (Bearer: access token)
          ▼
   API Gateway (HTTP API), JWT-authorizer: client Mcp, bereik wijnclub/mcp
          ▼
   Lambda wijnclub-<omgeving>-mcp
     controle groep beheer → tool → dezelfde regels in domein/ → DynamoDB
```

- **Geen nieuwe regels.** Elke tool roept dezelfde regels in `functions/wijnclub/domein/` en dezelfde opslag aan als de beheerhandlers. De MCP-handler vertaalt alleen: JSON-RPC erin, het antwoord van de regel eruit. Een regel die in de app geldt, geldt dus ook hier. Waar een beheerhandler nu logica bevat die niet in `domein/` staat, gaat die eerst naar `domein/`, in een eigen PR.
- **Transport.** Streamable HTTP volgens de MCP-specificatie, zonder sessie (stateless): elke aanroep staat op zichzelf, wat past bij Lambda. Alleen `POST /mcp`; `GET` geeft `405`, omdat de server geen meldingen terugstuurt. De versie van de specificatie gaat vast bij de bouw, met de datum erbij.
- **Eigen dunne laag of de SDK.** Voorkeur: een eigen kleine afhandeling van `initialize`, `tools/list` en `tools/call` (`functions/wijnclub/mcp.py`), getoetst in `tests/contract`. De Python-SDK `mcp` trekt een ASGI-stack met zich mee (Starlette, uvicorn, pydantic) en heeft op Lambda een adapter nodig. Beslis bij fase 1; kies je de SDK, zet dan een vaste versie en meld de bekende kwetsbaarheden, zoals bij elk nieuw pakket.
- **Annotaties.** Elke tool krijgt `readOnlyHint`, `destructiveHint` en `idempotentHint`, zodat claude.ai lees-tools anders behandelt dan schrijf-tools.

## Inloggen

- **Een resource server in Cognito** met het bereik `wijnclub/mcp`.
- **Een domein voor de user pool** (managed login), alleen nodig voor deze client. Pas E7 en B2 aan in [beveiliging.md](../beveiliging.md): de client van de web-app blijft zonder OAuth, dus het domein biedt alleen de stroom van de MCP-client aan. Een stacktest bewijst dat de client van de web-app nog steeds geen OAuth-stromen heeft.
- **De client `Mcp`:** alleen `authorization_code` met PKCE, het bereik `wijnclub/mcp` en `openid`, en als enig terugkeeradres de callback van claude.ai (`https://claude.ai/api/mcp/auth_callback`; controleer het actuele adres bij de bouw). Een publieke client zonder geheim. Vraagt claude.ai toch een geheim, dan een vertrouwelijke client, met het geheim alleen in de instellingen van de connector in claude.ai, nooit in de repository.
- **Geen dynamische registratie.** Cognito kent geen Dynamic Client Registration. Aidan en Marc vullen de client-id in bij de geavanceerde instellingen van de custom connector.
- **Beschermde bron (RFC 9728).** `GET /.well-known/oauth-protected-resource` (zonder login) noemt Cognito als autorisatieserver en `wijnclub/mcp` als bereik. Een `401` op `/mcp` heeft een `WWW-Authenticate` met `resource_metadata`, zoals de MCP-specificatie vraagt.
- **In de functie:** het token komt al gecontroleerd van de JWT-authorizer; de handler eist daarnaast `cognito:groups` met `beheer` en het bereik `wijnclub/mcp`. Wie in de groep zit, staat in het token, niet in de aanvraag.
- **Levensduur.** Access token 1 uur, refresh token 30 dagen met rotatie, zoals de web-app.

## Geen gegevens van leden

Wat Claude ziet, gaat naar Anthropic. Daarom:

- Elk antwoord wordt opgebouwd uit een vaste lijst velden per tool, nooit uit een hele rij uit DynamoDB.
- Bestellingen alleen als totalen: per wijn verkocht, gereserveerd en over; per avond het aantal bonnen, betaald en open, en het bedrag.
- Signalen alleen als aantallen per soort, zonder bestelling of lid.
- Niet in de MCP-server: `leden`, adressen, de afleverlijst, namens een lid bestellen, de betaallink opnieuw sturen, afvinken, en de tijdlijn van één bestelling.
- **Een privacytest** in `tests/functions/test_mcp_privacy.py` draait elke tool met testgegevens die leden bevatten (`lid-1`, een verzonnen adres) en faalt als `lidId`, `naam`, `email`, `adres`, `straat`, `postcode` of een waarde uit die testleden in een antwoord staat.
- De rechten van de functie volgen dat: geen `leden`, geen `Cognito`-beheer, en op `bestellingen` alleen lezen.

## Tweestaps-bevestiging

Voor acties die leden bereiken of niet terug te draaien zijn: aankondigen, op tafel zetten, de veiling starten, iets in de feed zetten, "nog beschikbaar", "onderweg" en een avond sluiten.

1. De tool (bijv. `aankondigen`) voert niets uit. Hij geeft terug wat er gaat gebeuren, in gewone taal ("De avond van donderdag wordt aangekondigd. 6 wijnen. Alle 24 leden krijgen een melding."), en een `bevestigcode`.
2. De tool `bevestig` met die code voert de actie uit.

- De code is willekeurig (128 bits), hoort bij de gebruiker (`sub`), de tool en een hash van de argumenten, en is 10 minuten geldig.
- **Een nieuwe tabel `bevestigingen`** (sleutel `code`, TTL op `vervalt`). `bevestig` verwijdert de rij met een voorwaarde (`attribute_exists` en dezelfde `sub`), en voert pas daarna uit. Twee keer bevestigen doet dus één keer iets.
- Is de toestand intussen veranderd (de avond is al aangekondigd), dan geeft de actie zelf de gewone fout, zoals in de app.
- De regel staat in `domein/bevestiging.py`, met een domeintest; een integratietest in `tests/integratie` bewijst dat twee gelijktijdige `bevestig`-aanroepen één keer uitvoeren.

## Fases

Elke fase is een eigen PR, eerst op `test`. Elke fase is zonder de volgende bruikbaar.

### Fase 1: kijken (lezen, alleen `test`)

Infrastructuur, inloggen en de eerste tools.

| Tool | Wat | Uit |
| --- | --- | --- |
| `avonden` | De avonden, ook in `concept`, de nieuwste voorop, met status en tijden | `GET /api/beheer/lijsten` |
| `avond` | Eén avond met de wijnen: per wijn het aantal, verkocht, gereserveerd en over, prijs, of hij op tafel staat | `GET /api/beheer/lijsten/{lijstId}` |
| `voorraad_avond` | Alleen de aantallen van één avond: wat ligt er nog, wat is op | Idem, compact |
| `verkoop` | Totalen van een avond: bonnen, betaald, open, bedrag | `GET /api/beheer/bestellingen`, opgeteld |
| `aandacht` | Wat aandacht vraagt, als aantallen per soort | `GET /api/beheer/signalen`, opgeteld |
| `tellingen` | De tellingen voor de roadmap | `GET /api/beheer/tellingen` |

- CDK: in `auth_stack.py` de resource server, het domein en de client `Mcp`; in `api_stack.py` de route `POST /mcp` met een eigen JWT-authorizer, de route voor `/.well-known/oauth-protected-resource`, de functie `wijnclub-<omgeving>-mcp` met alleen leesrechten, en een throttling op de route (bijv. 5 per seconde).
- Logboek: per aanroep de tool, de uitkomst en de duur; geen argumenten met vrije tekst, geen token, geen `sub` in leesbare vorm.
- Contract: per tool het schema van invoer en antwoord in `contract/mcp/`, getoetst in `tests/contract`, en `tools/list` moet precies die schema's geven.
- Na de uitrol naar `test`: de connector toevoegen in claude.ai en de zes tools één keer doorlopen.

### Fase 2: voorbereiden (schrijven, terug te draaien)

| Tool | Wat | Uit |
| --- | --- | --- |
| `avond_maken`, `avond_wijzigen` | Een avond als `concept` aanmaken of wijzigen | `POST`/`PUT /api/beheer/lijsten` |
| `wijn_klaarzetten`, `wijn_wijzigen`, `wijn_weghalen` | Een wijn op een avond zetten, prijs en aantal wijzigen, of weghalen | `POST`/`PUT /api/beheer/wijnen` |
| `herken_bericht` | Velden uit een WhatsApp-bericht van Marc | `POST /api/beheer/herken` |
| `tekstvoorstellen` | Drie tekstvoorstellen bij een wijn | `POST /api/beheer/teksten` |
| `over_de_wijn` | Een tekst over de wijn van het web | `POST /api/beheer/over` |

- De tools die het taalmodel aanroepen, tellen mee voor de grens van 100 per dag in `tellers`.
- Niet in deze fase: het etiket lezen. Dat vraagt een foto uploaden via de MCP-server (een gebruikersbestand verwerken: een eigen risico, met grens op grootte en type). Kan later, als Claude de foto als base64 meegeeft.

### Fase 3: de avond (met bevestiging)

`aankondigen`, `op_tafel`, `veiling_starten`, `feed_bericht`, `nog_beschikbaar`, `onderweg`, `avond_sluiten`, elk met de tweestaps-bevestiging, plus `bevestig`. De tabel `bevestigingen` komt in deze PR.

### Fase 4: de wijnkaarten (na 30A, deel 2)

| Tool | Wat |
| --- | --- |
| `voorraad` | Alle wijnkaarten: naam, producent, jaargang, kleur, flessen, prijs, `geteldOp`, en op welke avonden hij staat. Met filters op kleur, land en "alleen wat er ligt" |
| `kaart` | Eén wijnkaart, volledig |
| `kaart_maken`, `kaart_wijzigen` | Een fles aan de voorraad toevoegen of wijzigen |
| `tel_opnieuw` | Het aantal flessen op een kaart rechtzetten; zet `geteldOp` |
| `wijn_klaarzetten` | Krijgt `kaartId` erbij, met prijs en aantal van de kaart, en de fout `te_weinig_flessen` |

### Fase 5: `prod`

- Mag van de regel "geen MCP-server met toegang tot `prod`" in `CLAUDE.md`: Aidan legde daar op 21 december 2026 een uitzondering vast voor deze server, omdat die geen AWS-inloggegevens gebruikt en niets over leden teruggeeft. De uitzondering geldt alleen zolang dat zo blijft. Een tool die toch leden of AWS-inloggegevens nodig heeft, vraagt eerst een nieuw besluit.
- Na Aidans ja, via een tag `v*`. Aidan draait de uitrol zelf.
- Het terugkeeradres en het domein voor `prod` apart nakijken, en de connector in claude.ai voor `prod` apart toevoegen, zodat duidelijk is of je op `test` of `prod` werkt (bijv. "Wijnclub" en "Wijnclub test").

## Tests per fase

- Domeintests in `tests/functions`: de vertaling van elke tool, de controle op groep en bereik, de privacytest, de bevestiging.
- Contracttests in `tests/contract`: JSON-RPC (`initialize`, `tools/list`, `tools/call`, fouten), en de schema's in `contract/mcp/`.
- Integratietests in `tests/integratie`: bij elke transactie die nieuw is (de bevestiging; de telling in fase 4).
- Een stacktest: de client van de web-app heeft geen OAuth, de client `Mcp` alleen `code` met PKCE en één terugkeeradres, de functie heeft geen rechten op `leden`.
- Geen browsertest: er komt geen scherm bij.

## Documenten, in dezelfde PR

- [Roadmap](../roadmap.md), onderwerp 31: per fase "gebouwd".
- [Bouwspecificatie](../bouwspecificatie.md): hoofdstuk 2 (`bevestigingen`), de API (`/mcp`, `/.well-known/oauth-protected-resource`), de tools, en hoofdstuk 8.
- [beveiliging.md](../beveiliging.md): B2 en E7 bijgewerkt voor de tweede client en het domein; de afweging dat beheergegevens naar Anthropic gaan.
- `README.md`: hoe je de connector in claude.ai toevoegt.

## Risico's

- **Claude doet iets wat je niet bedoelde.** Lees-tools zijn onschuldig; voorbereiden is terug te draaien; wat leden bereikt, gaat via de bevestiging. Kies in claude.ai niet "altijd toestaan" voor schrijf-tools.
- **Een gelekt token.** Een access token geeft een uur lang het beheer zonder leden. Rotatie van het refresh token, en een gebruiker uit `beheer` halen, sluit de toegang.
- **Prompt-injectie via wijnteksten.** Teksten van het web (`over`) en uit berichten komen in antwoorden terecht. Ze bevatten geen gegevens van leden, en acties die leden bereiken vragen een bevestiging, dus de schade blijft beperkt.
- **Twee wegen naar dezelfde regel.** Alleen als de MCP-handler echt de regels in `domein/` aanroept. De review toetst dat.

## Wine-next

Leg in wine-next vast, bij de keuze in playbook `fundament`: de MCP-server is een eis, met dezelfde tools, dezelfde schema's in `../wine/contract/mcp/` als meetlat, dezelfde bevestiging en dezelfde regel over leden. Wine-next kan de tools rechtstreeks uit de ene bron van regels en typen halen, zodat de MCP-laag daar niets dubbel heeft.

## Open punten

- Marcs ja (zie De poort vooraf).
- Eigen laag of de SDK `mcp` (fase 1).
- Het actuele terugkeeradres van claude.ai, en of de connector een publieke client zonder geheim aanneemt.
- Of `avond_sluiten` via MCP moet, of alleen via de taak op de eindtijd.
