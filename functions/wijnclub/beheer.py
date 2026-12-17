"""Wat de beheerhandlers van de avond delen: de controle op beheer, de invoer en de fouten.

Zie docs/bouwspecificatie.md, hoofdstuk 5. De volgorde is vast: 401 zonder lid in het token, 403 met `geen_toegang`
voor een gewoon lid, dan de aanroep zelf. Een AvondFout uit domein/ wordt de code en status uit `avond.FOUTEN`. Een
fout die niemand verwachtte, is `500` met `fout`; de details staan alleen in het logboek.
"""
from __future__ import annotations

import base64
import json
import logging
from typing import Any, Callable, Dict, Mapping

from wijnclub import antwoord
from wijnclub.domein.avond import FOUTEN, AvondFout

logger = logging.getLogger()
logger.setLevel(logging.INFO)

Afhandeling = Callable[[Mapping[str, Any]], Dict[str, Any]]


class OngeldigeInvoer(Exception):
    """De aanvraag is geen JSON-object."""


def lees_inhoud(event: Mapping[str, Any]) -> Dict[str, Any]:
    """De JSON uit de aanvraag. Geen JSON-object is OngeldigeInvoer."""
    tekst = event.get("body") or ""
    try:
        if event.get("isBase64Encoded"):
            tekst = base64.b64decode(tekst).decode("utf-8")
        inhoud = json.loads(tekst)
    except ValueError:
        raise OngeldigeInvoer() from None
    if not isinstance(inhoud, dict):
        raise OngeldigeInvoer()
    return inhoud


def pad(event: Mapping[str, Any], naam: str) -> str:
    waarde = (event.get("pathParameters") or {}).get(naam)
    if not isinstance(waarde, str) or not waarde:
        raise AvondFout("niet_gevonden")
    return waarde


def avond_fout(fout: AvondFout) -> Dict[str, Any]:
    status, bericht = FOUTEN[fout.code]
    if fout.code == "niet_aan_te_kondigen":
        return antwoord.fout(status, fout.code, bericht, redenen=fout.redenen)
    return antwoord.fout(status, fout.code, bericht)


def voer_uit(
    event: Mapping[str, Any], naam: str, routes: Mapping[str, Afhandeling], ongeldig: str
) -> Dict[str, Any]:
    """Kiest de afhandeling bij de route van de aanvraag. `ongeldig` is de code bij een aanvraag zonder JSON-object."""
    try:
        antwoord.vereis_beheer(event)
        afhandeling = routes.get(str(event.get("routeKey")))
        if afhandeling is None:
            raise AvondFout("niet_gevonden")
        return afhandeling(event)
    except antwoord.NietIngelogd:
        return antwoord.fout(401, "niet_ingelogd", "Log opnieuw in.")
    except antwoord.GeenToegang:
        return antwoord.fout(403, "geen_toegang", "Dit kan alleen Marc.")
    except OngeldigeInvoer:
        return avond_fout(AvondFout(ongeldig))
    except AvondFout as fout:
        logger.info("%s: %s", naam, fout.code)
        return avond_fout(fout)
    except Exception:
        # Details alleen in het logboek, nooit in het antwoord.
        logger.exception("%s mislukt", naam)
        return antwoord.fout(500, "fout", "Er ging iets mis. Probeer het opnieuw.")
