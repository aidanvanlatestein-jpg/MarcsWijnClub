"""POST /api/beheer/uploads: een tijdelijke uploadlink voor één bestand. Zie docs/bouwspecificatie.md, hoofdstuk 5.

In: `soort` (nu alleen `foto`) en `type` (image/jpeg, image/png of image/webp). Uit: `uploadId`, `url` en `velden`
van een ondertekende POST naar S3. De server kiest de naam; de link geldt 5 minuten, voor één bestand van dit type
en hoogstens 5 MB. Een POST en geen PUT: alleen bij een POST dwingt S3 de grootte af.

In het logboek staat alleen dat er een link is gemaakt, met de soort.
"""
from __future__ import annotations

import logging
from typing import Any, Dict

from wijnclub import antwoord, modelaanroep, uploadopslag
from wijnclub.domein import uploads

logger = logging.getLogger()
logger.setLevel(logging.INFO)


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    try:
        if not antwoord.is_beheer(event):
            return antwoord.fout(403, "geen_toegang", "Dit kan alleen Marc.")
        try:
            inhoud = modelaanroep.lees_inhoud(event)
            soort, type_, maximum = uploads.controleer(inhoud.get("soort"), inhoud.get("type"))
        except ValueError:
            return antwoord.fout(400, "ongeldig_bestand", "Kies een JPEG, PNG of WebP.")
        upload_id = uploads.nieuw_upload_id()
        link = uploadopslag.uploadlink(uploads.sleutel(upload_id), type_, maximum, uploads.GELDIG)
        logger.info("uploadlink gemaakt voor een %s", soort)
        return antwoord.json_antwoord(200, {"uploadId": upload_id, "url": link["url"], "velden": link["velden"]})
    except antwoord.NietIngelogd:
        return antwoord.fout(401, "niet_ingelogd", "Log opnieuw in.")
    except Exception:
        logger.exception("uploadlink mislukt")
        return antwoord.fout(500, "interne_fout", "Er ging iets mis. Probeer het opnieuw.")
