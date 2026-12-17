"""Wat herkennen, teksten en het etiket delen bij het lezen van een antwoord van het taalmodel.

Zie docs/bouwspecificatie.md, hoofdstuk 5. Het model geeft tekst terug die JSON moet zijn. Deze module leest
die JSON, schoont tekst op en kent de grenzen die voor elke bron gelden: de naam, de producent en de jaargang.
Wat per bron verschilt, zoals de controle tegen het bericht bij herkennen, staat in de module van die bron.
"""
from __future__ import annotations

import json
import re
import unicodedata
from typing import Any, List, Optional

MAX_NAAM = 120
MAX_PRODUCENT = 120
JAARGANG_VAN = 1900
JAARGANG_TOT = 2100


def lees_json(antwoord: object) -> dict:
    """Het JSON-object uit het antwoord. Geen JSON of geen object geeft een leeg object."""
    if not isinstance(antwoord, str):
        return {}
    tekst = antwoord.strip()
    # Een model zet JSON soms tussen ```json en ```.
    blok = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", tekst, re.DOTALL)
    if blok:
        tekst = blok.group(1)
    try:
        gegevens = json.loads(tekst)
    except ValueError:
        return {}
    return gegevens if isinstance(gegevens, dict) else {}


def schoon(tekst: str) -> str:
    """Zonder opmaak van WhatsApp en met enkele spaties. Regeleinden worden een spatie."""
    return re.sub(r"\s+", " ", re.sub(r"[*_~]", "", tekst)).strip()


def woorden(tekst: str) -> List[str]:
    """De woorden, in kleine letters en dezelfde Unicode-vorm, om te vergelijken."""
    tekst = unicodedata.normalize("NFC", tekst).casefold()
    return re.findall(r"\w+", tekst)


_LINK = re.compile(r"(https?://|www\.|\w+\.(com|nl|be|net|org|io|fr|it|de|es)\b)", re.IGNORECASE)


def heeft_link(tekst: str) -> bool:
    """Een adres in een veld hoort er niet: een etiket of bericht noemt een wijn, geen website."""
    return bool(_LINK.search(tekst))


def korte_tekst(waarde: Any, maximum: int) -> Optional[str]:
    """Een opgeschoonde tekst van hoogstens `maximum` tekens, zonder link. Anders None."""
    if not isinstance(waarde, str):
        return None
    tekst = schoon(waarde)
    if not tekst or len(tekst) > maximum or heeft_link(tekst):
        return None
    return tekst


def jaargang(waarde: Any) -> Optional[int]:
    """Een jaargang van JAARGANG_VAN tot en met JAARGANG_TOT, als getal of als tekst met alleen cijfers."""
    if isinstance(waarde, bool):
        return None
    if isinstance(waarde, str) and waarde.strip().isdigit():
        waarde = int(waarde.strip())
    if not isinstance(waarde, int) or not JAARGANG_VAN <= waarde <= JAARGANG_TOT:
        return None
    return waarde


def getal_in(getal: str, bron: str) -> bool:
    """Het getal staat los in de bron: 18 telt niet als het alleen in 2018 staat."""
    vormen = {getal, getal.replace(".", ","), getal.replace(",", ".")}
    return any(
        re.search(r"(?<![\d.,]){}(?![\d]|[.,]\d)".format(re.escape(v)), bron) for v in vormen
    )
