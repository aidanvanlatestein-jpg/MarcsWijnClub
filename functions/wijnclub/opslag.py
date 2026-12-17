"""Lezen en schrijven in DynamoDB.

De namen van de tabellen komen uit omgevingsvariabelen die de CDK-stack zet:
TABEL_LIJSTEN, TABEL_WIJNEN, enzovoort.
"""
from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

import boto3
from boto3.dynamodb.conditions import Attr, Key

_bron = None


def _tabel(naam: str) -> Any:
    global _bron
    if _bron is None:
        _bron = boto3.resource("dynamodb")
    return _bron.Table(os.environ["TABEL_{}".format(naam.upper())])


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


def open_lijsten(nu: str) -> List[Dict[str, Any]]:
    """Lijsten met status open waarvan de eindtijd nog niet voorbij is."""
    return _alles(
        _tabel("lijsten"),
        IndexName="status-index",
        KeyConditionExpression=Key("status").eq("open") & Key("openTot").gt(nu),
    )


def wijnen_van_lijst(lijst_id: str) -> List[Dict[str, Any]]:
    """De wijnen van één lijst, in de volgorde die Marc koos."""
    return _alles(
        _tabel("wijnen"),
        IndexName="lijst-index",
        KeyConditionExpression=Key("lijstId").eq(lijst_id),
    )


def open_biedingen(nu: str) -> List[Dict[str, Any]]:
    """Biedingen die open staan, de eerst sluitende voorop."""
    return _alles(
        _tabel("wijnen"),
        IndexName="bieding-index",
        KeyConditionExpression=Key("biedingStatus").eq("open") & Key("eindtijd").gt(nu),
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
