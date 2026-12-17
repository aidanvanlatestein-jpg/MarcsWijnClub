"""De handlers en de domeinregels tegen het contract in contract/."""
import ast
import json
from decimal import Decimal
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from wijnclub import antwoord, opslag
from wijnclub.domein import bieding
from wijnclub.handlers import aanbod

FUNCTIES = Path(__file__).resolve().parents[2] / "functions" / "wijnclub"
CONTRACT = Path(__file__).resolve().parents[2] / "contract"
BASIS = "https://contract.wijnclub.invalid/"


def body(uit):
    """De inhoud van een antwoord van een handler, zoals de web-app hem leest (Decimal wordt een getal)."""
    return json.loads(uit["body"])


def aanvraag(sub="lid-1"):
    return {"requestContext": {"authorizer": {"jwt": {"claims": {"sub": sub}}}}}


# ---- Het contract zelf ----

@pytest.mark.parametrize("pad", sorted(CONTRACT.glob("*.schema.json")), ids=lambda p: p.name)
def test_elk_schema_is_geldig_en_streng(pad):
    inhoud = json.loads(pad.read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(inhoud)
    assert inhoud["$id"] == BASIS + pad.name


def test_het_hulpje_noemt_het_pad_naar_het_veld(fouten):
    regel = {"wijnId": "w", "naam": "x", "aantal": 1, "prijs": 1.5}
    gevonden = fouten("bestelling.schema.json", {"bestellingId": "b-1", "regels": [regel]})
    assert any(regel.startswith("regels/0/prijs:") for regel in gevonden)


@pytest.mark.parametrize("inhoud", [
    {"fout": "uitverkocht", "bericht": "Een van de wijnen is net op."},
    {"fout": "bod_te_laag", "bericht": "Te laag."},
    {"fout": "niet_ingelogd", "bericht": "Log opnieuw in.", "wijnen": ["w-1"]},
    {"fout": "bestaat_niet", "bericht": "x"},
    {"fout": "interne_fout", "bericht": "x", "spoor": "Traceback ..."},
])
def test_een_fout_buiten_het_contract_faalt(fouten, inhoud):
    assert fouten("fout.schema.json", inhoud)


# ---- Fouten van de handlers ----

def _foutcodes():
    """Elke foutcode die een handler letterlijk meegeeft aan antwoord.fout of aan modelaanroep.voer_uit."""
    codes = set()
    for pad in FUNCTIES.rglob("*.py"):
        for knoop in ast.walk(ast.parse(pad.read_text(encoding="utf-8"))):
            if not isinstance(knoop, ast.Call) or not isinstance(knoop.func, ast.Attribute):
                continue
            if knoop.func.attr == "fout" and len(knoop.args) >= 2:
                kandidaat = knoop.args[1]
            elif knoop.func.attr == "voer_uit" and len(knoop.args) >= 4:
                kandidaat = knoop.args[3]
            else:
                continue
            if isinstance(kandidaat, ast.Constant) and isinstance(kandidaat.value, str):
                codes.add(kandidaat.value)
    return sorted(codes)


def test_de_handlers_geven_foutcodes():
    assert {"niet_ingelogd", "interne_fout", "ongeldig_bericht"} <= set(_foutcodes())


@pytest.mark.parametrize("code", _foutcodes())
def test_elke_foutcode_van_een_handler_staat_in_het_contract(past, code):
    extra = {}
    if code == "uitverkocht":
        extra = {"wijnen": ["w-1"]}
    past("fout.schema.json", {**body(antwoord.fout(400, code, "Er ging iets mis.")), **extra})


def test_aanbod_zonder_token_past_bij_het_contract(past):
    uit = aanbod.handler({}, None)
    assert uit["statusCode"] == 401
    past("fout.schema.json", body(uit))


def test_aanbod_met_een_storing_past_bij_het_contract(past, monkeypatch):
    def kapot(nu):
        raise RuntimeError("tabel weg")

    monkeypatch.setattr(opslag, "open_lijsten", kapot)
    uit = aanbod.handler(aanvraag(), None)
    assert uit["statusCode"] == 500
    past("fout.schema.json", body(uit))


# ---- Het aanbod ----

@pytest.mark.xfail(strict=True, reason="oude vorm, zie hoofdstuk 8")
def test_aanbod_past_bij_het_contract(past, monkeypatch):
    monkeypatch.setattr(opslag, "open_lijsten", lambda nu: [{
        "lijstId": "lijst-1", "titel": "Week 47", "status": "open",
        "openVan": "2026-11-22T18:30:00Z", "openTot": "2026-11-22T21:00:00Z",
        "levering": {"brengen": {"van": "2026-11-26T17:00:00Z", "tot": "2026-11-26T19:00:00Z"}},
    }])
    monkeypatch.setattr(opslag, "wijnen_van_lijst", lambda lijst_id: [
        {"wijnId": "w-1", "letter": "A", "naam": "Verdejo", "prijs": Decimal("975"), "voorraad": Decimal("6"), "volgorde": Decimal("1")},
    ])
    monkeypatch.setattr(opslag, "open_biedingen", lambda nu: [])
    uit = aanbod.handler(aanvraag(), None)
    assert uit["statusCode"] == 200
    past("aanbod.schema.json", body(uit))


def _veiling(**anders):
    wijn = {
        "wijnId": "w-9", "lijstId": "lijst-1", "soort": "bieding", "naam": "Barolo", "producent": "Voorbeeld",
        "jaargang": Decimal("2016"), "startbod": Decimal("25000"), "minimaleVerhoging": Decimal("1000"),
        "minimaalVolgendBod": Decimal("26000"), "hoogsteBod": Decimal("25000"), "hoogsteBieder": "lid-7",
        "aantalBiedingen": Decimal("1"), "biedingStatus": "open", "eindtijd": "2026-11-22T20:00:00Z",
        "kenmerkenBron": "model", "intern": "x",
    }
    wijn.update(anders)
    return wijn


@pytest.mark.parametrize("lid", ["lid-7", "lid-1", ""])
def test_openbaar_past_bij_de_veiling_in_het_aanbod(past, lid):
    zichtbaar = body(antwoord.json_antwoord(200, bieding.openbaar(_veiling(), lid)))
    past("aanbod.schema.json#/$defs/veiling", zichtbaar)
    assert "hoogsteBieder" not in zichtbaar


def test_openbaar_zonder_bod_past_ook(past):
    wijn = _veiling()
    for veld in ("hoogsteBod", "hoogsteBieder", "aantalBiedingen"):
        del wijn[veld]
    past("aanbod.schema.json#/$defs/veiling", body(antwoord.json_antwoord(200, bieding.openbaar(wijn, "lid-1"))))


def test_een_veiling_met_hoogste_bieder_past_niet(fouten):
    zichtbaar = body(antwoord.json_antwoord(200, bieding.openbaar(_veiling(), "lid-1")))
    assert fouten("aanbod.schema.json#/$defs/veiling", {**zichtbaar, "hoogsteBieder": "lid-7"})



# ---- Herkennen ----

def _beheer(inhoud):
    claims = {"sub": "lid-1", "cognito:groups": "[beheer]"}
    return {"requestContext": {"authorizer": {"jwt": {"claims": claims}}}, "body": json.dumps(inhoud)}


@pytest.mark.parametrize("antwoord_model", [
    {"naam": "Soave Classico", "producent": None, "jaargang": 2023, "aantal": 18, "prijs": "10,5", "tekst": None},
    {"naam": None, "producent": None, "jaargang": None, "aantal": None, "prijs": None, "tekst": None},
])
def test_herken_past_bij_het_contract(past, monkeypatch, antwoord_model):
    from wijnclub import model
    from wijnclub.handlers import herken

    bericht = "*Wijn J Soave Classico 2023*\n18 flessen, € 10,50"
    past("herken-aanvraag.schema.json", {"bericht": bericht})
    monkeypatch.setattr(opslag, "tel_modelaanroep", lambda argumenten: True)
    monkeypatch.setattr(model, "vraag_model", lambda schema: lambda instructie, vraag: json.dumps(antwoord_model))
    uit = herken.handler(_beheer({"bericht": bericht}), None)
    assert uit["statusCode"] == 200
    past("herkend.schema.json", body(uit))


# ---- Uploads en het etiket ----

UPLOAD_ID = "0b5c8c1e-6a43-4b8e-9d1a-2f0a8f6c1e2d"


@pytest.mark.parametrize("type_", ["image/jpeg", "image/png", "image/webp"])
def test_uploads_past_bij_het_contract(past, monkeypatch, type_):
    from wijnclub import uploadopslag
    from wijnclub.handlers import uploads

    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "verzonnen")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "verzonnen")
    monkeypatch.setenv("AWS_REGION", "eu-west-1")
    monkeypatch.setenv("BUCKET_UPLOADS", "wijnclub-test-uploads-123456789012-eu-west-1")
    monkeypatch.setattr(uploadopslag, "_client", None)

    aanvraag_ = {"soort": "foto", "type": type_}
    past("upload-aanvraag.schema.json", aanvraag_)
    uit = uploads.handler(_beheer(aanvraag_), None)
    assert uit["statusCode"] == 200
    past("upload.schema.json", body(uit))


@pytest.mark.parametrize("antwoord_model", [
    {"naam": "Soave Classico", "producent": "Cantina Voorbeeld", "jaargang": 2023, "streek": "Soave", "kleur": "wit", "land": "Italië"},
    {"naam": None, "producent": None, "jaargang": None, "streek": None, "kleur": None, "land": None},
    {"naam": "x" * 200, "producent": "", "jaargang": 1700, "streek": "s" * 70, "kleur": "paars", "land": "l" * 50},
])
def test_etiket_past_bij_het_contract(past, monkeypatch, antwoord_model):
    from wijnclub import model, uploadopslag
    from wijnclub.handlers import etiket

    foto = b"\xff\xd8\xff\xe0" + b"0" * 50
    past("etiket-aanvraag.schema.json", {"uploadId": UPLOAD_ID})
    monkeypatch.setattr(opslag, "tel_modelaanroep", lambda argumenten: True)
    monkeypatch.setattr(uploadopslag, "grootte", lambda sleutel: len(foto))
    monkeypatch.setattr(uploadopslag, "lees", lambda sleutel: foto)
    monkeypatch.setattr(model, "vraag_model_met_foto", lambda schema: lambda *_: json.dumps(antwoord_model))
    uit = etiket.handler(_beheer({"uploadId": UPLOAD_ID}), None)
    assert uit["statusCode"] == 200
    past("etiket.schema.json", body(uit))


def test_etiket_met_een_vreemd_bestand_past_bij_het_contract(past, monkeypatch):
    from wijnclub import uploadopslag
    from wijnclub.handlers import etiket

    monkeypatch.setattr(opslag, "tel_modelaanroep", lambda argumenten: True)
    monkeypatch.setattr(uploadopslag, "grootte", lambda sleutel: 10)
    monkeypatch.setattr(uploadopslag, "lees", lambda sleutel: b"<svg></svg>")
    uit = etiket.handler(_beheer({"uploadId": UPLOAD_ID}), None)
    assert uit["statusCode"] == 400
    past("fout.schema.json", body(uit))


# ---- Leden en het profiel ----

ADRES = {"straat": "Voorbeeldstraat 1", "postcode": "1234 AB", "plaats": "Roermond"}


@pytest.fixture
def leden_tabel(monkeypatch):
    """De tabel leden in het geheugen, met de nep uit tests/functions, en Cognito en SES nagebootst."""
    import sys

    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "functions"))
    from test_leden_handlers import Tabel

    from wijnclub import gebruikers

    tabel = Tabel()
    for naam in ("lees_lid", "alle_leden", "schrijf_lid", "werk_lid_bij", "verwijder_lid", "verwijder_rijen_van_lid"):
        monkeypatch.setattr(opslag, naam, getattr(tabel, naam))
    monkeypatch.setattr(gebruikers, "maak_gebruiker", lambda email: "sub-1")
    monkeypatch.setattr(gebruikers, "stuur_mail", lambda naar, onderwerp, tekst: None)
    monkeypatch.setattr(gebruikers, "is_beheer", lambda lid_id: lid_id == "beheer-1")
    monkeypatch.setattr(gebruikers, "verwijder_gebruiker", lambda lid_id: None)
    monkeypatch.setenv("SITE_ADRES", "https://d1234.cloudfront.net")
    return tabel


def _route(route, inhoud=None, lid_id=None, groepen="[beheer]", sub="beheer-1"):
    claims = {"sub": sub}
    if groepen:
        claims["cognito:groups"] = groepen
    event = {"routeKey": route, "requestContext": {"authorizer": {"jwt": {"claims": claims}}}}
    if inhoud is not None:
        event["body"] = json.dumps(inhoud)
    if lid_id:
        event["pathParameters"] = {"lidId": lid_id}
    return event


@pytest.mark.parametrize("adres", [None, ADRES, {**ADRES, "postcode": "1234ab"}])
def test_uitnodigen_past_bij_het_contract(past, leden_tabel, adres):
    from wijnclub.handlers import leden

    aanvraag_ = {"naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "volwassen": True}
    if adres:
        aanvraag_["adres"] = adres
    past("lid-uitnodiging.schema.json", aanvraag_)
    uit = leden.handler(_route("POST /api/beheer/leden", aanvraag_), None)
    assert uit["statusCode"] == 201
    past("leden.schema.json#/$defs/uitgenodigd", body(uit))
    uit = leden.handler(_route("POST /api/beheer/leden/{lidId}/uitnodiging", lid_id="sub-1"), None)
    past("leden.schema.json#/$defs/uitgenodigd", body(uit))
    uit = leden.handler(_route("GET /api/beheer/leden"), None)
    past("leden.schema.json", body(uit))


def test_een_uitnodiging_zonder_vinkje_past_niet(fouten):
    assert fouten("lid-uitnodiging.schema.json", {"naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "volwassen": False})
    assert fouten("lid-uitnodiging.schema.json", {"naam": "Lid 1", "email": "lid-1@voorbeeld.nl"})


@pytest.mark.parametrize("adres", [ADRES, None, {"straat": "", "postcode": "", "plaats": ""}])
def test_adres_en_verwijderen_passen_bij_het_contract(past, leden_tabel, adres):
    from wijnclub.handlers import leden

    leden_tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl"}
    past("adres-aanvraag.schema.json", {"adres": adres})
    uit = leden.handler(_route("PUT /api/beheer/leden/{lidId}/adres", {"adres": adres}, lid_id="lid-1"), None)
    assert uit["statusCode"] == 200
    past("leden.schema.json#/$defs/lid", body(uit))
    uit = leden.handler(_route("DELETE /api/beheer/leden/{lidId}", lid_id="lid-1"), None)
    past("lid-verwijderd.schema.json", body(uit))
    uit = leden.handler(_route("DELETE /api/beheer/leden/{lidId}", lid_id="beheer-1"), None)
    assert uit["statusCode"] == 409
    past("fout.schema.json", body(uit))


def test_profiel_past_bij_het_contract(past, leden_tabel):
    from wijnclub.domein import leden as domein
    from wijnclub.handlers import profiel

    leden_tabel.rijen["lid-1"] = {
        "lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "adres": ADRES,
        "uitgenodigdOp": "2026-12-17T10:00:00Z", "volwassenVolgensMarc": True,
    }
    uit = profiel.handler(_route("GET /api/mijn/profiel", groepen=None, sub="lid-1"), None)
    past("profiel.schema.json", body(uit))
    for aanvraag_ in (
        {"volwassen": True, "voorwaardenVersie": domein.VOORWAARDEN_VERSIE},
        {"volwassen": False},
        {"naam": "Lid 1", "telefoon": None, "leveringVoorkeur": "halen", "adres": None},
    ):
        past("profiel-aanvraag.schema.json", aanvraag_)
        uit = profiel.handler(_route("PUT /api/mijn/profiel", aanvraag_, groepen=None, sub="lid-1"), None)
        assert uit["statusCode"] == 200
        past("profiel.schema.json", body(uit))
    uit = profiel.handler(_route("GET /api/mijn/profiel", groepen=None, sub="lid-9"), None)
    assert uit["statusCode"] == 403
    past("fout.schema.json", body(uit))


def test_een_profiel_dat_het_e_mailadres_zet_past_niet(fouten):
    assert fouten("profiel-aanvraag.schema.json", {"email": "ander@voorbeeld.nl"})
    assert fouten("profiel-aanvraag.schema.json", {"voorwaardenVersie": "x"})
