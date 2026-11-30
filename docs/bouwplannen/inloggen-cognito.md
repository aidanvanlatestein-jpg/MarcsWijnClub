# Bouwplan: inloggen via Cognito in de web-app

Gemaakt op 30 november 2026. Dit plan laat de web-app echt inloggen via Cognito, met een code per e-mail, zoals hoofdstuk 6 van de [bouwspecificatie](../bouwspecificatie.md) beschrijft. Het zet eerst de authstack en de headers van CloudFront dicht, en legt dan de basis voor de echte API-bron: elke aanroep gaat met het token mee. Het plan is bedoeld voor een eigen sessie in een eigen worktree.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

## Wat al bestaat

- **De authstack** ([auth_stack.py](../../infra/wijnclub_infra/auth_stack.py)): een gebruikerspool op Essentials met `EMAIL_OTP`, zelf aanmelden uit, de groep `beheer`, en een client met `USER_AUTH`. Het access- en id-token zijn een uur geldig, het refresh-token een jaar, en intrekken staat aan.
- **De API** ([api_stack.py](../../infra/wijnclub_infra/api_stack.py)): elke route vraagt standaard een geldig token van die client. [antwoord.py](../../functions/wijnclub/antwoord.py) haalt het lid en de groepen uit het token.
- **`config.json`** naast de web-app, met `regio`, `userPoolId`, `clientId` en `api`.
- **De schermen** in [Welkom.tsx](../../app/src/schermen/Welkom.tsx): e-mailadres, de code uit de mail en 18 of ouder (design-v4, 01 tot en met 03). Nu nagebootst: elke code van zes cijfers werkt.

## Gekozen op 30 november 2026

- **De web-app praat met Cognito via de officiële client** `@aws-sdk/client-cognito-identity-provider`, niet via Amplify en niet met eigen protocolcode. Wij schrijven alleen de stappen van het scherm en het bewaren.
- **Het refresh-token staat in `localStorage`; het access- en id-token alleen in het geheugen.** Een lid blijft zo een jaar ingelogd. Daar hoort een strenge Content-Security-Policy bij (punt B6), die eerst komt. Dit beantwoordt punt C1 in [beveiliging.md](../beveiliging.md).

## Voorwaarde en vooraf

- **De naden zijn gebouwd** (zie De gegevensbron in hoofdstuk 5 van de [bouwspecificatie](../bouwspecificatie.md)): `bron.ts` en de vlag `apiAan` in `config.json` die de API aanzet. Zolang die vlag uit staat, blijft het nagebootste inloggen zoals nu, zodat de uitgerolde test-site voorbeeldgegevens blijft tonen.
- **Aidan doet dit zelf, niet de bouwsessie:**
  - In `test` één of twee gebruikers aanmaken in Cognito met zijn eigen e-mailadres (plus-adressen mogen), één in de groep `beheer`. Die adressen komen nergens in de repository.
  - Zolang SES in de proefomgeving staat, kan Cognito alleen mailen naar geverifieerde adressen. Verifieer de adressen van de testgebruikers in SES.

## 1. De authstack dichtzetten (B1, B2)

- **B2:** `disable_o_auth=True` op de client. De app gebruikt geen OAuth, en zonder OAuth kan er ook geen inlogpagina met een terugkeeradres misbruikt worden.
- **B1:** wachtwoord als eerste factor uit, in beide omgevingen.
  - Ga eerst na of Cognito een gebruikerspool zonder `PASSWORD` als toegestane eerste factor accepteert. Accepteert hij dat niet, dan blijft het staan, met de maatregelen uit B1: leden zonder bruikbaar wachtwoord, een streng wachtwoordbeleid, en een stacktest die vastlegt wat er geldt.
  - Probeer met een testgebruiker of een gebruiker die zonder wachtwoord is aangemaakt, kan inloggen met een code. Schrijf de uitkomst in de bouwspecificatie; het uitnodigen van leden bouwt erop.
- Stacktests in `tests/infra/test_stacks.py`: OAuth uit, alleen de stroom `USER_AUTH`, zelf aanmelden uit, `EMAIL_OTP` toegestaan, intrekken aan, en de geldigheid van de tokens.

## 2. De headers van CloudFront (B6)

- Een eigen `ResponseHeadersPolicy` in [web_stack.py](../../infra/wijnclub_infra/web_stack.py) in plaats van `SECURITY_HEADERS`, met dezelfde beveiligingsheaders plus:
  - **Content-Security-Policy:**
    - `default-src 'self'`, `script-src 'self'` en `style-src 'self'`;
    - `img-src 'self' blob: data:`, voor de foto die Marc kiest;
    - `connect-src 'self'` plus alleen `https://cognito-idp.<regio>.amazonaws.com`, en de bucket voor uploads als het [etiket](etiket-lezen.md) al gebouwd is;
    - `frame-ancestors 'none'`, `base-uri 'self'` en `form-action 'self'`;
    - geen `'unsafe-inline'` en geen `'unsafe-eval'`.
  - **Permissions-Policy:** `camera=(self)`, `microphone=(self)`, en de rest uit.
- Dezelfde policy op `/api/*`.
- Controleer dat de build van Vite geen inline script nodig heeft. Een lettertype uit `@fontsource` komt van de eigen herkomst.
- **Browsertest:** de bestaande browsertests in `tests/web` draaien met deze CSP als header op de testserver, en falen bij een overtreding in de console. Zo breekt een latere wijziging de CSP niet ongemerkt.
- Stacktest: de CSP staat op beide gedragingen en bevat geen `unsafe-`.

## 3. `app/src/inloggen.ts`

Alle omgang met Cognito en tokens op één plek, met een client die de tests kunnen vervangen.

- **Pakket:** `@aws-sdk/client-cognito-identity-provider` op een vaste versie, de nieuwste die minstens twee weken oud is. Meld bekende kwetsbaarheden in de PR. Importeer alleen de client en de vier commando's hieronder, zodat de bundel klein blijft. Zet de groei van de bundel in de PR.
- **`vraagCode(email)`:** `InitiateAuth` met `AuthFlow: USER_AUTH`, `USERNAME` en `PREFERRED_CHALLENGE: EMAIL_OTP`. De `Session` blijft in het geheugen. Bestaat het adres niet, dan gaat het scherm toch naar de stap met de code. `prevent_user_existence_errors` staat al aan, dus de app verraadt niet wie lid is.
- **`bevestigCode(code)`:** `RespondToAuthChallenge` met `EMAIL_OTP` en `EMAIL_OTP_CODE`. Bij succes:
  - het refresh-token naar `localStorage`, onder één vaste sleutel;
  - het access- en id-token alleen in het geheugen.
- **`ververs()`:** bij het openen van de app, en als het access-token binnen 5 minuten verloopt of de API `401` geeft: `InitiateAuth` met `REFRESH_TOKEN_AUTH`. Mislukt dat, dan is het lid uitgelogd. Gebruik een rotatie van het refresh-token als Cognito die op deze client geeft; zo niet, noteer dat.
- **`uitloggen()`:** `RevokeToken` en de sleutel uit `localStorage`. Lukt het intrekken niet, bijvoorbeeld zonder netwerk, dan toch lokaal uitloggen.
- **`isBeheer()`:** leest `cognito:groups` uit het id-token, alleen om het beheer te tonen. De API blijft de groep zelf controleren.
- **Fouten:**
  - een verkeerde of verlopen code: "Deze code klopt niet of is verlopen. Vraag een nieuwe aan.";
  - te veel pogingen: "Even wachten, probeer het over een paar minuten opnieuw.";
  - alle andere fouten algemeen.

  Nooit de foutcode van Cognito op het scherm, en nooit een token of e-mailadres in de console.
- **iPhone:** een app op het beginscherm heeft een eigen opslag. Een lid logt daar dus één keer opnieuw in. Zet dat in de bouwspecificatie.

## 4. De schermen

- [Welkom.tsx](../../app/src/schermen/Welkom.tsx):
  - "Stuur mij een code" roept `vraagCode` aan;
  - zes cijfers roepen `bevestigCode` aan, en het scherm gaat pas verder als Cognito ja zegt;
  - "Opnieuw sturen" vraagt een nieuwe code;
  - tijdens het wachten is de knop bezig, en een fout staat in de je-vorm onder het veld.
- **De stap 18 of ouder** blijft zoals hij is. Opslaan hoort bij `PUT /api/mijn/profiel`; zie Niet in deze sessie. Tot dan onthoudt de app die stap per toestel.
- **Bij het openen:** heeft de app een refresh-token, dan ververst ze het en gaat ze meteen naar binnen. Anders opent het inloggen. Een diepe link, zoals `#/wijn/…` uit een melding, opent na het inloggen alsnog.
- **Het beheer** staat alleen open als `isBeheer()` ja zegt. In het nagebootste prototype blijft het zoals nu.
- **Uitloggen** staat waar het prototype het nu nabootst. Met de vlag aan roept het `uitloggen()` aan.
- **Het lid in de staat:** met de vlag aan komt het lid uit het token, niet uit `staat.tsx`.

## 5. De API met het token: `app/src/api.ts`

- **`vraag(pad, opties)`:** een `fetch` naar `config.api` met `Authorization: Bearer <access-token>`. Bij `401` één keer verversen en opnieuw proberen; daarna uitloggen. Een fout van de API komt terug in de vorm uit het contract (`fout`, `bericht`).
- **De API-bron bestaat al** (`maakApiBron` in `bron.ts`, sinds 30 november 2026) met `herken`, een vervangbare `fetch` en een optie `token`. Geef hem in `staat.tsx` het access-token uit `inloggen.ts` mee, en laat `post()` voortaan `vraag()` gebruiken voor het verversen bij `401`. In deze sessie komt `aanbod()` erbij (`GET /api/aanbod` bestaat al). De andere methoden geven al een fout uit het contract tot hun route er is. De keuze tussen voorbeeldbron en API-bron blijft op één plek, met de vlag.
- **Het etiket:** is het [etiket](etiket-lezen.md) al gebouwd, dan krijgt `apiBron.leesEtiket()` hier zijn drie stappen: link vragen, uploaden en lezen. Anders volgt dat in dat plan.

## 6. Tests

- **vitest, met een nagebootste client:**
  - code vragen, een goede code, een verkeerde code, te veel pogingen;
  - verversen bij het openen, bij een verlopen access-token en na een `401`;
  - uitloggen met en zonder netwerk;
  - `isBeheer()`.

  Controleer ook dat er nooit iets anders dan het refresh-token in `localStorage` komt.
- **Browsertest** in `tests/web`, met de aanroepen naar Cognito onderschept door Playwright, zonder AWS: inloggen in drie stappen, een verkeerde code, opnieuw openen en ingelogd blijven, en uitloggen. Doe dat in Chromium en WebKit, op telefoonformaat, met de CSP van stap 2.
- **De handmatige proef tegen `test`** komt na een uitrol door Aidan: inloggen met een echte code, een uur wachten of het token handmatig laten verlopen, en uitloggen. Daarna geeft de rooktest in `tests/smoke` met een token `200` op `GET /api/aanbod`. Dat token komt uit de handmatige proef en staat nooit in een bestand.

## 7. Documenten, in dezelfde PR

- [bouwspecificatie.md](../bouwspecificatie.md):
  - Hoofdstuk 6: de client van Cognito in de web-app, waar de tokens staan, verversen, uitloggen met intrekken, de iPhone op het beginscherm, en de uitkomst van B1.
  - Hoofdstuk 7: `inloggen.ts`, `api.ts`, en het pakket met versie in de tabel Afhankelijkheden.
  - Hoofdstuk 8: de regel "echt inloggen via Cognito" deels op "Gebouwd".
  - Hoofdstuk 10: de stand van de eisen voor de telefoon die het inloggen raken.
- [beveiliging.md](../beveiliging.md): B1, B2, B6 en C1 afvinken met wat er gebouwd is. B3 blijft open; zie hieronder.
- Verwijder dit bouwplan.

## Niet in deze sessie

- **Leden uitnodigen en het profiel** met de bevestiging van 18 jaar: zie het [bouwplan](leden-en-profiel.md). Tot dan maakt Aidan testgebruikers aan.
- **B3:** een tweede factor of een korter refresh-token voor `beheer`. Dat vraagt een tweede client of een passkey, en wacht op het eigen domein ([roadmap, onderwerp 22](../roadmap.md)).
- Het eigen domein en een eigen afzender voor de mail met de code (onderwerp 13).
- De andere methoden van de API-bron. Die volgen per route.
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

Kijk in het sjabloon:

- of de client geen OAuth-stromen meer heeft;
- of de CSP op beide gedragingen van CloudFront staat;
- of de eerste factoren in de gebruikerspool zijn wat de bouwspecificatie zegt.

## Parallel met andere worktrees

Dit plan raakt `auth_stack.py`, `web_stack.py`, `tests/infra/test_stacks.py`, `tests/web`, `Welkom.tsx`, `App.tsx`, `staat.tsx`, `bron.ts`, `app/package.json` en de bouwspecificatie.

- **Na** de naden voor de koppeling. Het bouwt op `bron.ts` en de vlag.
- **Niet tegelijk met** ander werk aan de stacks (het etiket), aan `bron.ts`, of aan de browsertests.
- **Wel tegelijk met** werk dat alleen `functions/` of `domein/` raakt zonder `infra/`, zoals bouwplan 16A.
