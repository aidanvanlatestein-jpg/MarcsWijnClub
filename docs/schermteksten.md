# Schermteksten

Dit document legt de vaste teksten van de web-app vast, per scherm: koppen, labels, knoppen, statuszinnen, meldingen, foutmeldingen, lege toestanden, plaatshouders en teksten voor schermlezers. De teksten zijn op 30 november 2026 letterlijk overgenomen uit `app/src`; er is niets verbeterd of bijgeschreven. Bij een verschil wint het plan (`pilotplan-marcs-wijnclub.md`) op functie; pas dit document dan aan in dezelfde wijziging. Veel teksten toont de app in hoofdletters via de stylesheet; hier staan ze zoals ze in de code geschreven zijn. Teksten in de stem van Marc en alle voorbeeldinhoud uit `app/src/voorbeeld.ts` staan hier niet; op die plekken staat een regel die zegt wat voor inhoud er komt.

Variabele delen staan tussen punthaken:

| Plaatshouder | Betekenis | Voorbeeld van de vorm |
| --- | --- | --- |
| `<naam>` | Naam van een lid, of de naam van een wijn als dat erbij staat | |
| `<jaargang>`, `<’jj>` | Jaargang voluit, of kort met apostrof | 2022, ’22 |
| `<korte naam>` | De korte naam van een wijn (`korteNaam`), anders de volle naam | |
| `<eerste woord>` | Het eerste woord van de naam van een wijn | |
| `<roepnaam>`, `<ROEPNAAM>` | Het eerste woord van de korte naam, in kleine letters of in hoofdletters | |
| `<aantal>`, `<partij>`, `<voorraad>`, `<minuten>`, `<nummer>` | Een heel getal | 3 |
| `<aantal flessen>` | Getal met het woord erbij: `1 fles` of `<aantal> flessen` | 2 flessen |
| `<bedrag>` | Euroteken, harde spatie en het bedrag met centen | € 11,50 |
| `<bedrag-heel>` | Als `<bedrag>`, maar zonder centen als die nul zijn | € 340 |
| `<tijd>` | Uren en minuten, Nederlandse tijd | 19:30 |
| `<weekdag>`, `<WEEKDAG>` | Dag van de week voluit | dinsdag |
| `<weekdag> <tijd>` | Dag en tijd | zondag 20:00 |
| `<datum lang>` | Weekdag, dag en maand voluit | dinsdag 19 november |
| `<Dag datum>` | Weekdag met hoofdletter, dag en korte maand | Dinsdag 19 nov |
| `<korte datum>` | Korte weekdag, dag en korte maand | di 19 nov |
| `<tijdvak>` | `<Weekdag> tussen <tijd> en <tijd>` | Donderdag tussen 18:00 en 20:00 |
| `<kort tijdvak>` | Korte weekdag en uren | do 18-20 |
| `<bonnummer>` | Vier cijfers | 0147 |
| `<adres>` | Straat en plaats van het lid | |

## Inloggen

Bron: `app/src/schermen/Welkom.tsx`. Route: `#/welkom`. Wie niet is ingelogd, ziet dit scherm op elke route behalve beheer.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Woordmerk | Zie Gedeelde onderdelen | |
| aria-label voortgangsbalk | Stap | Waarde 1 tot en met 3 |
| Tekst naast het portret | Marc heeft je uitgenodigd voor zijn wijnclub. | Stap 1, e-mailadres |
| Label van het veld | Welk e-mailadres gaf je aan Marc? | Stap 1 |
| Veld, vooraf ingevuld | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Het e-mailadres van het verzonnen lid | Stap 1, alleen in het prototype |
| Hoofdknop | Stuur mij een code | Stap 1. Uitgeschakeld zolang er geen @ in het adres staat |
| Toelichting | Geen wachtwoord nodig. Je krijgt een code van 8 cijfers in je mail. | Stap 1 |
| Kop | De code staat in je mail | Stap 2, code |
| Tekst | Gestuurd naar `<e-mailadres>`. Tik hieronder op de code, dan vult je telefoon hem in. | Stap 2 |
| Label voor schermlezers | Code uit de e-mail, acht cijfers | Stap 2 |
| Lege cijfers | ···· ···· | Stap 2. Elke plek zonder cijfer is een punt op halve hoogte; na het vierde teken staat een spatie |
| Status | Ingevuld | Stap 2, de code telt acht cijfers |
| Tekstlink | Plak code | Stap 2. Plakt de code van het klembord; alleen als de browser het klembord kan lezen |
| Tekstlink | Open mail | Stap 2. In het prototype vult de link een code in |
| Tekstlink | Ander adres / opnieuw | Stap 2 |
| Toelichting | Je gaat automatisch verder zodra de code klopt. | Stap 2 |
| Uitleg bij het voorbeeld | Voorbeeld: er gaat geen mail weg. Elke code van acht cijfers werkt; Open mail vult er een in. | Stap 2, alleen in het prototype |
| Kop | Welkom, `<naam>`. | Stap 3, 18 of ouder |
| Tekst boven de vraag | In de stem van Marc; niet hier overgenomen. Een zin die de vraag naar de leeftijd inleidt (`Welkom.tsx:110`) | Stap 3 |
| Vraag | Ben je 18 of ouder? | Stap 3 |
| Melding (alert) | In de stem van Marc; niet hier overgenomen. Een zin die zegt dat hij dan geen wijn kan verkopen (`Welkom.tsx:112`) | Stap 3, na een tik op Nee |
| Hoofdknop | Ja, kom binnen | Stap 3 |
| Knop | Nee | Stap 3 |
| Voet | Met ‘Ja’ ga je akkoord met de clubvoorwaarden en de privacyverklaring. | Stap 3. De woorden clubvoorwaarden en privacyverklaring zijn knoppen; ze openen de panelen onder Marc |

## Aanbod: aankondiging

Bron: `app/src/schermen/Aanbod.tsx` (`Aankondiging`). Route: `#/`, zolang de avond is aangekondigd.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Label boven de kop | `<DATUM LANG>` | De code zet de datum in hoofdletters |
| Kop, twee regels | Vanavond / bij Marc. | |
| Bericht van Marc | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. De aankondiging van de avond in Marcs woorden | Als de lijst een inleiding heeft |
| Afzender onder het bericht | — MARC · `<tijd>` | Als de lijst een inleiding heeft |
| Uitleg bij het voorbeeld | Voorbeeldtekst. Marc schrijft zijn aankondiging zelf. | Alleen in het prototype |
| Sectiekop | Op tafel vanavond | |
| Telling naast de sectiekop | `<aantal>` wijnen · `<aantal>` flessen | |
| Regel per wijn | `<korte naam> <jaargang>`, daarna `<aantal>` fl, daarna `<bedrag>` | De namen zijn voorbeeldinhoud |
| Label in de veilingregel | Veiling | Er is een veiling en de zaal is nog niet open |
| Label in de veilingregel | Veiling · loopt nu | De veiling is geopend |
| Naam in de veilingregel | `<naam> <jaargang>` · 1 fles | Er is een veiling |
| Label bij het bedrag | Startbod | Er is een veiling. Eronder staat `<bedrag-heel>` |
| Hoofdknop | Herinner mij om `<tijd>` | Het lid vroeg nog geen herinnering |
| Hoofdknop | Je krijgt om `<tijd>` een melding | Het lid vroeg een herinnering (`aria-pressed`) |

## Aanbod: de avond

Bron: `app/src/schermen/Aanbod.tsx` (`HetAanbod`, `FeedRegel`, `FeedWijn`), `app/src/onderdelen/Avond.tsx`, en `app/src/staat.tsx` voor de gebeurtenissen. Route: `#/`, zolang de avond live is.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Live-balk, links | BIJ MARC · LIVE SINDS `<tijd>` | Er is verbinding |
| Live-balk, rechts | `<aantal>` LEDEN BINNEN | Er is verbinding. Het aantal is in het prototype een voorbeeldgetal |
| Live-balk, links | VERBINDING HERSTELLEN… | De verbinding is weg; de rechterkant verdwijnt |
| Kop voor schermlezers | Het aanbod: de avond bij Marc | |
| Uitleg bij het voorbeeld | Voorbeeld: de berichten van Marc in deze feed zijn verzonnen. | Alleen in het prototype |
| Bericht van Marc in de feed | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Korte berichten van Marc tijdens de avond, of wat hij in beheer typt | |
| Afzender onder een bericht | MARC · `<tijd>` | |
| Gebeurtenis in de feed | JE NAM `<aantal>` × `<ROEPNAAM>` | Het lid zelf bestelde; één regel per wijn |
| Gebeurtenis in de feed | EEN LID NAM `<aantal>` × `<ROEPNAAM>` | Een ander lid bestelde |
| Gebeurtenis in de feed | DE `<ROEPNAAM>` IS OP | De laatste fles van een wijn is besteld |
| Gebeurtenis in de feed | MARC SLOOT DE AVOND | De avond is gesloten |
| Gebeurtenis in de feed | DE `<EERSTE WOORD>` GING VOOR `<bedrag-heel>` | De veiling sluit en er is geboden |
| Achter elke gebeurtenis | · ZOJUIST | De gebeurtenis is korter dan een minuut geleden |
| Achter elke gebeurtenis | · `<tijd>` | Daarna |
| Lege toestand | Marc begint zo. De eerste wijn verschijnt hier. | De feed is leeg |
| Status | Marc typt… | Marc typt een bericht in beheer |
| Knop | Nieuw van Marc | Er kwam bovenaan iets bij in de feed terwijl het lid omlaag gescrold is. De knop brengt het lid naar boven |
| Wijn, regel boven de naam | `<KLEUR>` · `<LAND>` · `<VOLHEID>` · `<tijd>` | Alleen de delen die er zijn; de code zet kleur, land en volheid in hoofdletters. De tijd is het moment waarop de wijn op tafel kwam |
| Wijn, op de grote foto | Net op tafel · `<KLEUR>` · `<LAND>` · `<VOLHEID>` · `<tijd>` | De nieuwste wijn, niet op, en de instelling Live-stip, Net op tafel en de klok staat aan |
| Wijn, op de grote foto | `<KLEUR>` · `<LAND>` · `<VOLHEID>` · `<tijd>` | De nieuwste wijn, niet op, en die instelling staat uit |
| aria-label van de wijn | `<naam> <jaargang>` | |
| Omschrijving van de wijn | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Marcs tekst bij de wijn | |
| Prijs | € `<bedrag zonder euroteken>` / FLES | |
| Voorraad | NOG `<voorraad>` VAN `<partij>` | Er zijn nog flessen |
| Voorraad | OP · IN `<minuten>` MIN | De wijn is op en het tijdstip is bekend |
| Voorraad | OP | De wijn is op en het tijdstip is niet bekend |
| Flessenrij | Zie Gedeelde onderdelen | De wijn is niet op |
| Band boven de feed | `<tijd>`, daarna: De veiling van de `<naam> <’jj>` begint | Er is een open veiling en de zaal is nog niet open |
| Band boven de feed | De veiling is begonnen | De veiling is geopend en nog open |
| Tekstlink onderaan het aanbod | Over de club, voorwaarden en privacy → | In elke toestand van het aanbod: aankondiging, de avond en na afloop |
| Keukenbon | Zie Gedeelde onderdelen | Er is een fles gekozen |

## Aanbod: terugblik

Bron: `app/src/schermen/Aanbod.tsx` (`Terugblik`, `NaAfloop`). Route: `#/`, als de avond gesloten is. De terugblik staat ook onder de hamerslag op `#/veiling/<wijnId>`.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Kop | De avond van `<weekdag>` | |
| Teller | FLESSEN | |
| Teller | LEDEN | |
| Teller | BIEDINGEN | |
| Per wijn | `<korte naam>` | Alleen wijnen die op tafel stonden |
| Per wijn, status | NOG `<voorraad>` OVER | Er zijn flessen over |
| Per wijn, status | OP IN `<minuten>` MIN | Op binnen 15 minuten na het neerzetten |
| Per wijn, status | OP OM `<tijd>` | Op, 15 minuten of later na het neerzetten |
| Per wijn, status | OP | Op, zonder bekend tijdstip |
| Slotzin, begin | Jij nam vanavond `<aantal flessen>` en de `<eerste woord>`. | Het lid heeft betaalde bonnen en won de veiling |
| Slotzin, begin | Jij nam vanavond `<aantal flessen>`. | Het lid heeft betaalde bonnen en won niet |
| Slotzin, begin | Jij nam vanavond de `<eerste woord>`. | Het lid won de veiling en kocht verder niets |
| Slotzin, einde | Tot de volgende avond. | Altijd; na het begin van de slotzin met een spatie ertussen |
| Tekstlink onder de terugblik | Je bestellingen → | Het lid heeft een bon die niet vervallen is. Alleen op `#/` |

## Aanbod: niets open

Bron: `app/src/schermen/Aanbod.tsx` (`NietsOpen`, `NaarLopendeVeiling`). Route: `#/`, als de avond gesloten is; staat boven de terugblik.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Kop, twee regels | Niets / open. | |
| Zin onder de kop | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Een zin van Marc over de volgende avond | |
| Ondertekening achter die zin | — Marc | |
| Uitleg bij het voorbeeld | Voorbeeldtekst. Marc schrijft deze zin zelf. | Alleen in het prototype |
| Band | Er loopt een veiling | Er is een veiling die open is en waarvan de zaal open is |

## Wijn van de lijst

Bron: `app/src/schermen/WijnVanDeLijst.tsx`. Route: `#/wijn/<wijnId>`.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Terugknop | Het aanbod | |
| Melding | Deze wijn staat niet (meer) op de lijst. | De wijn bestaat niet of de avond is gesloten |
| aria-label navigatie over de foto | Navigatie | |
| Knop over de foto | Vraag Marc | |
| Bericht dat klaarstaat in WhatsApp | Hoi Marc, een vraag over de `<naam> <jaargang>`: | Na een tik op Vraag Marc. Eindigt op een spatie |
| Kop | `<naam>`, met `<jaargang>` erachter | De naam is voorbeeldinhoud |
| Herkomstregel | `<kleur>` · `<druif>` · `<streek>`, `<land>` · `<volheid>` | Alleen de delen die er zijn |
| Citaat | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Marcs tekst bij de wijn, na een openend aanhalingsteken “ | |
| Onderschrift bij het citaat | — MARC | |
| Blokkop | Erbij | De wijn heeft een spijsadvies. De tekst eronder is voorbeeldinhoud |
| Blokkop | Drinken | De wijn heeft een drinkadvies. De tekst eronder is voorbeeldinhoud |
| Naast de prijs | PER FLES | |
| Naast de prijs | `<partij>` FLESSEN | De wijn staat nog niet op tafel |
| Naast de prijs | UITVERKOCHT | De wijn staat op tafel en is op |
| Naast de prijs | `<voorraad>` VAN `<partij>` OVER | De wijn staat op tafel en er zijn nog flessen |
| Label | Komt vanavond op tafel · vanaf `<tijd>` | De wijn staat nog niet op tafel en de avond is aangekondigd |
| Label | Marc zet deze wijn straks op tafel | De wijn staat nog niet op tafel en de avond is live |
| Flessenrij, groot, met uitleg | Zie Gedeelde onderdelen | De wijn staat op tafel |
| Keukenbon | Zie Gedeelde onderdelen | Er is een fles gekozen |

## De bon

Bron: `app/src/schermen/Bestelling.tsx`, `app/src/onderdelen/Bon.tsx`, `app/src/onderdelen/Keuze.tsx`. Route: `#/bestelling`.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Terugknop | Terug naar het aanbod | |
| Melding | Je hebt nog geen flessen gekozen. | De avond is open en er is niets gekozen |
| Melding | De avond is gesloten; bestellen kan niet meer. | De avond is gesloten |
| Kop voor schermlezers | Je bon | |
| Bon, titel | BON | |
| Bon, regel onder de titel | Nº `<bonnummer>` · `<korte datum>` · `<tijd>` | |
| Bon, rechts | TAFEL, daaronder `<naam>` | De naam van het lid |
| Bon, regel per wijn | `<aantal>`× `<korte naam> <’jj>`, daarna het bedrag zonder euroteken | |
| Bon, totaal | TOTAAL | Ernaast het bedrag |
| Bon, voet | In de stem van Marc; niet hier overgenomen. Een zin dat hij de flessen 15 minuten vasthoudt, met zijn naam eronder (`Bestelling.tsx:69`) | |
| Kop | Hoe krijg je ze? | |
| aria-label van de keuze | Brengen of halen | |
| Keuze, groot woord | Breng | Marc biedt brengen aan |
| Keuze, groot woord | Haal | Marc biedt halen aan |
| Keuze, zin onder het woord | In de stem van Marc; niet hier overgenomen. Een zin met de dag waarop hij brengt of het lid ophaalt (`Bestelling.tsx:17`) | |
| Tekst onder de keuze | Naar `<adres>`. | Het lid koos brengen en heeft een adres |
| Uitleg bij het voorbeeld | Voorbeeld: de zin op de bon is in de stem van Marc; hij kiest zelf zijn woorden. | Alleen in het prototype |
| Hoofdknop | Betaal met iDEAL | Er is gekozen voor brengen of halen |
| Hoofdknop | Kies breng of haal | Er is nog niet gekozen; de knop is uitgeschakeld |

## Betaald en de andere toestanden van de bon

Bron: `app/src/schermen/Toestanden.tsx` (`BonStatus`, `HoeJeZeKrijgt`, `Onbekend`). Route: `#/bon/<bestellingId>`; het oude adres `#/besteld/<bestellingId>` werkt ook.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Label boven de kop | `<tijd>` · Bestelling Nº `<bonnummer>` | De tijd waarop de bon ontstond |
| Kop | Betalen. | De bon is open en er is geen mislukte poging |
| Kop | Niet betaald. | De bon is open en de laatste betaalpoging mislukte |
| Kop | Betaald. | De bon is betaald |
| Kop | Vervallen. | De bon is vervallen |
| Regel per wijn | `<aantal>`× `<naam> <’jj>`, daarna het bedrag zonder euroteken | Doorgestreept als de bon vervallen is |
| Totaal | `<bedrag>` | Niet betaald |
| Totaal | `<bedrag>` · iDEAL | Betaald |
| Stempel | Betaald | Betaald |
| Statuszin, begin | Er is niets afgeschreven. | De bon is open en de laatste poging mislukte. Daarna een spatie en de zin hieronder |
| Statuszin | In de stem van Marc; niet hier overgenomen. Een zin met de tijd tot wanneer hij de flessen vasthoudt (`Toestanden.tsx:59`) | Open bon van de lijst |
| Statuszin | Betaal vóór `<weekdag> <tijd>`. | Open bon namens een lid of van een gewonnen fles |
| Statuszin, vervolg | Daarna kies je: brengen of halen. | Open bon van een gewonnen fles, na een spatie |
| Statuszin | Je betaalde niet op tijd. De flessen staan weer op tafel. | Vervallen en de avond is gesloten |
| Statuszin | Je betaalde niet op tijd. De flessen staan weer op tafel; je kunt ze opnieuw kiezen. | Vervallen en de avond is open |
| Kop | Hoe je ze krijgt | Betaald, en brengen of halen is gekozen |
| Regel onder die kop | Breng of Haal, daarna `<tijdvak>`, `<adres>` of `<tijdvak>`, `<haalplek>` | Betaald met een keuze. De haalplek is voorbeeldinhoud |
| Kop | Hoe wil je hem krijgen? | Betaald en nog geen keuze, bij een gewonnen fles |
| Keuze | Als op De bon: aria-label Brengen of halen, de woorden Breng en Haal | Betaald en nog geen keuze |
| Bericht van Marc | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Een kort dankwoord van Marc | Betaald en het lid koos brengen |
| Uitleg bij het voorbeeld | Voorbeeldtekst. Marc schrijft dit bericht zelf. | Betaald en brengen, alleen in het prototype |
| Hoofdknop | Betaal `<bedrag>` met iDEAL | De bon is open |
| Hoofdknop | Probeer opnieuw | De bon is open en de laatste poging mislukte |
| Hoofdknop | Terug naar het aanbod | Betaald met een keuze, of vervallen |
| Hoofdknop | Geen knop | Betaald en nog geen keuze voor brengen of halen |
| Tekstlink onder de knop | Iets wijzigen? Vraag Marc | Betaald |
| Bericht dat klaarstaat in WhatsApp | Hoi Marc, over bestelling `<bonnummer>`: | Na een tik op die link. Eindigt op een spatie |
| Betaalpaneel | Zie Gedeelde onderdelen | Na een tik op de betaalknop; opent vanzelf bij een bon van de lijst die korter dan een minuut bestaat |
| Melding | Deze bon is er niet (meer). | De bon bestaat niet |
| Hoofdknop | Naar het aanbod | De bon bestaat niet |

## Net op

Bron: `app/src/schermen/Toestanden.tsx` (`NetOp`). Route: `#/net-op`.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Kop | de `<roepnaam>` is net op. | Van één gekozen wijn zijn er te weinig |
| Kop | de `<roepnaam>`, de `<roepnaam>` en de `<roepnaam>` zijn net op. | Van meer wijnen zijn er te weinig: komma's ertussen, en voor de laatste |
| Regel per wijn | `<aantal>`× `<korte naam> <’jj>`, daarna het bedrag zonder euroteken | Doorgestreept als er minder zijn dan gekozen |
| Tekst | Iemand was je net voor. Er is niets besteld en niets betaald. | |
| Tekst, vervolg | Van de `<korte naam>` zijn er nog `<voorraad>`. | Van een wijn zijn er te weinig maar niet nul. Bij meer wijnen: Van de `<korte naam>` zijn er nog `<voorraad>`, de `<korte naam>` zijn er nog `<voorraad>`. |
| Hoofdknop | Terug naar het aanbod | Van niets wat gekozen is, is er nog voorraad |
| Hoofdknop | Verder zonder | Er blijft iets over en elke wijn met een tekort is helemaal op |
| Hoofdknop | Bestel wat er nog is | Er blijft iets over en van een wijn met een tekort zijn er nog flessen |
| Tekst | Alles wat je koos is er nog. | Er is geen tekort |
| Hoofdknop | Naar de bon | Er is geen tekort |

## Bijzondere fles

Bron: `app/src/schermen/Bieding.tsx` (`Fles`, `Spraakbericht`, `Weg`). Route: `#/veiling/<wijnId>/fles`; het oude adres `#/bieding/<wijnId>` werkt ook.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Terugknop over de foto | Bijzondere fles | |
| Knop over de foto | Vraag Marc | |
| Bericht dat klaarstaat in WhatsApp | Hoi Marc, een vraag over de `<naam> <jaargang>`: | Eindigt op een spatie |
| Rand langs de foto | HAMER `<WEEKDAG> <tijd>` — HAMER `<WEEKDAG> <tijd>` | Verborgen voor schermlezers |
| Label boven de kop | VEILING · 1 FLES | |
| Kop | `<NAAM>`, één woord per regel, het laatste woord met `<’jj>` | De code zet de naam in hoofdletters |
| Herkomstregel | `<druif>` · `<streek>` · UIT MARCS KELDER | Druif en streek alleen als ze er zijn |
| Zin voor schermlezers | De hamer valt `<weekdag> <tijd>` | De veiling is open |
| Zin voor schermlezers | Deze veiling is afgelopen | De veiling is gesloten |
| aria-label van de stand | Stand van de veiling | |
| Label boven het bedrag | STARTBOD | Open, nog geen bod |
| Label boven het bedrag | HOOGSTE BOD | Open, er is een bod |
| Label boven het bedrag | OVERBODEN · HOOGSTE BOD | Open, het lid bood en is niet de hoogste |
| Label boven het bedrag | VERKOCHT VOOR | Gesloten |
| Rechts van het bedrag | JIJ BENT DE HOOGSTE | Open en het lid heeft het hoogste bod |
| Rechts van het bedrag | JIJ HEBT GEWONNEN | Gesloten en het lid had het hoogste bod |
| Rechts van het bedrag | JOUW BOD `<bedrag-heel>` | Het lid is overboden |
| Rechts van het bedrag | `<aantal>` BIEDINGEN | De zaal is open, of de veiling is gesloten |
| Rechts van het bedrag | BEGINT `<tijd>` | Open en de zaal is nog niet open |
| Rechts van het bedrag | MIN. + `<bedrag-heel>` | Open |
| Tekstlink | Naar de zaal → | De zaal is open |
| aria-label spraakbericht | Spraakbericht van Marc | |
| aria-label knop | Speel af | Het spraakbericht speelt niet |
| aria-label knop | Pauzeer | Het spraakbericht speelt |
| Kop bij het spraakbericht | MARC VERTELT | |
| Duur | 0:`<seconden>` | Twee cijfers; de hele duur is 30 |
| aria-label van de golf | Spoel door het spraakbericht | |
| Uitleg bij het voorbeeld | Voorbeeld: er is nog geen opname. Marc spreekt later per fles 30 seconden in. | Alleen in het prototype |
| Kop in het advies | Waarom deze | De fles heeft een tekst. De tekst eronder is voorbeeldinhoud in Marcs stem |
| Kop in het advies | Wanneer | De fles heeft een drinkadvies. Voorbeeldinhoud |
| Kop in het advies | Erbij | De fles heeft een spijsadvies. Voorbeeldinhoud |
| Nummer voor elk blok | 01, 02, 03 | In de volgorde van de blokken die er zijn |
| Label | Herkomst | De fles heeft een herkomst. Voorbeeldinhoud in Marcs stem |
| Label | Bewaring | De fles heeft een bewaring. Voorbeeldinhoud |
| Hoofdknop | Naar de veiling · `<tijd>` | Open en de zaal is nog niet open |
| Hoofdknop | Bied `<bedrag-heel>` | De zaal is open en het lid heeft niet het hoogste bod. Opent het paneel Bieden |
| Hoofdknop | Je staat bovenaan | De zaal is open en het lid heeft het hoogste bod; uitgeschakeld |
| Hoofdknop | Naar de zaal | Gesloten en het lid won niet |
| Hoofdknop | Naar je fles | Gesloten en het lid won |
| Melding | Deze fles staat niet (meer) in de club. | De fles bestaat niet |
| Hoofdknop | Naar het aanbod | De fles bestaat niet |

## De veiling

Bron: `app/src/schermen/Bieding.tsx` (`Veiling`, `Zaal`, `Biedlog`, `BiedKnoppen`, `EenmaalAndermaal`, `Hamerslag`). Route: `#/veiling/<wijnId>`. De zaal is het gewone scherm. Eenmaal andermaal verschijnt als de zaal open is, er twee minuten of minder resten en de instelling Live-stip, Net op tafel en de klok aan staat. De hamerslag verschijnt als de veiling gesloten is.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Live-balk, links | DE VEILING | Zaal, nog niet geopend |
| Live-balk, links | DE VEILING · LIVE | Zaal, geopend |
| Live-balk, links | DE VEILING · LAATSTE MINUTEN | Eenmaal andermaal |
| Live-balk, rechts | `<aantal>` LEDEN KIJKEN | Zaal en eenmaal andermaal. Het aantal is in het prototype een voorbeeldgetal |
| aria-label terugknop in de balk | Terug naar de avond | Zaal en eenmaal andermaal |
| Kavel, label | De veiling van vanavond | Zaal |
| Kavel, naam | `<NAAM> <’jj>` | Zaal |
| Kavel, voor schermlezers | , meer over deze fles | Zaal |
| aria-label van de stand | Stand van de veiling | Zaal en eenmaal andermaal |
| Label boven het bedrag | STARTBOD | Zaal, nog geen bod |
| Label boven het bedrag | HOOGSTE BOD | Er is een bod en het lid bood niet |
| Label boven het bedrag | OVERBODEN · HOOGSTE BOD | Het lid bood en is niet de hoogste |
| Label boven het bedrag | JIJ BENT DE HOOGSTE | Het lid heeft het hoogste bod |
| Naast het bedrag | HAMER OM, daaronder `<tijd>` | Zaal, geopend |
| Naast het bedrag | BEGINT OM, daaronder `<tijd>` | Zaal, nog niet geopend |
| Naast het bedrag | HAMER OVER, daaronder `<minuten>:<seconden>` | Eenmaal andermaal |
| Voor schermlezers, direct | Je bent overboden. Hoogste bod nu `<bedrag-heel>`. | Zaal, het lid is overboden |
| Voor schermlezers, direct | Je bent overboden. | Eenmaal andermaal, het lid is overboden |
| aria-label van de biedlog | Biedingen, nieuwste eerst | Zaal, geopend |
| Biedlog, regel | `<bedrag-heel>`, wie, wanneer | Zaal, geopend |
| Biedlog, wie | Marc opent de veiling | De regel waarmee de zaal openging |
| Biedlog, wie | Jij | Een bod van het lid zelf |
| Biedlog, wie | Bieder `<nummer>` | Een bod van een ander, instelling Bijnamen in de biedlog aan |
| Biedlog, wie | Leeg | Een bod van een ander, die instelling uit |
| Biedlog, wanneer | `<tijd>` | De openingsregel, en een bod van een uur of langer geleden |
| Biedlog, wanneer | zojuist | Een bod van korter dan een minuut geleden |
| Biedlog, wanneer | `<minuten>` min | Een bod van korter dan een uur geleden |
| Biedlog, bericht van Marc | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Wat Marc tijdens de veiling zegt, tussen aanhalingstekens “ ” | Zaal; in eenmaal andermaal alleen zijn laatste bericht |
| Tekst in plaats van de biedlog | Marc opent de veiling om `<tijd>`. Startbod `<bedrag-heel>`. | Zaal, nog niet geopend |
| Uitleg bij het voorbeeld | Voorbeeld: de bieders en de woorden van Marc zijn verzonnen. | Zaal, alleen in het prototype |
| Hoofdknop | Bied `<bedrag-heel>` | Zaal geopend of eenmaal andermaal, het lid heeft niet het hoogste bod. Het bedrag is het minimale volgende bod |
| Knop ernaast | `<bedrag-heel>`, met aria-label Bied `<bedrag-heel>` | Als het eerstvolgende veelvoud van € 50 boven het minimum hoogstens drie keer het minimum is |
| Hoofdknop | Je staat bovenaan | Het lid heeft het hoogste bod; uitgeschakeld |
| Hoofdknop | Bieden kan vanaf `<tijd>` | Zaal, nog niet geopend; uitgeschakeld |
| Kop, eenmaal andermaal | Eenmaal, / Andermaal… | De tweede regel is verborgen voor schermlezers |
| Kop, voor schermlezers | andermaal | Eenmaal andermaal |
| Voor schermlezers, rustig | Nog een minuut tot de hamer. | Eenmaal andermaal, bij 60 seconden |
| Voor schermlezers, rustig | Nog dertig seconden tot de hamer. | Eenmaal andermaal, bij 30 seconden |
| Toelichting | Een bod in de laatste twee minuten verlengt de veiling met twee minuten. | Eenmaal andermaal |
| Label boven de kop | `<tijd>` · Hamerslag | Hamerslag |
| Kop, twee regels | Ver- / kocht. | Hamerslag, het lid won |
| Tekst | De `<naam> <’jj>` is van jou: `<bedrag-heel>`. | Hamerslag, het lid won |
| Bericht van Marc | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Een felicitatie van Marc, met eronder — MARC · `<tijd>` | Hamerslag, het lid won |
| Uitleg bij het voorbeeld | Voorbeeldtekst. Marc schrijft dit bericht zelf. | Hamerslag, het lid won, alleen in het prototype |
| Kop | Afgelopen. | Hamerslag, het lid won niet |
| Tekst | De `<eerste woord>` ging voor `<bedrag-heel>`. | Hamerslag, het lid won niet en er is geboden |
| Tekst | Er is niet geboden op de `<eerste woord>`. | Hamerslag, er is niet geboden |
| Hoofdknop | Betaal `<bedrag-heel>` met iDEAL | Hamerslag, het lid won en de bon is open. Opent het betaalpaneel |
| Hoofdknop | Naar je fles | Hamerslag, het lid won en heeft betaald |
| Hoofdknop | Terug naar het aanbod | Hamerslag, in de andere gevallen |
| Toelichting | Je hebt 48 uur om te betalen. Daarna kies je: brengen of halen. | Hamerslag, het lid won en de bon is open |
| Terugblik | Zie Aanbod: terugblik | Hamerslag |
| Melding | Deze fles staat niet (meer) in de club. | De veiling bestaat niet |
| Hoofdknop | Naar het aanbod | De veiling bestaat niet |

## Bieden

Bron: `app/src/schermen/Bieding.tsx` (`Bieden`). Geen eigen route: een paneel over de bijzondere fles, de zaal en eenmaal andermaal.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Titel van het paneel | Jouw bod op de `<eerste woord>` | |
| aria-label van de ladder | Kies je bod | |
| Trede, label | JOUW BOD | De gekozen trede |
| Trede, label | + `<bedrag-heel>` | De andere treden: het verschil met het hoogste bod of het startbod |
| Onderste trede, label | HOOGSTE NU | Er is een bod |
| Onderste trede, label | STARTBOD | Er is nog geen bod |
| Hint | Schuif omhoog of tik op een bedrag voor een hoger bod | |
| Hint | Er is net hoger geboden. Kies opnieuw. | Bij het bevestigen bleek het gekozen bedrag lager dan het nieuwe minimum |
| Melding, teken | ! | Verborgen voor schermlezers |
| Melding | Je bod is bindend. Win je, dan heb je 48 uur om te betalen. Een bod in de laatste twee minuten verlengt de veiling met twee minuten. | |
| aria-label knop linksonder | Toch niet bieden | |
| Hoofdknop | BEVESTIG `<bedrag-heel>` | |
| aria-label sluitknop | Sluit | Zie Gedeelde onderdelen |

## Na een gewonnen veiling

Bron: `app/src/schermen/Bieding.tsx` (`Gewonnen`, `Weg`) en `app/src/schermen/Toestanden.tsx` (`BonStatus`). Route: `#/veiling/<wijnId>/gewonnen`; het oude adres `#/bieding/<wijnId>/gewonnen` werkt ook. Het scherm is de bon van de gewonnen fles; alle teksten staan onder Betaald en de andere toestanden van de bon. Hieronder staat wat bij een gewonnen fles geldt.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Kop | Betalen. | De bon is open |
| Statuszin | Betaal vóór `<weekdag> <tijd>`. Daarna kies je: brengen of halen. | De bon is open |
| Hoofdknop | Betaal `<bedrag>` met iDEAL | De bon is open |
| Kop | Betaald. | Betaald |
| Kop boven de keuze | Hoe wil je hem krijgen? | Betaald en nog geen keuze; er is dan geen hoofdknop |
| Kop | Hoe je ze krijgt | Betaald en gekozen |
| Melding | Deze fles staat niet (meer) in de club. | Het lid heeft geen bon voor deze fles |
| Hoofdknop | Naar het aanbod | Het lid heeft geen bon voor deze fles |

## Je bestellingen

Bron: `app/src/schermen/MijnBestelling.tsx`. Route: `#/mijn-bestelling`; de oude adressen `#/flessen` en `#/betaling` werken ook. Vervallen bonnen staan er niet.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Terugknop | Het aanbod | |
| Kop | Je bestellingen | |
| aria-label van de lijst | Je bonnen | Er zijn bonnen |
| Rij, eerste regel | `<aantal>`× `<naam> <’jj>` | Per wijn, met komma's ertussen |
| Rij, tweede regel | Bon Nº `<bonnummer>` · `<bedrag>` · gevolgd door de status | |
| Status | Betaal vóór `<tijd>` | Open bon van de lijst; in goud |
| Status | Betaal vóór `<weekdag> <tijd>` | Open bon namens een lid of van een gewonnen fles; in goud |
| Status | Betaald · Breng: `<tijdvak>` | Betaald, brengen gekozen. Het tijdvak in kleine letters |
| Status | Betaald · Haal: `<tijdvak>` | Betaald, halen gekozen. Het tijdvak in kleine letters |
| Status | Betaald · kies brengen of halen | Betaald en nog geen keuze |
| Status | Gebracht | Afgeleverd, en de keuze was niet halen |
| Status | Opgehaald | Afgeleverd, en de keuze was halen |
| Achter de status | · door Marc ingevoerd | Marc voerde de bon in namens het lid |
| Lege toestand | Je hebt nog niets besteld. | Er zijn geen bonnen |
| Tekstlink | Over de club, voorwaarden en privacy → | |
| Hoofdknop | Naar het aanbod | |

## Marc

Bron: `app/src/schermen/Marc.tsx`. Route: `#/marc`. De drie panelen openen ook vanaf Inloggen (voorwaarden en privacy).

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Terugknop | Terug | |
| Alt-tekst van het portret | Marc | |
| Kop over het portret | In de stem van Marc; niet hier overgenomen. Twee regels waarin hij zich voorstelt (`Marc.tsx:26-27`) | |
| Tekst | Voorbeeldtekst in de stem van Marc; niet hier overgenomen. Een korte tekst over wie hij is en wat de club is (`Marc.tsx:32-33`) | |
| Uitleg bij het voorbeeld | Voorbeeldtekst. Marc schrijft deze tekst zelf. | Alleen in het prototype |
| Tekst | Voorbeeldzin in de stem van Marc; niet hier overgenomen. Eén zin dat wijnen op een avond soms op een vaste tijd op tafel komen | Alleen met de schakelaar `VITE_AVOND_VANZELF` |
| Uitleg bij het voorbeeld | Voorbeeldzin over een avond die vanzelf loopt. Marc schrijft deze zin zelf. | Alleen met de schakelaar `VITE_AVOND_VANZELF` |
| aria-label van de links | Over de club | |
| Link | Voorwaarden | Opent het paneel voorwaarden |
| Link | Privacy | Opent het paneel privacy |
| Link | Mijn gegevens wissen | Opent het paneel mijn gegevens wissen |
| Hoofdknop | Vraag Marc in WhatsApp | |
| Bericht dat klaarstaat in WhatsApp | Hoi Marc, | Eindigt op een spatie |

### Paneel voorwaarden

**Let op: dit is een concept. De code zegt zelf dat de tekst op het pilotplan gebaseerd is en nog niet door een jurist is bekeken. Gebruik hem niet als vastgestelde voorwaarden.** De tekst staat in de ik-vorm van Marc; hij is hier overgenomen omdat het een vaste tekst van de app is.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Titel van het paneel | Clubvoorwaarden | |
| Uitleg boven de tekst | Concept op basis van het pilotplan. Nog niet door een jurist bekeken. | |
| Punt 1 | De club is alleen op uitnodiging, voor leden van 18 jaar of ouder. | |
| Punt 2 | Je betaalt meteen bij het bestellen, met iDEAL. Ik houd je flessen 15 minuten vast; betaal je niet binnen die tijd, dan gaan ze terug op tafel. | |
| Punt 3 | Een bod is bindend. Win je, dan betaal je binnen 48 uur. Een bod in de laatste twee minuten verlengt de veiling met twee minuten. | |
| Punt 4 | Je kiest of ik je flessen breng of dat je ze ophaalt. Brengen kan alleen naar het adres dat je mij gaf. | |

### Paneel privacy

**Let op: dit is een concept. De code zegt zelf dat de tekst op het pilotplan gebaseerd is en nog niet door een jurist is bekeken. Gebruik hem niet als vastgestelde privacyverklaring.**

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Titel van het paneel | Privacy | |
| Uitleg boven de tekst | Concept op basis van het pilotplan. Nog niet door een jurist bekeken. | |
| Tekst | De club bewaart alleen wat nodig is: je naam, e-mail, telefoon, je afleveradres als je wilt dat ik breng, je biedingen en je aankopen. Alleen jij en ik zien je adres. Geen geboortedatum en geen kopie van een identiteitsbewijs. Betaalgegevens blijven bij Mollie en in mijn boekhouding, zolang de wet dat vraagt. | |

### Paneel mijn gegevens wissen

De code markeert dit paneel niet als concept. Ook deze tekst is niet door een jurist bekeken.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Titel van het paneel | Mijn gegevens wissen | |
| Tekst | Je kunt je gegevens laten verwijderen. Wat de wet laat bewaren voor de boekhouding, blijft bewaard. Daarna kun je niet meer inloggen. | |
| Uitleg bij het voorbeeld | Voorbeeld: in het prototype wordt niets gewist. | Alleen in het prototype |
| Hoofdknop | Begrepen | Sluit het paneel |

## Beheer: de avond

Bron: `app/src/schermen/Beheer.tsx` (`BeheerLive`, `BeheerBlok`, `SluitBevestiging`). Route: `#/beheer`.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Balk bovenaan | AANGEKONDIGD · BEGIN `<tijd>` | De avond is aangekondigd |
| Balk bovenaan | JE BENT LIVE · SINDS `<tijd>` | De avond is live |
| Balk bovenaan | DE AVOND IS GESLOTEN | De avond is gesloten |
| Balk, rechts | `<aantal>` LEDEN BINNEN | De avond is live. Voorbeeldgetal in het prototype |
| Kop, twee regels | De avond / van `<weekdag>` | |
| Teller | FLESSEN | |
| Teller | BESTELLINGEN | |
| Teller | BETAALD | Erboven `<bedrag-heel>` |
| Blokkop | Klaar om neer te zetten | |
| Naast de blokkop | `<aantal>` WIJN | Er staat precies één wijn klaar, of er staat precies één wijn op tafel |
| Naast de blokkop | `<aantal>` WIJNEN | In de andere gevallen |
| Lege toestand | Alles staat op tafel. | Er staat niets meer klaar |
| Regel van een klaarstaande wijn | `<partij>` flessen · `<bedrag>` · tekst en foto klaar | De wijn heeft een foto |
| Regel van een klaarstaande wijn | `<partij>` flessen · `<bedrag>` · nog geen foto | De wijn heeft geen foto |
| Tekstlink bij een wijn | Bewerk | |
| Tekstlink | + Nieuwe fles | |
| Blokkop | Op tafel | |
| Lege toestand | Nog niets op tafel. | Er staat niets op tafel |
| Wijn op tafel, rechts | NOG `<voorraad>` | Er zijn flessen |
| Wijn op tafel, rechts | OP | De wijn is op |
| Wijn op tafel, rechts | SINDS `<tijd>` | |
| Blokkop | Zeg iets tegen de tafel | De avond is live |
| Label voor schermlezers | Bericht aan de tafel | De avond is live |
| Plaatshouder in het veld | Typ een bericht… | De avond is live |
| aria-label verzendknop | Stuur | Uitgeschakeld zolang het veld leeg is |
| Snelle zinnen | Voorbeeldtekst, zie `app/src/voorbeeld.ts`; niet hier overgenomen. Drie korte zinnen in Marcs stem die hij met één tik verstuurt | De avond is live |
| Uitleg bij het voorbeeld | Voorbeeldzinnen. Marc stelt zijn snelle zinnen zelf in. | Alleen in het prototype |
| Blokkop | De veiling | Er is een veiling |
| Naast de blokkop | START OM `<tijd>` | De zaal is nog niet open |
| Naast de blokkop | HAMER `<tijd>` | De zaal is open |
| Naast de blokkop | AFGELOPEN | De veiling is gesloten |
| Regel van de veiling | Startbod `<bedrag-heel>` · +`<bedrag-heel>` · hamer `<tijd>` | De zaal is nog niet open |
| Regel van de veiling | Hoogste bod `<bedrag-heel>` · `<aantal>` biedingen | De zaal is open en er is een bod |
| Regel van de veiling | Nog geen bod · `<aantal>` biedingen | De zaal is open en er is geen bod |
| Knop | Nu starten | De avond is live, de veiling is open en de zaal nog niet |
| Hoofdknop | Begin de avond | De avond is aangekondigd |
| Hoofdknop | Zet de `<roepnaam>` op tafel | De avond is live en er staat een wijn klaar |
| Hoofdknop | Sluit de avond | De avond is live en er staat niets meer klaar |
| Hoofdknop | Naar afleveren | De avond is gesloten |
| Tekstlink onder de knop | Sluit de avond | De avond is live en er staat nog een wijn klaar |
| Tekstlink onder de knop | Afleveren → | |
| Paneel, titel | De avond sluiten? | Na een tik op Sluit de avond |
| Paneel, tekst | Daarna kan niemand meer bestellen; wijnen die nog klaarstaan, komen niet op tafel. Wie net besteld heeft, kan nog betalen tot zijn bon verloopt. Een lopende veiling gaat door tot de hamer. Dit kun je niet terugdraaien. | |
| Paneel, hoofdknop | Sluit de avond | |
| Paneel, knop | Toch niet | |

### De avond loopt vanzelf

Roadmap onderwerp 30, stap C (20 december 2026). Alleen met de schakelaar `VITE_AVOND_VANZELF`, en alleen bij een avond die vanzelf loopt en nog niet gesloten is. Bron: `BeheerLive` in `app/src/schermen/Beheer.tsx`.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Blokkop | De avond loopt vanzelf | |
| Tekst | Elke wijn komt op zijn tijd op tafel, met wat je erbij schreef. Je kunt er altijd een eerder neerzetten. | |
| Tekstlink | Ik doe het zelf | |
| Regel van een klaarstaande wijn, eronder | komt om `<tijd>` | De wijn heeft een tijd |
| Paneel, titel | Zelf verder? | Na een tik op Ik doe het zelf |
| Paneel, tekst | Daarna komt er niets meer vanzelf op tafel: je zet elke wijn zelf neer. De tijden vervallen. Dit kun je op deze avond niet terugzetten. | |
| Paneel, hoofdknop | Ik doe het zelf | |
| Paneel, knop | Toch niet | |

## Beheer: plannen, de avond loopt vanzelf

Roadmap onderwerp 30, stap C (20 december 2026). Alleen met de schakelaar `VITE_AVOND_VANZELF`. Bron: `Wijnen`, `PlanVanWijn` en `planPunten` in `app/src/schermen/Plannen.tsx`; de foutmelding in `FOUTTEKSTEN` in `app/src/bron.ts`. De andere teksten van Plannen staan hier (nog) niet.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Blokkop in de stap Wijnen, boven Op de lijst | Op tafel | |
| aria-label van de keuze | Wie zet de wijnen op tafel | |
| Keuze | Ik zet ze zelf op tafel | Standaard |
| Keuze | Zet ze op tijd op tafel | |
| Uitleg | Elke wijn komt op zijn tijd vanzelf op tafel; de laatste uiterlijk een halfuur voor het einde. Je kunt er altijd een eerder neerzetten. | Zet ze op tijd op tafel, met begin en einde |
| Uitleg | Kies eerst bij Gegevens wanneer de avond begint en eindigt; dan krijgt elke wijn een tijd. | Zet ze op tijd op tafel, zonder begin of einde |
| Label onder de rij van een wijn | Komt om | Zet ze op tijd op tafel |
| aria-label van de tijd | Tijd van de `<korte naam>` | |
| Label onder de rij van een wijn | Wat zeg je erbij? | Zet ze op tijd op tafel |
| aria-label van de zin | Wat zeg je bij de `<korte naam>`? | |
| Plaatshouder van de zin | Mag leeg blijven | |
| Melding onder een wijn | Deze tijd valt buiten de avond. | |
| Nog te doen (paneel Controle) | Een wijn staat op een tijd buiten de avond. | Met de link Wijnen → |
| Nog te doen (paneel Controle) | Een zin is te lang of heeft een link. | Met de link Wijnen → |
| Foutmelding, kop | Tijd buiten de avond | De API geeft `tijd_buiten_avond` |
| Foutmelding, tekst | Kies voor elke wijn een tijd tussen het begin en het einde van de avond. | |

## Beheer: nieuwe fles

Bron: `app/src/schermen/Beheer.tsx` (`NieuweFles`, `Veld`, `Segmenten`, `RijVeld`). Route: `#/beheer/nieuw`; het oude adres `#/beheer/wijn` werkt ook. Vier stappen: de foto, nakijken, lijst of veiling, klaar.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| aria-label knop linksboven | Stop | Stap foto |
| Kop | Nieuwe fles | Stap foto en stap nakijken |
| Onder de kop | Voor `<dag datum>` | Stap foto. De code zet de datum in kleine letters |
| Hint in beeld | Fles rechtop, etiket naar je toe | Stap foto |
| Knop links | Fotorol | Stap foto |
| aria-label van de sluiter | Maak de foto | Stap foto |
| Knop rechts | Plak tekst | Stap foto |
| Foutmelding | Kies een JPEG, PNG of WebP van hoogstens 10 MB. | Het bestand is geen JPEG, PNG of WebP, of groter dan 10 MB |
| Voet | De app leest je WhatsApp-tekst en het etiket. Jij kijkt het na. | Stap foto |
| Uitleg bij het voorbeeld | Voorbeeld: je foto blijft op dit toestel en de app leest het etiket niet echt. | Stap foto, alleen in het prototype |
| Tekstlink in die uitleg | Gebruik de voorbeeldfoto | Stap foto, alleen in het prototype |
| Paneel, titel | Plak je WhatsApp-bericht | Na een tik op Plak tekst |
| Paneel, label voor schermlezers | Je WhatsApp-bericht | |
| Paneel, plaatshouder en inhoud van het veld | Voorbeeldtekst, zie `app/src/voorbeeld.ts` en `Beheer.tsx:248`; niet hier overgenomen. Een verzonnen WhatsApp-bericht over een wijn, in de vorm waarin Marc ze schrijft | |
| Paneel, hoofdknop | Lees het bericht | Uitgeschakeld zolang het veld leeg is |
| Terugknop | Opnieuw | Stap nakijken |
| Teller rechtsboven | Stap 2 van 3 | Stap nakijken |
| aria-label van de foto | Maak de foto opnieuw | Stap nakijken. Een bestandsveld: de nieuwe foto vult aan en wist niets |
| Label boven de kop | Voor `<weekdag>` | Stap nakijken en stap klaar |
| Toelichting | Foto gelukt. Tik op de foto om hem opnieuw te maken. | Stap nakijken, er is een foto |
| Toelichting | Nog geen foto. Tik op het vak om er een te maken. | Stap nakijken, er is geen foto |
| Toelichting | Ik lees het etiket… | Stap nakijken, terwijl de app een foto van het fotovak leest |
| Kop van het blok, links | Herkend | Stap nakijken |
| Kop van het blok, rechts | Etiket + WhatsApp | Stap nakijken, er is een foto |
| Kop van het blok, rechts | WhatsApp | Stap nakijken, er is geen foto |
| Veldlabel | Producent | Stap nakijken. Ook het aria-label van het veld |
| Veldlabel | Naam | Stap nakijken |
| Veldlabel | Jaar | Stap nakijken |
| Veldlabel | Druif | Stap nakijken |
| Veldlabel | Streek | Stap nakijken |
| Veldlabel | Kleur | Stap nakijken. Keuzes: rood, wit, rosé, bubbels, zoet |
| Veldlabel | Land | Stap nakijken |
| Veldlabel | Licht tot vol | Stap nakijken, alleen als de schakelaar `KENMERKEN` aan staat. Keuzes: licht, midden, vol |
| Veldlabel | Prijs per fles | Stap nakijken, met € voor de waarde. Ook in stap lijst of veiling |
| Veldlabel | Aantal | Stap nakijken, met het woord flessen achter de waarde als er een waarde is |
| Bij een veld | Klopt dit? | De app twijfelt: het jaar als het bericht een jaar noemt; kleur, land en licht tot vol als ze van het etiket komen. Verdwijnt als Marc het veld wijzigt |
| Blokkop | Jouw tekst | Stap nakijken. Ook het label voor schermlezers van het tekstvak |
| Naast de blokkop | Uit je bericht | Stap nakijken |
| Veldlabel | Erbij | Stap nakijken. Plaatshouder: Wat eet je erbij? |
| Veldlabel | Drinken | Stap nakijken. Plaatshouder: Nu tot … |
| Toelichting | Herkomst en bewaring vult de app nooit zelf in. | Stap nakijken |
| Foutmelding | Vul de naam van de wijn in. | Stap nakijken, de naam is leeg |
| Foutmelding | Het jaar klopt niet. | Stap nakijken, het jaar is geen heel getal van 1901 tot en met 2099 |
| Hoofdknop | Klopt, verder | Stap nakijken |
| Terugknop | Terug | Stap lijst of veiling |
| Teller rechtsboven | Stap 3 van 3 | Stap lijst of veiling |
| Kop | `<producent> <naam> <jaargang>` | Stap lijst of veiling |
| Achter de kop | · 1 fles | Stap lijst of veiling, veiling gekozen |
| aria-label van de keuze | Lijst of veiling | |
| Keuze, groot woord en zin | Lijst, met eronder: Vaste prijs. Wie het eerst is… | |
| Keuze, groot woord en zin | Veiling, met eronder: Eén of enkele flessen. De hamer beslist. | |
| Veldlabel | Aantal flessen | Lijst gekozen |
| Rij | Op tafel | Lijst gekozen. Rechts `<Dag datum>` |
| Onder Op tafel | Als `<rangtelwoord>` wijn, na de `<Roepnaam>` | Lijst gekozen. Het rangtelwoord is eerste, tweede, derde, vierde, vijfde, zesde, zevende of achtste, daarna `<nummer>`e. Het deel na de komma alleen als er al een wijn op de lijst staat; de roepnaam met alleen een hoofdletter vooraan |
| Kop van het blok | Bieden | Veiling gekozen |
| Veldlabel | Startbod | Veiling gekozen, met € ervoor. Plaatshouder: 250 |
| Veldlabel | Minimale verhoging | Veiling gekozen, met € ervoor |
| Veldlabel | Hamer | Veiling gekozen. Eronder: Veiling start om `<tijd>` |
| Kop van het blok | Alleen van jou | Veiling gekozen |
| Veldlabel | Herkomst | Veiling gekozen. Plaatshouder: Waar komt hij vandaan? |
| Veldlabel | Bewaring | Veiling gekozen. Plaatshouder: Hoe lag hij? |
| Knop spraakopname | Vertel over deze fles | Veiling gekozen, nog niets opgenomen |
| Knop spraakopname | Opgenomen · 0:30 | Veiling gekozen, na een tik |
| Onder die knop | Houd ingedrukt · max. 30 seconden. Leden horen jou, niet een tekst. | Veiling gekozen |
| Uitleg bij het voorbeeld | Voorbeeld: er wordt niets opgenomen. | Veiling gekozen, alleen in het prototype |
| Foutmelding | De avond is gesloten. Zet de wijn klaar voor de volgende avond. | Lijst gekozen en de avond is gesloten |
| Foutmelding | Het aantal moet minstens 1 fles zijn. | Lijst gekozen, het aantal is geen heel getal van 1 of meer |
| Foutmelding | De prijs klopt niet. Schrijf hem als 10,50. | Lijst gekozen, de prijs is niet te lezen of nul |
| Foutmelding | Het startbod klopt niet. Schrijf het als 250. | Veiling gekozen, het startbod is niet te lezen of nul |
| Foutmelding | De minimale verhoging klopt niet. | Veiling gekozen, de verhoging is niet te lezen of nul |
| Foutmelding | De hamer moet in de toekomst vallen. | Veiling gekozen, de eindtijd is leeg of al voorbij |
| Hoofdknop | Zet klaar voor `<weekdag>` | Stap lijst of veiling |
| Kiezer, regel onder een gekozen kaart | Gekozen. Tik om weg te halen | Meerdere wijnen kiezen, "+ Uit de voorraad" |
| Kiezer, veldlabels | Prijs per fles, Aantal flessen | Onder elke gekozen kaart. De groep heet "Prijs en aantal van `<wijn>`" |
| Kiezer, hoofdknop | Kies een of meer wijnen | Nog niets gekozen, uitgeschakeld |
| Gegevens, regel bovenaan | Overgenomen van de avond van `<weekdag en datum>`. Pas aan wat afwijkt. | Een nieuwe avond die de instellingen van de vorige overnam (roadmap 29, O3) |
| Plannen, teller rechtsboven | Stap 1 van 2, Stap 2 van 2 | Twee stappen sinds roadmap 29, O5 |
| Plannen, hoofdknop | Verder: wijnen | Op Gegevens, zolang er iets ontbreekt |
| Plannen, hoofdknop | Bekijk de controle | Op Wijnen, zolang er iets ontbreekt. Opent het paneel Controle |
| Plannen, hoofdknop | Kondig aan | Op beide stappen als het concept compleet is. Opent het paneel als bevestiging |
| Plannen, onder de lijst | Tik op een wijn om prijs of aantal te wijzigen. De letters volgen de volgorde, zoals in WhatsApp. | Alleen als er wijnen staan |
| Paneel, titel | Controle | Er ontbreekt nog iets |
| Paneel, titel | Kondig deze avond aan? | Het concept is compleet |
| Paneel, kopjes | Nog te doen · `<aantal>`, Zo zien leden het | |
| Paneel, hoofdknop | Kondig aan | Uitgeschakeld zolang er iets ontbreekt |
| Paneel, tweede knop | Terug, Nog niet | Terug als er iets ontbreekt, anders Nog niet |
| Kiezer, hoofdknop | Zet 1 wijn klaar, Zet `<n>` wijnen klaar | Vast onderin het paneel |
| Kiezer, melding | De prijs van de `<wijn>` klopt niet. Schrijf hem als 10,50. | |
| Kiezer, melding | Het aantal van de `<wijn>` moet minstens 1 fles zijn. | |
| Kop | Klaar. | Stap klaar |
| Tekst | De `<eerste woord>` staat klaar voor `<weekdag>`. Zo zien leden hem als jij hem op tafel zet: | Stap klaar |
| Kaart, laatste regel | `<bedrag>` / fles · `<aantal>` flessen | Stap klaar, een wijn voor de lijst |
| Kaart, laatste regel | Veiling · startbod `<bedrag-heel>` | Stap klaar, een fles voor de veiling |
| Blokkop | Klaar voor `<weekdag>` | Stap klaar |
| Naast de blokkop | `<aantal>` WIJN of WIJNEN · `<aantal>` VEILING of VEILINGEN | Stap klaar. Enkelvoud bij precies één |
| Hoofdknop | Nog een fles | Stap klaar |
| Tekstlink | Bekijk `<weekdag>` → | Stap klaar |

## Beheer: de voorraad telt mee

Bron: `app/src/schermen/Beheer.tsx` (`NieuweFles`, `BeheerLive`), `app/src/schermen/Voorraad.tsx` (`Voorraad`, `KaartPaneel`), `app/src/onderdelen/Klaarzetten.tsx` (`KlaarzetPaneel`, `MeerdereKiezer`) en `app/src/voorraad.ts` (`telRegel`, `leesTelInvoer`). Toegevoegd op 20 december 2026, roadmap onderwerp 30, stap A. Alles hier staat alleen op het scherm als de schakelaar `VOORRAAD_TELT` aan staat (`VITE_VOORRAAD_TELT=aan`); zonder schakelaar zijn de schermen zoals hierboven. Design-v4 tekent dit niet; de indeling volgt de onderdelen die er al zijn.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Nieuwe fles, veldlabel | Hoeveel heb je er? | Stap nakijken, met het woord flessen achter de waarde als er een waarde is. Ingevuld uit het bericht als dat een aantal noemt; mag leeg blijven |
| Nieuwe fles, veldlabel | Prijs per fles | Stap nakijken, met € voor de waarde. Ingevuld uit het bericht als dat een prijs noemt; mag leeg blijven |
| Nieuwe fles, toelichting | Aantal en prijs mogen leeg blijven; dan kies je ze als je de fles op een avond zet. Herkomst en bewaring vult de app nooit zelf in. | Stap nakijken, in plaats van de toelichting zonder schakelaar |
| Foutmelding | Het aantal klopt niet. Schrijf een heel getal van 0 tot en met 999. | Nieuwe fles, Wijzig de kaart of Tel opnieuw, het aantal is geen heel getal van 0 tot en met 999 |
| Foutmelding | De prijs klopt niet. Schrijf hem als 10,50. | Nieuwe fles of Wijzig de kaart, de prijs is niet te lezen, nul of meer dan € 1000 |
| Voorraad, regel onder een kaart | `<aantal flessen>` · `<bedrag>` | De kaart telt en heeft een prijs. Ook in de kiezers van "+ Uit de voorraad" en Zet op een avond |
| Voorraad, regel onder een kaart | `<aantal flessen>` | De kaart telt en heeft geen prijs |
| Voorraad, regel onder een kaart | niet geteld | De kaart telt niet. Met een prijs: niet geteld · `<bedrag>` |
| Kaart, kop van het blok | In de voorraad | Paneel Uit de voorraad. Eronder dezelfde regel als in de lijst |
| Kaart, toelichting | Zelf geteld op `<dag datum>`. | De kaart telt en Marc zette het aantal zelf. De code zet de datum in kleine letters |
| Kaart, tekstlink | Tel opnieuw | Paneel Uit de voorraad |
| Wijzig de kaart, veldlabels | Hoeveel heb je er?, Prijs per fles | Leeg haalt het aantal of de prijs weg: dan telt de kaart niet meer |
| Paneel, titel | Tel opnieuw | Na een tik op Tel opnieuw |
| Paneel, regel | Volgens de app `<aantal flessen>` | De kaart telt |
| Paneel, regel | Nog niet geteld | De kaart telt nog niet |
| Paneel, veldlabel | Hoeveel heb je er nu? | Met het woord flessen achter de waarde |
| Paneel, toelichting | Tel wat je vrij hebt. Flessen die al op een avond klaarstaan, tel je niet mee. | |
| Paneel, foutmelding | Vul in hoeveel flessen je nu hebt. | Het veld is leeg |
| Paneel, hoofdknop | Bewaar | |
| Klaarzetten, onder prijs en aantal | Van de kaart. Er liggen er `<aantal>`. | De kaart telt; bij één fles: Er ligt er 1. Ook onder elke gekozen kaart in de kiezer |
| Klaarzetten, onder prijs en aantal | Van de kaart. Er liggen geen flessen meer. | De kaart telt en er ligt niets meer |
| Klaarzetten, onder prijs en aantal | Van de kaart. | De kaart telt niet maar heeft een prijs |
| Klaarzetten, foutmelding | Er liggen nog `<aantal>` flessen van de `<korte naam>`. Meer kun je niet klaarzetten. | Het aantal is hoger dan er ligt; bij het wijzigen telt wat al klaarstaat mee. Bij één fles: Er ligt nog 1 fles |
| De avond, blokkop | Terug in de voorraad | De avond is gesloten en er ging iets terug naar een kaart die telt. Naast de kop `<aantal>` WIJN of WIJNEN |
| De avond, regel bij een wijn | `<aantal flessen>` terug in de voorraad | Per wijn met een kaart die telt en een rest |
| De avond, tekstlink | Klopt dit nog? | Opent de kaart, met Tel opnieuw. Voor schermlezers: Klopt dit nog? `<korte naam>` |

## Beheer: het voorstel

Bron: `app/src/schermen/Plannen.tsx` (`VraagVoorstel`, `Wijnen`), `app/src/schermen/Huisregels.tsx`, `app/src/schermen/Voorraad.tsx` (`KaartPaneel`) en `app/src/voorstel.ts` (`REDEN_TEKST`, `tekortTekst`). Toegevoegd op 20 december 2026, roadmap onderwerp 30, stap B. Alles hier staat alleen op het scherm als de schakelaar `VOORSTEL` aan staat (`VITE_VOORSTEL=aan`, en ook `VITE_VOORRAAD_TELT=aan`); zonder schakelaar zijn de schermen zoals hierboven. Design-v4 tekent dit niet; de indeling volgt de onderdelen die er al zijn.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Plannen, blokkop | Voorstel van de app | Onder In voorbereiding. Naast de kop UIT als de huisregels uit staan |
| Plannen, toelichting | De app kiest wijnen uit de voorraad volgens je huisregels: `<aantal>` wijnen op `<weekdag>` om `<begintijd>`. Jij kijkt het na en kondigt aan. | |
| Plannen, knop | Stel een avond voor | Maakt een concept en opent het |
| Plannen, tekstlink | Huisregels → | |
| Plannen, melding | Het voorstel staat uit. Zet het aan in de huisregels. | Na Stel een avond voor, als de huisregels uit staan |
| Plannen, melding bij te weinig | Er liggen maar `<aantal in woorden>` wijnen klaar die mee kunnen. Je wilde er `<aantal in woorden>`. | Na Stel een avond voor, onder het minimum. Bij één: Er ligt maar één wijn klaar die mee kan. Bij geen: Er ligt geen wijn klaar die mee kan. |
| Plannen, melding bij te weinig | Er mist `<aantal> <kleur>`, `<aantal> <kleur>` en `<aantal> <kleur>`. | Per kleur die niet vol kwam, zoals: Er mist één wit en twee rood. |
| Plannen, melding bij te weinig | Dat is te weinig voor een voorstel. Vul de voorraad aan, of plan de avond zelf. | Onder het minimum: er komt geen concept |
| Plannen, tekstlink | Naar de voorraad → | Bij een tekort |
| Concept, stap Wijnen, label | Voorstel van de app | Boven de wijnen, zolang het concept precies het voorstel is. Weg zodra Marc een wijn weghaalt of toevoegt |
| Concept, stap Wijnen, regel bij een wijn | Jij wilde deze erop | Reden `voorkeur` |
| Concept, stap Wijnen, regel bij een wijn | Was vorige keer op, nu weer aangevuld | Reden `restant`: de wijn raakte op de vorige avond uitverkocht |
| Concept, stap Wijnen, regel bij een wijn | Ligt er het langst | Reden `ligt_het_langst` |
| Concept, stap Wijnen, regel bij een wijn | Vult de mix aan | Reden `vult_de_mix`: gekozen om de kleur vol te krijgen of de prijzen te spreiden |
| Concept, stap Wijnen | De eerste twee meldingen bij te weinig, met Naar de voorraad → | Een korter voorstel, met minstens het minimum |
| Kaart, vinkje | Deze wil ik erop | Paneel Uit de voorraad. Gaat vanzelf uit als de kaart op een avond is aangekondigd |
| Huisregels, titel | Huisregels | Vanuit Plannen, en op een breed scherm in het zijmenu |
| Huisregels, toelichting | Zo wil je een avond. De app stelt er een voor uit de voorraad; jij kijkt hem na en kondigt aan. | |
| Huisregels, vinkje | Stel avonden voor | Met eronder: Uit: de app stelt niets voor. Je plant zelf, zoals altijd. |
| Huisregels, blokkop | De vaste avond | Velden: Dag (maandag tot en met zondag), Begint om, Duur in minuten, Titel, Brengen of halen, Waar |
| Huisregels, toelichting | Brengen twee dagen na de avond, halen vier dagen erna. Je past het aan in het voorstel. | |
| Huisregels, blokkop | De wijnen | Velden: Hoeveel wijnen, Geen voorstel onder, bubbels, wit, rosé, rood, zoet, Minstens flessen per wijn, Prijsgrens in euro, Dagen vooraf |
| Huisregels, toelichting | Minstens één wijn onder de prijsgrens en één erboven, als de voorraad dat toelaat. | |
| Huisregels, toelichting | Later maakt de app het voorstel vanzelf, zoveel dagen voor de avond. Nu nog met de knop op Plannen. | Onder Dagen vooraf |
| Huisregels, foutmelding | De kleuren tellen op tot `<som>`, maar je wilt `<aantal>` wijnen. | De mix telt niet op tot het aantal wijnen |
| Huisregels, foutmelding | Kies brengen, halen of allebei. | |
| Huisregels, foutmelding | Een veld klopt nog niet. Kijk de getallen en de titel na. | Een ander veld buiten de grenzen van `huisregels.ts` |
| Huisregels, bevestiging | Bewaard. | Na Bewaar |
| Huisregels, hoofdknop | Bewaar | |

## Beheer: vanzelf plannen

Bron: `app/src/schermen/Huisregels.tsx` (`Aankondigen`), `app/src/schermen/Plannen.tsx` (`Vanzelf`, `Overzicht`) en `app/src/vanzelf.ts` (`VANZELF_TEKST`). Toegevoegd op 20 december 2026, roadmap onderwerp 30, stap D, deel 1. Alleen met de schakelaar `VANZELF` (`VITE_VANZELF=aan`, en ook `VITE_VOORSTEL`, `VITE_VOORRAAD_TELT` en `VITE_AVOND_VANZELF`). Design-v4 tekent dit niet; de indeling volgt de onderdelen die er al zijn. Er staat geen zin van Marc ingevuld: het veld is leeg, en het voorbeeld eronder is gemarkeerd als verzonnen.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Huisregels, blokkop | Aankondigen | Onder De wijnen |
| Huisregels, keuze | Een voorstel aankondigen: Vraag mij eerst · Doe maar | |
| Huisregels, toelichting | Je kijkt elk voorstel na en kondigt zelf aan, zoals nu. | Bij Vraag mij eerst |
| Huisregels, toelichting | Je ziet het voorstel zodra het er is, en een dag later kondigt de app het zelf aan, nooit tussen 21:30 en 9:00; tot dan kun je het tegenhouden op Plannen. | Bij Doe maar |
| Huisregels, melding | Op `<dag datum>` ging de app terug naar Vraag mij eerst. `<reden>` | Als de app zelf terugging; de redenen staan onderaan deze tabel |
| Huisregels, veld | Je vaste zin | Leeg tot Marc hem schrijft |
| Huisregels, toelichting | Zet {wijnen} waar de namen van de wijnen moeten komen. De app schrijft er zelf niets bij. | |
| Huisregels, voorbeeld | Voorbeeld, verzonnen: “Donderdag op tafel: {wijnen}. Tot dan!” | Zolang er geen zin is |
| Huisregels, voorbeeld | Zo ziet hij eruit met de wijnen van nu, met daaronder de zin met de namen | Met een zin; de namen van het nieuwste voorstel, anders van de avond van nu |
| Huisregels, foutmelding | Schrijf eerst je vaste zin. Zonder zin kan Doe maar niet. | Doe maar zonder zin |
| Huisregels, foutmelding | Met Doe maar komt het voorstel minstens 2 dagen vooraf. | Doe maar met Dagen vooraf 1 |
| Huisregels, foutmelding | De zin klopt niet: hoogstens 500 tekens, zonder link, en {wijnen} hoogstens één keer. | |
| Plannen, regel bij een concept | Wordt `<dag datum>` om `<tijd>` aangekondigd | In het overzicht en bovenaan het concept, boven de stappen Gegevens en Wijnen, bij een voorstel dat vanzelf gaat |
| Concept, toelichting | Zoals het nu staat. Doe je niets, dan kondigt de app hem aan met deze tekst: | Met daaronder de tekst |
| Concept, knop | Houd tegen | |
| Concept, melding | Je hield dit voorstel tegen. Pas het aan en kondig zelf aan als je wilt. | Na Houd tegen |
| Concept, melding | De app kondigde dit voorstel niet aan: | Met de redenen eronder |
| Pushmelding | Aangekondigd. Je avond van `<dag datum>` is aangekondigd. Zet het bericht in de groep. | De klok kondigde aan |
| Pushmelding | Niet aangekondigd. `<eerste reden>` | De klok mocht niet aankondigen |
| Reden `stand_vraag` | Je huisregels staan op Vraag mij eerst. | |
| Reden `geen_voorstel` | Deze avond begon je zelf; die kondigt de app nooit aan. | |
| Reden `tegengehouden` | Je hield het voorstel tegen. | |
| Reden `geen_zin` | Er is geen vaste zin voor de aankondiging. | |
| Reden `tekort` | Er staan minder wijnen op dan je huisregels vragen. | |
| Reden `kaart_veranderd` | Een kaart is veranderd sinds het voorstel: opnieuw geteld, zonder prijs, of te weinig flessen. | |
| Reden `rust` | Het is rust: tussen 21:30 en 9:00 kondigt de app niets aan. | |
| Reden `telling_klopte_niet` | Je telde een kaart van de vorige avond opnieuw. | Alleen als reden van teruggaan |
| Reden `geen_voorraad` | Een wijn kon niet op tafel: er waren geen flessen. | Alleen als reden van teruggaan |
| Reden `tijd_buiten_avond` | Een wijn staat op een tijd buiten de avond. | Aankondigen lukte daarna niet |
| Redenen van aankondigen | Zoals Wat er nog ontbreekt bij Plannen, in de korte vorm van `VANZELF_TEKST` | |

## Beheer: afleveren

Bron: `app/src/schermen/Beheer.tsx` (`Afleveren`, `AfleverRij`). Route: `#/beheer/afleveren`; het oude adres `#/beheer/bestellingen` werkt ook.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Woordmerk, onderregel | Beheer | |
| Tekstlink rechtsboven | + Nieuwe fles | |
| Kop | Afleveren | Ook het aria-label van de tabs |
| Onder de kop | Na de avond van `<weekdag>` | |
| Tab | brengen | Met het aantal erachter. Ook bonnen zonder keuze voor brengen of halen staan hier |
| Tab | halen | Met het aantal erachter |
| Tab | klaar | Met het aantal erachter |
| Lege toestand | Niets te doen. | Tab brengen of halen is leeg |
| Lege toestand | Nog niets afgeleverd. | Tab klaar is leeg |
| Rij, naam | `<naam>` | De naam van het lid; in het prototype een verzonnen lid |
| Rij, onder de naam | `<adres>` | Brengen. De delen onder de naam staan achter elkaar met · ertussen |
| Rij, onder de naam | geen adres | Brengen en het lid heeft geen adres |
| Rij, onder de naam | ophalen | Halen |
| Rij, onder de naam | veiling | Een gewonnen fles |
| Rij, onder de naam | door jou ingevoerd | Een bon namens een lid |
| Rij, onder de naam | `<kort tijdvak>` | Brengen of halen is gekozen |
| Rij, onder de naam | brengen of halen nog niet gekozen | Er is nog geen keuze |
| Rij, onder het bedrag | Betaald | De bon is betaald |
| Rij, onder het bedrag | Wacht op betaling | De bon is niet betaald; in goud |
| Rij, flessen | `<aantal>`× | Per wijn, achter een kleine foto |
| Knop in de rij | Stuur betaallink | Niet betaald en niet afgeleverd |
| Knop in de rij | Gebracht | Betaald, niet afgeleverd, de keuze is niet halen |
| Knop in de rij | Opgehaald | Betaald, niet afgeleverd, de keuze is halen |
| Knop in de rij | Terugzetten | Afgeleverd |
| Tekstlink | + Bestelling namens een lid | Uitgeschakeld als de avond gesloten is |
| Toelichting | Namens een lid bestellen kan alleen zolang de avond open is. | De avond is gesloten |
| Hoofdknop | Laat weten: ik ben onderweg | Tab brengen. Uitgeschakeld als er geen betaalde bon met brengen is |
| Tekstlink onder de knop | ← De avond | |
| Melding, kop | Betaallink gestuurd | Na Stuur betaallink |
| Melding, tekst | `<naam>` krijgt een link om `<bedrag>` te betalen, vóór `<weekdag> <tijd>`. | Na Stuur betaallink |
| Melding, kop | Laat weten: ik ben onderweg | Na de hoofdknop |
| Melding, tekst | `<aantal>` lid krijgt een melding: "`<bericht>`" | Na de hoofdknop, bij één lid. Het bericht is voorbeeldtekst in Marcs stem, zie `app/src/voorbeeld.ts`; niet hier overgenomen |
| Melding, tekst | `<aantal>` leden krijgen een melding: "`<bericht>`" | Na de hoofdknop, bij meer leden |

## Beheer: namens een lid

Bron: `app/src/schermen/Beheer.tsx` (`Namens`, `Stap`) en `app/src/regels.ts` (`leesLetters`). Route: `#/beheer/namens`.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Woordmerk, onderregel | Beheer | |
| Terugknop | Terug naar afleveren | |
| Kop, twee regels | Namens / een lid | |
| Stap, nummer en kop | 01, Welk lid? | |
| aria-label van de ledenkeuze | Lid | |
| Ledenkeuze | `<naam>` per lid | In het prototype verzonnen leden uit `app/src/voorbeeld.ts`; niet hier overgenomen |
| Stap, nummer en kop | 02, Welke wijnen? | |
| Veldlabel | Letters en aantallen, zoals in WhatsApp | |
| Plaatshouder in het veld | G2 H1 | |
| Legenda onder het veld | `<letter>` = `<korte naam>` | Per wijn op tafel, met · ertussen |
| Foutmelding onder het veld | "`<invoer>`" begrijp ik niet. Schrijf een letter en een aantal, zoals G2. | Een stuk van de invoer is geen letter met hoogstens twee cijfers |
| Foutmelding onder het veld | Het aantal bij `<letter>` moet minstens 1 zijn. | Het aantal is 0 |
| Foutmelding onder het veld | Wijn `<letter>` staat niet op de lijst. | De letter hoort bij geen wijn |
| Foutmelding onder het veld | De `<korte naam>` staat nog niet op tafel. | De wijn staat nog klaar |
| Foutmelding onder het veld | Van de `<korte naam>` zijn er nog `<voorraad>`. | Er is meer gevraagd dan er is |
| Bon onder het veld | `<aantal>`× `<korte naam> <’jj>`, daarna het bedrag zonder euroteken | De invoer is goed |
| Stap, nummer en kop | 03, Brengen of halen? | |
| aria-label van de keuze | Brengen of halen | |
| Keuze, groot woord en zin | Breng of Haal, met eronder `<tijdvak>` | |
| Tekst onder de keuze | `<adres>` | Brengen gekozen en een lid gekozen dat een adres heeft |
| Tekst onder de keuze | `<naam>` heeft geen adres. | Brengen gekozen en een lid gekozen zonder adres |
| Toelichting | Het lid krijgt een betaallink en heeft 48 uur om te betalen. | |
| Foutmelding boven de knop | De avond is gesloten. | Bij het bestellen, de avond is gesloten |
| Foutmelding boven de knop | Kies het lid. | Geen lid gekozen |
| Foutmelding boven de knop | Kies brengen of halen. | Geen keuze |
| Foutmelding boven de knop | `<naam>` heeft geen adres. Kies halen. | Brengen gekozen voor een lid zonder adres |
| Foutmelding boven de knop | Schrijf welke wijnen, zoals G2 H1. | Het veld is leeg |
| Foutmelding boven de knop | Dezelfde tekst als onder het veld | De invoer heeft een fout |
| Hoofdknop | Bestel | Nog geen lid gekozen |
| Hoofdknop | Bestel voor `<naam>` | Een lid gekozen |
| Melding, kop | Bestelling voor `<naam>` | Na het bestellen |
| Melding, tekst | Het lid krijgt een betaallink en heeft 48 uur om te betalen. | Na het bestellen |

## Gedeelde onderdelen

Bron: `app/src/onderdelen/Kop.tsx`, `Avond.tsx`, `Knoppen.tsx`, `Bon.tsx`, `Flessenrij.tsx`, `Blad.tsx`, `Keuze.tsx`, `Betalen.tsx`, en `app/src/opmaak.ts` voor woorden in bedragen en tijden. `Foto.tsx` en `Keuze.tsx` hebben geen eigen vaste tekst. Geen eigen route.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Titel van de pagina in de browser | Wijnclub | Uit `app/index.html` |
| Kop: woordmerk | Marc, Kookt, met als onderregel Wijnclub | Op Afleveren en Namens een lid is de onderregel Beheer |
| Kop: knop rechts | Vraag Marc | Op schermen met de gewone kop: Net op, een bon of fles die er niet is |
| Kop: bericht dat klaarstaat in WhatsApp | Hoi Marc, | Als het scherm geen eigen bericht meegeeft. Eindigt op een spatie |
| Kop: aria-label navigatie over een foto | Navigatie | Wijn van de lijst en Bijzondere fles |
| Live-balk: aria-label terugknop | Terug naar de avond | In de zaal en bij eenmaal andermaal |
| Live-balk: tekst | VERBINDING HERSTELLEN… | De verbinding is weg; vervangt de tekst links, de rechterkant verdwijnt |
| Bericht van Marc: afzender | MARC · `<tijd>` | Onder een gewoon bericht met een tijd |
| Bericht van Marc: afzender | — MARC · `<tijd>` | Onder een groot bericht met een tijd: aankondiging en hamerslag |
| Keukenbon: label | BON · `<AANTAL FLESSEN>` | Op Aanbod: de avond en Wijn van de lijst, als de avond open is en er een fles gekozen is. De code zet 1 fles of `<aantal>` flessen in hoofdletters |
| Keukenbon: totaal | `<bedrag>` | |
| Keukenbon: knop | BESTEL | Gaat naar De bon |
| Flessenrij: aria-label | Aantal flessen van `<naam> <jaargang>` | |
| Flessenrij: achter de rij | + `<aantal>` | Er zijn meer dan 12 flessen; het aantal is wat niet getekend is |
| Flessenrij: status | `<aantal>` OVER | Er zijn flessen en er is niets gekozen |
| Flessenrij: status | `<aantal>` GEKOZEN, daarna `<aantal>` OVER | Er is iets gekozen. Het eerste deel in goud |
| Flessenrij: status | OP IS OP | Er zijn geen flessen meer |
| Flessenrij: status met uitleg | Tik op de flessen die je wilt | Op Wijn van de lijst, als er flessen zijn |
| Flessenrij: status met uitleg, vervolg | · `<aantal>` gekozen | Op Wijn van de lijst, als er iets gekozen is |
| Flessenrij: aria-label minknop | Eén fles minder van `<naam> <jaargang>` | Uitgeschakeld bij nul gekozen. De knoppen verdwijnen als de wijn op is |
| Flessenrij: aria-label plusknop | Eén fles meer van `<naam> <jaargang>` | Uitgeschakeld als alles gekozen is |
| Panelen: aria-label van het paneel | Gelijk aan de titel van het paneel | |
| Panelen: aria-label sluitknop | Sluit | |
| Knoppen: prijs per fles | €, het bedrag, / FLES | In de feed |
| Knoppen: groot bedrag | €, het bedrag | Het euroteken klein en grijs |
| Bon: vaste woorden | BON, TAFEL, TOTAAL | Zie De bon |
| Bon: regel | `<aantal>`× `<naam> <’jj>`, daarna het bedrag zonder euroteken | |
| Betalen: titel van het paneel | Betaalpagina van Mollie | Staat in het prototype in voor de betaalpagina van Mollie |
| Betalen: tekst | Hier ga je naar Mollie om `<bedrag>` te betalen. In dit voorbeeld wordt niets betaald; kies wat er gebeurt. | Alleen in het prototype |
| Betalen: knop | Betaling lukt | Alleen in het prototype |
| Betalen: knop | Betaling mislukt of afgebroken | Alleen in het prototype |
| Opmaak: aantal flessen | 1 fles | Precies één |
| Opmaak: aantal flessen | `<aantal>` flessen | In de andere gevallen |
| Opmaak: tijdvak | `<Weekdag>` tussen `<tijd>` en `<tijd>` | |
| Opmaak: hoe lang geleden | zojuist | Korter dan een minuut |
| Opmaak: hoe lang geleden | `<minuten>` min | Korter dan een uur; daarna de tijd |

## Alleen in het prototype

Bron: `app/src/onderdelen/Voorbeeldbalk.tsx`, `app/src/onderdelen/Pushmelding.tsx`, `app/src/onderdelen/WhatsApp.tsx`, en `app/src/staat.tsx` voor de teksten van de meldingen. Geen eigen route: de balk en de melding staan boven elk scherm. De meldingen zelf horen bij de echte app; het prototype toont ze alleen in de app in plaats van als pushmelding.

### Voorbeeldbalk

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Balk bovenaan | Voorbeeld · er wordt niets besteld · probeer | Altijd; een tik opent het paneel |
| Titel van het paneel | Probeer het voorbeeld | |
| Tekst | Alle wijnen, prijzen, leden en teksten zijn voorbeelden. Er wordt niets besteld, betaald of verstuurd. Hiermee laat je zien wat er gebeurt als iemand anders iets doet. | |
| Tussenkop | Open beslissingen uit het ontwerp | |
| Schakelaar, label | Bijnamen in de biedlog | |
| Schakelaar, uitleg | Aan: Bieder 7. Uit: alleen bedragen en tijden, zoals het plan | |
| Schakelaar, label | Live-stip, Net op tafel en de klok | |
| Schakelaar, uitleg | Uit: zo rustig als het plan, zonder klok in de laatste twee minuten | |
| Tussenkop | Voor het testen | |
| Schakelaar, label | De veiling loopt altijd | |
| Schakelaar, uitleg | Aan: er staat altijd een veiling open, ook vóór en na de avond. Na de hamer begint er een nieuwe. Uit: de veiling begint op de avond, zoals het plan | |
| Schakelaar, stand | AAN | De schakelaar staat aan |
| Schakelaar, stand | UIT | De schakelaar staat uit |
| Tussenkop | Wat er gebeurt | |
| Proefactie | Sla inloggen over, met uitleg: Meteen naar de aankondiging | Niet ingelogd |
| Proefactie | Log uit, met uitleg: Het inloggen begint opnieuw bij je e-mailadres | Ingelogd |
| Proefactie | Spring naar de lopende avond, met uitleg: Marc is 22 minuten bezig: drie wijnen op tafel, de Chianti staat nog klaar | De avond is niet gesloten |
| Proefactie | Marc zet de `<korte naam>` op tafel, met uitleg: De wijn verschijnt bovenaan de feed als nieuwste | De avond is live en er staat een wijn klaar |
| Proefactie | Een ander lid koopt de `<korte naam>` op | De avond is live en er staat een wijn met voorraad op tafel |
| Uitleg bij die proefactie | Tik daarna op Bestel en Betaal: zo zie je wat er gebeurt als een wijn net op is | Het lid heeft die wijn gekozen |
| Uitleg bij die proefactie | In de feed verschijnt "is op" | Het lid heeft niets gekozen wat nog voorraad heeft |
| Proefactie | Open de veiling nu, met uitleg: In plaats van om `<tijd>`. Marc kan dit ook in zijn beheer | De avond is live, de veiling is open en de zaal nog niet |
| Proefactie | Een ander lid biedt hoger | De veiling is open, en de zaal is open of de avond is niet meer aangekondigd |
| Uitleg bij die proefactie | Je krijgt een melding dat je overboden bent | Het lid heeft het hoogste bod |
| Uitleg bij die proefactie | Er komt een bod bij in de biedlog | Het lid heeft niet het hoogste bod |
| Proefactie | Spring naar de laatste minuten, met uitleg: Eenmaal, andermaal: de hamer valt over 1:40, tenzij er nog geboden wordt | Als bij Een ander lid biedt hoger |
| Proefactie | Laat de hamer vallen | Als bij Een ander lid biedt hoger |
| Uitleg bij die proefactie | Jij hebt het hoogste bod, dus jij wint (VER-KOCHT.) | Het lid heeft het hoogste bod |
| Uitleg bij die proefactie | Wie het hoogste bod heeft, wint. Bied eerst zelf om te winnen | Het lid heeft niet het hoogste bod |
| Proefactie | Sluit de avond, met uitleg: Niemand kan nog bestellen. Daarna toont de app de terugblik | De avond is live en open |
| Proefactie | Verbinding valt weg | De avond is live en er is verbinding |
| Proefactie | Verbinding is terug | De avond is live en de verbinding is weg |
| Uitleg bij die twee proefacties | De live-balk zegt dan "verbinding herstellen". Bestellen en bieden blijven werken | |
| Proefactie | Marc: de avond, met uitleg: Wijnen op tafel zetten, iets zeggen, de veiling starten | Altijd |
| Proefactie | Marc: nieuwe fles, met uitleg: Fotografeer de fles, kijk het na, lijst of veiling | Altijd |
| Proefactie | Marc: afleveren, met uitleg: Brengen, halen, betaallinks en "ik ben onderweg" | Altijd |
| Proefactie | Begin opnieuw, met uitleg: Alles terug naar het begin, met inloggen | Altijd |

### Nagebootste pushmelding

De melding verdwijnt na zeven seconden of na een tik.

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Bron boven de melding | W, daarna: WIJNCLUB · nu | De letter W staat in een vakje en is verborgen voor schermlezers |
| Melding, kop | Marc is begonnen | De avond begint en het lid vroeg een herinnering |
| Melding, tekst | De eerste wijn komt zo op tafel. | Bij die kop |
| Melding, kop | De veiling is begonnen | De zaal gaat open doordat Marc of de proefactie de veiling start |
| Melding, tekst | `<naam>`, vanaf `<bedrag-heel>`. Hamer om `<tijd>`. | Bij die kop. De naam van de fles |
| Melding, kop | Je bent overboden op de `<eerste woord>` | Een ander biedt hoger terwijl het lid de hoogste was |
| Melding, tekst | Hoogste bod nu `<bedrag-heel>`. Hamer om `<tijd>`. | Bij die kop |
| Melding, kop | Je hebt de `<eerste woord>` gewonnen | De veiling sluit en het lid heeft het hoogste bod |
| Melding, tekst | Voor `<bedrag-heel>`. Betaal binnen 48 uur. | Bij die kop |
| Melding, kop | De veiling is afgelopen | De veiling sluit, het lid bood en won niet |
| Melding, tekst | De `<naam>` ging voor `<bedrag-heel>`. | Bij die kop |
| Melding, kop | Je bon is vervallen | Een bon van het lid van de lijst is niet op tijd betaald |
| Melding, tekst | Je betaalde niet binnen 15 minuten. De flessen staan weer op tafel. | Bij die kop |
| Melding, kop | De avond is gesloten | De avond wordt gesloten |
| Melding, tekst | Zodra er een nieuwe avond is, krijg je een melding. | Bij die kop |
| Meldingen uit beheer | Zie Beheer: afleveren en Beheer: namens een lid | Deze verschijnen op het toestel van Marc, als bevestiging |

### WhatsApp-paneel

| Plek | Tekst | Wanneer |
| --- | --- | --- |
| Titel van het paneel | Naar WhatsApp | Na Vraag Marc of Vraag Marc in WhatsApp |
| Bericht | Het bericht dat klaarstaat | Zie de regels Bericht dat klaarstaat in WhatsApp per scherm |
| Tekst | In de echte app opent WhatsApp met Marcs nummer en dit bericht. In dit voorbeeld staat zijn nummer er nog niet in; je kiest zelf een gesprek. | |
| Knop | Open WhatsApp | |

## Niet overgenomen

Deze teksten staan in de code maar niet in dit document, omdat ze in de stem van Marc zijn of voorbeeldinhoud zijn. De eerste groep is als voorbeeld gemarkeerd. Bij de tweede groep is niet zeker of het een vaste tekst van de app is of een tekst die Marc zelf schrijft; die beslissing is aan Aidan en Marc.

Als voorbeeld gemarkeerd, of uit `app/src/voorbeeld.ts`:

- `app/src/voorbeeld.ts`, het hele bestand: de verzonnen leden met adres en e-mailadres, de wijnen en de bijzondere fles met hun teksten, de inleiding van de avond, Marcs berichten in de feed en de biedlog, de snelle zinnen, het voorbeeldbericht voor Plak tekst, het voorbeeldetiket, de haalplek en de aantallen leden die kijken.
- `app/src/schermen/Bestelling.tsx:69`: de zin in de voet van de bon, met Marcs naam eronder. Regel 81 noemt hem een zin in de stem van Marc.
- `app/src/schermen/Marc.tsx:32-33`: de tekst waarin Marc zich voorstelt. Regel 35 noemt hem een voorbeeldtekst.
- `app/src/schermen/Beheer.tsx:248`: de plaatshouder in het veld Plak je WhatsApp-bericht, een verzonnen berichtkop met een wijnnaam.

Niet gemarkeerd, wel in de ik-vorm van Marc:

- `app/src/schermen/Welkom.tsx:110`: de zin boven de vraag naar de leeftijd.
- `app/src/schermen/Welkom.tsx:112`: de zin na een tik op Nee.
- `app/src/schermen/Bestelling.tsx:17`: de twee zinnen onder Breng en Haal (`leverZin`), met de dag erin. Ze staan ook op de bon van een gewonnen fles (`Toestanden.tsx:107`).
- `app/src/schermen/Toestanden.tsx:59`: de zin op een open bon van de lijst, met de tijd tot wanneer de flessen vastgehouden worden.
- `app/src/schermen/Marc.tsx:26-27`: de kop over het portret.

De voorwaarden en de privacytekst staan ook in de ik-vorm van Marc. Die zijn wel overgenomen, met de waarschuwing dat het een concept is.

## Opgevallen

Niets hiervan is aangepast; de teksten hierboven staan zoals in de code.

- `app/src/schermen/Bieding.tsx:87`, `app/src/schermen/Beheer.tsx:627`, `app/src/schermen/Aanbod.tsx:58`, `app/src/schermen/Beheer.tsx:569` en `app/src/schermen/Beheer.tsx:181`: geen enkelvoud. Bij één staat er 1 BIEDINGEN, 1 biedingen, 1 wijnen, 1 flessen. Elders in beheer is er wel een enkelvoud (WIJN, VEILING).
- `app/src/schermen/Bieding.tsx:49`: een gesloten veiling toont VERKOCHT VOOR, ook als er niet geboden is; het bedrag eronder is dan het startbod.
- `app/src/schermen/Bieding.tsx:45`: UIT MARCS KELDER staat vast in de herkomstregel van elke bijzondere fles. Het is een bewering over de fles die niet uit de gegevens komt.
- `app/src/schermen/Bieding.tsx:226`: De veiling van vanavond staat er ook als de instelling De veiling loopt altijd een veiling buiten de avond opent.
- `app/src/schermen/Toestanden.tsx:64`: een vervallen bon zegt De flessen staan weer op tafel, ook bij een gewonnen fles; die gaat niet terug op tafel. Met een open avond volgt dan ook je kunt ze opnieuw kiezen.
- `app/src/schermen/Toestanden.tsx:32-35`: de status `terugbetaald` uit `types.ts` heeft geen eigen kop of zin; zo'n bon toont Betalen. met de knop Terug naar het aanbod.
- `app/src/schermen/Toestanden.tsx:101` en `:115`: Hoe wil je hem krijgen? staat in het enkelvoud, Hoe je ze krijgt in het meervoud, ook bij één gewonnen fles.
- `app/src/schermen/Toestanden.tsx:43` tegenover `app/src/schermen/MijnBestelling.tsx:62`: hetzelfde nummer heet de ene keer Bestelling Nº en de andere keer Bon Nº. Het plan zegt dat het in schermteksten de bon heet. Ook het bericht aan Marc zegt bestelling (`Toestanden.tsx:78`).
- `app/src/schermen/Toestanden.tsx:38` tegenover `app/src/schermen/Bieding.tsx:345`: dezelfde betaalknop voor een gewonnen fles toont het bedrag op de bon met centen en op de hamerslag zonder.
- `app/src/schermen/Bestelling.tsx:86` tegenover `:74`: de knop zegt Kies breng of haal, het label van de keuze en de bon in Je bestellingen zeggen brengen of halen.
- `app/src/schermen/Toestanden.tsx:163`: bij meer wijnen met een tekort wordt de zin Van de A zijn er nog 2, de B zijn er nog 1. Het woord van staat er maar één keer.
- `app/src/schermen/Beheer.tsx:297` en `:353`: er is Stap 2 van 3 en Stap 3 van 3, maar de stap met de foto toont geen Stap 1 van 3. Het scherm Klaar is een vierde scherm zonder teller.
- `app/src/schermen/Beheer.tsx:366` tegenover `:357`: de keuze Veiling zegt Eén of enkele flessen, de kop erboven zegt bij een veiling altijd · 1 fles.
- `app/src/schermen/Beheer.tsx:571`: Bewerk opent het scherm voor een nieuwe fles met een leeg begin, niet de wijn waar de link bij staat.
- `app/src/schermen/Beheer.tsx:896`: de zin Het lid krijgt een betaallink en heeft 48 uur om te betalen. heeft de stijl van een uitleg bij het voorbeeld (`uitleg-voorbeeld`), maar is een vaste regel.
- `app/src/schermen/Beheer.tsx:752`: de knop en de kop van de melding zijn dezelfde tekst, Laat weten: ik ben onderweg.
- `app/src/schermen/Welkom.tsx:95-96`: Open mail vult in het prototype een code in; wat de link in de echte app doet, staat niet in de code.
- `app/src/schermen/Welkom.tsx:47`: het aria-label van de voortgangsbalk is alleen het woord Stap.
- `app/src/schermen/MijnBestelling.tsx:51`: een afgeleverde bon zonder keuze voor brengen of halen krijgt de status Gebracht.
- `app/src/onderdelen/Voorbeeldbalk.tsx:44` en `:51`: de uitleg noemt de Chianti bij naam.
- `app/src/staat.tsx:456`: de melding De veiling is afgelopen gebruikt de volle naam van de fles, de andere meldingen het eerste woord.
- Letterlijke teksten bevatten op vier plekken een lang streepje: voor MARC onder een citaat en onder een groot bericht, voor Marc achter de zin bij Niets open, en in de rand met de hamertijd.
