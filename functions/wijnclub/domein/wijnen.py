"""Een wijn van de lijst klaarzetten en wijzigen. Zie docs/bouwspecificatie.md, hoofdstuk 3 en 5.

Marc zet een wijn klaar op een avond in `concept`, `aangekondigd` of `open`. Een wijn van de lijst (soort `vast`) is
te wijzigen zolang hij niet op tafel staat. De veiling klaarzetten komt met de veiling, een foto met het bewaren van
een foto bij een wijn. `letter` en `volgorde` geeft de app als Marc ze niet meestuurt.
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Any, Dict, List, Mapping, Sequence

from . import dynamo, geld, kenmerken, tijd
from . import over as over_regels
from .avond import AANGEKONDIGD, CONCEPT, OPEN, AvondFout, controleer_bericht
from .modelantwoord import heeft_link, jaargang

VAST = "vast"
# Op een avond in deze stand kan Marc een wijn klaarzetten of wijzigen.
KLAAR_TE_ZETTEN = (CONCEPT, AANGEKONDIGD, OPEN)

MAX_PRIJS = 100_000  # € 1000 per fles
MAX_VOORRAAD = 999
MAX_VOLGORDE = 999
TEKSTBRONNEN = ("bericht", "voorstel", "voorstel-aangepast", "zelf")
LETTER = re.compile(r"^[A-Z]{1,2}$")

# Tekstvelden met hun grootste lengte, en of er een regeleinde in mag.
TEKSTEN: Mapping[str, Any] = {
    "naam": (120, False),
    "korteNaam": (40, False),
    "producent": (120, False),
    "streek": (60, False),
    "druif": (120, False),
    "tekst": (1000, True),
    "spijs": (200, True),
    "drinken": (200, True),
}
VELDEN = (
    *TEKSTEN, "jaargang", "kleur", "land", "volheid", "kenmerkenBron", "tekstBron", "over", "prijs", "voorraad",
    "letter", "opTafelGepland", "zin",
)

# Wat Marc in beheer van een wijn ziet. Geen hoogsteBieder.
BEHEER_VELDEN = (
    "wijnId", "lijstId", "kaartId", "volgorde", "soort", "letter", "naam", "korteNaam", "producent", "jaargang",
    "streek", "kleur", "land", "volheid", "kenmerkenBron", "druif", "tekst", "tekstBron", "over", "spijs", "drinken",
    "foto", "prijs", "voorraad", "partij", "opTafelSinds", "opSinds", "opTafelGepland", "zin",
    "biedingStatus", "startbod", "minimaleVerhoging", "minimaalVolgendBod", "veilingBegin", "geopend", "eindtijd",
    "herkomst", "bewaring", "spraakbericht", "hoogsteBod", "aantalBiedingen",
)


def _is_getal(waarde: Any, van: int, tot: int) -> bool:
    return geld.is_bedrag(waarde) and van <= waarde <= tot


def controleer(inhoud: Mapping[str, Any], *, nieuw: bool) -> Dict[str, Any]:
    """De velden van een wijn van de lijst, opgeschoond. Een veld dat niet klopt, is een AvondFout `ongeldige_wijn`.

    Bij een nieuwe wijn zijn `lijstId`, `naam`, `prijs` en `voorraad` verplicht. Bij wijzigen mag ook `volgorde`;
    de avond van een wijn verandert niet.
    """
    toegestaan = set(VELDEN) | ({"lijstId"} if nieuw else {"volgorde"})
    if not isinstance(inhoud, dict) or set(inhoud) - toegestaan:
        raise AvondFout("ongeldige_wijn")
    if nieuw and not all(veld in inhoud for veld in ("lijstId", "naam", "prijs", "voorraad")):
        raise AvondFout("ongeldige_wijn")
    schoon: Dict[str, Any] = {}
    for veld, (maximum, regels) in TEKSTEN.items():
        if veld not in inhoud:
            continue
        waarde = inhoud[veld]
        if not isinstance(waarde, str) or not waarde.strip():
            raise AvondFout("ongeldige_wijn")
        waarde = waarde.strip()
        if len(waarde) > maximum or (not regels and "\n" in waarde) or heeft_link(waarde):
            raise AvondFout("ongeldige_wijn")
        schoon[veld] = waarde
    if "jaargang" in inhoud:
        gelezen = jaargang(inhoud["jaargang"]) if isinstance(inhoud["jaargang"], int) else None
        if gelezen is None:
            raise AvondFout("ongeldige_wijn")
        schoon["jaargang"] = gelezen
    try:
        gelezen_kenmerken = kenmerken.controleer(inhoud.get("kleur"), inhoud.get("land"), inhoud.get("volheid"))
    except ValueError:
        raise AvondFout("ongeldige_wijn") from None
    schoon.update({veld: waarde for veld, waarde in gelezen_kenmerken.items() if veld in inhoud and waarde})
    for veld, keuzes in (("kenmerkenBron", kenmerken.BRONNEN), ("tekstBron", TEKSTBRONNEN)):
        if veld in inhoud:
            if inhoud[veld] not in keuzes:
                raise AvondFout("ongeldige_wijn")
            schoon[veld] = inhoud[veld]
    if "over" in inhoud:
        # Over deze wijn (domein/over.py): de opgezochte tekst met haar bronnen. Bij wijzigen haalt null haar weg.
        if inhoud["over"] is None and not nieuw:
            schoon["over"] = None
        else:
            try:
                schoon["over"] = over_regels.controleer(inhoud["over"])
            except ValueError:
                raise AvondFout("ongeldige_wijn") from None
    for veld, van, tot in (("prijs", 1, MAX_PRIJS), ("voorraad", 1, MAX_VOORRAAD), ("volgorde", 1, MAX_VOLGORDE)):
        if veld in inhoud:
            if not _is_getal(inhoud[veld], van, tot):
                raise AvondFout("ongeldige_wijn")
            schoon[veld] = inhoud[veld]
    if "letter" in inhoud:
        if not isinstance(inhoud["letter"], str) or not LETTER.match(inhoud["letter"]):
            raise AvondFout("ongeldige_wijn")
        schoon["letter"] = inhoud["letter"]
    # Een avond die vanzelf loopt (domein/avond.py): de tijd waarop de wijn op tafel komt en wat Marc erbij zegt.
    # Of de tijd binnen de avond valt, controleert avond.controleer_gepland. Bij wijzigen haalt null ze weg.
    if "opTafelGepland" in inhoud:
        moment = inhoud["opTafelGepland"]
        if moment is None and not nieuw:
            schoon["opTafelGepland"] = None
        elif not isinstance(moment, str) or not _is_tijd(moment):
            raise AvondFout("ongeldige_wijn")
        else:
            schoon["opTafelGepland"] = moment
    if "zin" in inhoud:
        if inhoud["zin"] is None and not nieuw:
            schoon["zin"] = None
        else:
            try:
                schoon["zin"] = controleer_bericht(inhoud["zin"])
            except AvondFout:
                raise AvondFout("ongeldige_wijn") from None
    if nieuw:
        if not isinstance(inhoud["lijstId"], str) or not inhoud["lijstId"]:
            raise AvondFout("ongeldige_wijn")
        schoon["lijstId"] = inhoud["lijstId"]
    return schoon


def _is_tijd(waarde: str) -> bool:
    try:
        tijd.lees(waarde)
    except ValueError:
        return False
    return True


def _letter(nummer: int) -> str:
    """0 is A, 25 is Z, 26 is AA."""
    letters = ""
    nummer += 1
    while nummer:
        nummer, rest = divmod(nummer - 1, 26)
        letters = chr(ord("A") + rest) + letters
    return letters


def volgende_letter(bestaande: Sequence[Mapping[str, Any]]) -> str:
    """De eerste letter na de wijnen van de lijst die er al staan, die nog vrij is. A voor de eerste wijn."""
    vast = [wijn for wijn in bestaande if wijn.get("soort") == VAST]
    bezet = {wijn.get("letter") for wijn in vast}
    nummer = len(vast)
    while _letter(nummer) in bezet:
        nummer += 1
    return _letter(nummer)


def volgende_volgorde(bestaande: Sequence[Mapping[str, Any]]) -> int:
    return max((int(wijn.get("volgorde") or 0) for wijn in bestaande), default=0) + 1


def nieuwe_wijn(
    schoon: Mapping[str, Any], *, wijn_id: str, bestaande: Sequence[Mapping[str, Any]], nu: datetime
) -> Dict[str, Any]:
    """Een wijn van de lijst die klaarstaat: nog niet op tafel en dus niet te koop."""
    wijn = dict(schoon)
    wijn.setdefault("letter", volgende_letter(bestaande))
    wijn.update({
        "wijnId": wijn_id,
        "soort": VAST,
        "volgorde": volgende_volgorde(bestaande),
        "aangemaakt": tijd.iso(nu),
    })
    return wijn


def _avond_staat_klaar(tabellen: Mapping[str, str], lijst_id: str) -> Dict[str, Any]:
    return {
        "ConditionCheck": {
            "TableName": tabellen["lijsten"],
            "Key": {"lijstId": dynamo.waarde(lijst_id)},
            "ConditionExpression": "#status IN (:concept, :aangekondigd, :open)",
            "ExpressionAttributeNames": {"#status": "status"},
            "ExpressionAttributeValues": {
                ":concept": dynamo.waarde(CONCEPT),
                ":aangekondigd": dynamo.waarde(AANGEKONDIGD),
                ":open": dynamo.waarde(OPEN),
            },
        }
    }


def controleer_avond(lijst: Any) -> None:
    """Alleen op een bestaande avond die nog niet gesloten is."""
    if not lijst:
        raise AvondFout("niet_gevonden")
    if lijst.get("status") not in KLAAR_TE_ZETTEN:
        raise AvondFout("avond_dicht")


def klaarzet_stappen(*, tabellen: Mapping[str, str], wijn: Mapping[str, Any]) -> List[Dict[str, Any]]:
    """Schrijft de nieuwe wijn, alleen als de avond nog niet gesloten is."""
    return [
        _avond_staat_klaar(tabellen, wijn["lijstId"]),
        {
            "Put": {
                "TableName": tabellen["wijnen"],
                "Item": dynamo.item(dict(wijn)),
                "ConditionExpression": "attribute_not_exists(wijnId)",
            }
        },
    ]


def wijzig_stappen(
    *, tabellen: Mapping[str, str], wijn: Mapping[str, Any], velden: Mapping[str, Any]
) -> List[Dict[str, Any]]:
    """Wijzigt een wijn van de lijst, alleen zolang hij niet op tafel staat en de avond niet gesloten is."""
    if wijn.get("soort") != VAST:
        # De veiling wijzigen komt met de veiling.
        raise AvondFout("ongeldige_wijn")
    if wijn.get("opTafelSinds"):
        raise AvondFout("al_op_tafel")
    if not velden:
        return []
    # Een veld met None gaat weg (`over`, `opTafelGepland` en `zin`), de rest wordt gezet.
    namen = {"#v{}".format(i): naam for i, naam in enumerate(velden)}
    waarden = {
        ":v{}".format(i): dynamo.waarde(waarde) for i, waarde in enumerate(velden.values()) if waarde is not None
    }
    waarden[":vast"] = dynamo.waarde(VAST)
    zetten = ["#v{0} = :v{0}".format(i) for i, waarde in enumerate(velden.values()) if waarde is not None]
    weg = ["#v{}".format(i) for i, waarde in enumerate(velden.values()) if waarde is None]
    opdracht = " ".join(
        deel for deel in ("SET " + ", ".join(zetten) if zetten else "", "REMOVE " + ", ".join(weg) if weg else "") if deel
    )
    return [
        _avond_staat_klaar(tabellen, wijn["lijstId"]),
        {
            "Update": {
                "TableName": tabellen["wijnen"],
                "Key": {"wijnId": dynamo.waarde(wijn["wijnId"])},
                "UpdateExpression": opdracht,
                "ConditionExpression": "attribute_exists(wijnId) AND attribute_not_exists(opTafelSinds) AND soort = :vast",
                "ExpressionAttributeNames": namen,
                "ExpressionAttributeValues": waarden,
            }
        },
    ]


def beheer(wijn: Mapping[str, Any]) -> Dict[str, Any]:
    """Wat Marc van een wijn ziet."""
    return {veld: wijn[veld] for veld in BEHEER_VELDEN if wijn.get(veld) is not None}
