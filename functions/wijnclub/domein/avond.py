"""Een avond plannen en aankondigen. Zie docs/bouwspecificatie.md, hoofdstuk 3.

Marc maakt een avond als concept, zet er wijnen uit de voorraad op en kondigt hem aan. Deze regel zegt
wanneer dat mag. Hij geeft de redenen waarom het nog niet kan, in een vaste volgorde, zodat het scherm ze
allemaal tegelijk kan tonen. Een lege lijst betekent: aankondigen mag.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, List, Mapping

from . import tijd

CONCEPT = "concept"

# De redenen, in de volgorde waarin het scherm ze toont.
ANDERE_AVOND = "andere_avond"  # er is al een avond aangekondigd of open
GEEN_TITEL = "geen_titel"
GEEN_TIJD = "geen_tijd"  # begin of einde ontbreekt
TIJD_OMGEKEERD = "tijd_omgekeerd"  # het einde ligt niet na het begin
BEGIN_VOORBIJ = "begin_voorbij"
GEEN_LEVERING = "geen_levering"  # brengen noch halen
GEEN_WIJN = "geen_wijn"  # geen wijn op de lijst; een veiling alleen is geen avond
HAMER_BUITEN_AVOND = "hamer_buiten_avond"  # de hamer valt niet na het begin en uiterlijk op het einde

REDENEN = (
    ANDERE_AVOND, GEEN_TITEL, GEEN_TIJD, TIJD_OMGEKEERD, BEGIN_VOORBIJ, GEEN_LEVERING, GEEN_WIJN, HAMER_BUITEN_AVOND,
)


def waarom_niet_aankondigen(avond: Mapping[str, Any], *, andere_open: bool, nu: datetime) -> List[str]:
    """De redenen waarom dit concept nog niet aangekondigd kan worden; leeg als het mag.

    `avond` heeft `titel`, `openVan`, `openTot`, `levering` (met `brengen` en of `halen`), `wijnen` (het
    aantal wijnen op de lijst) en optioneel `veilingEindtijd`. `andere_open` is waar als er al een avond
    aangekondigd of open is: er is er hoogstens één tegelijk.
    """
    redenen: List[str] = []
    if andere_open:
        redenen.append(ANDERE_AVOND)
    if not str(avond.get("titel") or "").strip():
        redenen.append(GEEN_TITEL)
    van, tot = avond.get("openVan"), avond.get("openTot")
    if not van or not tot:
        redenen.append(GEEN_TIJD)
    else:
        if tot <= van:
            redenen.append(TIJD_OMGEKEERD)
        if tijd.lees(van) <= nu:
            redenen.append(BEGIN_VOORBIJ)
    levering = avond.get("levering") or {}
    if not levering.get("brengen") and not levering.get("halen"):
        redenen.append(GEEN_LEVERING)
    if int(avond.get("wijnen") or 0) < 1:
        redenen.append(GEEN_WIJN)
    hamer = avond.get("veilingEindtijd")
    if hamer and ((van and hamer <= van) or (tot and hamer > tot)):
        redenen.append(HAMER_BUITEN_AVOND)
    return redenen
