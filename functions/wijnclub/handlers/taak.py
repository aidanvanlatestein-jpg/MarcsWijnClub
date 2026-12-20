"""Een taak uit EventBridge Scheduler: de avond openen op `openVan`, sluiten op `openTot`, of een wijn op tafel zetten
op zijn `opTafelGepland`.

Zie docs/bouwspecificatie.md, hoofdstuk 3. De invoer is `{"soort": "open" | "sluit", "lijstId": …}` of
`{"soort": "tafel", "lijstId": …, "wijnId": …}`. De overgang heeft als voorwaarde de status en het moment, dus een
taak die te laat of twee keer afgaat, doet niets. Een taak `tafel` voert dezelfde transactie uit als Marcs knop Op
tafel, met als extra voorwaarden dat de avond nog vanzelf loopt en de tijd van de wijn niet later ligt; staat de wijn
al op tafel, is de avond dicht of de tijd verschoven, dan is dat "niets te doen", geen fout. Het melden aan leden
(`begin`) komt met de meldingen.

Er is geen aanroep van buiten: alleen de rol van de schemagroep mag deze functie aanroepen. Een andere fout gaat terug
naar Scheduler, die het later opnieuw probeert. In het logboek staat nooit een naam of bedrag.
"""
from __future__ import annotations

import logging
from typing import Any, Dict

from wijnclub import opslag
from wijnclub.domein import avond, tijd
from wijnclub.domein.avond import AvondFout

logger = logging.getLogger()
logger.setLevel(logging.INFO)


def _tafel(event: Any) -> Dict[str, Any]:
    lijst_id, wijn_id = avond.tafel_invoer(event)
    nu = tijd.nu()
    try:
        wijn = opslag.lees("wijnen", wijnId=wijn_id)
        if wijn is None:
            raise AvondFout("niet_gevonden")
        lijst = opslag.lees("lijsten", lijstId=lijst_id)
        stappen = avond.tafel_stappen(
            tabellen=opslag.tabelnamen("lijsten", "wijnen", "feed"), lijst=lijst, wijn=wijn, nu=nu
        )
        opslag.schrijf(stappen)
    except AvondFout as fout:
        logger.info("taak tafel: niets te doen (%s)", fout.code)
        return {"soort": avond.TAAK_TAFEL, "gedaan": False}
    except opslag.Afgebroken:
        # Een voorwaarde faalde tussen lezen en schrijven: Marc was net eerder, of de avond veranderde.
        logger.info("taak tafel: niets te doen (voorwaarde)")
        return {"soort": avond.TAAK_TAFEL, "gedaan": False}
    logger.info("taak tafel: uitgevoerd")
    return {"soort": avond.TAAK_TAFEL, "gedaan": True}


def handler(event: Any, context: Any) -> Dict[str, Any]:
    if isinstance(event, dict) and event.get("soort") == avond.TAAK_TAFEL:
        return _tafel(event)
    argumenten = avond.taak_wijziging(tabellen=opslag.tabelnamen("lijsten"), invoer=event, nu=tijd.nu())
    gedaan = opslag.werk_bij(argumenten)
    soort = event["soort"]
    if gedaan:
        logger.info("taak %s: uitgevoerd", soort)
    else:
        logger.info("taak %s: niets te doen", soort)
    return {"soort": soort, "gedaan": gedaan}
