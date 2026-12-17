"""Bestellen en betalen tegen het contract: POST /api/bestellingen, GET /api/bestellingen/{id},
POST /api/bestellingen/{id}/terug, POST /api/mijn/betalingen en GET /api/mijn/bestellingen.

De opslag en Mollie zijn nagebootst; de transacties zelf staan in tests/integratie/test_bestellen_betalen.py.
"""
import json
from datetime import datetime, timezone
from decimal import Decimal

import pytest

from wijnclub import betaling, lidaanroep, mollie, opslag
from wijnclub.domein import tijd
from wijnclub.handlers import bestellen, bestellingen, betalen

NU = datetime(2026, 12, 15, 19, 0, tzinfo=timezone.utc)
LIJST = {
    "lijstId": "l-1", "status": "open", "openTot": "2026-12-15T21:00:00Z",
    "levering": {"halen": {"van": "2026-12-19T09:00:00Z", "tot": "2026-12-19T12:00:00Z", "waar": "Bij Marc"}},
}
WIJN = {"wijnId": "w-1", "lijstId": "l-1", "soort": "vast", "naam": "Verdejo 2024", "prijs": Decimal("975"),
        "voorraad": Decimal("6"), "opTafelSinds": "2026-12-15T18:40:00Z"}


def body(uit):
    return json.loads(uit["body"])


def aanvraag(route, inhoud=None, lid="lid-1", **pad):
    event = {"routeKey": route, "requestContext": {"authorizer": {"jwt": {"claims": {"sub": lid}}}}, "pathParameters": pad}
    if inhoud is not None:
        event["body"] = json.dumps(inhoud)
    return event


@pytest.fixture
def winkel(monkeypatch):
    """Een opslag in een dict: schrijven zet de bestelling erin, zoals de echte transactie."""
    lid = {"lidId": "lid-1", "volwassenBevestigdOp": "2026-12-01T10:00:00Z", "voorwaardenVersie": "2026-12-17"}
    rijen = {"leden": {"lid-1": lid}, "wijnen": {"w-1": WIJN},
             "bestellingen": {}}

    def lees(naam, **sleutel):
        waarde = next(iter(sleutel.values()))
        rij = rijen.get(naam, {}).get(waarde)
        return dict(rij) if rij else None

    def schrijf(stappen):
        for stap in stappen:
            item = stap.get("Put", {}).get("Item")
            if item and "bestellingId" in item and stap["Put"]["TableName"] == "t-bestellingen":
                from boto3.dynamodb.types import TypeDeserializer

                gewoon = {k: TypeDeserializer().deserialize(v) for k, v in item.items()}
                rijen["bestellingen"][gewoon["bestellingId"]] = gewoon

    monkeypatch.setattr(tijd, "nu", lambda: NU)
    monkeypatch.setattr(opslag, "lees", lees)
    monkeypatch.setattr(opslag, "schrijf", schrijf)
    monkeypatch.setattr(opslag, "werk_bij", lambda wijziging: True)
    monkeypatch.setattr(opslag, "tabelnamen", lambda *namen: {n: "t-" + n for n in namen})
    monkeypatch.setattr(opslag, "avond_met_status", lambda status: dict(LIJST) if status == "open" else None)
    monkeypatch.setattr(opslag, "schrijf_tijdlijn", lambda rij: None)
    monkeypatch.setattr(opslag, "tijdlijn_van", lambda bestelling_id: [])
    monkeypatch.setattr(opslag, "bestellingen_van_lid", lambda lid: [r for r in rijen["bestellingen"].values() if r["lidId"] == lid])
    monkeypatch.setattr(betaling, "site_adres", lambda: "https://d1.cloudfront.net")
    monkeypatch.setattr(betaling, "webhook_adres", lambda: "https://abc.execute-api.eu-west-1.amazonaws.com/api/webhooks/mollie")
    monkeypatch.setattr(mollie, "maak_betaling", lambda **_: ("tr_nep1", "https://www.mollie.com/checkout/test-mode?id=tr_nep1"))
    return rijen


def bestel(**anders):
    inhoud = {"regels": [{"wijnId": "w-1", "aantal": 2}], "levering": "halen", "sleutel": "poging-0001", **anders}
    return bestellen.handler(aanvraag("POST /api/bestellingen", inhoud), None)


def test_de_aanvraag_past_bij_het_contract(past):
    past("bestelling-aanvraag.schema.json", {"regels": [{"wijnId": "w-1", "aantal": 2}], "levering": "halen", "sleutel": "poging-0001"})
    past("betaling-aanvraag.schema.json", {"bestellingId": "b-1"})


def test_een_nieuwe_bestelling_past_bij_het_contract(past, winkel):
    uit = bestel()
    assert uit["statusCode"] == 201
    past("bestelling.schema.json", body(uit))
    assert "betaalUrl" in body(uit)


def test_dezelfde_bestelling_nog_eens_past_ook(past, winkel):
    eerste = body(bestel())
    uit = bestel()
    assert (uit["statusCode"], body(uit)["bestellingId"]) == (201, eerste["bestellingId"])
    past("bestelling.schema.json", body(uit))


def test_een_bestelling_ophalen_en_terug_van_betalen_passen(past, winkel):
    bestelling_id = body(bestel())["bestellingId"]
    for route in ("GET /api/bestellingen/{id}", "POST /api/bestellingen/{id}/terug"):
        uit = bestellingen.handler(aanvraag(route, id=bestelling_id), None)
        assert uit["statusCode"] == 200
        past("bestelling.schema.json", body(uit))
        assert "betaalUrl" not in body(uit)


def test_je_bestellingen_passen(past, winkel, monkeypatch):
    monkeypatch.setattr(opslag, "huidige_avond", lambda: dict(LIJST))
    bestel()
    uit = bestellingen.handler(aanvraag("GET /api/mijn/bestellingen"), None)
    past("mijn-bestellingen.schema.json", body(uit))
    assert len(body(uit)["bestellingen"]) == 1
    monkeypatch.setattr(opslag, "huidige_avond", lambda: None)
    past("mijn-bestellingen.schema.json", body(bestellingen.handler(aanvraag("GET /api/mijn/bestellingen"), None)))


def test_opnieuw_betalen_past(past, winkel):
    bestelling_id = body(bestel())["bestellingId"]
    uit = betalen.handler(aanvraag("POST /api/mijn/betalingen", {"bestellingId": bestelling_id}), None)
    assert uit["statusCode"] == 201
    past("betaling.schema.json", body(uit))


@pytest.mark.parametrize("anders, status, code", [
    ({"regels": [{"wijnId": "w-1", "aantal": 7}]}, 409, "uitverkocht"),
    ({"levering": "brengen"}, 400, "levering_niet_aangeboden"),
    ({"regels": []}, 400, "ongeldige_regels"),
    ({"sleutel": "x"}, 400, "ongeldige_regels"),
])
def test_een_fout_bij_bestellen_past(past, winkel, anders, status, code):
    uit = bestel(**anders)
    assert (uit["statusCode"], body(uit)["fout"]) == (status, code)
    past("fout.schema.json", body(uit))


def test_zonder_token_past(past):
    uit = bestellen.handler({"routeKey": "POST /api/bestellingen", "body": "{}"}, None)
    assert uit["statusCode"] == 401
    past("fout.schema.json", body(uit))


@pytest.mark.parametrize("code", sorted(lidaanroep.STATUS))
def test_elke_foutcode_van_een_lidaanroep_staat_in_het_contract(past, code):
    extra = {"wijnen": ["w-1"]} if code == "uitverkocht" else {}
    uit = lidaanroep.lid_fout(lidaanroep.LidFout(code, **extra))
    assert uit["statusCode"] == lidaanroep.STATUS[code]
    past("fout.schema.json", body(uit))
