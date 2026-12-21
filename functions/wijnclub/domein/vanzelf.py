"""Vanzelf plannen: de app kondigt het voorstel zelf aan, tenzij Marc het tegenhoudt (onderwerp 30, stap D).

Zie docs/bouwspecificatie.md, hoofdstuk 3, "Vanzelf aankondigen". Deel 1: alleen de regels, zonder AWS, en in het
prototype de voorbeeldserver. De taak `kondig`, de aanroepen en de melding aan Marc komen in deel 2.

Dezelfde regels staan in app/src/vanzelf.ts, met de gevallen in tests/gedeeld/regels.json onder `vanzelf`.

- De stand in de huisregels: `vraag` (standaard: Marc kondigt zelf aan) of `doe-maar` (de app kondigt aan).
- Marcs vaste zin (`aankondiging`): op de plek van `{wijnen}` komen de korte namen van de wijnen. Geen model.
- De momenten: het voorstel gaat naar Marc op `dagenVooraf` (de taak van 30B), niet in de rust; de app kondigt
  hoogstens 24 uur daarna aan, ook niet in de rust.
- `mag_vanzelf` zegt waarom de app nu niet mag aankondigen. Leeg: dan mag het.
- `terug_naar_vraag` zet de stand terug naar `vraag` als er iets gebeurde waardoor de app het niet meer zelf mag doen.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple
from zoneinfo import ZoneInfo

from . import tijd
from .avond import waarom_niet_aankondigen

VRAAG = "vraag"
DOE_MAAR = "doe-maar"
STANDEN = (VRAAG, DOE_MAAR)

# De vaste zin: één of meer regels, zonder link, met hoogstens één keer {wijnen}. Met twaalf namen van hoogstens 120
# tekens erin blijft de aankondiging onder MAX_INLEIDING (2000), zodat ze altijd als inleiding past.
MAX_ZIN = 500
PLEK = "{wijnen}"
_LINK = re.compile(r"https?://|www\.", re.IGNORECASE)

# Met "Doe maar" moet het voorstel minstens twee dagen voor de avond komen: een dag bedenktijd, en dan nog tijd
# voordat de avond begint.
MIN_DAGEN_VOORAF = 2
BEDENKTIJD = timedelta(hours=24)

# De rust, in de tijd van Nederland: van 21:30 tot 9:00 gaat er geen melding uit en kondigt de app niets aan.
ZONE = ZoneInfo("Europe/Amsterdam")
RUST_VAN: Tuple[int, int] = (21, 30)
RUST_TOT: Tuple[int, int] = (9, 0)

# Waarom de app niet zelf aankondigt, in deze volgorde; daarachter de redenen van waarom_niet_aankondigen.
STAND_VRAAG = "stand_vraag"  # de stand is niet doe-maar, de huisregels staan uit, of de schakelaar staat uit
GEEN_VOORSTEL = "geen_voorstel"  # een avond die Marc zelf begon, gaat nooit vanzelf
TEGENGEHOUDEN = "tegengehouden"
GEEN_ZIN = "geen_zin"
TEKORT = "tekort"
KAART_VERANDERD = "kaart_veranderd"
RUST = "rust"
REDENEN = (STAND_VRAAG, GEEN_VOORSTEL, TEGENGEHOUDEN, GEEN_ZIN, TEKORT, KAART_VERANDERD, RUST)

# Waarom de stand terugging naar vraag.
TELLING_KLOPTE_NIET = "telling_klopte_niet"  # Marc telde na een avond een kaart van die avond opnieuw
GEEN_VOORRAAD = "geen_voorraad"  # een wijn kon niet op tafel: er waren geen flessen
TERUG_REDENEN = (TEGENGEHOUDEN, TELLING_KLOPTE_NIET, GEEN_VOORRAAD, KAART_VERANDERD, TEKORT)
# Na deze redenen van mag_vanzelf gaat de stand terug: de voorraad klopt niet meer met wat de app dacht.
TERUG_NA = (TEKORT, KAART_VERANDERD)


def controleer_zin(zin: Any) -> str:
    """Marcs vaste zin, zonder spaties eromheen. Anders een ValueError. Leeg is ook een fout."""
    if not isinstance(zin, str):
        raise ValueError("de zin is geen tekst")
    schoon = zin.strip()
    if not schoon or len(schoon) > MAX_ZIN or _LINK.search(schoon) or schoon.count(PLEK) > 1:
        raise ValueError("de zin klopt niet")
    return schoon


def namen(korte_namen: Sequence[str]) -> str:
    """"A", "A en B", "A, B en C"."""
    rij = [n for n in korte_namen if n]
    if len(rij) <= 1:
        return "".join(rij)
    return ", ".join(rij[:-1]) + " en " + rij[-1]


def aankondiging(zin: str, korte_namen: Sequence[str]) -> str:
    """Marcs zin, met op de plek van {wijnen} de namen in volgorde. Een zin zonder {wijnen} blijft zoals hij is."""
    return zin.strip().replace(PLEK, namen(korte_namen))


# ---- De tijd ----

def in_rust(moment: datetime) -> bool:
    """Valt dit moment tussen 21:30 en 9:00 in Nederland?"""
    nl = moment.astimezone(ZONE)
    hm = (nl.hour, nl.minute)
    return bool(hm >= RUST_VAN or hm < RUST_TOT)


def buiten_rust(moment: datetime) -> datetime:
    """Het moment zelf, of in de rust het eerstvolgende 9:00 in Nederland."""
    if not in_rust(moment):
        return moment
    nl = moment.astimezone(ZONE)
    dag = nl.date() if (nl.hour, nl.minute) < RUST_TOT else nl.date() + timedelta(days=1)
    negen = datetime(dag.year, dag.month, dag.day, RUST_TOT[0], RUST_TOT[1], tzinfo=ZONE)
    return negen.astimezone(moment.tzinfo)


def momenten(gemaakt_op: str) -> Dict[str, str]:
    """Wanneer Marc het voorstel ziet (`meldingOp`) en wanneer de app aankondigt (`kondigAanOp`).

    De melding gaat niet uit in de rust; de aankondiging volgt 24 uur na de melding en valt ook niet in de rust.
    """
    melding = buiten_rust(tijd.lees(gemaakt_op))
    return {"meldingOp": tijd.iso(melding), "kondigAanOp": tijd.iso(buiten_rust(melding + BEDENKTIJD))}


# ---- Mag de app aankondigen? ----

def _kaart_veranderd(wijn: Mapping[str, Any], kaart: Optional[Mapping[str, Any]], gemaakt_op: str, min_flessen: int) -> bool:
    if kaart is None or not kaart.get("prijs") or kaart.get("flessen") is None:
        return True
    geteld = kaart.get("geteldOp")
    if geteld and gemaakt_op and str(geteld) > gemaakt_op:
        return True
    return bool(int(wijn.get("voorraad") or 0) < min_flessen)


def mag_vanzelf(
    huisregels: Mapping[str, Any],
    avond: Mapping[str, Any],
    kaarten: Sequence[Mapping[str, Any]],
    *,
    andere_open: bool,
    schakelaar: bool,
    nu: datetime,
) -> List[str]:
    """De redenen waarom de app dit concept nu niet zelf mag aankondigen, in een vaste volgorde. Leeg: het mag.

    `huisregels` heeft `aan`, `stand`, `aankondiging`, `aantalWijnen` en `minFlessen`. `avond` is het concept: de
    velden voor waarom_niet_aankondigen (`titel`, `openVan`, `openTot`, `levering`, `veilingEindtijd`), `wijnen` als
    lijst met `kaartId` en `voorraad`, `voorstel` met `gemaaktOp`, en `tegengehouden`. `kaarten` is de voorraad.
    `schakelaar` is die van Aidan in de stack (VANZELF): uit doet de app nooit iets zelf.
    """
    redenen: List[str] = []
    if not schakelaar or not huisregels.get("aan") or huisregels.get("stand") != DOE_MAAR:
        redenen.append(STAND_VRAAG)
    voorstel = avond.get("voorstel")
    if not voorstel:
        redenen.append(GEEN_VOORSTEL)
    if avond.get("tegengehouden"):
        redenen.append(TEGENGEHOUDEN)
    try:
        controleer_zin(huisregels.get("aankondiging"))
    except ValueError:
        redenen.append(GEEN_ZIN)
    wijnen: List[Mapping[str, Any]] = list(avond.get("wijnen") or [])
    if len(wijnen) < int(huisregels.get("aantalWijnen") or 0):
        redenen.append(TEKORT)
    per_kaart: Dict[Any, Mapping[str, Any]] = {k.get("kaartId"): k for k in kaarten}
    gemaakt_op = str((voorstel or {}).get("gemaaktOp") or "")
    min_flessen = int(huisregels.get("minFlessen") or 1)
    if any(
        _kaart_veranderd(w, per_kaart.get(w["kaartId"]), gemaakt_op, min_flessen) for w in wijnen if w.get("kaartId")
    ):
        redenen.append(KAART_VERANDERD)
    if in_rust(nu):
        redenen.append(RUST)
    samenvatting = {
        "titel": avond.get("titel"),
        "openVan": avond.get("openVan"),
        "openTot": avond.get("openTot"),
        "levering": avond.get("levering") or {},
        "wijnen": len(wijnen),
        "veilingEindtijd": avond.get("veilingEindtijd"),
    }
    redenen.extend(waarom_niet_aankondigen(samenvatting, andere_open=andere_open, nu=nu))
    return redenen


def terug_naar_vraag(huisregels: Mapping[str, Any], reden: str, nu: datetime) -> Dict[str, Any]:
    """De huisregels met de stand terug op vraag, en waarom en wanneer. Stond de stand al op vraag: ongewijzigd."""
    if reden not in TERUG_REDENEN:
        raise ValueError("onbekende reden")
    if huisregels.get("stand") != DOE_MAAR:
        return dict(huisregels)
    return {**huisregels, "stand": VRAAG, "terugGezet": {"reden": reden, "op": tijd.iso(nu)}}
