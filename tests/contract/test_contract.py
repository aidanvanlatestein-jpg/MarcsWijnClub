"""De handlers en de domeinregels tegen het contract in contract/."""
import ast
import json
from decimal import Decimal
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

from wijnclub import antwoord, beheer, opslag
from wijnclub.domein import avond, bestelling, bieding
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
    {"fout": "fout", "bericht": "x", "spoor": "Traceback ..."},
    {"fout": "interne_fout", "bericht": "x"},
    {"fout": "niet_aan_te_kondigen", "bericht": "x"},
    {"fout": "avond_dicht", "bericht": "x", "redenen": ["geen_wijn"]},
    {"fout": "niet_aan_te_kondigen", "bericht": "x", "redenen": ["lid_niet_blij"]},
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
    assert {"niet_ingelogd", "fout", "ongeldig_bericht", "geen_toegang"} <= set(_foutcodes())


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
    def kapot():
        raise RuntimeError("tabel weg")

    monkeypatch.setattr(opslag, "huidige_avond", kapot)
    uit = aanbod.handler(aanvraag(), None)
    assert uit["statusCode"] == 500
    past("fout.schema.json", body(uit))


@pytest.mark.parametrize("code", sorted(avond.FOUTEN))
def test_elke_foutcode_van_de_avond_staat_in_het_contract(past, code):
    extra = {"redenen": ["geen_wijn"]} if code == "niet_aan_te_kondigen" else {}
    past("fout.schema.json", body(beheer.avond_fout(avond.AvondFout(code, **extra))))


def test_niet_aan_te_kondigen_noemt_elke_reden_uit_het_domein(past):
    past("fout.schema.json", body(beheer.avond_fout(avond.AvondFout("niet_aan_te_kondigen", list(avond.REDENEN)))))


@pytest.mark.parametrize("code", sorted({bestelling.code_voor_web(c) for c in (*bestelling.REGELCODES, *bestelling.LEVERCODES, "?")}))
def test_de_codes_van_bestellen_naar_de_web_app_staan_in_het_contract(past, code):
    past("fout.schema.json", body(antwoord.fout(400, code, "x")))


# ---- Het aanbod ----

AVOND = {
    "lijstId": "lijst-1", "titel": "Week 47", "inleiding": "Voor het gewone glas.",
    "openVan": "2026-11-22T18:30:00Z", "openTot": "2026-11-22T21:00:00Z",
    "levering": {"brengen": {"van": "2026-11-26T17:00:00Z", "tot": "2026-11-26T19:00:00Z"}},
}
WIJNEN = [
    {"wijnId": "w-1", "lijstId": "lijst-1", "soort": "vast", "letter": "A", "naam": "Verdejo", "korteNaam": "Verdejo",
     "producent": "Bodega Voorbeeld", "jaargang": Decimal("2024"), "kleur": "wit", "land": "Spanje", "volheid": "licht",
     "kenmerkenBron": "model", "tekstBron": "zelf", "prijs": Decimal("975"), "voorraad": Decimal("0"),
     "partij": Decimal("6"), "volgorde": Decimal("1"), "opTafelSinds": "2026-11-22T18:41:00Z",
     "opSinds": "2026-11-22T19:10:00Z"},
    {"wijnId": "w-2", "lijstId": "lijst-1", "soort": "vast", "letter": "B", "naam": "Chianti", "prijs": Decimal("1600"),
     "voorraad": Decimal("6"), "volgorde": Decimal("2")},
]


def _rij(moment, kenmerk, **inhoud):
    return {"lijstId": "lijst-1", "tijdstipId": "{}#{}".format(moment, kenmerk), "tijdstip": moment, **inhoud}


@pytest.mark.parametrize("status", ["aangekondigd", "open", "gesloten"])
@pytest.mark.parametrize("sinds", [None, "2026-11-22T18:41:00Z", "2026-11-22T23:00:00Z"])
def test_aanbod_past_bij_het_contract_in_elke_status(past, monkeypatch, status, sinds):
    wijnen = WIJNEN + [_veiling(lijstId="lijst-1", biedingStatus="klaar" if status == "aangekondigd" else "open")]
    feed = [
        _rij("2026-11-22T18:41:00Z", "abc123", soort="wijn", wijnId="w-1"),
        _rij("2026-11-22T18:50:00Z", "def456", soort="bericht", tekst="Proost"),
        _rij("2026-11-22T21:00:00Z", "ghi789", soort="gebeurtenis", tekst="Marc sloot de avond"),
    ]
    monkeypatch.setattr(opslag, "huidige_avond", lambda: {**AVOND, "status": status})
    monkeypatch.setattr(opslag, "wijnen_van_lijst", lambda lijst_id: wijnen)
    monkeypatch.setattr(opslag, "feed_van", lambda lijst_id, van=None: [r for r in feed if van is None or r["tijdstipId"] >= van])
    event = aanvraag()
    if sinds:
        event["queryStringParameters"] = {"sinds": sinds}
    uit = aanbod.handler(event, None)
    assert uit["statusCode"] == 200
    past("aanbod.schema.json", body(uit))


def test_aanbod_zonder_avond_past_bij_het_contract(past, monkeypatch):
    monkeypatch.setattr(opslag, "huidige_avond", lambda: None)
    past("aanbod.schema.json", body(aanbod.handler(aanvraag(), None)))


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


# ---- Over deze wijn ----

OVER_WIJN = {"naam": "Rouge Tradition", "producent": "Domaine Voorbeeld", "jaargang": 2023, "streek": "Rhône"}
OVER_RESULTATEN = [
    {"title": "Domaine Voorbeeld", "url": "https://domaine-voorbeeld.example/wijnen?x=1", "text": "A family estate of 14 hectares."},
    {"title": "t" * 300, "url": "https://wijnblad.example/", "text": "Dark fruit and spice."},
]
OVER = {"tekst": "Een blend uit de Rhône.", "bronnen": [{"titel": "Domaine Voorbeeld", "url": "https://domaine-voorbeeld.example/"}]}


@pytest.mark.parametrize("resultaten, alineas", [
    (OVER_RESULTATEN, [{"kop": None, "tekst": "Een familiedomein van 14 hectare.", "bronnen": [1]},
                       {"kop": "Smaak", "tekst": "Donker fruit en kruiden.", "bronnen": [2]}]),
    (OVER_RESULTATEN, [{"kop": None, "tekst": "Goed voor 99 punten.", "bronnen": [1]}]),
    (OVER_RESULTATEN, []),
    ([], []),
])
def test_over_past_bij_het_contract(past, monkeypatch, resultaten, alineas):
    from wijnclub import model, zoeken
    from wijnclub.handlers import over

    past("over-aanvraag.schema.json", OVER_WIJN)
    monkeypatch.setattr(opslag, "tel_modelaanroep", lambda argumenten: True)
    monkeypatch.setattr(zoeken, "zoek", lambda vragen, aantal: resultaten)
    monkeypatch.setattr(model, "vraag_model", lambda schema: lambda *_: json.dumps({"alineas": alineas}))
    uit = over.handler(_beheer(OVER_WIJN), None)
    assert uit["statusCode"] == 200
    past("over.schema.json", body(uit))


def test_over_zonder_zoekdienst_past_bij_het_contract(past, monkeypatch):
    from wijnclub import zoeken
    from wijnclub.handlers import over

    def geen(vragen, aantal):
        raise zoeken.ZoekenNietBeschikbaar("status_ThrottlingException")

    monkeypatch.setattr(opslag, "tel_modelaanroep", lambda argumenten: True)
    monkeypatch.setattr(zoeken, "zoek", geen)
    uit = over.handler(_beheer(OVER_WIJN), None)
    assert uit["statusCode"] == 503
    past("fout.schema.json", body(uit))


@pytest.mark.parametrize("anders", [
    {"prijs": 1250}, {"tekst": "Lekker."}, {"jaargang": "2023"}, {"naam": ""},
])
def test_een_aanvraag_voor_over_buiten_het_contract_faalt_ook_in_de_regels(fouten, anders):
    from wijnclub.domein import over

    inhoud = {**OVER_WIJN, **anders}
    assert fouten("over-aanvraag.schema.json", inhoud)
    with pytest.raises(ValueError):
        over.controleer_wijn(inhoud)


def test_over_bij_een_wijn_past_bij_het_contract(past, fouten):
    from wijnclub.domein import over, wijnen

    nieuw = {"lijstId": "l-1", "naam": "Rouge Tradition", "prijs": 1250, "voorraad": 12, "over": OVER}
    past("wijn-aanvraag.schema.json", nieuw)
    assert wijnen.controleer(nieuw, nieuw=True)["over"] == OVER
    # Bij wijzigen haalt null de tekst weg; bij een nieuwe wijn mag dat niet.
    past("wijn-aanvraag.schema.json#/$defs/wijziging", {"over": None})
    past("wijn-aanvraag.schema.json#/$defs/wijziging", {"over": OVER})
    assert fouten("wijn-aanvraag.schema.json", {**nieuw, "over": None})
    # Wat het contract weigert, weigeren de regels ook.
    for fout in (
        {"tekst": "Zonder bronnen.", "bronnen": []},
        {"tekst": "x" * 1501, "bronnen": OVER["bronnen"]},
        {"tekst": "Tekst.", "bronnen": [{"titel": "t", "url": "http://voorbeeld.example/"}]},
        {"tekst": "Tekst.", "bronnen": [{"titel": "t", "url": "https://gebruiker@voorbeeld.example/"}]},
        {"tekst": "Tekst.", "bronnen": [{"titel": "t", "url": "https://voorbeeld.example:8443/"}]},
        {"tekst": "Tekst.", "bronnen": [{"titel": "t", "url": "https://voorbeeld.example/a b"}]},
        {"tekst": "Tekst.", "bronnen": [{"titel": "t", "url": "https://voorbeeld.example/"}] * 6},
    ):
        assert fouten("gedeeld.schema.json#/$defs/over", fout), fout
        with pytest.raises(ValueError):
            over.controleer(fout)
    past("gedeeld.schema.json#/$defs/over", OVER)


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
    monkeypatch.setattr(gebruikers, "_site_adres", "https://d1234.cloudfront.net")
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


# ---- De avond in beheer ----

LEVERING = {
    "brengen": {"van": "2026-12-17T17:00:00Z", "tot": "2026-12-17T19:00:00Z"},
    "halen": {"van": "2026-12-19T09:00:00Z", "tot": "2026-12-19T11:00:00Z", "waar": "Bij Marc"},
}
NIEUWE_WIJN = {
    "lijstId": "l-1", "naam": "Verdejo 2024", "korteNaam": "Verdejo", "producent": "Bodega Voorbeeld", "jaargang": 2024,
    "streek": "Rueda", "kleur": "wit", "land": "Spanje", "volheid": "licht", "kenmerkenBron": "marc", "druif": "Verdejo",
    "tekst": "Fris en strak.", "tekstBron": "zelf", "spijs": "Vis", "drinken": "Nu", "prijs": 975,
    "voorraad": 12, "letter": "J",
}


def _beheer_aanvraag(route, inhoud=None, **pad):
    event = _beheer(inhoud if inhoud is not None else {})
    event.update({"routeKey": route, "pathParameters": pad})
    return event


class _Opslag:
    def __init__(self):
        self.lijsten = {"l-1": {
            "lijstId": "l-1", "status": "open", "titel": "Week 51", "inleiding": "Tot dan.", "aangemaakt": "2026-12-01T10:00:00Z",
            "openVan": "2026-12-15T18:30:00Z", "openTot": "2026-12-15T21:00:00Z", "levering": LEVERING,
            "aangekondigdOp": "2026-12-10T10:00:00Z",
        }}
        self.wijnen = {
            "w-1": {"wijnId": "w-1", "lijstId": "l-1", "soort": "vast", "letter": "A", "naam": "Verdejo", "prijs": Decimal("975"),
                    "voorraad": Decimal("12"), "volgorde": Decimal("1")},
            "w-9": {**_veiling(lijstId="l-1"), "volgorde": Decimal("9")},
        }

    def lees(self, naam, **sleutel):
        waarde = next(iter(sleutel.values()))
        return dict(getattr(self, naam).get(waarde) or {}) or None


@pytest.fixture
def beheeropslag(monkeypatch):
    from wijnclub import taken

    nep = _Opslag()
    monkeypatch.setattr(opslag, "lees", nep.lees)
    monkeypatch.setattr(opslag, "schrijf", lambda stappen: None)
    monkeypatch.setattr(opslag, "tabelnamen", lambda *namen: {naam: "t-" + naam for naam in namen})
    monkeypatch.setattr(opslag, "wijnen_van_lijst", lambda lijst_id: list(nep.wijnen.values()))
    monkeypatch.setattr(opslag, "alle_lijsten", lambda: list(nep.lijsten.values()))
    monkeypatch.setattr(opslag, "andere_avond_open", lambda lijst_id: False)
    monkeypatch.setattr(opslag, "bestellingen_van_lijst", lambda lijst_id: [
        {"bestellingId": "b-1", "status": "betaald", "totaal": Decimal("1950"), "regels": [{"wijnId": "w-1", "aantal": Decimal("2")}]},
        {"bestellingId": "b-2", "status": "verlopen", "totaal": Decimal("975"), "regels": [{"wijnId": "w-1", "aantal": Decimal("1")}]},
    ])
    monkeypatch.setattr(taken, "zet", lambda nieuw: None)
    return nep


def test_alle_avonden_passen_bij_het_contract(past, beheeropslag):
    from wijnclub.handlers import beheer_lijsten

    uit = beheer_lijsten.handler(_beheer_aanvraag("GET /api/beheer/lijsten"), None)
    assert uit["statusCode"] == 200
    past("beheer-lijsten.schema.json", body(uit))
    assert "hoogsteBieder" not in uit["body"]


@pytest.mark.parametrize("route, inhoud", [
    ("GET /api/beheer/lijsten/{lijstId}", None),
    ("PUT /api/beheer/lijsten/{lijstId}", {"titel": "Week 51, kerst"}),
    ("PUT /api/beheer/lijsten/{lijstId}", {"status": "gesloten"}),
])
def test_een_avond_past_bij_het_contract(past, beheeropslag, route, inhoud):
    from wijnclub.handlers import beheer_lijsten

    if inhoud is not None:
        past("lijst-aanvraag.schema.json", inhoud)
    uit = beheer_lijsten.handler(_beheer_aanvraag(route, inhoud, lijstId="l-1"), None)
    assert uit["statusCode"] == 200, uit["body"]
    past("beheer-lijst.schema.json", body(uit))


def test_een_nieuw_concept_past_bij_het_contract(past, beheeropslag):
    from wijnclub.handlers import beheer_lijsten

    inhoud = {"titel": "Week 52", "inleiding": "Bubbels.", "openVan": "2026-12-29T18:30:00Z", "openTot": "2026-12-29T21:00:00Z",
              "levering": LEVERING}
    past("lijst-aanvraag.schema.json", inhoud)
    uit = beheer_lijsten.handler(_beheer_aanvraag("POST /api/beheer/lijsten", inhoud), None)
    assert uit["statusCode"] == 201
    past("beheer-lijst.schema.json", body(uit))


def test_aankondigen_dat_niet_kan_past_bij_het_contract(past, beheeropslag):
    from wijnclub.handlers import beheer_lijsten

    beheeropslag.lijsten["l-1"].update(status="concept", titel=None)
    uit = beheer_lijsten.handler(_beheer_aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"status": "aangekondigd"}, lijstId="l-1"), None)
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


def test_een_bericht_past_bij_het_contract(past, beheeropslag):
    from wijnclub.handlers import beheer_lijsten

    past("feed-aanvraag.schema.json", {"tekst": "De Barolo komt eraan"})
    uit = beheer_lijsten.handler(
        _beheer_aanvraag("POST /api/beheer/lijsten/{lijstId}/feed", {"tekst": "De Barolo komt eraan"}, lijstId="l-1"), None
    )
    assert uit["statusCode"] == 201
    past("aanbod.schema.json#/$defs/feedItem", body(uit))


def test_een_wijn_klaarzetten_past_bij_het_contract(past, beheeropslag):
    from wijnclub.handlers import beheer_wijnen

    inhoud = {**NIEUWE_WIJN, "tekst": "Fris en strak.\nLekker bij vis."}
    past("wijn-aanvraag.schema.json", inhoud)
    uit = beheer_wijnen.handler(_beheer_aanvraag("POST /api/beheer/wijnen", inhoud), None)
    assert uit["statusCode"] == 201, uit["body"]
    past("beheer-wijn.schema.json", body(uit))


@pytest.mark.parametrize("route, inhoud", [
    ("PUT /api/beheer/wijnen/{wijnId}", {"prijs": 1050, "volgorde": 3}),
    ("POST /api/beheer/wijnen/{wijnId}/op-tafel", None),
])
def test_een_wijn_in_beheer_past_bij_het_contract(past, beheeropslag, route, inhoud):
    from wijnclub.handlers import beheer_wijnen

    if inhoud is not None:
        past("wijn-aanvraag.schema.json#/$defs/wijziging", inhoud)
    uit = beheer_wijnen.handler(_beheer_aanvraag(route, inhoud, wijnId="w-1"), None)
    assert uit["statusCode"] == 200, uit["body"]
    past("beheer-wijn.schema.json", body(uit))


def test_een_avond_die_vanzelf_loopt_past_bij_het_contract(past, beheeropslag):
    """Roadmap onderwerp 30, stap C: vanzelf op de avond, en opTafelGepland en zin op een wijn."""
    from wijnclub.handlers import beheer_lijsten, beheer_wijnen

    beheeropslag.lijsten["l-1"].update(status="concept", vanzelf=True)
    inhoud = {**NIEUWE_WIJN, "opTafelGepland": "2026-12-15T19:00:00Z", "zin": "Proef maar, hij is net open."}
    past("wijn-aanvraag.schema.json", inhoud)
    uit = beheer_wijnen.handler(_beheer_aanvraag("POST /api/beheer/wijnen", inhoud), None)
    assert uit["statusCode"] == 201, uit["body"]
    past("beheer-wijn.schema.json", body(uit))
    for wijziging in ({"opTafelGepland": "2026-12-15T19:30:00Z", "zin": "Nu de rode."}, {"opTafelGepland": None, "zin": None}):
        past("wijn-aanvraag.schema.json#/$defs/wijziging", wijziging)
        uit = beheer_wijnen.handler(_beheer_aanvraag("PUT /api/beheer/wijnen/{wijnId}", wijziging, wijnId="w-1"), None)
        assert uit["statusCode"] == 200, uit["body"]
        past("beheer-wijn.schema.json", body(uit))
    beheeropslag.lijsten["l-1"].update(status="open")
    past("lijst-aanvraag.schema.json", {"vanzelf": False})
    uit = beheer_lijsten.handler(_beheer_aanvraag("PUT /api/beheer/lijsten/{lijstId}", {"vanzelf": False}, lijstId="l-1"), None)
    assert uit["statusCode"] == 200, uit["body"]
    past("beheer-lijst.schema.json", body(uit))
    beheeropslag.lijsten["l-1"].update(vanzelf=True)
    beheeropslag.wijnen["w-1"].update(opTafelGepland="2026-12-15T19:00:00Z", zin="Proef maar.")
    uit = beheer_lijsten.handler(_beheer_aanvraag("GET /api/beheer/lijsten/{lijstId}", lijstId="l-1"), None)
    past("beheer-lijst.schema.json", body(uit))
    assert body(uit)["vanzelf"] is True


@pytest.mark.parametrize("schema, inhoud", [
    ("lijst-aanvraag.schema.json", {"vanzelf": "ja"}),
    ("wijn-aanvraag.schema.json#/$defs/wijziging", {"zin": "twee\nregels"}),
    ("wijn-aanvraag.schema.json#/$defs/wijziging", {"zin": "x" * 281}),
    ("wijn-aanvraag.schema.json#/$defs/wijziging", {"opTafelGepland": "om acht uur"}),
    ("lijst-aanvraag.schema.json", {"titel": ""}),
    ("lijst-aanvraag.schema.json", {"status": "concept"}),
    ("lijst-aanvraag.schema.json", {"lidId": "lid-1"}),
    ("wijn-aanvraag.schema.json", {"lijstId": "l-1", "naam": "x", "prijs": 9.75, "voorraad": 1}),
    ("wijn-aanvraag.schema.json", {"lijstId": "l-1", "naam": "x", "prijs": 975, "voorraad": 1, "soort": "bieding"}),
    ("wijn-aanvraag.schema.json#/$defs/wijziging", {"lijstId": "l-2"}),
    ("feed-aanvraag.schema.json", {"tekst": "twee\nregels"}),
    ("feed-aanvraag.schema.json", {"tekst": "x" * 281}),
])
def test_een_aanvraag_buiten_het_contract_faalt(fouten, schema, inhoud):
    assert fouten(schema, inhoud)


# ---- Tekstvoorstellen ----

TEKSTEN_AANVRAAG = {
    "notitie": "kers, roos, stoof van rund", "naam": "Barolo", "producent": "Cantina Voorbeeld", "jaargang": 2020,
    "overTekst": "Cantina Voorbeeld begon in 1962.",
}


@pytest.mark.parametrize("voorstellen", [
    ["Karaktervolle Barolo met kers en roos.\nLekker bij de stoof van rund.", "Begonnen in 1962.", "Een Barolo van 99 punten."],
    [],
])
def test_teksten_past_bij_het_contract(past, monkeypatch, voorstellen):
    from wijnclub import model
    from wijnclub.handlers import teksten

    past("teksten-aanvraag.schema.json", TEKSTEN_AANVRAAG)
    past("teksten-aanvraag.schema.json", {"notitie": "kers"})
    monkeypatch.setattr(opslag, "tel_modelaanroep", lambda argumenten: True)
    monkeypatch.setattr(model, "vraag_model", lambda schema: lambda *_: json.dumps({"voorstellen": voorstellen}))
    uit = teksten.handler(_beheer(TEKSTEN_AANVRAAG), None)
    assert uit["statusCode"] == 200
    past("teksten.schema.json", body(uit))


@pytest.mark.parametrize("anders", [
    {"notitie": ""}, {"notitie": "   "}, {"notitie": "x" * 501}, {"overTekst": ""}, {"overTekst": "x" * 1501}, {"overTekst": 12},
])
def test_een_aanvraag_voor_teksten_buiten_het_contract_faalt_ook_in_de_regels(fouten, monkeypatch, anders):
    from wijnclub.handlers import teksten

    inhoud = {**TEKSTEN_AANVRAAG, **anders}
    assert fouten("teksten-aanvraag.schema.json", inhoud)
    monkeypatch.setattr(opslag, "tel_modelaanroep", lambda argumenten: True)
    uit = teksten.handler(_beheer(inhoud), None)
    assert uit["statusCode"] == 400
    assert body(uit)["fout"] == "ongeldige_notitie"
