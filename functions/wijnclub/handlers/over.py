"""POST /api/beheer/over: een tekst over de wijn uit wat het web erover zegt. Zie docs/bouwspecificatie.md, hoofdstuk 5.

In: de velden van de wijn (`naam` verplicht, verder `producent`, `jaargang`, `streek`, `druif`, `kleur`, `land`).
Uit: `tekst` en `bronnen`. Vond de app niets bruikbaars, dan is `tekst` null en `bronnen` leeg. De regels staan in
domein/over.py; de volgorde in modelaanroep.py, met het zoeken ervoor:

1. alleen de groep `beheer`; 2. de velden, anders 400 met `ongeldige_wijn`; 3. de grens per dag in `tellers`, samen
met herkennen, teksten en het etiket; 4. hoogstens twee zoekvragen bij de zoekdienst; 5. het model, dat alleen de
gevonden fragmenten krijgt.

Geeft de zoekdienst geen antwoord, dan 503 met `zoeken_niet_beschikbaar` en schrijft Marc zelf. In het logboek staat
alleen hoeveel er gevonden en overgebleven is, nooit de zoekvraag, een fragment of het antwoord van het model.
"""
from __future__ import annotations

import logging
from typing import Any, Dict

from wijnclub import antwoord, model, modelaanroep, zoeken
from wijnclub.domein import over

logger = logging.getLogger()

SCHRIJF_ZELF = "Opzoeken lukt nu niet. Schrijf zelf."


def _controleer(inhoud: Dict[str, Any]) -> object:
    return over.controleer_wijn(inhoud)


def _vraag(inhoud: Dict[str, Any]) -> Dict[str, Any]:
    wijn = over.controleer_wijn(inhoud)
    try:
        resultaten = zoeken.zoek(over.zoekvragen(wijn), over.RESULTATEN_PER_VRAAG)
    except zoeken.ZoekenNietBeschikbaar as fout:
        logger.warning("over mislukt: zoeken niet beschikbaar (%s)", fout.reden)
        return antwoord.fout(503, "zoeken_niet_beschikbaar", SCHRIJF_ZELF)
    fragmenten = over.lees_resultaten(resultaten)
    geschreven = over.schrijf(wijn, fragmenten, model.vraag_model(over.SCHEMA))
    logger.info(
        "over gelukt: %d fragmenten, %d bronnen in de tekst",
        len(fragmenten), len(geschreven.bronnen) if geschreven else 0,
    )
    return antwoord.json_antwoord(200, geschreven.als_antwoord() if geschreven else dict(over.NIETS))


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    return modelaanroep.voer_uit(event, "over", _controleer, "ongeldige_wijn", _vraag)
