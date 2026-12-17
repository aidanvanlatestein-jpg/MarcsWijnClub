"""GET en PUT /api/mijn/profiel: het eigen profiel van een lid. Zie docs/bouwspecificatie.md, hoofdstuk 5 en 6.

Het lid komt altijd uit het token (`antwoord.lid_id`); er is geen `lidId` in het pad of de aanvraag. Zonder rij in
`leden` geeft elke aanroep 403 met `geen_lid`: zo is een verwijderd lid direct buiten, ook al is zijn access-token
nog tot een uur geldig. Dat geldt ook voor een gebruiker die buiten de app om is aangemaakt.

- GET: het eigen profiel, met het adres. De eerste aanroep zet `eersteLoginOp`, alleen als die er nog niet is.
- PUT: alleen de velden uit domein.leden.PROFIEL_VELDEN. Met `volwassen: true` en de huidige `voorwaardenVersie`
  zet de app `volwassenBevestigdOp`, `voorwaardenVersie` en `voorwaardenGeaccepteerdOp`.

In het logboek staat alleen of het lukte en welke velden wijzigden, nooit de waarden.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, Mapping

from wijnclub import antwoord, modelaanroep, opslag
from wijnclub.domein import leden, tijd

logger = logging.getLogger()
logger.setLevel(logging.INFO)

GEEN_LID = "Je bent geen lid (meer) van de wijnclub."


def _geen_lid() -> Dict[str, Any]:
    return antwoord.fout(403, "geen_lid", GEEN_LID)


def lees(lid_id: str) -> Dict[str, Any]:
    lid = opslag.lees_lid(lid_id)
    if lid is None:
        return _geen_lid()
    if not lid.get("eersteLoginOp"):
        # Voorwaardelijk: twee tabbladen tegelijk zetten hem niet twee keer.
        lid = opslag.werk_lid_bij(leden.zet_eerste_login(lid_id, tijd.iso(tijd.nu()))) or opslag.lees_lid(lid_id)
        if lid is None:
            return _geen_lid()
        logger.info("profiel: eerste login gezet")
    return antwoord.json_antwoord(200, leden.eigen_profiel(lid))


def wijzig(lid_id: str, event: Mapping[str, Any]) -> Dict[str, Any]:
    if opslag.lees_lid(lid_id) is None:
        return _geen_lid()
    try:
        wijziging = leden.controleer_profiel(modelaanroep.lees_inhoud(event))
    except ValueError:
        return antwoord.fout(400, "ongeldig_profiel", "Dit kun je zo niet opslaan.")
    argumenten = leden.werk_profiel_bij(lid_id, wijziging, tijd.iso(tijd.nu()))
    lid = opslag.werk_lid_bij(argumenten) if argumenten else opslag.lees_lid(lid_id)
    if lid is None:
        return _geen_lid()
    logger.info("profiel bijgewerkt: %s", ", ".join(wijziging.velden) or "niets")
    return antwoord.json_antwoord(200, leden.eigen_profiel(lid))


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    try:
        lid_id = antwoord.lid_id(event)
        methode = str(event.get("routeKey", "")).split(" ")[0]
        if methode == "PUT":
            return wijzig(lid_id, event)
        return lees(lid_id)
    except antwoord.NietIngelogd:
        return antwoord.fout(401, "niet_ingelogd", "Log opnieuw in.")
    except Exception:
        logger.exception("profiel mislukt")
        return antwoord.fout(500, "interne_fout", "Er ging iets mis. Probeer het opnieuw.")
