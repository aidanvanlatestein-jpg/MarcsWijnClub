"""GET /api/aanbod: de avond van nu, met de wijnen, de veiling en de feed. Zie docs/bouwspecificatie.md, hoofdstuk 5.

De avond is die open is, anders die aangekondigd is, en anders de laatst gesloten avond. Met `?sinds=<tijdstip>`
alleen de rijen uit de feed vanaf dat tijdstip, met de actuele voorraad en stand. De vorm staat in
contract/aanbod.schema.json en wordt opgebouwd in domein/avond.py.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, Mapping, Optional

from wijnclub import antwoord, opslag
from wijnclub.domein import avond, tijd

logger = logging.getLogger()
logger.setLevel(logging.INFO)


def _sinds(event: Mapping[str, Any]) -> Optional[str]:
    """Een geldig tijdstip, of None. Een ongeldige waarde geeft de hele feed, zoals zonder `sinds`."""
    waarde = (event.get("queryStringParameters") or {}).get("sinds")
    if not isinstance(waarde, str):
        return None
    try:
        tijd.lees(waarde)
    except ValueError:
        return None
    return waarde


def handler(event: Mapping[str, Any], context: Any) -> Dict[str, Any]:
    try:
        lid = antwoord.lid_id(event)
        sinds = _sinds(event)
        lijst = opslag.huidige_avond()
        if lijst is None:
            return antwoord.json_antwoord(200, avond.bouw_aanbod(None, [], [], lid))
        wijnen = opslag.wijnen_van_lijst(lijst["lijstId"])
        feed = opslag.feed_van(lijst["lijstId"], sinds)
        return antwoord.json_antwoord(200, avond.bouw_aanbod(lijst, wijnen, feed, lid, sinds))
    except antwoord.NietIngelogd:
        return antwoord.fout(401, "niet_ingelogd", "Log opnieuw in.")
    except Exception:
        # Details alleen in het logboek, nooit in het antwoord.
        logger.exception("aanbod ophalen mislukt")
        return antwoord.fout(500, "fout", "Er ging iets mis. Probeer het opnieuw.")
