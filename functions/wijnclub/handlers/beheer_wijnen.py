"""Wijnen van de lijst in beheer. Zie docs/bouwspecificatie.md, hoofdstuk 3 en 5.

- `POST /api/beheer/wijnen`: een wijn van de lijst klaarzetten op een avond die nog niet gesloten is.
- `PUT /api/beheer/wijnen/{wijnId}`: wijzigen, zolang hij niet op tafel staat.
- `POST /api/beheer/wijnen/{wijnId}/op-tafel`: op tafel zetten, alleen bij een open avond.

Alleen voor de groep `beheer`. De veiling klaarzetten en een foto bij een wijn komen later. In het logboek staat
alleen de soort fout.
"""
from __future__ import annotations

import uuid
from typing import Any, Dict, Mapping

from wijnclub import antwoord, beheer, opslag
from wijnclub.domein import avond, tijd, wijnen
from wijnclub.domein.avond import AvondFout

TABELLEN = ("lijsten", "wijnen", "feed")


def _wijn(event: Mapping[str, Any]) -> Dict[str, Any]:
    wijn = opslag.lees("wijnen", wijnId=beheer.pad(event, "wijnId"))
    if wijn is None:
        raise AvondFout("niet_gevonden")
    return wijn


def _schrijf(stappen: Any) -> None:
    """De eerste stap is altijd de controle op de avond, de tweede die op de wijn."""
    try:
        opslag.schrijf(stappen)
    except opslag.Afgebroken as fout:
        # Iets veranderde tussen lezen en schrijven: de avond sloot, of de wijn ging net op tafel.
        avond_faalde = bool(fout.redenen) and fout.redenen[0].get("Code") == "ConditionalCheckFailed"
        raise AvondFout("avond_dicht" if avond_faalde else "al_op_tafel") from None


def klaarzetten(event: Mapping[str, Any]) -> Dict[str, Any]:
    schoon = wijnen.controleer(beheer.lees_inhoud(event), nieuw=True)
    wijnen.controleer_avond(opslag.lees("lijsten", lijstId=schoon["lijstId"]))
    wijn = wijnen.nieuwe_wijn(
        schoon, wijn_id="w-" + uuid.uuid4().hex, bestaande=opslag.wijnen_van_lijst(schoon["lijstId"]), nu=tijd.nu()
    )
    _schrijf(wijnen.klaarzet_stappen(tabellen=opslag.tabelnamen(*TABELLEN), wijn=wijn))
    return antwoord.json_antwoord(201, wijnen.beheer(wijn))


def wijzig(event: Mapping[str, Any]) -> Dict[str, Any]:
    velden = wijnen.controleer(beheer.lees_inhoud(event), nieuw=False)
    wijn = _wijn(event)
    stappen = wijnen.wijzig_stappen(tabellen=opslag.tabelnamen(*TABELLEN), wijn=wijn, velden=velden)
    wijnen.controleer_avond(opslag.lees("lijsten", lijstId=wijn["lijstId"]))
    if stappen:
        _schrijf(stappen)
    return antwoord.json_antwoord(200, wijnen.beheer(_wijn(event)))


def op_tafel(event: Mapping[str, Any]) -> Dict[str, Any]:
    wijn = _wijn(event)
    lijst = opslag.lees("lijsten", lijstId=wijn["lijstId"]) if wijn.get("lijstId") else None
    stappen = avond.op_tafel_stappen(tabellen=opslag.tabelnamen(*TABELLEN), lijst=lijst, wijn=wijn, nu=tijd.nu())
    _schrijf(stappen)
    return antwoord.json_antwoord(200, wijnen.beheer(_wijn(event)))


ROUTES = {
    "POST /api/beheer/wijnen": klaarzetten,
    "PUT /api/beheer/wijnen/{wijnId}": wijzig,
    "POST /api/beheer/wijnen/{wijnId}/op-tafel": op_tafel,
}


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    return beheer.voer_uit(event, "beheer wijnen", ROUTES, "ongeldige_wijn")
