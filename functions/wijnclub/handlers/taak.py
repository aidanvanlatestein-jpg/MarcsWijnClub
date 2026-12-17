"""Een taak uit EventBridge Scheduler: de avond openen op `openVan` of sluiten op `openTot`.

Zie docs/bouwspecificatie.md, hoofdstuk 3. De invoer is `{"soort": "open" | "sluit", "lijstId": …}`. De overgang heeft
als voorwaarde de status en het moment, dus een taak die te laat of twee keer afgaat, doet niets. Het melden aan leden
(`begin`) komt met de meldingen.

Er is geen aanroep van buiten: alleen de rol van de schemagroep mag deze functie aanroepen. Een fout gaat terug naar
Scheduler, die het later opnieuw probeert.
"""
from __future__ import annotations

import logging
from typing import Any, Dict

from wijnclub import opslag
from wijnclub.domein import avond, tijd

logger = logging.getLogger()
logger.setLevel(logging.INFO)


def handler(event: Any, context: Any) -> Dict[str, Any]:
    argumenten = avond.taak_wijziging(tabellen=opslag.tabelnamen("lijsten"), invoer=event, nu=tijd.nu())
    gedaan = opslag.werk_bij(argumenten)
    soort = event["soort"]
    if gedaan:
        logger.info("taak %s: uitgevoerd", soort)
    else:
        logger.info("taak %s: niets te doen", soort)
    return {"soort": soort, "gedaan": gedaan}
