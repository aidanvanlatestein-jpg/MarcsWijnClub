"""De avond: plannen, aankondigen, beginnen, op tafel, de feed en sluiten. Zie docs/bouwspecificatie.md, hoofdstuk 3.

Een avond gaat van `concept` naar `aangekondigd`, `open` en `gesloten`. Marc kondigt aan, kan eerder beginnen en eerder
sluiten; een taak in EventBridge Scheduler opent de avond op `openVan` en sluit hem op `openTot`. Elke overgang is een
voorwaardelijke schrijfactie op de huidige status, zodat een taak die te laat of twee keer afgaat niets doet.

Deze module bouwt de schrijfacties op zonder boto3; de handlers voeren ze uit. Ze bouwt ook het aanbod dat een lid
ziet, uit de lijst, de wijnen en de feed.
"""
from __future__ import annotations

import secrets
import string
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from . import bestelling, bieding, dynamo, tijd
from .modelantwoord import heeft_link

CONCEPT = "concept"
AANGEKONDIGD = "aangekondigd"
OPEN = "open"
GESLOTEN = "gesloten"
STATUSSEN = (CONCEPT, AANGEKONDIGD, OPEN, GESLOTEN)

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

# Een taak moet in de toekomst liggen. Bij aankondigen en bij het verzetten van een tijd ligt het begin daarom
# minstens een minuut na nu. Een taak die afgaat, mag een minuut te vroeg zijn.
MARGE = timedelta(minutes=1)

MAX_TITEL = 120
MAX_INLEIDING = 2000
MAX_BERICHT = 280

# Wat Marc met PUT /api/beheer/lijsten/{lijstId} mag: naar deze status, alleen vanuit die status.
MARC_MAG: Mapping[str, str] = {AANGEKONDIGD: CONCEPT, OPEN: AANGEKONDIGD, GESLOTEN: OPEN}

# De twee taken van een avond: van welke status naar welke, en op welk moment.
TAAK_OPEN = "open"
TAAK_SLUIT = "sluit"
TAKEN: Mapping[str, Tuple[str, str, str]] = {
    TAAK_OPEN: (AANGEKONDIGD, OPEN, "openVan"),
    TAAK_SLUIT: (OPEN, GESLOTEN, "openTot"),
}

LIJST_VELDEN = ("titel", "inleiding", "openVan", "openTot", "levering")
SLOT_TEKST = "Marc sloot de avond"

# Een rij in de feed: alleen deze velden. Nooit een lidId of een naam.
FEED_VELDEN = ("tijdstipId", "tijdstip", "soort", "wijnId", "tekst")
FEED_WIJN = "wijn"
FEED_BERICHT = "bericht"
FEED_GEBEURTENIS = "gebeurtenis"
_KENMERK_TEKENS = string.ascii_lowercase + string.digits

# Wat een lid van een wijn op de lijst ziet. Geen letter, volgorde, kenmerkenBron of tekstBron.
AANBOD_WIJN_VELDEN = (
    "wijnId", "naam", "korteNaam", "producent", "jaargang", "streek", "kleur", "land", "druif", "volheid", "tekst",
    "over", "spijs", "drinken", "foto", "prijs", "voorraad", "partij", "opTafelSinds", "opSinds",
)
AANBOD_AVOND_VELDEN = ("lijstId", "titel", "inleiding", "status", "openVan", "openTot")


class AvondFout(ValueError):
    """Wat Marc vraagt, kan niet. `code` gaat naar de web-app, met `redenen` bij niet_aan_te_kondigen."""

    def __init__(self, code: str, redenen: Sequence[str] = ()):
        super().__init__(code)
        self.code = code
        self.redenen = list(redenen)


# Elke code die deze module en domein/wijnen.py geven, met de HTTP-status en de melding voor Marc.
FOUTEN: Mapping[str, Tuple[int, str]] = {
    "ongeldige_avond": (400, "Titel of aankondiging klopt niet."),
    "ongeldig_moment": (400, "De tijden kloppen niet: het begin ligt in de toekomst en vóór het einde."),
    "geen_levering_aangeboden": (400, "Kies brengen, halen of beide."),
    "ongeldige_levering": (400, "Brengen of halen klopt niet."),
    "geen_ophaalplek": (400, "Zeg waar ze de wijn ophalen."),
    "ongeldige_wijn": (400, "De gegevens van de wijn kloppen niet."),
    "ongeldig_bericht": (400, "Een bericht is één regel van hoogstens 280 tekens, zonder link."),
    "niet_gevonden": (404, "Niet gevonden."),
    "niet_aan_te_kondigen": (409, "De avond is nog niet klaar om aan te kondigen."),
    "ongeldige_overgang": (409, "Dat kan niet in deze stand van de avond."),
    "avond_dicht": (409, "De avond is niet open."),
    "al_op_tafel": (409, "Deze wijn staat al op tafel."),
}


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


# ---- Velden van een avond ----

def _is_tijd(waarde: Any) -> bool:
    if not isinstance(waarde, str):
        return False
    try:
        tijd.lees(waarde)
    except ValueError:
        return False
    return True


def controleer_velden(inhoud: Mapping[str, Any]) -> Dict[str, Any]:
    """De velden die Marc instuurt bij aanmaken of wijzigen, opgeschoond. Een veld dat niet klopt, is een AvondFout.

    Elk veld is optioneel: een concept mag onvolledig zijn. Wat voor aankondigen nodig is, controleert
    `waarom_niet_aankondigen`. `status` hoort niet bij de velden; zie `beoordeel_wijziging`.
    """
    onbekend = set(inhoud) - set(LIJST_VELDEN) - {"status"}
    if onbekend:
        raise AvondFout("ongeldige_avond")
    schoon: Dict[str, Any] = {}
    if "titel" in inhoud:
        titel = inhoud["titel"]
        if not isinstance(titel, str) or not titel.strip() or len(titel.strip()) > MAX_TITEL or "\n" in titel:
            raise AvondFout("ongeldige_avond")
        schoon["titel"] = titel.strip()
    if "inleiding" in inhoud:
        inleiding = inhoud["inleiding"]
        if not isinstance(inleiding, str) or len(inleiding.strip()) > MAX_INLEIDING:
            raise AvondFout("ongeldige_avond")
        schoon["inleiding"] = inleiding.strip()
    for veld in ("openVan", "openTot"):
        if veld in inhoud:
            if not _is_tijd(inhoud[veld]):
                raise AvondFout("ongeldig_moment")
            schoon[veld] = inhoud[veld]
    if "levering" in inhoud:
        try:
            schoon["levering"] = bestelling.valideer_lijst_levering(inhoud["levering"])
        except bestelling.OngeldigeBestelling as fout:
            raise AvondFout(fout.code) from None
    van, tot = schoon.get("openVan"), schoon.get("openTot")
    if van and tot and van >= tot:
        raise AvondFout("ongeldig_moment")
    return schoon


def nieuwe_lijst(inhoud: Mapping[str, Any], *, lijst_id: str, nu: datetime) -> Dict[str, Any]:
    """Een nieuw concept. Een status meesturen kan niet: aankondigen gaat met PUT."""
    if "status" in inhoud:
        raise AvondFout("ongeldige_avond")
    return {"lijstId": lijst_id, "status": CONCEPT, "aangemaakt": tijd.iso(nu), **controleer_velden(inhoud)}


@dataclass(frozen=True)
class Wijziging:
    """Wat PUT /api/beheer/lijsten/{lijstId} verandert: velden, een nieuwe status en welke taken opnieuw gezet worden."""

    velden: Dict[str, Any]
    status: Optional[str] = None
    taken: Tuple[str, ...] = field(default=())


def beoordeel_wijziging(
    lijst: Mapping[str, Any],
    inhoud: Mapping[str, Any],
    *,
    andere_open: bool,
    aantal_wijnen: int,
    nu: datetime,
    veiling_eindtijd: Optional[str] = None,
) -> Wijziging:
    """Of Marc deze wijziging mag doen, en wat er dan verandert.

    `lijst` is de avond zoals hij nu in de opslag staat. `andere_open` zegt of er een andere avond aangekondigd of
    open is, `aantal_wijnen` hoeveel wijnen van de lijst (soort `vast`) erop staan; beide komen uit de opslag.
    """
    huidig = lijst.get("status")
    status = inhoud.get("status")
    if status is not None and status not in MARC_MAG:
        raise AvondFout("ongeldige_avond")
    velden = controleer_velden(inhoud)
    if huidig == GESLOTEN:
        raise AvondFout("avond_dicht")
    if status is not None and MARC_MAG[status] != huidig:
        raise AvondFout("ongeldige_overgang")
    if status in (OPEN, GESLOTEN) and velden:
        # Beginnen en sluiten zijn een knop, geen wijziging van de avond.
        raise AvondFout("ongeldige_avond")
    if huidig == OPEN and "openVan" in velden:
        raise AvondFout("ongeldig_moment")
    na = {**lijst, **velden}
    van, tot = na.get("openVan"), na.get("openTot")
    if van and tot and van >= tot:
        raise AvondFout("ongeldig_moment")
    verzet = "openVan" in velden or "openTot" in velden
    grens = tijd.iso(nu + MARGE)

    if status == AANGEKONDIGD:
        redenen = waarom_niet_aankondigen(
            {**na, "wijnen": aantal_wijnen, "veilingEindtijd": veiling_eindtijd}, andere_open=andere_open, nu=nu + MARGE
        )
        if redenen:
            raise AvondFout("niet_aan_te_kondigen", redenen)
        return Wijziging(velden, status, (TAAK_OPEN, TAAK_SLUIT))
    if status == OPEN:
        # Eerder beginnen: openVan wordt nu. De taak op openVan doet daarna niets meer.
        return Wijziging({}, status)
    if status == GESLOTEN:
        return Wijziging({}, status)
    if huidig == AANGEKONDIGD and verzet:
        if not van or van <= grens:
            raise AvondFout("ongeldig_moment")
        return Wijziging(velden, None, (TAAK_OPEN, TAAK_SLUIT))
    if huidig == OPEN and "openTot" in velden:
        if not tot or tot <= grens:
            raise AvondFout("ongeldig_moment")
        return Wijziging(velden, None, (TAAK_SLUIT,))
    return Wijziging(velden)


def wijziging_stappen(
    *, tabellen: Mapping[str, str], lijst: Mapping[str, Any], wijziging: Wijziging, nu: datetime,
    kenmerk: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """De transactie voor een wijziging, met de voorwaarde dat de status nog is wat Marc zag.

    Eerder sluiten schrijft "Marc sloot de avond" in de feed, in dezelfde transactie.
    """
    moment = tijd.iso(nu)
    velden: Dict[str, Any] = dict(wijziging.velden)
    if wijziging.status == AANGEKONDIGD:
        velden["aangekondigdOp"] = moment
    elif wijziging.status == OPEN:
        velden["openVan"] = moment
    elif wijziging.status == GESLOTEN:
        velden["geslotenOp"] = moment
    if wijziging.status:
        velden["status"] = wijziging.status
    if not velden:
        return []
    namen = {"#v{}".format(i): naam for i, naam in enumerate(velden)}
    waarden = {":v{}".format(i): dynamo.waarde(waarde) for i, waarde in enumerate(velden.values())}
    namen["#status"] = "status"
    waarden[":huidig"] = dynamo.waarde(lijst["status"])
    stappen: List[Dict[str, Any]] = [{
        "Update": {
            "TableName": tabellen["lijsten"],
            "Key": {"lijstId": dynamo.waarde(lijst["lijstId"])},
            "UpdateExpression": "SET " + ", ".join("#v{0} = :v{0}".format(i) for i in range(len(velden))),
            "ConditionExpression": "#status = :huidig",
            "ExpressionAttributeNames": namen,
            "ExpressionAttributeValues": waarden,
        }
    }]
    if wijziging.status == GESLOTEN:
        rij = feed_rij(lijst["lijstId"], FEED_GEBEURTENIS, nu, tekst=SLOT_TEKST, kenmerk=kenmerk)
        stappen.append(feed_put(tabellen, rij))
    return stappen


# ---- Taken in EventBridge Scheduler ----

@dataclass(frozen=True)
class Taak:
    naam: str
    moment: str
    invoer: Dict[str, str]

    @property
    def expressie(self) -> str:
        """Een eenmalige taak in UTC: at(2026-11-26T18:30:00)."""
        return "at({})".format(self.moment[:-1])


def taken_voor(lijst: Mapping[str, Any], soorten: Sequence[str]) -> List[Taak]:
    """De taken die een avond nodig heeft: `<lijstId>-open` op openVan en `<lijstId>-sluit` op openTot."""
    uit = []
    for soort in soorten:
        _, _, veld = TAKEN[soort]
        uit.append(Taak(
            naam="{}-{}".format(lijst["lijstId"], soort),
            moment=lijst[veld],
            invoer={"soort": soort, "lijstId": lijst["lijstId"]},
        ))
    return uit


def taak_wijziging(*, tabellen: Mapping[str, str], invoer: Any, nu: datetime) -> Dict[str, Any]:
    """De schrijfactie van een taak die afgaat. ValueError als de invoer niet klopt.

    De voorwaarde is de status en het moment: een taak die te laat of twee keer afgaat, of die nog staat terwijl Marc
    de avond al eerder begon, sloot of de tijd verzette, doet niets.
    """
    if not isinstance(invoer, dict) or invoer.get("soort") not in TAKEN:
        raise ValueError("onbekende taak")
    lijst_id = invoer.get("lijstId")
    if not isinstance(lijst_id, str) or not lijst_id:
        raise ValueError("geen lijstId")
    van, naar, veld = TAKEN[invoer["soort"]]
    zet = "#status = :naar"
    waarden = {
        ":van": dynamo.waarde(van),
        ":naar": dynamo.waarde(naar),
        ":grens": dynamo.waarde(tijd.iso(nu + MARGE)),
    }
    if naar == GESLOTEN:
        zet += ", geslotenOp = :nu"
        waarden[":nu"] = dynamo.waarde(tijd.iso(nu))
    return {
        "TableName": tabellen["lijsten"],
        "Key": {"lijstId": dynamo.waarde(lijst_id)},
        "UpdateExpression": "SET " + zet,
        "ConditionExpression": "#status = :van AND #moment <= :grens",
        "ExpressionAttributeNames": {"#status": "status", "#moment": veld},
        "ExpressionAttributeValues": waarden,
    }


# ---- De feed ----

def nieuw_kenmerk() -> str:
    return "".join(secrets.choice(_KENMERK_TEKENS) for _ in range(6))


def feed_rij(
    lijst_id: str, soort: str, nu: datetime, *, wijn_id: Optional[str] = None, tekst: Optional[str] = None,
    kenmerk: Optional[str] = None,
) -> Dict[str, Any]:
    """Een rij in de feed. `tijdstipId` is `<tijdstip>#<6 willekeurige tekens>`, zodat twee rijen niet botsen."""
    if soort == FEED_WIJN:
        if not wijn_id or tekst is not None:
            raise ValueError("een wijn in de feed heeft een wijnId en geen tekst")
    elif soort in (FEED_BERICHT, FEED_GEBEURTENIS):
        if not tekst or wijn_id is not None:
            raise ValueError("een bericht of gebeurtenis heeft een tekst en geen wijnId")
    else:
        raise ValueError("onbekende soort")
    moment = tijd.iso(nu)
    rij = {
        "lijstId": lijst_id,
        "tijdstipId": "{}#{}".format(moment, kenmerk or nieuw_kenmerk()),
        "tijdstip": moment,
        "soort": soort,
        "wijnId": wijn_id,
        "tekst": tekst,
    }
    return {sleutel: waarde for sleutel, waarde in rij.items() if waarde is not None}


def feed_put(tabellen: Mapping[str, str], rij: Mapping[str, Any]) -> Dict[str, Any]:
    return {
        "Put": {
            "TableName": tabellen["feed"],
            "Item": dynamo.item(dict(rij)),
            "ConditionExpression": "attribute_not_exists(tijdstipId)",
        }
    }


def openbare_feedrij(rij: Mapping[str, Any]) -> Dict[str, Any]:
    return {veld: rij[veld] for veld in FEED_VELDEN if veld in rij}


def controleer_bericht(tekst: Any) -> str:
    """Wat Marc tegen de tafel zegt: één regel, hoogstens 280 tekens, zonder link."""
    if not isinstance(tekst, str):
        raise AvondFout("ongeldig_bericht")
    schoon = tekst.strip()
    if not schoon or len(schoon) > MAX_BERICHT or "\n" in schoon or "\r" in schoon or heeft_link(schoon):
        raise AvondFout("ongeldig_bericht")
    return schoon


def _avond_is_open(tabellen: Mapping[str, str], lijst_id: str) -> Dict[str, Any]:
    return {
        "ConditionCheck": {
            "TableName": tabellen["lijsten"],
            "Key": {"lijstId": dynamo.waarde(lijst_id)},
            "ConditionExpression": "#status = :open",
            "ExpressionAttributeNames": {"#status": "status"},
            "ExpressionAttributeValues": {":open": dynamo.waarde(OPEN)},
        }
    }


def bericht_stappen(
    *, tabellen: Mapping[str, str], lijst: Mapping[str, Any], tekst: Any, nu: datetime, kenmerk: Optional[str] = None
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Een bericht van Marc in de feed, alleen bij een open avond. Geeft de rij en de transactie."""
    schoon = controleer_bericht(tekst)
    if lijst.get("status") != OPEN:
        raise AvondFout("avond_dicht")
    rij = feed_rij(lijst["lijstId"], FEED_BERICHT, nu, tekst=schoon, kenmerk=kenmerk)
    return rij, [_avond_is_open(tabellen, lijst["lijstId"]), feed_put(tabellen, rij)]


# ---- Op tafel ----

def op_tafel_stappen(
    *, tabellen: Mapping[str, str], lijst: Optional[Mapping[str, Any]], wijn: Mapping[str, Any], nu: datetime,
    kenmerk: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Een wijn van de lijst op tafel: `opTafelSinds` en `partij` op de wijn, en een rij in de feed. Alles of niets.

    Alleen bij een open avond, en alleen een wijn van die avond met soort `vast` die nog niet op tafel stond.
    `partij` is de voorraad op dat moment; de voorwaarde houdt die vast, zodat er niets tussendoor veranderde.
    """
    if wijn.get("soort") != "vast" or lijst is None or wijn.get("lijstId") != lijst.get("lijstId"):
        raise AvondFout("niet_gevonden")
    if lijst.get("status") != OPEN:
        raise AvondFout("avond_dicht")
    if wijn.get("opTafelSinds"):
        raise AvondFout("al_op_tafel")
    voorraad = int(wijn["voorraad"])
    rij = feed_rij(lijst["lijstId"], FEED_WIJN, nu, wijn_id=wijn["wijnId"], kenmerk=kenmerk)
    return [
        _avond_is_open(tabellen, lijst["lijstId"]),
        {
            "Update": {
                "TableName": tabellen["wijnen"],
                "Key": {"wijnId": dynamo.waarde(wijn["wijnId"])},
                "UpdateExpression": "SET opTafelSinds = :nu, partij = :voorraad",
                "ConditionExpression": (
                    "attribute_not_exists(opTafelSinds) AND soort = :vast AND lijstId = :lijst AND voorraad = :voorraad"
                ),
                "ExpressionAttributeValues": {
                    ":nu": dynamo.waarde(tijd.iso(nu)),
                    ":voorraad": dynamo.waarde(voorraad),
                    ":vast": dynamo.waarde("vast"),
                    ":lijst": dynamo.waarde(lijst["lijstId"]),
                },
            }
        },
        feed_put(tabellen, rij),
    ]


# ---- Het aanbod ----

def _kies(item: Mapping[str, Any], velden: Sequence[str]) -> Dict[str, Any]:
    return {veld: item[veld] for veld in velden if item.get(veld) is not None}


def bouw_aanbod(
    lijst: Optional[Mapping[str, Any]],
    wijnen: Sequence[Mapping[str, Any]],
    feed: Sequence[Mapping[str, Any]],
    lid_id: str,
    sinds: Optional[str] = None,
) -> Dict[str, Any]:
    """Het antwoord van GET /api/aanbod, in de vorm van contract/aanbod.schema.json.

    `lijst` is de avond die aangekondigd of open is, of anders de laatst gesloten avond, of None. `wijnen` zijn de
    wijnen van die avond in Marcs volgorde, `feed` de rijen van die avond. Bij `aangekondigd` ziet een lid alle
    wijnen die klaarstaan; daarna alleen wat op tafel staat of stond. Met `sinds` alleen de rijen uit de feed vanaf
    dat tijdstip, maar wel de actuele voorraad en stand. `avond`, `veiling` en `feed` ontbreken als er niets is.
    """
    if lijst is None or lijst.get("status") not in (AANGEKONDIGD, OPEN, GESLOTEN):
        return {"wijnen": []}
    avond = _kies(lijst, AANBOD_AVOND_VELDEN)
    avond["levering"] = bestelling.openbare_levering(lijst.get("levering"))
    # Herinner mij komt met de meldingen in week 7.
    avond["herinnerMij"] = False
    aangekondigd = lijst["status"] == AANGEKONDIGD
    aanbod: Dict[str, Any] = {
        "avond": avond,
        "wijnen": [
            _kies(wijn, AANBOD_WIJN_VELDEN)
            for wijn in wijnen
            if wijn.get("soort") == "vast" and (aangekondigd or wijn.get("opTafelSinds"))
        ],
    }
    veiling = next((wijn for wijn in wijnen if wijn.get("soort") == "bieding"), None)
    if veiling is not None:
        # De biedlog komt met de veiling; tot dan een lege lijst.
        aanbod["veiling"] = {**bieding.openbaar(veiling, lid_id), "biedlog": []}
    rijen = sorted(
        (openbare_feedrij(rij) for rij in feed if sinds is None or rij["tijdstipId"] >= sinds),
        key=lambda rij: rij["tijdstipId"],
    )
    if rijen:
        aanbod["feed"] = rijen
    return aanbod


# ---- Beheer ----

BEHEER_LIJST_VELDEN = (
    "lijstId", "titel", "inleiding", "status", "openVan", "openTot", "levering", "aangemaakt", "aangekondigdOp",
    "geslotenOp",
)


def beheer_lijst(
    lijst: Mapping[str, Any], wijnen: Sequence[Mapping[str, Any]], bestellingen: Sequence[Mapping[str, Any]] = ()
) -> Dict[str, Any]:
    """Wat Marc van een avond ziet: ook een concept, met alle wijnen, ook die klaarstaan, en de tellers van de
    betaalde bonnen (`bestelling.tellers`)."""
    from .wijnen import beheer

    uit = _kies(lijst, BEHEER_LIJST_VELDEN)
    if "levering" in uit:
        uit["levering"] = bestelling.openbare_levering(uit["levering"])
    uit["wijnen"] = [beheer(wijn) for wijn in wijnen]
    uit["tellers"] = bestelling.tellers(bestellingen)
    return uit


def telling(wijnen: Sequence[Mapping[str, Any]]) -> Tuple[int, Optional[str]]:
    """Hoeveel wijnen van de lijst er op de avond staan, en de eindtijd van de veiling als die er is."""
    aantal = sum(1 for wijn in wijnen if wijn.get("soort") == "vast")
    veiling = next((wijn for wijn in wijnen if wijn.get("soort") == "bieding"), None)
    return aantal, (veiling or {}).get("eindtijd")
