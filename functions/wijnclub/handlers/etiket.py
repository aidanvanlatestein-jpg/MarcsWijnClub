"""POST /api/beheer/etiket: de velden van het etiket op een geüploade foto. Zie docs/bouwspecificatie.md, hoofdstuk 5.

In: `uploadId`. Uit: `naam`, `producent`, `jaargang`, `streek`, `kleur`, `land` en `ontbreekt`. De regels staan in
domein/etiket.py; de volgorde in modelaanroep.py, met twee stappen erbij voor het bestand:

1. alleen de groep `beheer`; 2. `uploadId` is een UUID, anders 400; 3. de grens per dag in `tellers`, samen met
herkennen en teksten; 4. de grootte: boven 5 MB of niet gevonden is 400 met `ongeldig_bestand`; 5. de eerste bytes
moeten bij JPEG, PNG of WebP horen, anders 400 met `ongeldig_bestand` en gaat er niets naar het model; 6. het model.

In het logboek staat alleen of het lukte en welke velden ontbraken, nooit de foto of het antwoord van het model.
"""
from __future__ import annotations

import logging
from typing import Any, Dict

from wijnclub import antwoord, model, modelaanroep, uploadopslag
from wijnclub.domein import etiket, uploads

logger = logging.getLogger()

ONGELDIG = "Deze foto kan de app niet lezen. Vul zelf in."


def _controleer(inhoud: Dict[str, Any]) -> object:
    if not uploads.is_upload_id(inhoud.get("uploadId")):
        raise ValueError("geen uploadId")
    return inhoud


def _vraag(inhoud: Dict[str, Any]) -> Dict[str, Any]:
    sleutel = uploads.sleutel(inhoud["uploadId"])
    grootte = uploadopslag.grootte(sleutel)
    if grootte is None or grootte > uploads.MAX_FOTO:
        logger.warning("etiket: bestand niet gevonden of te groot")
        return antwoord.fout(400, "ongeldig_bestand", ONGELDIG)
    foto = uploadopslag.lees(sleutel)
    formaat = uploads.herken_type(foto[: uploads.KOP])
    if formaat is None or len(foto) > uploads.MAX_FOTO:
        logger.warning("etiket: de inhoud is geen JPEG, PNG of WebP")
        return antwoord.fout(400, "ongeldig_bestand", ONGELDIG)
    gelezen = etiket.lees(foto, formaat, model.vraag_model_met_foto(etiket.SCHEMA))
    logger.info("etiket gelukt, ontbreekt: %s", ", ".join(gelezen.ontbreekt) or "niets")
    return antwoord.json_antwoord(200, gelezen.als_antwoord())


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    return modelaanroep.voer_uit(event, "etiket", _controleer, "ongeldig_bestand", _vraag)
