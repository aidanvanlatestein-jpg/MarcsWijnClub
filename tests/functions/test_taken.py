"""De taken in EventBridge Scheduler (taken.py) en de functie die ze uitvoert (handlers/taak.py).

De client van Scheduler is nagebootst met de Stubber van botocore; er gaat geen aanroep naar AWS.
"""
import json

import boto3
import pytest
from botocore.exceptions import ClientError
from botocore.stub import Stubber

from wijnclub import opslag, taken
from wijnclub.domein import avond, tijd
from wijnclub.handlers import taak

NU = tijd.lees("2026-12-15T18:30:05Z")
DOEL = "arn:aws:lambda:eu-west-1:123456789012:function:Taak"
ROL = "arn:aws:iam::123456789012:role/TakenRol"


@pytest.fixture
def scheduler(monkeypatch):
    monkeypatch.setenv("TAKEN_GROEP", "wijnclub-test")
    monkeypatch.setenv("TAKEN_DOEL", DOEL)
    monkeypatch.setenv("TAKEN_ROL", ROL)
    client = boto3.client("scheduler", region_name="eu-west-1", aws_access_key_id="nep", aws_secret_access_key="nep")
    monkeypatch.setattr(taken, "_client", client)
    with Stubber(client) as stub:
        yield stub
        stub.assert_no_pending_responses()


def definitie(naam, moment, soort):
    return {
        "Name": naam,
        "GroupName": "wijnclub-test",
        "ScheduleExpression": "at({})".format(moment),
        "ScheduleExpressionTimezone": "UTC",
        "FlexibleTimeWindow": {"Mode": "OFF"},
        "ActionAfterCompletion": "DELETE",
        "Target": {"Arn": DOEL, "RoleArn": ROL, "Input": json.dumps({"soort": soort, "lijstId": "l-1"})},
    }


LIJST = {"lijstId": "l-1", "openVan": "2026-12-15T18:30:00Z", "openTot": "2026-12-15T21:00:00Z"}


def test_bij_aankondigen_komen_er_twee_nieuwe_taken(scheduler):
    for naam, moment, soort in (("l-1-open", "2026-12-15T18:30:00", "open"), ("l-1-sluit", "2026-12-15T21:00:00", "sluit")):
        scheduler.add_client_error("update_schedule", "ResourceNotFoundException", expected_params=definitie(naam, moment, soort))
        scheduler.add_response("create_schedule", {"ScheduleArn": "arn:x"}, expected_params=definitie(naam, moment, soort))
    taken.zet(avond.taken_voor(LIJST, ("open", "sluit")))


def test_een_andere_tijd_werkt_de_taak_bij(scheduler):
    scheduler.add_response(
        "update_schedule", {"ScheduleArn": "arn:x"}, expected_params=definitie("l-1-sluit", "2026-12-15T22:00:00", "sluit")
    )
    taken.zet(avond.taken_voor({**LIJST, "openTot": "2026-12-15T22:00:00Z"}, ("sluit",)))


def test_een_andere_fout_van_scheduler_gaat_door(scheduler):
    scheduler.add_client_error("update_schedule", "AccessDeniedException")
    with pytest.raises(ClientError):
        taken.zet(avond.taken_voor(LIJST, ("open",)))


# ---- De functie Taak ----

@pytest.fixture
def bijgewerkt(monkeypatch):
    gezien = []
    uitkomst = {"gedaan": True}
    monkeypatch.setattr(opslag, "tabelnamen", lambda *namen: {naam: "t-{}".format(naam) for naam in namen})
    monkeypatch.setattr(opslag, "werk_bij", lambda argumenten: gezien.append(argumenten) or uitkomst["gedaan"])
    monkeypatch.setattr(tijd, "nu", lambda: NU)
    return gezien, uitkomst


def test_de_taak_opent_de_avond(bijgewerkt):
    gezien, _ = bijgewerkt
    assert taak.handler({"soort": "open", "lijstId": "l-1"}, None) == {"soort": "open", "gedaan": True}
    assert gezien[0]["ConditionExpression"] == "#status = :van AND #moment <= :grens"
    assert gezien[0]["TableName"] == "t-lijsten"


def test_een_taak_die_te_laat_of_twee_keer_afgaat_doet_niets(bijgewerkt):
    _, uitkomst = bijgewerkt
    uitkomst["gedaan"] = False
    assert taak.handler({"soort": "sluit", "lijstId": "l-1"}, None) == {"soort": "sluit", "gedaan": False}


def test_een_taak_met_vreemde_invoer_faalt_zonder_iets_te_schrijven(bijgewerkt):
    gezien, _ = bijgewerkt
    with pytest.raises(ValueError):
        taak.handler({"soort": "verwijder", "lijstId": "l-1"}, None)
    assert gezien == []


# ---- De taak tafel: een wijn op tafel op zijn tijd (roadmap onderwerp 30, stap C) ----

TAFEL = {"soort": "tafel", "lijstId": "l-1", "wijnId": "w-1"}
OPEN_VANZELF = {"lijstId": "l-1", "status": "open", "vanzelf": True, "openVan": "2026-12-15T18:30:00Z", "openTot": "2026-12-15T21:00:00Z"}
GEPLANDE_WIJN = {
    "wijnId": "w-1", "lijstId": "l-1", "soort": "vast", "naam": "Verdejo", "prijs": 975, "voorraad": 12,
    "opTafelGepland": "2026-12-15T18:30:00Z",
}


@pytest.fixture
def tafel(monkeypatch):
    staat = {"lijsten": {"l-1": dict(OPEN_VANZELF)}, "wijnen": {"w-1": dict(GEPLANDE_WIJN)}, "geschreven": [], "afbreken": False}

    def schrijf(stappen):
        if staat["afbreken"]:
            raise opslag.Afgebroken([{"Code": "ConditionalCheckFailed"}])
        staat["geschreven"].append(stappen)

    monkeypatch.setattr(opslag, "tabelnamen", lambda *namen: {naam: "t-{}".format(naam) for naam in namen})
    monkeypatch.setattr(opslag, "lees", lambda naam, **sleutel: staat[naam].get(next(iter(sleutel.values()))))
    monkeypatch.setattr(opslag, "schrijf", schrijf)
    monkeypatch.setattr(tijd, "nu", lambda: NU)
    return staat


def test_de_taak_zet_de_wijn_op_tafel(tafel):
    assert taak.handler(TAFEL, None) == {"soort": "tafel", "gedaan": True}
    [stappen] = tafel["geschreven"]
    assert [list(s)[0] for s in stappen] == ["ConditionCheck", "Update", "Put"]
    assert stappen[1]["Update"]["TableName"] == "t-wijnen"


def test_de_taak_schrijft_de_zin_mee(tafel):
    tafel["wijnen"]["w-1"]["zin"] = "Hier begint het."
    taak.handler(TAFEL, None)
    assert tafel["geschreven"][0][-1]["Put"]["Item"]["tekst"] == {"S": "Hier begint het."}


@pytest.mark.parametrize("wijziging", [
    {"wijnen": {"opTafelSinds": "2026-12-15T18:29:00Z"}},
    {"wijnen": {"opTafelGepland": "2026-12-15T19:30:00Z"}},
    {"lijsten": {"vanzelf": None}},
    {"lijsten": {"status": "gesloten"}},
    {"wijnen": {"voorraad": 0}},
])
def test_niets_te_doen_is_geen_fout(tafel, wijziging):
    for tabel, velden in wijziging.items():
        tafel[tabel][next(iter(tafel[tabel]))].update(velden)
    assert taak.handler(TAFEL, None) == {"soort": "tafel", "gedaan": False}
    assert tafel["geschreven"] == []


def test_een_wijn_die_er_niet_meer_is(tafel):
    tafel["wijnen"].clear()
    assert taak.handler(TAFEL, None) == {"soort": "tafel", "gedaan": False}


def test_marc_was_net_eerder(tafel):
    tafel["afbreken"] = True
    assert taak.handler(TAFEL, None) == {"soort": "tafel", "gedaan": False}


def test_een_andere_fout_gaat_terug_naar_scheduler(tafel, monkeypatch):
    def storing(stappen):
        raise RuntimeError("storing")

    monkeypatch.setattr(opslag, "schrijf", storing)
    with pytest.raises(RuntimeError):
        taak.handler(TAFEL, None)


def test_een_taak_tafel_zonder_wijnid_faalt(tafel):
    with pytest.raises(ValueError):
        taak.handler({"soort": "tafel", "lijstId": "l-1"}, None)


def test_de_taak_tafel_in_scheduler(scheduler):
    wijn = {**GEPLANDE_WIJN, "wijnId": "w-" + "f" * 32}
    naam = "l-1-tafel-" + "f" * 16
    invoer = {"soort": "tafel", "lijstId": "l-1", "wijnId": wijn["wijnId"]}
    scheduler.add_response("update_schedule", {"ScheduleArn": "arn:x"}, expected_params={
        **definitie(naam, "2026-12-15T18:30:00", "tafel"),
        "Target": {"Arn": DOEL, "RoleArn": ROL, "Input": json.dumps(invoer)},
    })
    taken.zet(avond.taken_voor(LIJST, ("tafel",), [wijn]))
