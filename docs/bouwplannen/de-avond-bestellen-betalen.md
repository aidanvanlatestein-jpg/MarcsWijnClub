# Bouwplan: de avond, bestellen en betalen

Gemaakt op 30 november 2026. Dit plan bouwt week 5 van de [planning](../../pilotplan-marcs-wijnclub.md#planning): de avond van aankondigen tot sluiten, bestellen met de houdtijd van 15 minuten, meteen betalen via Mollie in testmodus, de bon laten vervallen, en de web-app die dit echt doet in plaats van het na te spelen. De regels staan al in de [bouwspecificatie](../bouwspecificatie.md): hoofdstuk 2 (tabellen), 3 (levensloop) en 5 (aanroepen). Het meeste van `domein/bestelling.py` is gebouwd en getest. Dit plan voert die regels uit.

Het plan had drie delen. Elk deel is een eigen sessie in een eigen worktree en een eigen PR, en ze komen na elkaar. Is een deel gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dat deel uit dit bestand. Na deel 3 verdwijnt het hele bestand.

Deel 1, de avond, en deel 2, bestellen en betalen, zijn gebouwd op 17 december 2026. De feiten staan in de bouwspecificatie: Nagezocht op 17 december 2026 in hoofdstuk 1, Zo staat de avond in de code en Zo staan bestellen en betalen in de code in hoofdstuk 3, de aanroepen in hoofdstuk 5, Wat er nu draait, en hoofdstuk 8. Alleen deel 3 staat nog hieronder.

| Deel | Wat | Na |
| --- | --- | --- |
| 3 | De web-app aan de API: pollen, bestellen, betalen, de bon, je bestellingen, Marcs knoppen op de avond | Deel 2, inloggen en leden en profiel (alle drie gebouwd) |

De veiling (week 6) valt erbuiten, net als meldingen, namens een lid, afleveren en de signalen (week 7). Elk krijgt een eigen plan.

## Gekozen op 30 november 2026

Aidan bevestigde er vier op 30 november 2026: Mollie zonder pakket, het adres van de site in SSM, eerder beginnen en de foutcodes van hoofdstuk 5. Alle keuzes zijn gebouwd in deel 1 en 2 en staan nu in de bouwspecificatie.

## Voorwaarde en vooraf

- **Aidan doet dit zelf, niet de bouwsessie:**
  - De testsleutel van Mollie (`test_…`) als platte tekst in Secrets Manager zetten, onder `wijnclub/test/mollie-api-sleutel`. In `prod` komt nooit een testsleutel, en in `test` nooit een live-sleutel; `mollie.py` weigert een sleutel met het verkeerde begin. De sleutel komt nergens in de repository, het logboek of de chat.
  - De uitrol naar `test` en de proef met de testbetaalpagina van Mollie (zie Controleren). Geen `cdk deploy` vanuit de bouwsessie.

## Deel 3: de web-app aan de API

Deel 2, inloggen (`api.ts`, `apiBron`) en leden en profiel (de bevestiging van 18 jaar, anders geeft bestellen `403`) zijn gebouwd.

- **`apiBron`** krijgt `aanbod`, `bestel`, `startBetaling`, `mijnBestellingen` en de bon (`bestelling`, `terug`). De voorbeeldbron blijft de standaard; de vlag in `config.json` kiest.
- **Pollen:** elke 3 seconden zolang `document.visibilityState` `visible` is, met `sinds` het `tijdstip` van de laatste rij. De app laat rijen vallen waarvan ze de `tijdstipId` al kent. Bij terugkomst in de app vraagt ze meteen. Eén plek, een hook `usePollen`.
- **Betalen:** na `201` stuurt de app het lid naar `betaalUrl`, met `window.location.assign`. Op `#/bon/{id}` roept ze één keer `terug` aan en vraagt ze daarna elke 3 seconden de status, tot die niet meer `open` is of er 2 minuten voorbij zijn. Daarna toont ze open met Betaal, betaald, niet betaald of vervallen, zoals het prototype nu.
- **Fouten** toont de app in de je-vorm, met de bestaande meldingen. `uitverkocht` noemt welke wijn op is.
- **Marcs knoppen op de avond** gaan via de bron: begin de avond, zet op tafel, een bericht, sluit de avond, een nieuwe wijn klaarzetten, de avond wijzigen. Het scherm om een avond te plannen is niet getekend in design-v4. Gebruik wat het prototype heeft (`wijzigLijst`) en bouw geen nieuw scherm.
- `bestelduur` meten van het openen van het aanbod tot de tik op Betaal, en meesturen.
- **Tests:** vitest voor `usePollen` (zichtbaar en onzichtbaar, dubbele rijen) en de bon na terugkomst. In `tests/web` de stroom bestellen, betalen, terug en betaald, met de API onderschept door Playwright, in Chromium en WebKit op telefoonformaat. De bestaande browsertests blijven tegen de voorbeeldbron draaien.

## Documenten, in dezelfde PR

- [bouwspecificatie.md](../bouwspecificatie.md): hoofdstuk 5 (De gegevensbron) en hoofdstuk 8 (de rij van de web-app op Gebouwd).
- Haal dit bestand weg.

## Niet in dit plan

- De veiling: openen, bieden, de hamer, de taken op `veilingBegin` en `eindtijd`, en `veiling_loopt` (week 6, een eigen plan).
- Meldingen en e-mail: `aankondiging`, `begin`, `nog-beschikbaar`, de herinnering na 24 uur en het bericht aan Marc (week 7).
- Namens een lid, de betaallink, afleveren, de afleverlijst en "ik ben onderweg" (week 7).
- De signalen en "Vraagt aandacht" (week 7).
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

Deel 2 bewees zijn vangnetten op 17 december 2026: de prijs uit de aanvraag, de voorwaarde op `opTafelSinds` weg, de laatste fles zonder `opSinds`, autorisatie weg van een andere route dan de melding, een `lidId` in een tijdlijnrij en een `id` zonder patroon naar Mollie lieten elk een test falen.

**Na de uitrol door Aidan, in `test` (voor deel 2, nog te doen):** zet de testsleutel in Secrets Manager, zet een wijn op tafel, bestel hem en betaal op de testbetaalpagina. Kijk daarbij ook hoe je op die pagina een status kiest; dat staat niet letterlijk in de documentatie van Mollie:

1. met `paid`: de bon wordt betaald, en "een lid nam" staat in de feed;
2. met `failed`: de bon blijft open en je kunt opnieuw betalen;
3. zonder betalen: na 15 minuten vervalt de bon en komt de voorraad terug.

## Parallel met andere worktrees

Deel 3 raakt `bron.ts`, `staat.tsx`, de schermen voor leden, `Beheer.tsx` en `tests/web`. Niet tegelijk met ander werk in `Beheer.tsx`; de brede indeling staat onderaan `app.css`, onder "Beheer, breed".
