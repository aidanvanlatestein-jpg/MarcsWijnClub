"""De handlers van de avond in beheer, met een nagebootste opslag en nagebootste taken.

De transacties zelf draaien tegen DynamoDB in tests/integratie/test_avond.py.
"""
import json

import pytest

from wijnclub import opslag, taken
from wijnclub.domein import tijd
from wijnclub.handlers import beheer_lijsten, beheer_wijnen

NU = tijd.lees("2026-12-08T12:00:00Z")
LEVERING = {"brengen": {"van": "2026-12-17T17:00:00Z", "tot": "2026-12-17T19:00:00Z"}}

# Elke route onder /api/beheer van deze handlers, met de handler die hem afhandelt (punt C3).
ROUTES = [
    (beheer_lijsten, "GET /api/beheer/lijsten"),
    (beheer_lijsten, "POST /api/beheer/lijsten"),
    (beheer_lijsten, "GET /api/beheer/lijsten/{lijstId}"),
    (beheer_lijsten, "PUT /api/beheer/lijsten/{lijstId}"),
    (beheer_lijsten, "POST /api/beheer/lijsten/{lijstId}/feed"),
    (beheer_wijnen, "POST /api/beheer/wijnen"),
    (beheer_wijnen, "PUT /api/beheer/wijnen/{wijnId}"),
    (beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel"),
]


def aanvraag(route, inhoud=None, groepen="[beheer]", ruw=None, **pad):
    claims = {"sub": "lid-1"}
    if groepen is not None:
        claims["cognito:groups"] = groepen
    event = {"routeKey": route, "requestContext": {"authorizer": {"jwt": {"claims": claims}}}, "pathParameters": pad}
    if inhoud is not None:
        event["body"] = json.dumps(inhoud)
    if ruw is not None:
        event["body"] = ruw
    return event


def body(uit):
    return json.loads(uit["body"])


class Opslag:
    """Een opslag in het geheugen die de voorwaarden van de transacties niet uitvoert, maar wel vastlegt."""

    def __init__(self):
        self.items = {"lijsten": {}, "wijnen": {}}
        self.bestellingen = []
        self.transacties = []
        self.afbreken = None

    def lees(self, naam, **sleutel):
        waarde = next(iter(sleutel.values()))
        item = self.items[naam].get(waarde)
        return dict(item) if item else None

    def schrijf(self, stappen):
        if self.afbreken is not None:
            raise opslag.Afgebroken(self.afbreken)
        self.transacties.append(stappen)
        for stap in stappen:
            if "Put" in stap and stap["Put"]["TableName"] == "t-lijsten":
                item = {k: list(v.values())[0] for k, v in stap["Put"]["Item"].items()}
                self.items["lijsten"][item["lijstId"]] = item
            if "Put" in stap and stap["Put"]["TableName"] == "t-wijnen":
                item = {k: list(v.values())[0] for k, v in stap["Put"]["Item"].items()}
                item = {k: int(v) if k in ("prijs", "voorraad", "volgorde") else v for k, v in item.items()}
                self.items["wijnen"][item["wijnId"]] = item


@pytest.fixture
def db(monkeypatch):
    nep = Opslag()
    monkeypatch.setattr(opslag, "lees", nep.lees)
    monkeypatch.setattr(opslag, "schrijf", nep.schrijf)
    monkeypatch.setattr(opslag, "tabelnamen", lambda *namen: {naam: "t-{}".format(naam) for naam in namen})
    monkeypatch.setattr(
        opslag, "wijnen_van_lijst", lambda lijst_id: [w for w in nep.items["wijnen"].values() if w.get("lijstId") == lijst_id]
    )
    monkeypatch.setattr(opslag, "alle_lijsten", lambda: list(nep.items["lijsten"].values()))
    monkeypatch.setattr(opslag, "andere_avond_open", lambda lijst_id: False)
    monkeypatch.setattr(opslag, "bestellingen_van_lijst", lambda lijst_id: list(nep.bestellingen))
    monkeypatch.setattr(tijd, "nu", lambda: NU)
    return nep


@pytest.fixture
def gezet(monkeypatch):
    lijst = []
    monkeypatch.setattr(taken, "zet", lambda nieuw: lijst.extend(nieuw))
    return lijst


def concept(db, **anders):
    lijst = {
        "lijstId": "l-1", "status": "concept", "titel": "Week 51", "openVan": "2026-12-15T18:30:00Z",
        "openTot": "2026-12-15T21:00:00Z", "levering": LEVERING, "aangemaakt": "2026-12-01T10:00:00Z",
    }
    lijst.update(anders)
    db.items["lijsten"][lijst["lijstId"]] = lijst
    return lijst


def wijn(db, **anders):
    item = {
        "wijnId": "w-1", "lijstId": "l-1", "soort": "vast", "naam": "Verdejo", "prijs": 975, "voorraad": 12,
        "letter": "A", "volgorde": 1,
    }
    item.update(anders)
    db.items["wijnen"][item["wijnId"]] = item
    return item


# ---- Toegang ----

@pytest.mark.parametrize("handler, route", ROUTES)
@pytest.mark.parametrize("groepen", ["[leden]", None, "[beheerder]"])
def test_een_gewoon_lid_krijgt_geen_toegang(db, handler, route, groepen):
    uit = handler.handler(aanvraag(route, {}, groepen=groepen, lijstId="l-1", wijnId="w-1"), None)
    assert uit["statusCode"] == 403
    assert body(uit)["fout"] == "geen_toegang"
    assert db.transacties == []


@pytest.mark.parametrize("handler, route", ROUTES)
def test_zonder_token_niet_ingelogd(db, handler, route):
    uit = handler.handler({"routeKey": route}, None)
    assert uit["statusCode"] == 401
    assert body(uit)["fout"] == "niet_ingelogd"


def test_een_onbekende_route(db):
    assert beheer_lijsten.handler(aanvraag("DELETE /api/beheer/lijsten/{lijstId}", lijstId="l-1"), None)["statusCode"] == 404


def test_een_storing_geeft_een_algemene_fout_zonder_details(db, monkeypatch):
    def kapot(*args, **kwargs):
        raise RuntimeError("arn:aws:dynamodb:eu-west-1:123456789012:table/geheim")

    monkeypatch.setattr(opslag, "lees", kapot)
    uit = beheer_lijsten.handler(aanvraag("GET /api/beheer/lijsten/{lijstId}", lijstId="l-1"), None)
    assert uit["statusCode"] == 500
    assert body(uit) == {"fout": "fout", "bericht": "Er ging iets mis. Probeer het opnieuw."}


# ---- Avonden ----

def test_een_concept_maken(db):
    uit = beheer_lijsten.handler(aanvraag("POST /api/beheer/lijsten", {"titel": "Week 51", "levering": LEVERING}), None)
    assert uit["statusCode"] == 201
    gemaakt = body(uit)
    assert gemaakt["status"] == "concept" and gemaakt["wijnen"] == []
    assert gemaakt["lijstId"].startswith("l-")
    assert db.transacties[0][0]["Put"]["ConditionExpression"] == "attribute_not_exists(lijstId)"


@pytest.mark.parametrize("ruw", ["geen json", "[1, 2]", ""])
def test_een_aanvraag_zonder_json_object(db, ruw):
    uit = beheer_lijsten.handler(aanvraag("POST /api/beheer/lijsten", ruw=ruw), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (400, "ongeldige_avond")


def test_alle_avonden_de_nieuwste_voorop_met_hun_wijnen(db):
    concept(db, lijstId="l-oud", openVan="2026-11-01T18:30:00Z", openTot="2026-11-01T21:00:00Z", status="gesloten")
    concept(db)
    concept(db, lijstId="l-zonder-tijd", openVan=None, openTot=None, aangemaakt="2026-12-07T10:00:00Z")
    wijn(db)
    uit = body(beheer_lijsten.handler(aanvraag("GET /api/beheer/lijsten"), None))
    assert [lijst["lijstId"] for lijst in uit["lijsten"]] == ["l-1", "l-zonder-tijd", "l-oud"]
    assert uit["lijsten"][0]["wijnen"][0]["letter"] == "A"


def test_een_avond_die_er_niet_is(db):
    uit = beheer_lijsten.handler(aanvraag("GET /api/beheer/lijsten/{lijstId}", lijstId="l-9"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (404, "niet_gevonden")


def test_aankondigen_zet_eerst_de_taken_en_dan_de_status(db, gezet):
    concept(db)
    wijn(db)
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"status": "aangekondigd"}, lijstId="l-1"), None)
    assert uit["statusCode"] == 200
    assert [(t.naam, t.expressie) for t in gezet] == [("l-1-open", "at(2026-12-15T18:30:00)"), ("l-1-sluit", "at(2026-12-15T21:00:00)")]
    update = db.transacties[0][0]["Update"]
    assert update["ExpressionAttributeValues"][":huidig"] == {"S": "concept"}


def test_aankondigen_terwijl_er_al_een_avond_open_is(db, gezet, monkeypatch):
    monkeypatch.setattr(opslag, "andere_avond_open", lambda lijst_id: True)
    concept(db)
    wijn(db)
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"status": "aangekondigd"}, lijstId="l-1"), None)
    assert uit["statusCode"] == 409
    assert body(uit) == {
        "fout": "niet_aan_te_kondigen", "bericht": "De avond is nog niet klaar om aan te kondigen.", "redenen": ["andere_avond"],
    }
    assert gezet == [] and db.transacties == []


def test_aankondigen_zonder_wijn(db, gezet):
    concept(db)
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"status": "aangekondigd"}, lijstId="l-1"), None)
    assert body(uit)["redenen"] == ["geen_wijn"]


def test_een_status_die_intussen_veranderde(db, gezet):
    concept(db, status="aangekondigd")
    db.afbreken = [{"Code": "ConditionalCheckFailed"}]
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"status": "open"}, lijstId="l-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (409, "ongeldige_overgang")


def test_eerder_sluiten(db, gezet):
    concept(db, status="open")
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"status": "gesloten"}, lijstId="l-1"), None)
    assert uit["statusCode"] == 200
    assert db.transacties[0][1]["Put"]["Item"]["tekst"] == {"S": "Marc sloot de avond"}
    assert gezet == []


def test_niets_wijzigen_schrijft_niets(db, gezet):
    concept(db)
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {}, lijstId="l-1"), None)
    assert uit["statusCode"] == 200 and db.transacties == []


def test_een_bericht_in_de_feed(db):
    concept(db, status="open")
    route = "POST /api/beheer/lijsten/{lijstId}/feed"
    uit = beheer_lijsten.handler(aanvraag(route, {"tekst": "De Barolo komt eraan"}, lijstId="l-1"), None)
    assert uit["statusCode"] == 201
    rij = body(uit)
    assert (rij["soort"], rij["tekst"]) == ("bericht", "De Barolo komt eraan")
    assert set(rij) == {"tijdstipId", "tijdstip", "soort", "tekst"}


def test_een_bericht_bij_een_avond_die_intussen_sloot(db):
    concept(db, status="open")
    db.afbreken = [{"Code": "ConditionalCheckFailed"}, {"Code": "None"}]
    uit = beheer_lijsten.handler(aanvraag("POST /api/beheer/lijsten/{lijstId}/feed", {"tekst": "Proost"}, lijstId="l-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (409, "avond_dicht")


@pytest.mark.parametrize("ruw", ["geen json", json.dumps({"tekst": "x" * 281})])
def test_een_bericht_dat_niet_klopt(db, ruw):
    concept(db, status="open")
    uit = beheer_lijsten.handler(aanvraag("POST /api/beheer/lijsten/{lijstId}/feed", ruw=ruw, lijstId="l-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (400, "ongeldig_bericht")


# ---- Wijnen ----

def klaarzetten(inhoud):
    return beheer_wijnen.handler(aanvraag("POST /api/beheer/wijnen", inhoud), None)


def test_een_wijn_klaarzetten_krijgt_de_volgende_letter(db):
    concept(db)
    wijn(db)
    uit = klaarzetten({"lijstId": "l-1", "naam": "Chianti", "prijs": 1600, "voorraad": 6})
    assert uit["statusCode"] == 201
    gemaakt = body(uit)
    assert (gemaakt["letter"], gemaakt["volgorde"], gemaakt["soort"]) == ("B", 2, "vast")
    assert "opTafelSinds" not in gemaakt


def test_een_wijn_klaarzetten_op_een_gesloten_avond(db):
    concept(db, status="gesloten")
    uit = klaarzetten({"lijstId": "l-1", "naam": "Chianti", "prijs": 1600, "voorraad": 6})
    assert (uit["statusCode"], body(uit)["fout"]) == (409, "avond_dicht")


def test_een_wijn_klaarzetten_op_een_avond_die_er_niet_is(db):
    uit = klaarzetten({"lijstId": "l-9", "naam": "Chianti", "prijs": 1600, "voorraad": 6})
    assert (uit["statusCode"], body(uit)["fout"]) == (404, "niet_gevonden")


def test_een_wijn_met_een_prijs_in_euro(db):
    concept(db)
    uit = klaarzetten({"lijstId": "l-1", "naam": "Chianti", "prijs": 16.0, "voorraad": 6})
    assert (uit["statusCode"], body(uit)["fout"]) == (400, "ongeldige_wijn")


def test_een_wijn_wijzigen(db):
    concept(db)
    wijn(db)
    uit = beheer_wijnen.handler(aanvraag("PUT /api/beheer/wijnen/{wijnId}", {"prijs": 1050}, wijnId="w-1"), None)
    assert uit["statusCode"] == 200
    assert db.transacties[0][1]["Update"]["ExpressionAttributeValues"][":v0"] == {"N": "1050"}


def test_een_wijn_die_net_op_tafel_ging_wijzig_je_niet(db):
    concept(db, status="open")
    wijn(db)
    db.afbreken = [{"Code": "None"}, {"Code": "ConditionalCheckFailed"}]
    uit = beheer_wijnen.handler(aanvraag("PUT /api/beheer/wijnen/{wijnId}", {"prijs": 1050}, wijnId="w-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (409, "al_op_tafel")


def test_een_wijn_die_er_niet_is(db):
    uit = beheer_wijnen.handler(aanvraag("POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId="w-9"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (404, "niet_gevonden")


def test_op_tafel(db):
    concept(db, status="open")
    wijn(db)
    uit = beheer_wijnen.handler(aanvraag("POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId="w-1"), None)
    assert uit["statusCode"] == 200
    stappen = db.transacties[0]
    assert [list(stap)[0] for stap in stappen] == ["ConditionCheck", "Update", "Put"]


@pytest.mark.parametrize("status", ["concept", "aangekondigd", "gesloten"])
def test_op_tafel_bij_een_avond_die_niet_open_is(db, status):
    concept(db, status=status)
    wijn(db)
    uit = beheer_wijnen.handler(aanvraag("POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId="w-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (409, "avond_dicht")


def test_op_tafel_terwijl_de_avond_net_sloot(db):
    concept(db, status="open")
    wijn(db)
    db.afbreken = [{"Code": "ConditionalCheckFailed"}, {"Code": "None"}, {"Code": "None"}]
    uit = beheer_wijnen.handler(aanvraag("POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId="w-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (409, "avond_dicht")


# ---- Een avond die vanzelf loopt (roadmap onderwerp 30, stap C) ----

TIJD_A = "2026-12-15T18:30:00Z"
TIJD_B = "2026-12-15T19:30:00Z"


def test_aankondigen_met_vanzelf_zet_een_taak_per_wijn_met_een_tijd(db, gezet):
    concept(db, vanzelf=True)
    wijn(db, wijnId="w-1", opTafelGepland=TIJD_A)
    wijn(db, wijnId="w-2", letter="B", opTafelGepland=TIJD_B)
    wijn(db, wijnId="w-3", letter="C")
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"status": "aangekondigd"}, lijstId="l-1"), None)
    assert uit["statusCode"] == 200
    assert [(t.naam, t.expressie) for t in gezet] == [
        ("l-1-open", "at(2026-12-15T18:30:00)"), ("l-1-sluit", "at(2026-12-15T21:00:00)"),
        ("l-1-tafel-1", "at(2026-12-15T18:30:00)"), ("l-1-tafel-2", "at(2026-12-15T19:30:00)"),
    ]
    assert gezet[2].invoer == {"soort": "tafel", "lijstId": "l-1", "wijnId": "w-1"}
    assert body(uit)["vanzelf"] is True


def test_aankondigen_met_een_tijd_buiten_de_avond(db, gezet):
    concept(db, vanzelf=True)
    wijn(db, opTafelGepland="2026-12-15T22:00:00Z")
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"status": "aangekondigd"}, lijstId="l-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (400, "tijd_buiten_avond")
    assert gezet == [] and db.transacties == []


def test_ik_doe_het_zelf_op_een_open_avond(db, gezet):
    concept(db, status="open", vanzelf=True)
    wijn(db, wijnId="w-1", opTafelGepland=TIJD_A, opTafelSinds=TIJD_A)
    wijn(db, wijnId="w-2", letter="B", opTafelGepland=TIJD_B)
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"vanzelf": False}, lijstId="l-1"), None)
    assert uit["statusCode"] == 200
    stappen = db.transacties[0]
    assert stappen[0]["Update"]["UpdateExpression"] == "REMOVE #v0"
    assert [s["Update"]["Key"]["wijnId"] for s in stappen[1:]] == [{"S": "w-2"}]
    assert gezet == []


def test_vanzelf_aanzetten_op_een_open_avond_kan_niet(db, gezet):
    concept(db, status="open")
    uit = beheer_lijsten.handler(aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"vanzelf": True}, lijstId="l-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (409, "ongeldige_overgang")


def test_een_wijn_klaarzetten_met_een_tijd_en_een_zin(db, gezet):
    concept(db, vanzelf=True)
    uit = klaarzetten({"lijstId": "l-1", "naam": "Chianti", "prijs": 1600, "voorraad": 6, "opTafelGepland": TIJD_B, "zin": "Proef maar."})
    assert uit["statusCode"] == 201
    assert body(uit)["opTafelGepland"] == TIJD_B and body(uit)["zin"] == "Proef maar."
    # Bij een concept nog geen taak: die komen bij aankondigen.
    assert gezet == []


def test_een_wijn_met_een_tijd_buiten_de_avond(db, gezet):
    concept(db)
    uit = klaarzetten({"lijstId": "l-1", "naam": "Chianti", "prijs": 1600, "voorraad": 6, "opTafelGepland": "2026-12-16T10:00:00Z"})
    assert (uit["statusCode"], body(uit)["fout"]) == (400, "tijd_buiten_avond")


@pytest.mark.parametrize("veld, waarde", [
    ("opTafelGepland", "om acht uur"), ("zin", "een link: www.voorbeeld.nl"), ("zin", "x" * 281), ("zin", ""),
])
def test_een_tijd_of_zin_die_niet_klopt(db, veld, waarde):
    concept(db)
    wijn(db)
    uit = beheer_wijnen.handler(aanvraag("PUT /api/beheer/wijnen/{wijnId}", {veld: waarde}, wijnId="w-1"), None)
    assert (uit["statusCode"], body(uit)["fout"]) == (400, "ongeldige_wijn")


def test_een_tijd_verschuiven_werkt_de_taak_bij(db, gezet):
    concept(db, status="aangekondigd", vanzelf=True)
    wijn(db, opTafelGepland=TIJD_A)
    uit = beheer_wijnen.handler(aanvraag("PUT /api/beheer/wijnen/{wijnId}", {"opTafelGepland": TIJD_B}, wijnId="w-1"), None)
    assert uit["statusCode"] == 200
    assert [(t.naam, t.expressie) for t in gezet] == [("l-1-tafel-1", "at(2026-12-15T19:30:00)")]


def test_een_tijd_zonder_vanzelf_zet_geen_taak(db, gezet):
    concept(db, status="aangekondigd")
    wijn(db)
    uit = beheer_wijnen.handler(aanvraag("PUT /api/beheer/wijnen/{wijnId}", {"opTafelGepland": TIJD_B}, wijnId="w-1"), None)
    assert uit["statusCode"] == 200 and gezet == []


def test_een_tijd_weghalen_zet_geen_taak(db, gezet):
    concept(db, status="open", vanzelf=True)
    wijn(db, opTafelGepland=TIJD_B, zin="Proef maar.")
    uit = beheer_wijnen.handler(aanvraag("PUT /api/beheer/wijnen/{wijnId}", {"opTafelGepland": None, "zin": None}, wijnId="w-1"), None)
    assert uit["statusCode"] == 200 and gezet == []
    assert db.transacties[0][1]["Update"]["UpdateExpression"] == "REMOVE #v0, #v1"
