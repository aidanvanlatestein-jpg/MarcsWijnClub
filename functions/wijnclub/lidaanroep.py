"""Wat de handlers voor leden delen: het lid uit het token, de route, de invoer en de fouten.

Zie docs/bouwspecificatie.md, hoofdstuk 5. De volgorde is vast: `401` zonder lid in het token, dan de aanroep zelf. Een
fout in de regels van een bestelling wordt `400` met de code uit `bestelling.code_voor_web`. Een fout die niemand
verwachtte, is `500` met `fout`; de details staan alleen in het logboek, zonder persoonsgegevens.
"""
from __future__ import annotations

import logging
from typing import Any, Callable, Dict, Mapping

from wijnclub import antwoord
from wijnclub.domein import bestelling

logger = logging.getLogger()
logger.setLevel(logging.INFO)

Afhandeling = Callable[[Mapping[str, Any], str], Dict[str, Any]]

# De melding bij elke code die een lid kan krijgen, in de je-vorm.
BERICHTEN: Mapping[str, str] = {
    "ongeldige_regels": "Je bon klopt niet. Kies je flessen opnieuw.",
    "geen_levering": "Kies brengen of halen.",
    "onbekende_levering": "Kies brengen of halen.",
    "levering_niet_aangeboden": "Dat biedt Marc deze avond niet aan.",
    "geen_adres": "Marc heeft nog geen adres van je. Kies halen, of vraag Marc je adres te zetten.",
    "niet_bevestigd": "Bevestig eerst dat je 18 jaar of ouder bent.",
    "uitverkocht": "Een van de wijnen is net op. Er is niets besteld.",
    "niet_op_tafel": "Deze wijn staat nog niet op tafel.",
    "avond_dicht": "De avond is gesloten; bestellen kan niet meer.",
    "niet_gevonden": "Deze bon is er niet (meer).",
    "niet_open": "Deze bon is niet meer te betalen.",
    "fout": "Er ging iets mis. Probeer het opnieuw.",
}

STATUS: Mapping[str, int] = {
    "ongeldige_regels": 400, "geen_levering": 400, "onbekende_levering": 400, "levering_niet_aangeboden": 400,
    "geen_adres": 400, "niet_bevestigd": 403, "niet_gevonden": 404, "uitverkocht": 409, "niet_op_tafel": 409,
    "avond_dicht": 409, "niet_open": 409, "fout": 500,
}


class LidFout(Exception):
    """Een fout voor het lid: de code uit STATUS en BERICHTEN, met `wijnen` alleen bij `uitverkocht`."""

    def __init__(self, code: str, **extra: Any):
        super().__init__(code)
        self.code = code
        self.extra = extra


def lid_fout(fout: LidFout) -> Dict[str, Any]:
    return antwoord.fout(STATUS[fout.code], fout.code, BERICHTEN[fout.code], **fout.extra)


def pad(event: Mapping[str, Any], naam: str) -> str:
    waarde = (event.get("pathParameters") or {}).get(naam)
    if not isinstance(waarde, str) or not waarde:
        raise LidFout("niet_gevonden")
    return waarde


def voer_uit(event: Mapping[str, Any], naam: str, routes: Mapping[str, Afhandeling]) -> Dict[str, Any]:
    """Kiest de afhandeling bij de route van de aanvraag, met het lid uit het token."""
    try:
        lid = antwoord.lid_id(event)
        afhandeling = routes.get(str(event.get("routeKey")))
        if afhandeling is None:
            raise LidFout("niet_gevonden")
        return afhandeling(event, lid)
    except antwoord.NietIngelogd:
        return antwoord.fout(401, "niet_ingelogd", "Log opnieuw in.")
    except bestelling.OngeldigeBestelling as fout:
        # De preciezere code alleen in het logboek; de web-app krijgt code_voor_web.
        logger.info("%s: %s", naam, fout.code)
        return lid_fout(LidFout(bestelling.code_voor_web(fout.code)))
    except LidFout as fout:
        logger.info("%s: %s", naam, fout.code)
        return lid_fout(fout)
    except Exception:
        # Details alleen in het logboek, nooit in het antwoord.
        logger.exception("%s mislukt", naam)
        return antwoord.fout(500, "fout", "Er ging iets mis. Probeer het opnieuw.")
