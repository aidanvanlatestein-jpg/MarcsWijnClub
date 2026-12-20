"""Druiven in de naam van een wijn. Zie docs/bouwspecificatie.md, hoofdstuk 5, onder "Een etiket lezen".

Veel flessen heten naar hun druif, zoals een Chardonnay of een Primitivo. Laat het model de druif leeg terwijl de
naam er een noemt, dan vult deze vaste lijst hem aan. Wat het model zelf als druif las, wint altijd.

De lijst noemt alleen namen die op een etiket bijna altijd de druif zijn. Weggelaten, omdat ze vaak iets anders
betekenen: Montepulciano (ook een stad: Vino Nobile di Montepulciano is Sangiovese), Muscadet (een wijn van de
druif Melon), en losse woorden als Pinot of Sauvignon, die zonder vervolg niet zeggen welke druif het is.
"""
from __future__ import annotations

import re
import unicodedata
from typing import List, Optional, Tuple

DRUIVEN = (
    # Wit
    "Chardonnay", "Sauvignon Blanc", "Chenin Blanc", "Riesling", "Pinot Grigio", "Pinot Gris", "Pinot Blanc",
    "Gewürztraminer", "Grüner Veltliner", "Viognier", "Marsanne", "Roussanne", "Sémillon", "Vermentino",
    "Garganega", "Trebbiano", "Fiano", "Falanghina", "Greco", "Arneis", "Cortese", "Moscato", "Muscat",
    "Muskateller", "Verdejo", "Albariño", "Alvarinho", "Godello", "Macabeo", "Xarel·lo", "Torrontés", "Furmint",
    "Müller-Thurgau", "Silvaner", "Sylvaner", "Colombard", "Picpoul", "Gros Manseng", "Petit Manseng",
    "Assyrtiko", "Pecorino", "Grillo", "Catarratto", "Verdicchio",
    # Rood
    "Cabernet Sauvignon", "Cabernet Franc", "Merlot", "Pinot Noir", "Spätburgunder", "Syrah", "Shiraz",
    "Grenache", "Garnacha", "Mourvèdre", "Monastrell", "Carignan", "Cinsault", "Gamay", "Malbec", "Carménère",
    "Petit Verdot", "Tannat", "Tempranillo", "Mencía", "Nebbiolo", "Sangiovese", "Barbera", "Dolcetto",
    "Primitivo", "Zinfandel", "Negroamaro", "Nero d'Avola", "Aglianico", "Corvina", "Lambrusco",
    "Touriga Nacional", "Pinotage", "Blaufränkisch", "Zweigelt", "Xinomavro", "Saperavi",
)


def _vergelijkbaar(tekst: str) -> str:
    """Kleine letters, zonder accenten en met één soort apostrof: Albarino is Albariño, Nero d’Avola is Nero d'Avola."""
    ontleed = unicodedata.normalize("NFKD", tekst.replace("’", "'").replace("‘", "'")).casefold()
    return "".join(teken for teken in ontleed if not unicodedata.combining(teken))


# Langste naam eerst: Cabernet Sauvignon gaat voor een losse Sauvignon, Pinot Noir voor een losse Noir.
_PATRONEN: Tuple[Tuple[re.Pattern[str], str], ...] = tuple(
    (re.compile(r"(?<!\w)" + re.escape(_vergelijkbaar(druif)) + r"(?!\w)"), druif)
    for druif in sorted(DRUIVEN, key=len, reverse=True)
)


def druif_in(naam: Optional[str]) -> Optional[str]:
    """De druiven die als heel woord in de naam staan, in de volgorde van de naam en met de spelling van de lijst.

    Twee druiven, zoals in "Cabernet Sauvignon Merlot", worden "Cabernet Sauvignon, Merlot". Geen druif: None.
    """
    if not naam:
        return None
    tekst = _vergelijkbaar(naam)
    gevonden: List[Tuple[int, int, str]] = []
    for patroon, druif in _PATRONEN:
        for treffer in patroon.finditer(tekst):
            begin, eind = treffer.span()
            if all(eind <= b or begin >= e for b, e, _ in gevonden):
                gevonden.append((begin, eind, druif))
    namen: List[str] = []
    for _, _, druif in sorted(gevonden):
        if druif not in namen:
            namen.append(druif)
    return ", ".join(namen) or None
