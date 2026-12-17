"""Taken voor een avond in EventBridge Scheduler. Zie docs/bouwspecificatie.md, hoofdstuk 3.

Bij aankondigen komen er twee eenmalige taken: `<lijstId>-open` op `openVan` en `<lijstId>-sluit` op `openTot`, in de
schemagroep van de omgeving, met `ActionAfterCompletion` `DELETE`. Verzet Marc daarna een tijd, dan zet dezelfde code
de taak opnieuw: bijwerken, of aanmaken als hij er niet (meer) is. Dit is de enige plek die taken voor een avond zet.

De stack geeft de groep, de functie `Taak` en de rol die hem mag aanroepen mee als TAKEN_GROEP, TAKEN_DOEL en
TAKEN_ROL. De functie mag alleen schema's in die groep aanmaken en bijwerken, en alleen die rol doorgeven.
"""
from __future__ import annotations

import json
import os
from typing import Any, Dict, Sequence

import boto3

from wijnclub.domein.avond import Taak

_client = None


def _scheduler() -> Any:
    global _client
    if _client is None:
        _client = boto3.client("scheduler")
    return _client


def _definitie(taak: Taak) -> Dict[str, Any]:
    return {
        "Name": taak.naam,
        "GroupName": os.environ["TAKEN_GROEP"],
        "ScheduleExpression": taak.expressie,
        "ScheduleExpressionTimezone": "UTC",
        "FlexibleTimeWindow": {"Mode": "OFF"},
        "ActionAfterCompletion": "DELETE",
        "Target": {
            "Arn": os.environ["TAKEN_DOEL"],
            "RoleArn": os.environ["TAKEN_ROL"],
            "Input": json.dumps(taak.invoer),
        },
    }


def zet(taken: Sequence[Taak]) -> None:
    """Zet elke taak: bijwerken als hij er is, anders aanmaken."""
    client = _scheduler()
    for taak in taken:
        definitie = _definitie(taak)
        try:
            client.update_schedule(**definitie)
        except client.exceptions.ResourceNotFoundException:
            client.create_schedule(**definitie)
