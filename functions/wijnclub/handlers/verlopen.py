"""De taak voor verlopen, elke minuut uit EventBridge Scheduler. Zie docs/bouwspecificatie.md, hoofdstuk 3, "Verlopen".

Per open bestelling waarvan `betaalVoor` voorbij is (via `betaal-index`) vraagt de taak bij Mollie de status op van
elke betaling in `betaalpogingen`, niet alleen de laatste:

- één ervan betaald: verwerken zoals een melding;
- geen betaald, maar één nog bezig (`open`, `pending`, `authorized`): niets, de volgende ronde kijkt opnieuw;
- anders: één transactie zet `verlopen` en geeft de voorraad terug, op voorwaarde dat de bestelling nog open is.

Lukt het bij één bestelling niet, bijvoorbeeld omdat Mollie niet antwoordt, dan gaat de taak door met de volgende; de
volgende ronde probeert het opnieuw. Er is geen route; alleen de eigen rol van Scheduler mag deze functie aanroepen.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Mapping, Optional, Tuple

from wijnclub import betaling, mollie, opslag
from wijnclub.domein import bestelling as b
from wijnclub.domein import tijd

logger = logging.getLogger()
logger.setLevel(logging.INFO)


def _statussen(bestelling: Mapping[str, Any]) -> List[Tuple[str, mollie.Betaling]]:
    return [(betaling_id, mollie.haal_betaling(betaling_id)) for betaling_id in bestelling.get("betaalpogingen") or []]


def _verloop(bestelling: Mapping[str, Any]) -> bool:
    nu = tijd.nu()
    wijnen: Dict[str, Dict[str, Any]] = {}
    lijst_open = False
    if bestelling.get("voorraadGereserveerd"):
        for regel in bestelling.get("regels") or []:
            wijn = opslag.lees("wijnen", wijnId=regel["wijnId"])
            if wijn is not None:
                wijnen[regel["wijnId"]] = wijn
        lijst: Optional[Dict[str, Any]] = opslag.lees("lijsten", lijstId=bestelling["lijstId"]) if bestelling.get("lijstId") else None
        lijst_open = lijst is not None and lijst.get("status") == "open"
    stappen = b.verloop_transactie(
        tabellen=opslag.tabelnamen(*betaling.TABELLEN), bestelling=bestelling, nu=nu, wijnen=wijnen, lijst_open=lijst_open
    )
    try:
        opslag.schrijf(stappen)
    except opslag.Afgebroken:
        logger.info("verlopen: de stand veranderde; volgende ronde")
        return False
    betaling.tijdlijn(bestelling["bestellingId"], "verlopen", nu)
    return True


def handler(event: Any, context: Any) -> Dict[str, Any]:
    telling = {"verlopen": 0, "betaald": 0, "wacht": 0, "mislukt": 0}
    for bestelling in opslag.te_laat(tijd.iso(tijd.nu())):
        try:
            statussen = _statussen(bestelling)
            besluit = b.besluit_op_termijn(str(bestelling.get("status")), [status.status for _, status in statussen])
            if besluit == b.VERWERK_BETALING:
                betaling_id, status = next((i, s) for i, s in statussen if s.status == "paid")
                betaling.verwerk(bestelling, betaling_id, status, tijd.nu())
                telling["betaald"] += 1
            elif besluit == b.WACHT:
                telling["wacht"] += 1
            elif besluit == b.VERLOOP:
                telling["verlopen" if _verloop(bestelling) else "mislukt"] += 1
        except mollie.MollieFout as fout:
            logger.warning("verlopen: status niet opgehaald (%s)", fout.soort)
            telling["mislukt"] += 1
        except Exception:
            logger.exception("verlopen: één bestelling mislukt")
            telling["mislukt"] += 1
    logger.info("verlopen: %s", telling)
    return telling
