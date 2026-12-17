"""GET /api/aanbod: de avond van nu, in de vorm van contract/aanbod.schema.json. Zie hoofdstuk 5."""
import json
from decimal import Decimal

import pytest

from wijnclub import antwoord, opslag
from wijnclub.handlers import aanbod


def aanvraag(sub="lid-1", groepen=None, sinds=None):
    claims = {"sub": sub}
    if groepen is not None:
        claims["cognito:groups"] = groepen
    event = {"requestContext": {"authorizer": {"jwt": {"claims": claims}}}}
    if sinds is not None:
        event["queryStringParameters"] = {"sinds": sinds}
    return event


AVOND = {
    "lijstId": "lijst-1", "titel": "Week 47", "inleiding": "Voor het gewone glas.", "status": "open",
    "openVan": "2026-11-22T18:30:00Z", "openTot": "2026-11-22T21:00:00Z", "intern": "x",
    "levering": {
        "brengen": {"van": "2026-11-26T17:00:00Z", "tot": "2026-11-26T19:00:00Z", "intern": "x"},
        "halen": {"van": "2026-11-28T09:00:00Z", "tot": "2026-11-28T12:00:00Z", "waar": "Bij Marc, voorbeeldadres"},
    },
}


@pytest.fixture
def gevuld(monkeypatch):
    gevraagd = {}
    monkeypatch.setattr(opslag, "huidige_avond", lambda: dict(AVOND))
    monkeypatch.setattr(opslag, "wijnen_van_lijst", lambda lijst_id: [
        {"wijnId": "d", "lijstId": lijst_id, "soort": "vast", "letter": "D", "volgorde": Decimal("1"), "naam": "Negroamaro",
         "korteNaam": "Negroamaro", "prijs": Decimal("1150"), "voorraad": Decimal("12"), "partij": Decimal("12"),
         "opTafelSinds": "2026-11-22T18:41:00Z", "inkoopprijs": Decimal("600"), "kleur": "rood", "land": "Italië",
         "kenmerkenBron": "model"},
        {"wijnId": "e", "lijstId": lijst_id, "soort": "vast", "volgorde": Decimal("2"), "naam": "Nog in de doos",
         "prijs": Decimal("900"), "voorraad": Decimal("6")},
        {"wijnId": "barolo", "lijstId": lijst_id, "soort": "bieding", "naam": "Barolo Riserva", "biedingStatus": "open",
         "startbod": Decimal("20000"), "hoogsteBod": Decimal("24000"), "hoogsteBieder": "lid-7",
         "minimaalVolgendBod": Decimal("25000"), "eindtijd": "2026-11-22T20:30:00Z"},
    ])

    def feed_van(lijst_id, sinds=None):
        gevraagd["sinds"] = sinds
        return [{"lijstId": lijst_id, "tijdstipId": "2026-11-22T18:41:00Z#abc123", "tijdstip": "2026-11-22T18:41:00Z",
                 "soort": "wijn", "wijnId": "d"}]

    monkeypatch.setattr(opslag, "feed_van", feed_van)
    return gevraagd


def inhoud(uit):
    assert uit["statusCode"] == 200
    return json.loads(uit["body"])


def test_het_aanbod_in_de_nieuwe_vorm(gevuld):
    uit = inhoud(aanbod.handler(aanvraag(), None))
    assert set(uit) == {"avond", "wijnen", "veiling", "feed"}
    assert uit["avond"] == {
        "lijstId": "lijst-1", "titel": "Week 47", "inleiding": "Voor het gewone glas.", "status": "open",
        "openVan": "2026-11-22T18:30:00Z", "openTot": "2026-11-22T21:00:00Z", "herinnerMij": False,
        "levering": {
            "brengen": {"van": "2026-11-26T17:00:00Z", "tot": "2026-11-26T19:00:00Z"},
            "halen": {"van": "2026-11-28T09:00:00Z", "tot": "2026-11-28T12:00:00Z", "waar": "Bij Marc, voorbeeldadres"},
        },
    }
    assert uit["wijnen"] == [{
        "wijnId": "d", "naam": "Negroamaro", "korteNaam": "Negroamaro", "prijs": 1150, "voorraad": 12, "partij": 12,
        "opTafelSinds": "2026-11-22T18:41:00Z", "kleur": "rood", "land": "Italië",
    }]
    assert uit["feed"] == [
        {"tijdstipId": "2026-11-22T18:41:00Z#abc123", "tijdstip": "2026-11-22T18:41:00Z", "soort": "wijn", "wijnId": "d"},
    ]
    assert uit["veiling"]["hoogsteBod"] == 24000
    assert uit["veiling"]["biedlog"] == []


def test_het_aanbod_lekt_geen_interne_velden(gevuld):
    tekst = aanbod.handler(aanvraag(), None)["body"]
    for verboden in ("hoogsteBieder", "lid-7", "inkoopprijs", "intern", "kenmerkenBron", "letter", "volgorde"):
        assert verboden not in tekst


def test_eigen_hoogste_bod_wordt_herkend(gevuld):
    assert inhoud(aanbod.handler(aanvraag(sub="lid-7"), None))["veiling"]["mijnBodIsHoogste"] is True
    assert inhoud(aanbod.handler(aanvraag(sub="lid-1"), None))["veiling"]["mijnBodIsHoogste"] is False


def test_sinds_gaat_naar_de_feed(gevuld):
    aanbod.handler(aanvraag(sinds="2026-11-22T18:41:00Z"), None)
    assert gevuld["sinds"] == "2026-11-22T18:41:00Z"


@pytest.mark.parametrize("sinds", ["gisteren", "2026-11-22", "2026-11-22T18:41:00Z#abc", ""])
def test_een_ongeldige_sinds_geeft_de_hele_feed(gevuld, sinds):
    aanbod.handler(aanvraag(sinds=sinds), None)
    assert gevuld["sinds"] is None


def test_zonder_avond_alleen_een_lege_lijst(monkeypatch):
    monkeypatch.setattr(opslag, "huidige_avond", lambda: None)
    assert inhoud(aanbod.handler(aanvraag(), None)) == {"wijnen": []}


def test_zonder_token_geen_aanbod(gevuld):
    resultaat = aanbod.handler({"requestContext": {}}, None)
    assert resultaat["statusCode"] == 401
    assert json.loads(resultaat["body"])["fout"] == "niet_ingelogd"


def test_een_storing_geeft_een_algemene_fout(monkeypatch):
    def kapot():
        raise RuntimeError("tabel arn:aws:dynamodb:eu-west-1:123456789012:table/geheim niet bereikbaar")

    monkeypatch.setattr(opslag, "huidige_avond", kapot)
    resultaat = aanbod.handler(aanvraag(), None)
    assert resultaat["statusCode"] == 500
    assert json.loads(resultaat["body"]) == {"fout": "fout", "bericht": "Er ging iets mis. Probeer het opnieuw."}


@pytest.mark.parametrize(
    "groepen, verwacht",
    [("[beheer]", True), ("[leden beheer]", True), (["beheer"], True), ("[leden]", False), (None, False), ("[beheerder]", False)],
)
def test_beheer_wordt_uit_het_token_gelezen(groepen, verwacht):
    assert antwoord.is_beheer(aanvraag(groepen=groepen)) is verwacht
