# Bouwplan: leden uitnodigen en het profiel

Gemaakt op 30 november 2026. Dit plan bouwt wat na het inloggen nog ontbreekt:

- Marc nodigt een lid uit, houdt het afleveradres bij en verwijdert een lid;
- een lid bevestigt bij de eerste login dat het 18 jaar of ouder is, en gaat akkoord met de voorwaarden.

De regels staan in de [bouwspecificatie](../bouwspecificatie.md): de tabel `leden` in hoofdstuk 2, de aanroepen in hoofdstuk 5 en de rechten in hoofdstuk 6. Het plan is bedoeld voor een eigen sessie in een eigen worktree.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

## Voorwaarde en vooraf

- **Inloggen via Cognito is gebouwd** (hoofdstuk 6 van de [bouwspecificatie](../bouwspecificatie.md)): `inloggen.ts`, `api.ts` en de API-bron. Dit plan gebruikt ook de uitkomst van punt B1 daar: `AdminCreateUser` zonder `TemporaryPassword` maakt een gebruiker zonder wachtwoord, met de status `CONFIRMED`, die een code krijgt (nagegaan in `test` op 7 december 2026). Geef nooit een `TemporaryPassword` mee: een gebruiker met een tijdelijk wachtwoord kon niet inloggen met een code. Stap 2 klopt dus zoals hij staat.
- **Aidan doet dit zelf, niet de bouwsessie:** zolang SES in de proefomgeving staat, kan het alleen mailen naar geverifieerde adressen. Test met zijn eigen adressen (plus-adressen mogen). Die komen nergens in de repository.
- **De eerste echte uitnodiging** wacht op het eigen domein en een eigen afzender (roadmap, onderwerp 13), zoals het plan zegt. Tot dan gaat de mail van het losse geverifieerde adres.

## Gekozen op 30 november 2026

**De uitnodiging is een eigen mail via SES, niet de mail van Cognito.** De mail van Cognito moet een tijdelijk wachtwoord bevatten, terwijl leden met een code inloggen. Cognito maakt de gebruiker dus aan zonder iets te sturen (`MessageAction: SUPPRESS`), en de functie stuurt een korte mail. Die bevat:

- de link naar de app;
- de zin "Log in met dit e-mailadres, je krijgt dan een code";
- geen wachtwoord en geen code.

Dit wijkt af van "Cognito stuurt de uitnodiging" in hoofdstuk 5; pas dat aan in deze PR.

## 1. Regels: `domein/leden.py`

Zonder AWS, met tests. Gebruik in tests alleen verzonnen leden, zoals `lid-1` en `Voorbeeldstraat 1`.

- **`controleer_uitnodiging()`:**
  - naam verplicht, hoogstens 80 tekens, zonder regeleinden;
  - een geldig e-mailadres, in kleine letters;
  - `volwassen` moet `true` zijn: Marc bevestigt dat het lid 18 jaar of ouder is;
  - een adres mag erbij.
- **`controleer_adres()`:** straat met huisnummer (hoogstens 100 tekens, met minstens één cijfer), een Nederlandse postcode, die de regel opslaat als `1234 AB`, en plaats (hoogstens 60 tekens). Leeg betekent het adres wissen.
- **`controleer_profiel()`:** alleen `naam`, `telefoon`, `leveringVoorkeur` (`brengen` of `halen`), `adres`, en de bevestiging van 18 jaar met `voorwaardenVersie`. Het lid kan nooit zelf wijzigen:
  - `email`;
  - `uitgenodigdOp`;
  - `volwassenVolgensMarc`;
  - `eersteLoginOp`.
- **`VOORWAARDEN_VERSIE`:** één constante, ook in de web-app. Een bevestiging met een andere versie geeft `400`.
- **`mag_bestellen(lid)`:** alleen met `volwassenBevestigdOp` en de huidige `voorwaardenVersie`. De handlers voor bestellen en bieden gebruiken deze regel zodra ze er zijn. Zet dat in de bouwspecificatie.
- **De gedeelde regels.** Zet de gevallen voor postcode en adres in `tests/gedeeld/regels.json`, zodat de web-app een adres op dezelfde manier controleert.

## 2. Uitnodigen: `POST /api/beheer/leden`

`handlers/leden.py`, alleen voor `is_beheer()`:

1. `controleer_uitnodiging()`, anders `400`.
2. `AdminCreateUser` met het e-mailadres, `email_verified` op `true` en `MessageAction: SUPPRESS`. Bestaat het adres al, dan `409` met `al_lid`.
3. Een rij in `leden` met `lidId` gelijk aan de `sub` die Cognito teruggeeft, met `uitgenodigdOp`, `volwassenVolgensMarc` en eventueel het adres. Schrijf alleen als de rij nog niet bestaat. Mislukt het schrijven, dan `AdminDeleteUser` en een algemene fout, zodat er geen gebruiker zonder rij blijft staan.
4. De mail via SES, naar het patroon hierboven. Mislukt de mail, dan toch `201`, met `uitnodigingVerstuurd: false`. Marc kan hem opnieuw sturen.

**Opnieuw uitnodigen.** `POST /api/beheer/leden/{lidId}/uitnodiging` stuurt dezelfde mail opnieuw en zet `uitgenodigdOp`. Dit is een nieuwe aanroep, voor het signaal `niet-ingelogd` uit hoofdstuk 3; zet hem in hoofdstuk 5.

**De tekst van de mail.** Neutraal, in de je-vorm, uit naam van de club en niet in Marcs woorden. Marc keurt de tekst goed vóór de eerste echte uitnodiging. Tot dan is hij als voorbeeld gemarkeerd, net als de andere voorbeeldteksten.

## 3. Bijhouden en verwijderen

- **`GET /api/beheer/leden`:** per lid `lidId`, naam, e-mail, of er een adres is, `uitgenodigdOp` en of het lid al ingelogd heeft. Het adres zelf staat er niet in. Een lijst van 120 leden in één `Scan` is genoeg.
- **`PUT /api/beheer/leden/{lidId}/adres`:** `controleer_adres()`, dan zetten of wissen. Een onbekend lid geeft `404`.
- **`DELETE /api/beheer/leden/{lidId}`:**
  1. Is het lid zelf in de groep `beheer`, dan `409`. Marc verwijdert zichzelf of de bouwer niet per ongeluk.
  2. Eerst de toegang weg: `AdminUserGlobalSignOut`, dan `AdminDeleteUser`. Een gebruiker die al weg is, telt als gelukt.
  3. Dan de rij in `leden`, en de rijen in `weergaven` en `tikken` als die tabellen er al zijn.
  4. Bestellingen en biedingen blijven staan, zoals hoofdstuk 5 zegt.

  Herhalen mag: elke stap kan nog eens zonder schade.
- **Na het verwijderen:** een access-token blijft nog tot een uur geldig. Elke aanroep die het lid uit `leden` leest, geeft dan `403` met `geen_lid`. Zo is een verwijderd lid direct buiten.
- **Gebruikersnaam en `sub`.** Ga na of de admin-aanroepen van Cognito de `sub` als gebruikersnaam aannemen in een gebruikerspool met het e-mailadres als naam. Zo niet, dan gebruiken ze het e-mailadres uit `leden`.

## 4. Het profiel: `GET` en `PUT /api/mijn/profiel`

`handlers/profiel.py`. Het lid komt altijd uit het token (`lid_id()`); er is geen `lidId` in het pad of de aanvraag.

- **Zonder rij in `leden`:** `403` met `geen_lid`. Dat geldt voor een verwijderd lid, en voor een gebruiker die buiten de app om is aangemaakt.
- **`GET`:** het eigen profiel, met het adres. De eerste aanroep zet `eersteLoginOp`, alleen als die er nog niet is.
- **`PUT`:** `controleer_profiel()`, dan alleen de toegestane velden.
  - Met `volwassen: true` en de huidige `voorwaardenVersie` zet de app `volwassenBevestigdOp`, `voorwaardenVersie` en `voorwaardenGeaccepteerdOp`.
  - Met `volwassen: false` verandert er niets. De web-app toont dan dat het lid niet kan bestellen of bieden.
- **Logboek:** alleen of het lukte en welke velden wijzigden, nooit de waarden.

## 5. De stack

- **Functie `leden`, voor de vier aanroepen van beheer:**
  - in Cognito alleen `AdminCreateUser`, `AdminDeleteUser`, `AdminUserGlobalSignOut` en `AdminListGroupsForUser`, alleen op deze gebruikerspool;
  - lezen en schrijven in `leden`, en verwijderen in `weergaven` en `tikken` als die er zijn;
  - `ses:SendEmail`, alleen vanaf het afzenderadres, met de voorwaarde `ses:FromAddress`.
- **Functie `profiel`:** lezen en schrijven in `leden`, verder niets. Geen rechten in Cognito.
- **Omgevingsvariabelen:** de id van de gebruikerspool, het afzenderadres en het adres van de site voor de link. Het adres van de site kent de API-stack nog niet, want CloudFront komt later. Bij het etiket is de bucket voor uploads in de webstack gezet, met een vaste naam die de API-stack zelf opbouwt (Uploads zijn een risico in hoofdstuk 5 van de [bouwspecificatie](../bouwspecificatie.md)). Voor het adres van CloudFront kan dat niet: dat kiest AWS. Kies hier het adres als CDK-context, of een eigen domein.
- **Stacktests in `tests/infra/test_stacks.py`:**
  - `profiel` heeft geen rechten in Cognito of SES;
  - `leden` heeft alleen de vier admin-acties op de eigen pool, en SES met de voorwaarde op de afzender;
  - alle routes vragen een token.

## 6. De web-app

- **`bron.ts`:** `profiel()`, `bevestigVolwassen(ja)`, `leden()`, `nodigUit()`, `nodigOpnieuwUit()`, `zetAdres()` en `verwijderLid()`. Allemaal in de voorbeeldbron, met de verzonnen leden uit `voorbeeld.ts`, en in de API-bron.
- **[Welkom.tsx](../../app/src/schermen/Welkom.tsx), stap 3:**
  - na de code vraagt de app het profiel op. "Welkom, …" gebruikt de naam uit het profiel;
  - heeft het lid de huidige voorwaarden al bevestigd, dan slaat de app de stap over;
  - Ja roept `bevestigVolwassen(true)` aan;
  - Nee toont dat het lid niet kan bestellen of bieden, met uitloggen. Design-v4 tekent dat niet: volg de stijl van scherm 03.
- **`#/beheer/leden`, nieuw.** Design-v4 tekent dit scherm niet: volg de stijl van het dichtstbijzijnde V4-scherm voor beheer.
  - De lijst met leden, en wie nog niet ingelogd heeft.
  - Uitnodigen met naam, e-mail en een verplicht vinkje "18 jaar of ouder". Een adres mag erbij.
  - Opnieuw uitnodigen, en het adres wijzigen.
  - Verwijderen met een bevestiging die zegt dat het niet terug te draaien is, zoals punt I11 bij het sluiten van de avond.
- **Namens een lid** gebruikt `leden()` in plaats van `voorbeeldLeden` zodra de API-bron aan staat.

## 7. Tests

- **`domein/leden.py`:**
  - elke grens;
  - postcodes met en zonder spatie, en in kleine letters;
  - een profiel dat `email` of `volwassenVolgensMarc` probeert te zetten;
  - een verkeerde `voorwaardenVersie`;
  - `mag_bestellen()`.
- **Handlers, met de `Stubber` van `botocore` voor Cognito en SES:**
  - geen beheer;
  - een lid dat al bestaat;
  - het schrijven van de rij mislukt, en de gebruiker wordt weer verwijderd;
  - de mail mislukt;
  - verwijderen van een lid in `beheer`;
  - verwijderen dat halverwege stopt en opnieuw draait;
  - het profiel zonder rij;
  - `eersteLoginOp` wordt maar één keer gezet.
- **De integratietests** in `tests/integratie`, tegen DynamoDB in het geheugen: het voorwaardelijk schrijven bij uitnodigen, en het zetten van `eersteLoginOp`.
- **vitest:** stap 3 overslaan, Ja en Nee, en het formulier van uitnodigen, dat zonder vinkje niet verstuurd kan worden.
- **Browsertest** in `tests/web`, met de voorbeeldbron: uitnodigen, adres wijzigen en verwijderen met bevestiging, op telefoonformaat.

## 8. Documenten, in dezelfde PR

- [bouwspecificatie.md](../bouwspecificatie.md):
  - Hoofdstuk 5: de uitnodiging via SES in plaats van Cognito, `POST /api/beheer/leden/{lidId}/uitnodiging`, `409` met `al_lid` en `403` met `geen_lid`, en `uitnodigingVerstuurd`.
  - Hoofdstuk 6: `MessageAction: SUPPRESS`, de volgorde bij verwijderen, en `mag_bestellen()`.
  - Hoofdstuk 7: de nieuwe bestanden in de boom.
  - Hoofdstuk 8: wat gebouwd is. De routetabel: `#/beheer/leden` gebouwd.
- [design-v4/DESIGN.md](../../design-v4/DESIGN.md): het scherm Leden en "nee bij 18 jaar" onder wat het prototype zelf tekent.
- Verwijder dit bouwplan.

## Niet in deze sessie

- Het scherm waarin een lid zelf zijn adres invult of wijzigt. De aanroep bestaat dan wel; design-v4 tekent het scherm niet.
- Meldingen en hun abonnementen op het lid.
- Het signaal `niet-ingelogd` (stap A van onderwerp 19). Dit plan legt alleen de gegevens vast die het nodig heeft.
- Het eigen domein en de eigen afzender (onderwerp 13).
- De juridische toets van de bevestiging van 18 jaar en de tekst van de voorwaarden.
- Uitrollen. Geen `cdk deploy`.

## Controleren

```bash
source .venv/bin/activate && pytest
```

```bash
cd app && npm ci && npm test && npm run build
```

```bash
cd infra && npx aws-cdk@2.1149.0 synth -c afzender_email=noreply@voorbeeld.nl
```

Kijk in het sjabloon of `profiel` geen rechten in Cognito heeft, en of `leden` alleen de vier admin-acties op de eigen pool heeft en SES alleen vanaf de afzender.

## Parallel met andere worktrees

Dit plan raakt `infra/` (`api_stack.py`, misschien `config.py`), `tests/infra/test_stacks.py`, `functions/wijnclub/handlers/`, `domein/leden.py`, `tests/gedeeld/regels.json`, `Welkom.tsx`, `Beheer.tsx`, `bron.ts`, `voorbeeld.ts` en de route `#/beheer/leden`.

- **Na** het inloggen via Cognito.
- **Na** beheer op de pc, gebouwd op 17 december 2026 (bouwspecificatie M1, en `design-v4/DESIGN.md`, "Breed scherm, alleen beheer"). Zet `#/beheer/leden` in het zijmenu (`BeheerMenu.tsx`, één regel) en bouw het scherm ook voor de brede schil: op een breed scherm een tabel, in CSS onder `.app.beheer` binnen `@media (min-width: 900px)`.
- **Niet tegelijk met** ander werk aan de stacks, aan `bron.ts`, aan `Welkom.tsx` of aan `Beheer.tsx`. Dat geldt ook voor het etiket en bouwplan 24. Bouwplan 16A (kenmerken per wijn) is gebouwd en verdwenen.
- **Wel tegelijk met** werk dat alleen `domein/` met een eigen bestand raakt.
