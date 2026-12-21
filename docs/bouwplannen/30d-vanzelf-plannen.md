# Bouwplan 30D: vanzelf plannen

> **Stand op 20 december 2026: deel 1 is gebouwd, deel 2 staat open.** Deel 1 (de regels in `domein/vanzelf.py` en `app/src/vanzelf.ts` met gedeelde gevallen, `stand`, `aankondiging` en `terugGezet` in de huisregels, de klok en Houd tegen in de voorbeeldserver, en de schermen) staat in het prototype, achter de schakelaar `VANZELF` (`VITE_VANZELF=aan`), standaard uit; hij gaat alleen aan als ook `VOORSTEL` en `AVOND_VANZELF` aan staan. De feiten staan in Vanzelf aankondigen in hoofdstuk 3 en in hoofdstuk 2 en 8 van de [bouwspecificatie](../bouwspecificatie.md). De poort hieronder (0) is niet gepasseerd: dit deel is gebouwd om het te kunnen laten zien, niet omdat Marc ja zei. Dit plan blijft staan tot deel 2 gebouwd is.
>
> **Open (deel 2):** de poort; de taak `kondig` in `handlers/taak.py` en de gedeelde stap naar `aangekondigd` met `beheer_lijsten.py`; het maken van het voorstel door de taak van 30B; `PUT /api/beheer/huisregels` met `stand` en `aankondiging`, `POST /api/beheer/lijsten/{lijstId}/houd-tegen` en de velden in `GET /api/beheer/lijsten`, met schema's in `contract/`; de rechten van Taak in `api_stack.py` met de stacktest; de instelling van Aidan in de stack; de melding een dag vooraf en na het aankondigen (week 7); de integratietest met de taak en Houd tegen tegelijk; het besluit in het pilotplan en de juridische check; beveiliging.md.
>
> **Keuzes bij de bouw van deel 1:** de standen heten `vraag` en `doe-maar`, zoals in de tabel hieronder. De drie velden zijn optioneel in `controleerHuisregels`, zodat huisregels van stap B geldig blijven; `doe-maar` vraagt een zin en `dagenVooraf` van minstens 2 (een dag bedenktijd, en daarna nog tijd voor de avond). De zin is hoogstens 500 tekens, mag regels hebben, geen link, en `{wijnen}` hoogstens één keer; zo past de aankondiging met twaalf namen van 120 tekens altijd in `MAX_INLEIDING`. Er komt een reden `geen_voorstel` bij: een avond die Marc zelf begon, gaat nooit vanzelf. `kaart_veranderd` betekent: de kaart is weg, heeft geen prijs, telt niet meer, is na `gemaaktOp` opnieuw geteld (`geteldOp`), of de wijn heeft minder dan `minFlessen` flessen. De melding (`meldingOp`) gaat uit als het voorstel er is, of om 9:00 als dat in de rust is; `kondigAanOp` is 24 uur later, en in de rust 9:00. Een korter voorstel krijgt geen `kondigAanOp`. Is bij het afgaan de enige reden de rust, dan schuift de klok op naar 9:00 in plaats van op te geven. Kondigt de klok aan, dan wordt de zin met de namen de inleiding van de avond, tenzij Marc er zelf een schreef. De klok zet `nietVanzelf` (wanneer en de redenen) op het concept als hij niet mocht. `terugGezet` blijft staan zolang de stand op "Vraag mij eerst" blijft. "Tel opnieuw" zet de stand terug als de avond gesloten is en de kaart op die avond stond, ook bij een avond zonder voorstel. Het voorstel maakt Marc in het prototype nog met de knop; de klok maakt het niet. De domeintest heet `tests/functions/test_vanzelf_regels.py`, naast de browsertest `tests/web/test_vanzelf.py`. In AWS moet `zoneinfo` de tijdzonegegevens hebben: na te gaan in de Lambda-runtime, anders `tzdata`.

Gemaakt op 20 december 2026. Dit is het bouwplan voor stap D van onderwerp 30 op de [roadmap](../roadmap.md): de app kondigt het voorstel zelf aan, tenzij Marc het tegenhoudt. Het is bedoeld voor een eigen sessie in een eigen worktree. Het bouwt op [30A](30a-voorraad-telt.md), [30B](30b-voorstel.md) en stap C (gebouwd op 20 december 2026, achter een schakelaar; zie De avond loopt vanzelf in hoofdstuk 3 van de [bouwspecificatie](../bouwspecificatie.md)), en voegt weinig code toe: het is vooral één stand en de regels eromheen.

Is het gebouwd, dan staan de feiten in de bouwspecificatie en verdwijnt dit bestand in dezelfde PR.

## Wat er komt

In de huisregels kiest Marc "Vraag mij eerst" of "Doe maar". Met "Doe maar" krijgt hij het voorstel een dag vóór de aankondiging te zien, met één knop "Houd tegen". Doet hij niets, dan kondigt een taak de avond aan. Er komt geen tabel of dienst bij.

| Veld | Waar | Waarden | Stand |
| --- | --- | --- | --- |
| `stand` | de rij `huisregels` in `instellingen` | `vraag` (standaard) of `doe-maar` | **Nieuw** |
| `aankondiging` | de rij `huisregels` | Marcs vaste zin, hoogstens `MAX_INLEIDING` tekens | **Nieuw** |
| `terugGezet` | de rij `huisregels` | De reden waarom de app terugging naar `vraag`, en wanneer | **Nieuw** |
| `kondigAanOp` | `lijsten` | UTC-tekst: wanneer de taak aankondigt | **Nieuw** |
| `tegengehouden` | `lijsten` | UTC-tekst: Marc hield dit voorstel tegen | **Nieuw** |

## 0. De poort vooraf

1. **Aidan: is stap D het doel?** Het is een open keuze bij onderwerp 30. Eén tik per avond, stap B, geeft het grootste deel van de winst.
2. **Marc: wil hij een avond die hij niet zag?** Het is zijn naam en zijn club. Zonder zijn uitdrukkelijke ja wordt dit niet gebouwd.
3. **De meting uit 30B:** vijf voorstellen achter elkaar met `gewisseld` op hoogstens 1, en na elk van die avonden klopte de telling.
4. **Gebouwd zijn:** 30A, 30B deel 2, 30C, de meldingen van week 7 en de signalen van onderwerp 19.
5. **De juridische check.** Een aankondiging is reclame voor alcohol aan leden. Laat toetsen of het uitmaakt dat geen mens hem verstuurde; zie de regels van onderwerp 3.

## 1. Regels: `functions/wijnclub/domein/vanzelf.py`

Zonder AWS, met tests in `tests/functions/test_vanzelf.py`.

- **`mag_vanzelf(huisregels, voorstel, kaarten, nu)`** geeft de redenen waarom niet, in een vaste volgorde. Leeg betekent: de taak mag aankondigen.
  - `stand_vraag`: de stand is niet `doe-maar`, of de schakelaar staat uit.
  - `tegengehouden`: Marc hield dit voorstel tegen.
  - `geen_zin`: er is geen vaste zin die Marc bewaarde.
  - `tekort`: het voorstel heeft minder wijnen dan `aantalWijnen`. Een korter voorstel gaat nooit vanzelf.
  - `kaart_veranderd`: een gekozen kaart heeft intussen minder flessen dan klaargezet, of geen prijs meer.
  - `rust`: het moment valt tussen 21:30 en 9:00 Nederlandse tijd.
  - De redenen van `waarom_niet_aankondigen` in `domein/avond.py` komen erachter, ongewijzigd.
- **`aankondiging(zin, wijnen)`**: Marcs zin, met op de plek van `{wijnen}` de korte namen van de wijnen, in volgorde, gescheiden door komma's en "en". Geen model. Een zin zonder `{wijnen}` blijft zoals hij is.
- **`terug_naar_vraag(gebeurtenis)`**: zet de stand terug bij een van drie gebeurtenissen:
  - Marc hield een voorstel tegen.
  - Marc zette na een avond de telling van een kaart recht ("Tel opnieuw" in 30A) op een kaart die op die avond stond.
  - Een wijn van een voorstel kon niet op tafel omdat er geen voorraad was.

## 2. De taak

- **Twee momenten.** De taak van 30B maakt het voorstel op `dagenVooraf`. Is de stand `doe-maar`, dan zet ze ook `kondigAanOp` op 24 uur later, niet in de rust, en een eenmalige taak `<lijstId>-kondig` in de schemagroep.
- **De taak `kondig`** in [handlers/taak.py](../../functions/wijnclub/handlers/taak.py): leest de avond, de wijnen, de kaarten en de huisregels, vraagt `mag_vanzelf`, en doet daarna precies wat `wijzig` in [handlers/beheer_lijsten.py](../../functions/wijnclub/handlers/beheer_lijsten.py) doet bij `aangekondigd`: de status zetten met de voorwaarde dat hij nog `concept` is, en de taken voor openen, sluiten en op tafel zetten. Haal dat stuk uit de handler naar één functie die beide gebruiken, zodat er geen tweede weg naar `aangekondigd` ontstaat.
- **Geeft `mag_vanzelf` een reden,** dan gebeurt er niets met de avond: het concept blijft staan, Marc krijgt een melding met de reden in gewone taal, en de stand gaat terug naar `vraag` als de reden `kaart_veranderd` of `tekort` is.
- **Rechten in [api_stack.py](../../infra/wijnclub_infra/api_stack.py).** De functie Taak krijgt erbij: lezen in `instellingen` en `wijnkaarten`, `UpdateItem` op `instellingen`, en taken aanmaken in de eigen groep met de eigen rol, zoals de functie voor de avonden al mag. Een test in `tests/infra` legt vast dat ze niets met `bestellingen`, `leden` of Mollie mag.
- **Twee keer afgaan doet niets:** de voorwaarde is de status `concept` en `kondigAanOp` niet later dan nu plus een minuut.

Een integratietest in `tests/integratie`: de taak en Marcs "Houd tegen" tegelijk. Wint Marc, dan blijft de avond een concept. Wint de taak, dan krijgt Marc de fout `ongeldige_overgang` en ziet hij dat de avond al is aangekondigd.

## 3. Aanroepen

- `PUT /api/beheer/huisregels` neemt `stand` en `aankondiging` aan. Naar `doe-maar` alleen als de zin er is; anders `400`.
- `POST /api/beheer/lijsten/{lijstId}/houd-tegen`, zonder velden: zet `tegengehouden`, met de voorwaarde dat de status `concept` is. Het concept blijft staan, zodat Marc het kan aanpassen en zelf kan aankondigen.
- `GET /api/beheer/lijsten` geeft `kondigAanOp`, `tegengehouden` en `voorstel` mee.
- Schema's in `contract/`: `huisregels`, `huisregels-aanvraag` en `beheer-lijst`.

## 4. Schermen

- **Huisregels:** de keuze "Vraag mij eerst" of "Doe maar", met onder de tweede in één zin wat er dan gebeurt en wanneer Marc bericht krijgt. Daaronder het veld voor zijn vaste zin, met een voorbeeld van hoe de aankondiging eruitziet met de wijnen van nu erin. Ging de app zelf terug naar "Vraag mij eerst", dan staat de reden erbij.
- **Plannen:** een voorstel dat vanzelf aangekondigd wordt, toont bovenaan het concept, boven de stappen Gegevens en Wijnen, "Wordt donderdag om 10:00 aangekondigd" en de knop "Houd tegen". Kondig aan in het paneel Controle blijft, voor wie niet wil wachten.
- **De melding** een dag vooraf: "Donderdag kondig ik deze avond aan: zes wijnen. Kijk hem na of houd hem tegen." Met e-mail als terugval. Een tik opent het concept in Plannen; de melding zelf doet niets.
- **Na het aankondigen:** "Je avond van donderdag is aangekondigd", met de link naar het bericht dat Marc in de WhatsApp-groep plaatst. Dat blijft zijn handeling; zie onderwerp 3.
- Het ontwerp tekent dit niet. Aidan levert de huisregels en de regel in Plannen.

Browsertest `tests/web/test_vanzelf.py`: de stand kiezen zonder zin (kan niet), een voorstel dat vanzelf wordt aangekondigd als de klok vooruit gaat, een voorstel tegenhouden, en de stand die terugvalt na een telling die niet klopte. Daarna `/verify`.

## Regels

- **Geen tekst die Marc niet schreef.** De aankondiging is zijn zin met namen erin. Het model schrijft in deze stand niets, ook geen concept.
- **De zin is van Marc.** Er staat geen voorbeeldzin ingevuld: een leeg veld, en zonder zin geen "Doe maar".
- **Een dag bedenktijd is het minimum.** `kondigAanOp` ligt nooit minder dan 24 uur na de melding, en de melding gaat niet uit in de rust.
- **Alles is terug te zien.** De avond bewaart het voorstel, de redenen per wijn, wanneer de melding uitging en wie aankondigde: `marc` of `taak`. In het logboek staat hetzelfde, zonder namen van leden.
- **Twee schakelaars.** Marc zet het uit in de huisregels. Aidan zet het uit met een instelling in de stack, die de taak `kondig` niets laat doen; dat is ook de stand in `prod` tot Marc ja zei.
- **De taak verandert nooit een avond die al is aangekondigd,** en maakt geen tweede avond als er al een aangekondigd of open is: dat is `andere_avond`.

## Documenten, in dezelfde PR

- [Pilotplan](../../pilotplan-marcs-wijnclub.md): een besluit erbij, "Aankondigen zonder Marc", met wie het nam en wanneer. Bij Juridisch en privacy: wat de check over de aankondiging zei.
- [Bouwspecificatie](../bouwspecificatie.md): hoofdstuk 2 (de vijf velden), hoofdstuk 3 (de overgang van `concept` naar `aangekondigd` door een taak, en de voorwaarden), de API en hoofdstuk 8.
- [Roadmap](../roadmap.md), onderwerp 30: stap D "gebouwd", en de open keuze over stap D als besloten.
- [beveiliging.md](../beveiliging.md): de rechten van de functie Taak, die nu meer mag dan een status zetten.
- [schermteksten.md](../schermteksten.md).
- Verwijder dit bouwplan.

## Niet in deze sessie

- Het bericht in de WhatsApp-groep plaatsen. Dat kan niet; zie onderwerp 3.
- Een agent waar Marc mee praat. Dat is de vijfde stap bij onderwerp 30, en nog niet nagezocht.
- De veiling vanzelf. Startbod, herkomst en bewaring komen altijd van Marc.
- Uitrollen. Geen `cdk deploy`.

## Controleren

```bash
source .venv/bin/activate && pytest
```

```bash
cd app && npm ci && npm run lint && npm test && npm run build
```

```bash
cd infra && npx aws-cdk@2.1149.0 synth -c afzender_email=noreply@voorbeeld.nl
```

Daarna in de browser, op telefoonbreedte:

1. Kies "Doe maar" zonder zin: het moet geweigerd worden.
2. Bewaar een zin, laat een voorstel maken en zet de klok een dag vooruit. Is de avond aangekondigd, met de zin en de namen?
3. Doe hetzelfde en houd het voorstel tegen. Blijft het een concept, en staat de stand op "Vraag mij eerst"?
4. Haal na het voorstel flessen van een gekozen kaart af. Wordt er niet aangekondigd, en krijgt Marc de reden?
5. Zet de instelling van Aidan uit en kijk of er niets vanzelf gebeurt.

## Parallel met andere worktrees

Dit plan raakt `handlers/taak.py`, `handlers/beheer_lijsten.py`, `domein/avond.py`, `api_stack.py`, `contract/`, `Plannen.tsx`, het scherm Huisregels, `voorbeeldserver.ts` en de vier documenten.

- **Niet tegelijk met** [30B](30b-voorstel.md) deel 2 en met wijzigingen aan stap C: alle drie raken de functie Taak en haar rechten.
- **Niet tegelijk met** de veiling van week 6 en de meldingen van week 7.
- **Wel tegelijk met** werk aan de ledenschermen en aan het nakijkscherm van een nieuwe fles.
