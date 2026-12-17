"""Lezen en schrijven in DynamoDB.

De namen van de tabellen komen uit omgevingsvariabelen die de CDK-stack zet:
TABEL_LIJSTEN, TABEL_WIJNEN, enzovoort.
"""
from __future__ import annotations

import logging
import os
from typing import Any, Dict, List, Optional

import boto3
from boto3.dynamodb.conditions import Attr, Key

logger = logging.getLogger()

_bron = None
# De transacties uit domein/ zijn in de vorm van DynamoDB zelf ({"S": ...}); die gaan via een gewone client, niet via
# de client van de resource, die waarden zelf omzet.
_laag = None


def _dynamodb() -> Any:
    global _bron
    if _bron is None:
        _bron = boto3.resource("dynamodb")
    return _bron


def _client() -> Any:
    global _laag
    if _laag is None:
        _laag = boto3.client("dynamodb")
    return _laag


def _tabel(naam: str) -> Any:
    return _dynamodb().Table(os.environ["TABEL_{}".format(naam.upper())])


def _alles(tabel: Any, **vraag: Any) -> List[Dict[str, Any]]:
    """Haalt alle pagina's van een query op."""
    items: List[Dict[str, Any]] = []
    while True:
        antwoord = tabel.query(**vraag)
        items.extend(antwoord.get("Items", []))
        verder = antwoord.get("LastEvaluatedKey")
        if not verder:
            return items
        vraag["ExclusiveStartKey"] = verder


def wijnen_van_lijst(lijst_id: str) -> List[Dict[str, Any]]:
    """De wijnen van één lijst, in de volgorde die Marc koos."""
    return _alles(
        _tabel("wijnen"),
        IndexName="lijst-index",
        KeyConditionExpression=Key("lijstId").eq(lijst_id),
    )


def tel_modelaanroep(argumenten: Dict[str, Any]) -> bool:
    """Telt één aanroep van het taalmodel. False als de grens van de dag al bereikt is.

    De argumenten komen uit domein.teller.tel_op.
    """
    tabel = _tabel("tellers")
    try:
        tabel.update_item(**argumenten)
    except tabel.meta.client.exceptions.ConditionalCheckFailedException:
        return False
    return True


# ---- De avond ----

class Afgebroken(Exception):
    """Een transactie of voorwaardelijke schrijfactie ging niet door. `redenen` zijn de CancellationReasons."""

    def __init__(self, redenen: List[Dict[str, Any]]):
        super().__init__("afgebroken")
        self.redenen = redenen


def tabelnamen(*namen: str) -> Dict[str, str]:
    """Naam naar tabelnaam, zoals de regels in domein/ ze in een transactie zetten."""
    return {naam: os.environ["TABEL_{}".format(naam.upper())] for naam in namen}


def lees(naam: str, **sleutel: Any) -> Optional[Dict[str, Any]]:
    """Eén item, sterk consistent: wat zojuist geschreven is, staat erin."""
    item: Optional[Dict[str, Any]] = _tabel(naam).get_item(Key=sleutel, ConsistentRead=True).get("Item")
    return item


def schrijf(stappen: List[Dict[str, Any]]) -> None:
    """Voert een transactie uit. Ging hij niet door, dan Afgebroken met de redenen."""
    client = _client()
    try:
        client.transact_write_items(TransactItems=stappen)
    except client.exceptions.TransactionCanceledException as fout:
        raise Afgebroken(fout.response.get("CancellationReasons", [])) from None


def werk_bij(argumenten: Dict[str, Any]) -> bool:
    """Eén voorwaardelijke UpdateItem in de vorm van een transactiestap. False als de voorwaarde faalde."""
    client = _client()
    try:
        client.update_item(**argumenten)
    except client.exceptions.ConditionalCheckFailedException:
        return False
    return True


def avond_met_status(status: str) -> Optional[Dict[str, Any]]:
    """De avond met deze status die het laatst eindigt, via status-index."""
    antwoord = _tabel("lijsten").query(
        IndexName="status-index",
        KeyConditionExpression=Key("status").eq(status),
        ScanIndexForward=False,
        Limit=1,
    )
    items = antwoord.get("Items", [])
    return items[0] if items else None


def huidige_avond() -> Optional[Dict[str, Any]]:
    """De avond die open is, anders die aangekondigd is, en anders de laatst gesloten avond."""
    for status in ("open", "aangekondigd", "gesloten"):
        avond = avond_met_status(status)
        if avond is not None:
            return avond
    return None


def andere_avond_open(lijst_id: str) -> bool:
    """Of er een andere avond aangekondigd of open is. Er is er hoogstens één tegelijk."""
    for status in ("aangekondigd", "open"):
        items = _alles(_tabel("lijsten"), IndexName="status-index", KeyConditionExpression=Key("status").eq(status))
        if any(item["lijstId"] != lijst_id for item in items):
            return True
    return False


def alle_lijsten() -> List[Dict[str, Any]]:
    """Alle avonden, ook concepten zonder tijd. Bij enkele tientallen avonden is alles doorlopen geen probleem."""
    tabel = _tabel("lijsten")
    items: List[Dict[str, Any]] = []
    vraag: Dict[str, Any] = {}
    while True:
        antwoord = tabel.scan(**vraag)
        items.extend(antwoord.get("Items", []))
        verder = antwoord.get("LastEvaluatedKey")
        if not verder:
            return items
        vraag["ExclusiveStartKey"] = verder


def feed_van(lijst_id: str, sinds: Optional[str] = None) -> List[Dict[str, Any]]:
    """De feed van één avond, op volgorde. Met `sinds` alleen de rijen vanaf dat tijdstip."""
    voorwaarde = Key("lijstId").eq(lijst_id)
    if sinds:
        voorwaarde = voorwaarde & Key("tijdstipId").gte(sinds)
    return _alles(_tabel("feed"), KeyConditionExpression=voorwaarde)


# ---- Bestellen en betalen ----

def bestellingen_van_lid(lid_id: str) -> List[Dict[str, Any]]:
    """Alle bestellingen van één lid, via lid-index. Een lid heeft er hoogstens enkele tientallen."""
    return _alles(_tabel("bestellingen"), IndexName="lid-index", KeyConditionExpression=Key("lidId").eq(lid_id))


def bestellingen_van_lijst(lijst_id: str) -> List[Dict[str, Any]]:
    """Alle bestellingen van één avond, via lijst-index."""
    return _alles(_tabel("bestellingen"), IndexName="lijst-index", KeyConditionExpression=Key("lijstId").eq(lijst_id))


def te_laat(nu: str) -> List[Dict[str, Any]]:
    """De open bestellingen waarvan betaalVoor voorbij is, via betaal-index. Op betaalVoor zelf is betalen al voorbij."""
    return _alles(
        _tabel("bestellingen"),
        IndexName="betaal-index",
        KeyConditionExpression=Key("status").eq("open") & Key("betaalVoor").lte(nu),
    )


def tijdlijn_van(bestelling_id: str) -> List[Dict[str, Any]]:
    """De stappen van één bestelling, op volgorde."""
    return _alles(_tabel("tijdlijn"), KeyConditionExpression=Key("bestellingId").eq(bestelling_id))


def schrijf_tijdlijn(rij: Dict[str, Any]) -> None:
    """Schrijft één rij in de tijdlijn. Mislukt het, dan staat dat in het logboek en gaat alles gewoon door:
    de tijdlijn mag een bestelling of betaling nooit raken."""
    try:
        _tabel("tijdlijn").put_item(Item=rij, ConditionExpression="attribute_not_exists(tijdstipId)")
    except Exception:
        logger.warning("tijdlijn: schrijven mislukt (%s)", rij.get("stap"))


# ---- Leden ----
# De argumenten voor schrijven en bijwerken komen uit domein/leden.py. Een adres komt nooit in het logboek.

def lees_lid(lid_id: str) -> Optional[Dict[str, Any]]:
    """De rij van één lid, of None als die er niet is. Sterk consistent: een verwijderd lid is meteen weg."""
    item: Optional[Dict[str, Any]] = _tabel("leden").get_item(Key={"lidId": lid_id}, ConsistentRead=True).get("Item")
    return item


def alle_leden() -> List[Dict[str, Any]]:
    """Alle leden in één Scan, met paginering. Bij 120 leden is dat genoeg."""
    tabel = _tabel("leden")
    items: List[Dict[str, Any]] = []
    vraag: Dict[str, Any] = {}
    while True:
        antwoord = tabel.scan(**vraag)
        items.extend(antwoord.get("Items", []))
        verder = antwoord.get("LastEvaluatedKey")
        if not verder:
            return items
        vraag["ExclusiveStartKey"] = verder


def schrijf_lid(argumenten: Dict[str, Any]) -> bool:
    """Voert een voorwaardelijke put_item uit (domein.leden.schrijf_nieuw_lid). False als de rij al bestond."""
    tabel = _tabel("leden")
    try:
        tabel.put_item(**argumenten)
    except tabel.meta.client.exceptions.ConditionalCheckFailedException:
        return False
    return True


def werk_lid_bij(argumenten: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Voert een voorwaardelijke update_item uit en geeft de rij erna, of None als de voorwaarde faalde."""
    tabel = _tabel("leden")
    try:
        antwoord = tabel.update_item(ReturnValues="ALL_NEW", **argumenten)
    except tabel.meta.client.exceptions.ConditionalCheckFailedException:
        return None
    item: Dict[str, Any] = antwoord.get("Attributes", {})
    return item


def verwijder_lid(lid_id: str) -> None:
    """Verwijdert de rij. Een rij die er al niet meer is, is ook goed."""
    _tabel("leden").delete_item(Key={"lidId": lid_id})


def verwijder_rijen_van_lid(naam: str, lid_id: str) -> int:
    """Verwijdert in `weergaven` of `tikken` de rijen van één lid, als die tabel er al is (TABEL_<NAAM>).

    Beide tabellen hebben `lidId` als tweede deel van de sleutel; een Scan met filter is genoeg voor de pilot.
    Geeft het aantal verwijderde rijen.
    """
    if "TABEL_{}".format(naam.upper()) not in os.environ:
        return 0
    tabel = _tabel(naam)
    sleutels = [veld["AttributeName"] for veld in tabel.key_schema]
    vraag: Dict[str, Any] = {"FilterExpression": Attr("lidId").eq(lid_id)}
    weg = 0
    while True:
        antwoord = tabel.scan(**vraag)
        for item in antwoord.get("Items", []):
            tabel.delete_item(Key={sleutel: item[sleutel] for sleutel in sleutels})
            weg += 1
        verder = antwoord.get("LastEvaluatedKey")
        if not verder:
            return weg
        vraag["ExclusiveStartKey"] = verder
