"""POST /api/webhooks/mollie: de melding van Mollie. Zie docs/bouwspecificatie.md, hoofdstuk 3, "Melding van Mollie",
en punt C2 in docs/beveiliging.md.

De enige route zonder token, met een eigen lage grens. Mollie ondertekent de melding niet, dus de inhoud telt niet:

1. Het formulier bevat alleen `id`. Voldoet die niet aan het patroon `tr_…`, dan gaat er niets naar Mollie.
2. De bestelling komt uit `betalingen`. Een onbekend nummer wordt gelogd, zonder het nummer.
3. De status komt van Mollie zelf, nooit uit de melding.
4. `besluit_na_melding` beslist; een voorwaarde op de status zorgt dat dezelfde melding één keer telt.

Het antwoord is `200`, ook bij een onbekend of ongeldig nummer, zodat de route niet verraadt welke betalingen bestaan.
Alleen als Mollie of de opslag even niet antwoordt, is het `503`: dan probeert Mollie het later opnieuw.
"""
from __future__ import annotations

import base64
import logging
from typing import Any, Dict, Mapping
from urllib.parse import parse_qs

from wijnclub import betaling, mollie, opslag
from wijnclub.domein import tijd

logger = logging.getLogger()
logger.setLevel(logging.INFO)

MAX_INHOUD = 1000


def _antwoord(status: int) -> Dict[str, Any]:
    return {"statusCode": status, "headers": {"content-type": "text/plain; charset=utf-8", "cache-control": "no-store"}, "body": ""}


def lees_id(event: Mapping[str, Any]) -> str:
    """Het `id` uit het formulier, of een lege tekst."""
    tekst = event.get("body") or ""
    try:
        if event.get("isBase64Encoded"):
            tekst = base64.b64decode(tekst).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return ""
    if not isinstance(tekst, str) or len(tekst) > MAX_INHOUD:
        return ""
    waarden = parse_qs(tekst).get("id") or [""]
    return waarden[0] if len(waarden) == 1 else ""


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    betaling_id = lees_id(event)
    if not mollie.is_betaling_id(betaling_id):
        logger.info("melding: ongeldig nummer")
        return _antwoord(200)
    try:
        rij = opslag.lees("betalingen", mollieBetalingId=betaling_id)
        if rij is None:
            logger.info("melding: onbekend nummer")
            return _antwoord(200)
        bestelling = opslag.lees("bestellingen", bestellingId=rij["bestellingId"])
        if bestelling is None:
            logger.warning("melding: betaling zonder bestelling")
            return _antwoord(200)
        status = mollie.haal_betaling(betaling_id)
        nu = tijd.nu()
        betaling.tijdlijn(bestelling["bestellingId"], "melding-mollie", nu, mollie_status=status.status)
        betaling.verwerk(bestelling, betaling_id, status, nu)
    except mollie.MollieFout as fout:
        logger.warning("melding: status niet opgehaald (%s)", fout.soort)
        return _antwoord(503)
    except Exception:
        logger.exception("melding mislukt")
        return _antwoord(503)
    return _antwoord(200)
