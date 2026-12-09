"""Uploads: wat Marc mag uploaden en hoe de server een bestand herkent. Zie docs/bouwspecificatie.md, hoofdstuk 5.

Een upload is een bestand van buiten (punt C4 in docs/beveiliging.md). Daarom:

- de server kiest de naam: `uploads/<uploadId>`, met een nieuwe UUID. Een `uploadId` uit een aanvraag moet een
  UUID zijn, zodat hij nooit naar een andere map kan wijzen;
- alleen bekende soorten en types, met een grootste maat. S3 dwingt type en maat af via de ondertekende POST;
- vóór het lezen controleert de server de eerste bytes: JPEG, PNG of WebP, anders niets.

Zonder AWS, zodat de regels los te testen zijn.
"""
from __future__ import annotations

import re
import uuid
from typing import Mapping, Optional, Tuple

MAP = "uploads/"
MAX_FOTO = 5 * 1024 * 1024  # 5 MB; de web-app verkleint de foto ruim daaronder
GELDIG = 300  # seconden dat een uploadlink geldt

# Per soort de toegestane types en de grootste maat. De soort `spraak` volgt met het spraakbericht.
SOORTEN: Mapping[str, Tuple[Tuple[str, ...], int]] = {
    "foto": (("image/jpeg", "image/png", "image/webp"), MAX_FOTO),
}

_UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

# Zoveel bytes zijn genoeg om JPEG, PNG en WebP te herkennen.
KOP = 12


def controleer(soort: object, type_: object) -> Tuple[str, str, int]:
    """De soort, het type en de grootste maat. Een onbekende soort of een type dat er niet bij hoort: ValueError."""
    if not isinstance(soort, str) or soort not in SOORTEN:
        raise ValueError("onbekende soort")
    types, maximum = SOORTEN[soort]
    if not isinstance(type_, str) or type_ not in types:
        raise ValueError("onbekend type")
    return soort, type_, maximum


def nieuw_upload_id() -> str:
    return str(uuid.uuid4())


def is_upload_id(waarde: object) -> bool:
    """Alleen een UUID in kleine letters, zoals nieuw_upload_id() hem maakt. Geen schuine streep, geen punt."""
    return isinstance(waarde, str) and _UUID.fullmatch(waarde) is not None


def sleutel(upload_id: str) -> str:
    """De sleutel in de bucket. Een id die geen UUID is, geeft een ValueError."""
    if not is_upload_id(upload_id):
        raise ValueError("geen uploadId")
    return MAP + upload_id


def herken_type(eerste_bytes: bytes) -> Optional[str]:
    """Het type aan de inhoud: image/jpeg, image/png of image/webp. Iets anders geeft None."""
    if not isinstance(eerste_bytes, (bytes, bytearray)):
        return None
    kop = bytes(eerste_bytes[:KOP])
    if kop.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if kop.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(kop) >= 12 and kop[:4] == b"RIFF" and kop[8:12] == b"WEBP":
        return "image/webp"
    return None
