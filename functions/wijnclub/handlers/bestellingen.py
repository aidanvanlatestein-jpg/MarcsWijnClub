"""De bestellingen van het lid zelf. Zie docs/bouwspecificatie.md, hoofdstuk 3 en 5.

- `GET /api/bestellingen/{id}`: de status van één eigen bestelling, bijvoorbeeld na terugkomst van de betaalpagina.
- `POST /api/bestellingen/{id}/terug`: het lid kwam terug van de betaalpagina. Schrijft `terug-van-betalen` in de
  tijdlijn, hoogstens één keer per betaalpoging. Het antwoord is de bestelling.
- `GET /api/mijn/bestellingen`: de bestellingen op de laatste avond, en gewonnen flessen die nog niet zijn afgeleverd.

Het lid komt uit het token. Een bestelling van een ander lid geeft `404`, net als een die er niet is.
"""
from __future__ import annotations

from typing import Any, Dict, Mapping

from wijnclub import antwoord, betaling, lidaanroep, opslag
from wijnclub.domein import bestelling as b
from wijnclub.domein import tijd
from wijnclub.lidaanroep import LidFout


def _eigen(event: Mapping[str, Any], lid: str) -> Dict[str, Any]:
    bestelling = opslag.lees("bestellingen", bestellingId=lidaanroep.pad(event, "id"))
    if bestelling is None or bestelling.get("lidId") != lid:
        raise LidFout("niet_gevonden")
    return bestelling


def een(event: Mapping[str, Any], lid: str) -> Dict[str, Any]:
    return antwoord.json_antwoord(200, b.voor_lid(_eigen(event, lid)))


def terug(event: Mapping[str, Any], lid: str) -> Dict[str, Any]:
    bestelling = _eigen(event, lid)
    if not b.terug_al_gemeld(opslag.tijdlijn_van(bestelling["bestellingId"])):
        betaling.tijdlijn(bestelling["bestellingId"], "terug-van-betalen", tijd.nu())
    return antwoord.json_antwoord(200, b.voor_lid(bestelling))


def mijn(event: Mapping[str, Any], lid: str) -> Dict[str, Any]:
    avond = opslag.huidige_avond()
    lijst_id = avond["lijstId"] if avond is not None else None
    return antwoord.json_antwoord(200, {"bestellingen": b.mijn_bestellingen(opslag.bestellingen_van_lid(lid), lijst_id)})


ROUTES = {
    "GET /api/bestellingen/{id}": een,
    "POST /api/bestellingen/{id}/terug": terug,
    "GET /api/mijn/bestellingen": mijn,
}


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    return lidaanroep.voer_uit(event, "bestellingen", ROUTES)
