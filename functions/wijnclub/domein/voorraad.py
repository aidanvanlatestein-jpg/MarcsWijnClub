"""De voorraad telt mee (onderwerp 30 op de roadmap, stap A). Zie docs/bouwspecificatie.md, hoofdstuk 2 en 3.

Een kaart in de voorraad kan een aantal flessen (`flessen`) en een prijs per fles (`prijs`) dragen. Klaarzetten op
een avond haalt het aantal van de kaart af; wat na het sluiten over is, komt terug. Een kaart zonder `flessen` telt
niet: dan typt Marc het aantal bij het klaarzetten en verandert er niets aan de kaart. Dat is nooit een fout.

Puur rekenwerk, zonder AWS. Dezelfde regels staan in app/src/voorraad.ts, met de gevallen in
tests/gedeeld/regels.json onder `voorraad`. Het aantal op de kaart is wat Marc nog vrij heeft: flessen die op een
avond klaarstaan, tellen daar niet meer mee.
"""
from __future__ import annotations

from typing import Any, Dict, Mapping, Optional

from . import geld
from .wijnen import MAX_PRIJS, MAX_VOORRAAD


def vrij(kaart: Mapping[str, Any]) -> Optional[int]:
    """Het aantal flessen op de kaart, of None als de kaart niet telt."""
    flessen = kaart.get("flessen")
    return flessen if geld.is_bedrag(flessen) else None


def mag_klaarzetten(kaart: Mapping[str, Any], aantal: int) -> bool:
    """Mag Marc `aantal` flessen van deze kaart klaarzetten? Hoogstens wat er ligt; een kaart die niet telt, mag altijd."""
    er_ligt = vrij(kaart)
    return er_ligt is None or aantal <= er_ligt


def _bij(kaart: Mapping[str, Any], verschil: int) -> Optional[int]:
    er_ligt = vrij(kaart)
    if er_ligt is None:
        return None
    return max(0, er_ligt + verschil)


def na_klaarzetten(kaart: Mapping[str, Any], aantal: int) -> Optional[int]:
    """Het nieuwe aantal op de kaart als Marc `aantal` flessen klaarzet. Nooit onder 0; None als de kaart niet telt."""
    return _bij(kaart, -aantal)


def na_wijzigen(kaart: Mapping[str, Any], was: int, wordt: int) -> Optional[int]:
    """Het nieuwe aantal op de kaart als het aantal van een klaargezette wijn van `was` naar `wordt` gaat."""
    return _bij(kaart, was - wordt)


def na_weghalen(kaart: Mapping[str, Any], aantal: int) -> Optional[int]:
    """Het nieuwe aantal op de kaart als Marc een wijn met `aantal` flessen van de avond haalt: ze komen terug."""
    return _bij(kaart, aantal)


def na_sluiten(kaart: Mapping[str, Any], rest: int) -> Optional[int]:
    """Het nieuwe aantal op de kaart na het sluiten van de avond: wat niet verkocht is (`rest`), komt terug."""
    return _bij(kaart, rest)


def controleer_telling(inhoud: Mapping[str, Any]) -> Dict[str, Any]:
    """`flessen` en `prijs` van een kaart, gecontroleerd. Andere velden kijkt deze regel niet na.

    `flessen` is een heel getal van 0 tot en met MAX_VOORRAAD, `prijs` hele centen van 1 tot en met MAX_PRIJS. Beide
    zijn optioneel; None haalt de waarde weg (de kaart telt dan niet, of heeft geen prijs). Alles daarbuiten is een
    ValueError, geen stille correctie.
    """
    if not isinstance(inhoud, Mapping):
        raise ValueError("telling moet een object zijn")
    schoon: Dict[str, Any] = {}
    for veld, van, tot in (("flessen", 0, MAX_VOORRAAD), ("prijs", 1, MAX_PRIJS)):
        if veld not in inhoud:
            continue
        waarde = inhoud[veld]
        if waarde is not None and not (geld.is_bedrag(waarde) and van <= waarde <= tot):
            raise ValueError("{} buiten de grenzen".format(veld))
        schoon[veld] = waarde
    return schoon
