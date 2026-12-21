"""De huisregels: hoe Marc een avond wil als de app hem voorstelt (onderwerp 30 op de roadmap, stap B).

Zie docs/bouwspecificatie.md, hoofdstuk 2, "Huisregels". Eén set per club. In het prototype staan ze in de
voorbeeldserver; in AWS komen ze als één rij in de tabel `instellingen` (deel 2 van stap B, nog niet gebouwd).

Dezelfde controle staat in app/src/huisregels.ts, met de gevallen in tests/gedeeld/regels.json onder
`controleerHuisregels`. Elk veld is verplicht en binnen zijn grenzen, `mix` telt op tot `aantalWijnen`, en alles
daarbuiten is een ValueError, geen stille correctie. Een onbekend veld is ook een fout.

Sinds stap D (vanzelf plannen) zijn er drie optionele velden: `stand` (`vraag` of `doe-maar`), `aankondiging` (Marcs
vaste zin) en `terugGezet` (waarom en wanneer de app terugging naar `vraag`). `doe-maar` kan alleen met een zin en met
`dagenVooraf` van minstens twee. De regels staan in `vanzelf.py`.
"""
from __future__ import annotations

import re
from typing import Any, Dict, Mapping

from . import geld, tijd, vanzelf
from .avond import MAX_TITEL
from .voorstel import KLEUREN
from .wijnen import MAX_PRIJS, MAX_VOORRAAD

WEEKDAGEN = ("maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag")
MIN_DUUR, MAX_DUUR = 30, 720
MAX_WIJNEN = 12
MAX_DAGEN_VOORAF = 6
MAX_WAAR = 120

VELDEN = (
    "aan", "weekdag", "begintijd", "duurMinuten", "titel", "levering", "aantalWijnen", "minimumWijnen", "mix",
    "minFlessen", "prijsgrens", "dagenVooraf",
)

# Optioneel, sinds stap D. Zonder `stand` geldt `vraag`.
EXTRA_VELDEN = ("stand", "aankondiging", "terugGezet")

_TIJD = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def _heel(waarde: object, van: int, tot: int) -> bool:
    return geld.is_bedrag(waarde) and van <= waarde <= tot


def _regel(waarde: object, maximum: int) -> bool:
    return isinstance(waarde, str) and bool(waarde.strip()) and len(waarde.strip()) <= maximum and "\n" not in waarde


def controleer_huisregels(inhoud: Mapping[str, Any]) -> Dict[str, Any]:
    """De huisregels, gecontroleerd en met titel en ophaalplek zonder spaties eromheen. Anders een ValueError."""
    if not isinstance(inhoud, Mapping):
        raise ValueError("huisregels moeten een object zijn")
    if not set(VELDEN) <= set(inhoud) <= set(VELDEN) | set(EXTRA_VELDEN):
        raise ValueError("huisregels hebben andere velden")
    if not isinstance(inhoud["aan"], bool):
        raise ValueError("aan klopt niet")
    if inhoud["weekdag"] not in WEEKDAGEN:
        raise ValueError("weekdag klopt niet")
    if not isinstance(inhoud["begintijd"], str) or not _TIJD.match(inhoud["begintijd"]):
        raise ValueError("begintijd klopt niet")
    if not _heel(inhoud["duurMinuten"], MIN_DUUR, MAX_DUUR):
        raise ValueError("duur klopt niet")
    if not _regel(inhoud["titel"], MAX_TITEL):
        raise ValueError("titel klopt niet")

    levering = inhoud["levering"]
    if not isinstance(levering, Mapping) or not set(levering) <= {"brengen", "halen", "waar"}:
        raise ValueError("levering klopt niet")
    brengen, halen = levering.get("brengen"), levering.get("halen")
    if not isinstance(brengen, bool) or not isinstance(halen, bool) or not (brengen or halen):
        raise ValueError("levering klopt niet")
    schone_levering: Dict[str, Any] = {"brengen": brengen, "halen": halen}
    if "waar" in levering:
        if not _regel(levering["waar"], MAX_WAAR):
            raise ValueError("ophaalplek klopt niet")
        schone_levering["waar"] = levering["waar"].strip()

    aantal = inhoud["aantalWijnen"]
    if not _heel(aantal, 1, MAX_WIJNEN):
        raise ValueError("aantal wijnen klopt niet")
    if not _heel(inhoud["minimumWijnen"], 1, aantal):
        raise ValueError("minimum klopt niet")
    mix = inhoud["mix"]
    if not isinstance(mix, Mapping) or not set(mix) <= set(KLEUREN):
        raise ValueError("mix klopt niet")
    if not all(_heel(n, 0, aantal) for n in mix.values()) or sum(mix.values()) != aantal:
        raise ValueError("mix telt niet op tot het aantal wijnen")
    if not _heel(inhoud["minFlessen"], 1, MAX_VOORRAAD):
        raise ValueError("minimum aan flessen klopt niet")
    if not _heel(inhoud["prijsgrens"], 1, MAX_PRIJS):
        raise ValueError("prijsgrens klopt niet")
    if not _heel(inhoud["dagenVooraf"], 1, MAX_DAGEN_VOORAF):
        raise ValueError("dagen vooraf klopt niet")

    extra = _vanzelf_velden(inhoud)
    return {
        **{veld: inhoud[veld] for veld in VELDEN},
        **extra,
        "titel": inhoud["titel"].strip(),
        "levering": schone_levering,
        "mix": {kleur: mix[kleur] for kleur in KLEUREN if kleur in mix},
    }


def _vanzelf_velden(inhoud: Mapping[str, Any]) -> Dict[str, Any]:
    """De velden van stap D, gecontroleerd. Alleen wat erin stond, komt eruit."""
    uit: Dict[str, Any] = {}
    if "stand" in inhoud:
        if inhoud["stand"] not in vanzelf.STANDEN:
            raise ValueError("stand klopt niet")
        uit["stand"] = str(inhoud["stand"])
    if "aankondiging" in inhoud:
        uit["aankondiging"] = vanzelf.controleer_zin(inhoud["aankondiging"])
    if "terugGezet" in inhoud:
        terug = inhoud["terugGezet"]
        if (
            not isinstance(terug, Mapping)
            or set(terug) != {"reden", "op"}
            or terug["reden"] not in vanzelf.TERUG_REDENEN
            or not isinstance(terug["op"], str)
        ):
            raise ValueError("terugGezet klopt niet")
        tijd.lees(terug["op"])
        uit["terugGezet"] = {"reden": str(terug["reden"]), "op": str(terug["op"])}
    if uit.get("stand") == vanzelf.DOE_MAAR:
        if "aankondiging" not in uit:
            raise ValueError("doe maar kan niet zonder zin")
        if int(inhoud["dagenVooraf"]) < vanzelf.MIN_DAGEN_VOORAF:
            raise ValueError("doe maar vraagt minstens twee dagen vooraf")
    return uit
