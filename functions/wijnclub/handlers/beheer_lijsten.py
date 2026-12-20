"""De avonden in beheer. Zie docs/bouwspecificatie.md, hoofdstuk 3 en 5.

- `GET /api/beheer/lijsten` en `GET /api/beheer/lijsten/{lijstId}`: de avonden, ook in `concept`, met hun wijnen.
- `POST /api/beheer/lijsten`: een nieuw concept.
- `PUT /api/beheer/lijsten/{lijstId}`: wijzigen, aankondigen (`status` `aangekondigd`), eerder beginnen (`open`) en
  eerder sluiten (`gesloten`). Aankondigen en een andere tijd zetten de taken in EventBridge Scheduler. `vanzelf`
  zet de avond die vanzelf loopt aan of uit; uit ("Ik doe het zelf") wist de tijden van de wijnen.
- `POST /api/beheer/lijsten/{lijstId}/feed`: iets tegen de tafel zeggen.

Alleen voor de groep `beheer`. In het logboek staat alleen de soort fout.
"""
from __future__ import annotations

import uuid
from typing import Any, Dict, Mapping

from wijnclub import antwoord, beheer, opslag, taken
from wijnclub.domein import avond, dynamo, tijd
from wijnclub.domein.avond import AvondFout

TABELLEN = ("lijsten", "wijnen", "feed")


def _lijst(event: Mapping[str, Any]) -> Dict[str, Any]:
    lijst = opslag.lees("lijsten", lijstId=beheer.pad(event, "lijstId"))
    if lijst is None:
        raise AvondFout("niet_gevonden")
    return lijst


def _toon(lijst: Mapping[str, Any]) -> Dict[str, Any]:
    return avond.beheer_lijst(
        lijst, opslag.wijnen_van_lijst(lijst["lijstId"]), opslag.bestellingen_van_lijst(lijst["lijstId"])
    )


def alle(event: Mapping[str, Any]) -> Dict[str, Any]:
    lijsten = sorted(
        opslag.alle_lijsten(), key=lambda lijst: lijst.get("openVan") or lijst.get("aangemaakt") or "", reverse=True
    )
    return antwoord.json_antwoord(200, {"lijsten": [_toon(lijst) for lijst in lijsten]})


def een(event: Mapping[str, Any]) -> Dict[str, Any]:
    return antwoord.json_antwoord(200, _toon(_lijst(event)))


def maak(event: Mapping[str, Any]) -> Dict[str, Any]:
    lijst = avond.nieuwe_lijst(beheer.lees_inhoud(event), lijst_id="l-" + uuid.uuid4().hex, nu=tijd.nu())
    tabellen = opslag.tabelnamen(*TABELLEN)
    opslag.schrijf([{
        "Put": {
            "TableName": tabellen["lijsten"],
            "Item": dynamo.item(lijst),
            "ConditionExpression": "attribute_not_exists(lijstId)",
        }
    }])
    return antwoord.json_antwoord(201, avond.beheer_lijst(lijst, []))


def wijzig(event: Mapping[str, Any]) -> Dict[str, Any]:
    inhoud = beheer.lees_inhoud(event)
    lijst = _lijst(event)
    wijnen = opslag.wijnen_van_lijst(lijst["lijstId"])
    aantal, veiling_eindtijd = avond.telling(wijnen)
    nu = tijd.nu()
    andere_open = inhoud.get("status") == avond.AANGEKONDIGD and opslag.andere_avond_open(lijst["lijstId"])
    geplande = [
        wijn["opTafelGepland"]
        for wijn in wijnen
        if wijn.get("soort") == "vast" and wijn.get("opTafelGepland") and not wijn.get("opTafelSinds")
    ]
    wijziging = avond.beoordeel_wijziging(
        lijst, inhoud, andere_open=andere_open, aantal_wijnen=aantal, nu=nu, veiling_eindtijd=veiling_eindtijd,
        geplande=geplande,
    )
    if wijziging.taken:
        # Eerst de taken, dan de avond. Mislukt de avond daarna, dan doet een taak niets: zijn voorwaarde is de status,
        # en bij een taak `tafel` ook `vanzelf` op de avond.
        taken.zet(avond.taken_voor({**lijst, **wijziging.velden}, wijziging.taken, wijnen))
    stappen = avond.wijziging_stappen(
        tabellen=opslag.tabelnamen(*TABELLEN), lijst=lijst, wijziging=wijziging, nu=nu, wijnen=wijnen
    )
    if stappen:
        try:
            opslag.schrijf(stappen)
        except opslag.Afgebroken:
            # De status veranderde tussen lezen en schrijven, bijvoorbeeld door een taak.
            raise AvondFout("ongeldige_overgang") from None
    return antwoord.json_antwoord(200, _toon(_lijst(event)))


def zeg(event: Mapping[str, Any]) -> Dict[str, Any]:
    try:
        tekst = beheer.lees_inhoud(event).get("tekst")
    except beheer.OngeldigeInvoer:
        raise AvondFout("ongeldig_bericht") from None
    lijst = _lijst(event)
    rij, stappen = avond.bericht_stappen(tabellen=opslag.tabelnamen(*TABELLEN), lijst=lijst, tekst=tekst, nu=tijd.nu())
    try:
        opslag.schrijf(stappen)
    except opslag.Afgebroken:
        raise AvondFout("avond_dicht") from None
    return antwoord.json_antwoord(201, avond.openbare_feedrij(rij))


ROUTES = {
    "GET /api/beheer/lijsten": alle,
    "POST /api/beheer/lijsten": maak,
    "GET /api/beheer/lijsten/{lijstId}": een,
    "PUT /api/beheer/lijsten/{lijstId}": wijzig,
    "POST /api/beheer/lijsten/{lijstId}/feed": zeg,
}


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    return beheer.voer_uit(event, "beheer lijsten", ROUTES, "ongeldige_avond")
