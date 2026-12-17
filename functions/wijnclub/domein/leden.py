"""Leden: uitnodigen, het afleveradres, het profiel en de bevestiging van 18 jaar. Zie docs/bouwspecificatie.md,
hoofdstuk 2 (de tabel `leden`), 5 (de aanroepen) en 6 (de rechten).

Zonder AWS, zodat de regels los te testen zijn. De argumenten voor DynamoDB bouwt deze module op; `opslag.py` voert
ze uit. Een lid ziet en wijzigt alleen zijn eigen profiel; het lid komt uit het token, nooit uit de aanvraag.

Een adres, telefoonnummer of e-mailadres komt nooit in een foutmelding of in het logboek. De fouten hier noemen
alleen het veld.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional, Tuple

# De versie van de clubvoorwaarden. Dezelfde waarde staat in app/src/regels.ts en in tests/gedeeld/regels.json.
# Verandert de tekst van de voorwaarden, verhoog dan de versie: elk lid bevestigt dan opnieuw.
VOORWAARDEN_VERSIE = "2026-12-17"

MAX_NAAM = 80
MAX_EMAIL = 254
MAX_STRAAT = 100
MAX_PLAATS = 60
MAX_TELEFOON = 20
LEVERING = ("brengen", "halen")

# Wat een lid zelf in zijn profiel mag zetten. Alles daarbuiten, zoals email, uitgenodigdOp, volwassenVolgensMarc
# en eersteLoginOp, geeft een fout: dat zet alleen de app of Marc.
PROFIEL_VELDEN = ("naam", "telefoon", "leveringVoorkeur", "adres", "volwassen", "voorwaardenVersie")

_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[a-z]{2,}")
_POSTCODE = re.compile(r"([1-9][0-9]{3})\s?([a-z]{2})")
_TELEFOON = re.compile(r"\+?[0-9 ()-]{6,20}")
_REGELEINDE = re.compile(r"[\r\n\u2028\u2029]")


@dataclass(frozen=True)
class Uitnodiging:
    naam: str
    email: str
    adres: Optional[Dict[str, str]] = None


@dataclass(frozen=True)
class Profielwijziging:
    """Wat een PUT op het profiel verandert. `bevestigt`: het lid zegt ja bij 18 jaar met de huidige voorwaarden."""

    zet: Dict[str, Any] = field(default_factory=dict)
    wis: Tuple[str, ...] = ()
    bevestigt: bool = False

    @property
    def velden(self) -> List[str]:
        """De namen van de velden die wijzigen, voor het logboek. Nooit de waarden."""
        return sorted(set(self.zet) | set(self.wis) | ({"volwassenBevestigdOp"} if self.bevestigt else set()))


def _naam(waarde: object) -> str:
    if not isinstance(waarde, str):
        raise ValueError("naam")
    naam = waarde.strip()
    if not naam or len(naam) > MAX_NAAM or _REGELEINDE.search(naam):
        raise ValueError("naam")
    return naam


def controleer_email(waarde: object) -> str:
    """Een geldig e-mailadres, in kleine letters en zonder spaties eromheen."""
    if not isinstance(waarde, str):
        raise ValueError("email")
    email = waarde.strip().lower()
    if len(email) > MAX_EMAIL or not _EMAIL.fullmatch(email):
        raise ValueError("email")
    return email


def lees_postcode(waarde: object) -> Optional[str]:
    """Een Nederlandse postcode als `1234 AB`, met of zonder spatie en in elke schrijfwijze. Anders None."""
    if not isinstance(waarde, str):
        return None
    gevonden = _POSTCODE.fullmatch(waarde.strip().lower())
    if not gevonden:
        return None
    return "{} {}".format(gevonden.group(1), gevonden.group(2).upper())


def _leeg(waarde: object) -> bool:
    if waarde is None:
        return True
    if isinstance(waarde, Mapping):
        return all(isinstance(deel, str) and not deel.strip() for deel in waarde.values())
    return False


def controleer_adres(waarde: object) -> Optional[Dict[str, str]]:
    """Het afleveradres: straat met huisnummer, een Nederlandse postcode en de plaats.

    Leeg (None, {} of drie lege velden) betekent het adres wissen en geeft None. Een fout geeft ValueError.
    """
    if _leeg(waarde):
        return None
    if not isinstance(waarde, Mapping) or set(waarde) != {"straat", "postcode", "plaats"}:
        raise ValueError("adres")
    straat, plaats = waarde["straat"], waarde["plaats"]
    if not isinstance(straat, str) or not isinstance(plaats, str):
        raise ValueError("adres")
    straat, plaats = straat.strip(), plaats.strip()
    postcode = lees_postcode(waarde["postcode"])
    if not straat or len(straat) > MAX_STRAAT or not re.search(r"[0-9]", straat) or _REGELEINDE.search(straat):
        raise ValueError("adres")
    if not plaats or len(plaats) > MAX_PLAATS or _REGELEINDE.search(plaats):
        raise ValueError("adres")
    if postcode is None:
        raise ValueError("adres")
    return {"straat": straat, "postcode": postcode, "plaats": plaats}


def controleer_uitnodiging(inhoud: Mapping[str, Any]) -> Uitnodiging:
    """Naam, e-mail, `volwassen` (Marc bevestigt dat het lid 18 jaar of ouder is) en eventueel een adres."""
    if not set(inhoud) <= {"naam", "email", "volwassen", "adres"}:
        raise ValueError("onbekend veld")
    if inhoud.get("volwassen") is not True:
        raise ValueError("volwassen")
    return Uitnodiging(
        naam=_naam(inhoud.get("naam")),
        email=controleer_email(inhoud.get("email")),
        adres=controleer_adres(inhoud.get("adres")),
    )


def controleer_profiel(inhoud: Mapping[str, Any]) -> Profielwijziging:
    """Wat een lid in zijn eigen profiel wijzigt. Een veld buiten PROFIEL_VELDEN geeft ValueError.

    `volwassen: true` mag alleen met de huidige `voorwaardenVersie`; een andere versie geeft ValueError.
    `volwassen: false` verandert niets: de web-app toont dan dat het lid niet kan bestellen of bieden.
    """
    if not set(inhoud) <= set(PROFIEL_VELDEN):
        raise ValueError("onbekend veld")
    zet: Dict[str, Any] = {}
    wis: List[str] = []
    if "naam" in inhoud:
        zet["naam"] = _naam(inhoud["naam"])
    if "telefoon" in inhoud:
        telefoon = inhoud["telefoon"]
        if telefoon is None or (isinstance(telefoon, str) and not telefoon.strip()):
            wis.append("telefoon")
        elif isinstance(telefoon, str) and _TELEFOON.fullmatch(telefoon.strip()) and len(telefoon.strip()) <= MAX_TELEFOON:
            zet["telefoon"] = telefoon.strip()
        else:
            raise ValueError("telefoon")
    if "leveringVoorkeur" in inhoud:
        if inhoud["leveringVoorkeur"] not in LEVERING:
            raise ValueError("leveringVoorkeur")
        zet["leveringVoorkeur"] = inhoud["leveringVoorkeur"]
    if "adres" in inhoud:
        adres = controleer_adres(inhoud["adres"])
        if adres is None:
            wis.append("adres")
        else:
            zet["adres"] = adres
    bevestigt = False
    if "volwassen" in inhoud or "voorwaardenVersie" in inhoud:
        volwassen = inhoud.get("volwassen")
        if not isinstance(volwassen, bool):
            raise ValueError("volwassen")
        if volwassen:
            if inhoud.get("voorwaardenVersie") != VOORWAARDEN_VERSIE:
                raise ValueError("voorwaardenVersie")
            bevestigt = True
    return Profielwijziging(zet=zet, wis=tuple(wis), bevestigt=bevestigt)


def heeft_bevestigd(lid: Mapping[str, Any]) -> bool:
    """Het lid bevestigde 18 jaar of ouder te zijn, met de huidige voorwaarden."""
    return bool(lid.get("volwassenBevestigdOp")) and lid.get("voorwaardenVersie") == VOORWAARDEN_VERSIE


def mag_bestellen(lid: Optional[Mapping[str, Any]]) -> bool:
    """Bestellen en bieden mag alleen een lid dat 18 jaar of ouder bevestigde, met de huidige voorwaarden.

    Geen rij in `leden` (een verwijderd lid, of een gebruiker van buiten de app) mag nooit.
    """
    return lid is not None and heeft_bevestigd(lid)


# ---- Uitnodigen ----

def nieuw_lid(lid_id: str, uitnodiging: Uitnodiging, nu: str) -> Dict[str, Any]:
    """De rij in `leden`. `lidId` is de `sub` die Cognito teruggeeft."""
    lid: Dict[str, Any] = {
        "lidId": lid_id,
        "naam": uitnodiging.naam,
        "email": uitnodiging.email,
        "uitgenodigdOp": nu,
        "volwassenVolgensMarc": True,
    }
    if uitnodiging.adres:
        lid["adres"] = dict(uitnodiging.adres)
    return lid


def schrijf_nieuw_lid(lid: Mapping[str, Any]) -> Dict[str, Any]:
    """De argumenten voor Table.put_item: alleen als de rij nog niet bestaat."""
    return {"Item": dict(lid), "ConditionExpression": "attribute_not_exists(lidId)"}


def zet_uitgenodigd(lid_id: str, nu: str) -> Dict[str, Any]:
    """Na opnieuw uitnodigen: `uitgenodigdOp` op nu, alleen voor een lid dat bestaat."""
    return {
        "Key": {"lidId": lid_id},
        "UpdateExpression": "SET uitgenodigdOp = :nu",
        "ConditionExpression": "attribute_exists(lidId)",
        "ExpressionAttributeValues": {":nu": nu},
    }


ONDERWERP = "Je bent uitgenodigd voor de wijnclub"


def uitnodigingsmail(naam: str, site: str) -> Tuple[str, str]:
    """Onderwerp en tekst van de uitnodiging. Gewone tekst, zonder wachtwoord en zonder code.

    VOORBEELDTEKST: neutraal en uit naam van de club, niet in Marcs woorden. Marc keurt de tekst goed vóór de eerste
    echte uitnodiging (bouwspecificatie, hoofdstuk 5).
    """
    tekst = (
        "Hallo {naam},\n\n"
        "Je bent uitgenodigd voor de wijnclub. Open de app via deze link:\n"
        "{site}\n\n"
        "Log in met dit e-mailadres, je krijgt dan een code.\n\n"
        "Tot snel bij de wijnclub."
    ).format(naam=naam, site=site)
    return ONDERWERP, tekst


# ---- Bijhouden ----

def overzicht(lid: Mapping[str, Any]) -> Dict[str, Any]:
    """Een lid in de lijst van het beheer: zonder het adres zelf, alleen of er een is."""
    uit: Dict[str, Any] = {
        "lidId": lid["lidId"],
        "naam": lid.get("naam", ""),
        "email": lid.get("email", ""),
        "heeftAdres": bool(lid.get("adres")),
        "ingelogd": bool(lid.get("eersteLoginOp")),
    }
    if lid.get("uitgenodigdOp"):
        uit["uitgenodigdOp"] = lid["uitgenodigdOp"]
    return uit


def zet_adres(lid_id: str, adres: Optional[Mapping[str, str]]) -> Dict[str, Any]:
    """Het adres zetten of, met None, wissen. Alleen voor een lid dat bestaat."""
    if adres is None:
        return {"Key": {"lidId": lid_id}, "UpdateExpression": "REMOVE adres", "ConditionExpression": "attribute_exists(lidId)"}
    return {
        "Key": {"lidId": lid_id},
        "UpdateExpression": "SET adres = :adres",
        "ConditionExpression": "attribute_exists(lidId)",
        "ExpressionAttributeValues": {":adres": dict(adres)},
    }


# ---- Het profiel ----

EIGEN_VELDEN = (
    "lidId", "naam", "email", "telefoon", "adres", "leveringVoorkeur",
    "volwassenBevestigdOp", "voorwaardenVersie", "voorwaardenGeaccepteerdOp",
)


def eigen_profiel(lid: Mapping[str, Any]) -> Dict[str, Any]:
    """Het profiel zoals het lid zelf het ziet, met het adres. Velden zonder waarde ontbreken."""
    uit = {veld: lid[veld] for veld in EIGEN_VELDEN if lid.get(veld) not in (None, "")}
    uit["magBestellen"] = mag_bestellen(lid)
    return uit


def zet_eerste_login(lid_id: str, nu: str) -> Dict[str, Any]:
    """De eerste GET van het profiel zet `eersteLoginOp`, alleen als die er nog niet is."""
    return {
        "Key": {"lidId": lid_id},
        "UpdateExpression": "SET eersteLoginOp = :nu",
        "ConditionExpression": "attribute_exists(lidId) AND attribute_not_exists(eersteLoginOp)",
        "ExpressionAttributeValues": {":nu": nu},
    }


def werk_profiel_bij(lid_id: str, wijziging: Profielwijziging, nu: str) -> Optional[Dict[str, Any]]:
    """De argumenten voor Table.update_item, of None als er niets verandert. Alleen voor een lid dat bestaat."""
    zet = dict(wijziging.zet)
    if wijziging.bevestigt:
        zet.update({"volwassenBevestigdOp": nu, "voorwaardenVersie": VOORWAARDEN_VERSIE, "voorwaardenGeaccepteerdOp": nu})
    if not zet and not wijziging.wis:
        return None
    namen: Dict[str, str] = {}
    waarden: Dict[str, Any] = {}
    delen: List[str] = []
    for i, (veld, waarde) in enumerate(sorted(zet.items())):
        namen["#z{}".format(i)] = veld
        waarden[":z{}".format(i)] = waarde
    if zet:
        delen.append("SET " + ", ".join("#z{0} = :z{0}".format(i) for i in range(len(zet))))
    if wijziging.wis:
        for i, veld in enumerate(wijziging.wis):
            namen["#w{}".format(i)] = veld
        delen.append("REMOVE " + ", ".join("#w{}".format(i) for i in range(len(wijziging.wis))))
    argumenten: Dict[str, Any] = {
        "Key": {"lidId": lid_id},
        "UpdateExpression": " ".join(delen),
        "ConditionExpression": "attribute_exists(lidId)",
        "ExpressionAttributeNames": namen,
    }
    if waarden:
        argumenten["ExpressionAttributeValues"] = waarden
    return argumenten
