"""De leden in het beheer: uitnodigen, bijhouden en verwijderen. Zie docs/bouwspecificatie.md, hoofdstuk 5 en 6.

Eén functie voor vijf routes, alleen voor de groep `beheer` (punt C3: de controle komt als eerste, voor elke route):

- `GET /api/beheer/leden`: per lid naam, e-mail, of er een adres is, `uitgenodigdOp` en of het lid al inlogde;
- `POST /api/beheer/leden`: uitnodigen. Cognito maakt de gebruiker zonder mail; de functie stuurt een eigen mail;
- `POST /api/beheer/leden/{lidId}/uitnodiging`: dezelfde mail opnieuw, en `uitgenodigdOp` op nu;
- `PUT /api/beheer/leden/{lidId}/adres`: het afleveradres zetten of wissen;
- `DELETE /api/beheer/leden/{lidId}`: eerst de toegang, dan de gebruiker, dan de rijen. Herhalen mag.

In het logboek staat alleen wat er gebeurde, nooit een naam, e-mailadres of adres.
"""
from __future__ import annotations

import logging
from typing import Any, Callable, Dict, Mapping

from wijnclub import antwoord, gebruikers, modelaanroep, opslag
from wijnclub.domein import leden, tijd

logger = logging.getLogger()
logger.setLevel(logging.INFO)

ALGEMEEN = "Er ging iets mis. Probeer het opnieuw."
ONBEKEND = "Dit lid bestaat niet (meer)."


def _lid_id(event: Mapping[str, Any]) -> str:
    waarde = (event.get("pathParameters") or {}).get("lidId")
    if not isinstance(waarde, str) or not waarde or len(waarde) > 128:
        raise ValueError("lidId")
    return waarde


def _stuur_uitnodiging(lid: Mapping[str, Any]) -> bool:
    """De mail. Lukt hij niet, dan False: de uitnodiging staat, Marc kan hem opnieuw sturen."""
    site = gebruikers.site_adres()
    if not site:
        logger.warning("uitnodiging niet verstuurd: geen adres van de site")
        return False
    onderwerp, tekst = leden.uitnodigingsmail(lid["naam"], site)
    try:
        gebruikers.stuur_mail(lid["email"], onderwerp, tekst)
    except Exception:
        logger.exception("uitnodiging niet verstuurd")
        return False
    return True


def lijst(event: Mapping[str, Any]) -> Dict[str, Any]:
    alle = sorted((leden.overzicht(lid) for lid in opslag.alle_leden()), key=lambda lid: str(lid["naam"]).lower())
    return antwoord.json_antwoord(200, {"leden": alle})


def nodig_uit(event: Mapping[str, Any]) -> Dict[str, Any]:
    try:
        uitnodiging = leden.controleer_uitnodiging(modelaanroep.lees_inhoud(event))
    except ValueError:
        return antwoord.fout(400, "ongeldig_lid", "Vul een naam en een geldig e-mailadres in, en vink 18 jaar of ouder aan.")
    try:
        lid_id = gebruikers.maak_gebruiker(uitnodiging.email)
    except gebruikers.BestaatAl:
        logger.info("uitnodigen: het adres is al lid")
        return antwoord.fout(409, "al_lid", "Dit e-mailadres is al lid.")
    lid = leden.nieuw_lid(lid_id, uitnodiging, tijd.iso(tijd.nu()))
    try:
        geschreven = opslag.schrijf_lid(leden.schrijf_nieuw_lid(lid))
    except Exception:
        logger.exception("uitnodigen: de rij in leden schrijven mislukte")
        geschreven = False
    if not geschreven:
        # Geen gebruiker zonder rij laten staan: die zou kunnen inloggen maar krijgt overal geen_lid.
        logger.error("uitnodigen: rij niet geschreven, de gebruiker wordt weer verwijderd")
        gebruikers.verwijder_gebruiker(lid_id)
        return antwoord.fout(500, "fout", ALGEMEEN)
    verstuurd = _stuur_uitnodiging(lid)
    logger.info("lid uitgenodigd, mail verstuurd: %s", verstuurd)
    return antwoord.json_antwoord(201, {**leden.overzicht(lid), "uitnodigingVerstuurd": verstuurd})


def nodig_opnieuw_uit(event: Mapping[str, Any]) -> Dict[str, Any]:
    lid = opslag.lees_lid(_lid_id(event))
    if lid is None:
        return antwoord.fout(404, "niet_gevonden", ONBEKEND)
    verstuurd = _stuur_uitnodiging(lid)
    if verstuurd:
        lid = opslag.werk_lid_bij(leden.zet_uitgenodigd(lid["lidId"], tijd.iso(tijd.nu()))) or lid
    logger.info("opnieuw uitgenodigd, mail verstuurd: %s", verstuurd)
    return antwoord.json_antwoord(200, {**leden.overzicht(lid), "uitnodigingVerstuurd": verstuurd})


def zet_adres(event: Mapping[str, Any]) -> Dict[str, Any]:
    lid_id = _lid_id(event)
    try:
        inhoud = modelaanroep.lees_inhoud(event)
        if not set(inhoud) <= {"adres"}:
            raise ValueError("onbekend veld")
        adres = leden.controleer_adres(inhoud.get("adres"))
    except ValueError:
        return antwoord.fout(400, "ongeldig_adres", "Vul straat met huisnummer, postcode en plaats in, of laat alles leeg.")
    lid = opslag.werk_lid_bij(leden.zet_adres(lid_id, adres))
    if lid is None:
        return antwoord.fout(404, "niet_gevonden", ONBEKEND)
    logger.info("adres %s", "gewist" if adres is None else "gezet")
    return antwoord.json_antwoord(200, leden.overzicht(lid))


def verwijder(event: Mapping[str, Any]) -> Dict[str, Any]:
    lid_id = _lid_id(event)
    # Marc verwijdert zichzelf of de bouwer niet per ongeluk.
    if gebruikers.is_beheer(lid_id):
        return antwoord.fout(409, "lid_is_beheer", "Iemand van het beheer kun je hier niet verwijderen.")
    # Eerst de toegang, dan de gegevens. Elke stap mag opnieuw: wat al weg is, telt als gelukt.
    gebruikers.verwijder_gebruiker(lid_id)
    opslag.verwijder_lid(lid_id)
    weg = sum(opslag.verwijder_rijen_van_lid(naam, lid_id) for naam in ("weergaven", "tikken"))
    # Bestellingen en biedingen blijven staan, voor de boekhouding.
    logger.info("lid verwijderd, %d rijen in weergaven en tikken", weg)
    return antwoord.json_antwoord(200, {"lidId": lid_id})


ROUTES: Dict[str, Callable[[Mapping[str, Any]], Dict[str, Any]]] = {
    "GET /api/beheer/leden": lijst,
    "POST /api/beheer/leden": nodig_uit,
    "POST /api/beheer/leden/{lidId}/uitnodiging": nodig_opnieuw_uit,
    "PUT /api/beheer/leden/{lidId}/adres": zet_adres,
    "DELETE /api/beheer/leden/{lidId}": verwijder,
}


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    try:
        antwoord.vereis_beheer(event)
        uitvoeren = ROUTES.get(str(event.get("routeKey", "")))
        if uitvoeren is None:
            return antwoord.fout(404, "niet_gevonden", "Deze aanroep bestaat niet.")
        try:
            return uitvoeren(event)
        except ValueError:
            return antwoord.fout(404, "niet_gevonden", ONBEKEND)
    except antwoord.NietIngelogd:
        return antwoord.fout(401, "niet_ingelogd", "Log opnieuw in.")
    except antwoord.GeenToegang:
        return antwoord.fout(403, "geen_toegang", "Dit kan alleen Marc.")
    except Exception:
        # Details alleen in het logboek, nooit in het antwoord.
        logger.exception("leden mislukt")
        return antwoord.fout(500, "fout", ALGEMEEN)
