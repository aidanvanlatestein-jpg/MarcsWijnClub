"""POST /api/mijn/betalingen: een betaling starten voor één open, eigen bestelling. Zie docs/bouwspecificatie.md,
hoofdstuk 3, "Betalen".

De bestelling moet van het lid zijn (anders `404`), `open` zijn en `betaalVoor` mag niet voorbij zijn (anders `409` met
`niet_open`). Of de avond open of gesloten is, doet er niet toe. Lukt het starten bij Mollie niet, dan `503`; het lid
kan het opnieuw proberen.
"""
from __future__ import annotations

from typing import Any, Dict, Mapping

from wijnclub import antwoord, beheer, betaling, lidaanroep, opslag
from wijnclub.domein import bestelling as b
from wijnclub.domein import tijd
from wijnclub.lidaanroep import LidFout


def start(event: Mapping[str, Any], lid: str) -> Dict[str, Any]:
    try:
        bestelling_id = beheer.lees_inhoud(event).get("bestellingId")
    except beheer.OngeldigeInvoer:
        raise LidFout("niet_gevonden") from None
    if not isinstance(bestelling_id, str) or not bestelling_id:
        raise LidFout("niet_gevonden")
    bestelling = opslag.lees("bestellingen", bestellingId=bestelling_id)
    if bestelling is None or bestelling.get("lidId") != lid:
        raise LidFout("niet_gevonden")
    nu = tijd.nu()
    if not b.mag_betalen(status=str(bestelling.get("status")), betaal_voor=str(bestelling.get("betaalVoor")), nu=nu):
        raise LidFout("niet_open")
    betaal_url = betaling.start(bestelling, nu)
    if betaal_url is None:
        return antwoord.fout(503, "fout", "Betalen lukt even niet. Probeer het zo opnieuw.")
    return antwoord.json_antwoord(201, {"betaalUrl": betaal_url})


ROUTES = {"POST /api/mijn/betalingen": start}


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    return lidaanroep.voer_uit(event, "betalen", ROUTES)
