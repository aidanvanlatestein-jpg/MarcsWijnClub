"""POST /api/beheer/uploads en POST /api/beheer/etiket, met een nagebootste bucket, teller en model.

Er gaat niets naar S3 of Bedrock. De foto's zijn een paar bytes; alle wijnen zijn verzonnen.
"""
import base64
import json
from types import SimpleNamespace

import pytest
from test_etiket import GOED
from test_etiket import model_dat_antwoordt as etiket_model
from test_modelaanroepen import aanvraag, inhoud

from wijnclub import model, opslag, uploadopslag
from wijnclub.domein import etiket as etiket_domein
from wijnclub.domein import uploads as uploads_domein
from wijnclub.handlers import etiket, uploads

UPLOAD_ID = "0b5c8c1e-6a43-4b8e-9d1a-2f0a8f6c1e2d"
JPEG = b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01" + b"0" * 100


@pytest.fixture
def teller_(monkeypatch):
    """Een teller die telt hoe vaak hij gevraagd werd, en de grens kan nabootsen."""
    stand = SimpleNamespace(gevraagd=[], vol=False)

    def tel(argumenten):
        stand.gevraagd.append(argumenten)
        return not stand.vol

    monkeypatch.setattr(opslag, "tel_modelaanroep", tel)
    return stand


@pytest.fixture
def bucket(monkeypatch):
    """Een bucket in het geheugen, met de sleutels die de handlers vroegen."""
    stand = SimpleNamespace(bestanden={}, links=[], gelezen=[])

    def uploadlink(sleutel, type_, maximum, geldig):
        stand.links.append((sleutel, type_, maximum, geldig))
        return {"url": "https://wijnclub-uploads.s3.eu-west-1.amazonaws.com/", "velden": {"key": sleutel, "Content-Type": type_}}

    def grootte(sleutel):
        inhoud_ = stand.bestanden.get(sleutel)
        return None if inhoud_ is None else len(inhoud_)

    def lees(sleutel):
        stand.gelezen.append(sleutel)
        return stand.bestanden[sleutel]

    monkeypatch.setattr(uploadopslag, "uploadlink", uploadlink)
    monkeypatch.setattr(uploadopslag, "grootte", grootte)
    monkeypatch.setattr(uploadopslag, "lees", lees)
    return stand


@pytest.fixture
def met_model(monkeypatch):
    stand = SimpleNamespace(schemas=[], model=None)

    def zet(nagebootst):
        stand.model = nagebootst

        def vraag_model_met_foto(schema):
            stand.schemas.append(schema)
            return nagebootst

        monkeypatch.setattr(model, "vraag_model_met_foto", vraag_model_met_foto)
        return stand

    return zet


# ---- Uploads ----

def test_uploads_geeft_een_link_met_een_sleutel_van_de_server(bucket, caplog):
    resultaat = uploads.handler(aanvraag({"soort": "foto", "type": "image/jpeg"}), None)

    assert resultaat["statusCode"] == 200
    antwoord = inhoud(resultaat)
    assert set(antwoord) == {"uploadId", "url", "velden"}
    assert uploads_domein.is_upload_id(antwoord["uploadId"])
    assert bucket.links == [("uploads/" + antwoord["uploadId"], "image/jpeg", 5 * 1024 * 1024, 300)]
    assert "foto" in caplog.text and antwoord["uploadId"] not in caplog.text


def test_uploads_negeert_een_naam_uit_de_aanvraag(bucket):
    resultaat = uploads.handler(aanvraag({"soort": "foto", "type": "image/png", "sleutel": "../web/index.html", "uploadId": "x"}), None)
    assert resultaat["statusCode"] == 200
    assert bucket.links[0][0].startswith("uploads/") and ".." not in bucket.links[0][0]


def test_uploads_zonder_beheer_geeft_geen_toegang(bucket):
    resultaat = uploads.handler(aanvraag({"soort": "foto", "type": "image/jpeg"}, groepen="[leden]"), None)
    assert resultaat["statusCode"] == 403
    assert bucket.links == []


def test_uploads_zonder_token_geeft_niet_ingelogd(bucket):
    resultaat = uploads.handler({"body": json.dumps({"soort": "foto", "type": "image/jpeg"})}, None)
    assert resultaat["statusCode"] == 401


@pytest.mark.parametrize(
    "aanvraag_",
    [{"soort": "foto", "type": "image/svg+xml"}, {"soort": "spraak", "type": "audio/mpeg"}, {"type": "image/jpeg"}, {}],
)
def test_uploads_met_een_onbekende_soort_of_type_geeft_400(bucket, aanvraag_):
    resultaat = uploads.handler(aanvraag(aanvraag_), None)
    assert resultaat["statusCode"] == 400
    assert inhoud(resultaat)["fout"] == "ongeldig_bestand"
    assert bucket.links == []


def test_uploads_met_geen_json_geeft_400(bucket):
    assert uploads.handler(aanvraag("geen json"), None)["statusCode"] == 400


def test_uploads_geeft_bij_een_fout_geen_details(bucket, monkeypatch):
    def stuk(*_):
        raise RuntimeError("/var/task/geheim pad")

    monkeypatch.setattr(uploadopslag, "uploadlink", stuk)
    resultaat = uploads.handler(aanvraag({"soort": "foto", "type": "image/jpeg"}), None)
    assert resultaat["statusCode"] == 500
    assert "geheim" not in resultaat["body"]


def test_de_link_is_een_ondertekende_post_met_type_en_grootte(monkeypatch):
    """Met de echte boto3, zonder netwerk: het adres in de eigen regio en de voorwaarden in de handtekening."""
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "verzonnen")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "verzonnen")
    monkeypatch.setenv("AWS_REGION", "eu-west-1")
    monkeypatch.setenv("BUCKET_UPLOADS", "wijnclub-test-uploads")
    monkeypatch.setattr(uploadopslag, "_client", None)

    link = uploadopslag.uploadlink("uploads/" + UPLOAD_ID, "image/jpeg", 5 * 1024 * 1024, 300)

    assert link["url"] == "https://wijnclub-test-uploads.s3.eu-west-1.amazonaws.com/"
    assert link["velden"]["key"] == "uploads/" + UPLOAD_ID
    assert link["velden"]["Content-Type"] == "image/jpeg"
    beleid = json.loads(base64.b64decode(link["velden"]["policy"]))
    assert {"Content-Type": "image/jpeg"} in beleid["conditions"]
    assert ["content-length-range", 1, 5 * 1024 * 1024] in beleid["conditions"]
    assert {"key": "uploads/" + UPLOAD_ID} in beleid["conditions"]
    assert {"bucket": "wijnclub-test-uploads"} in beleid["conditions"]


# ---- Etiket ----

def test_etiket_geeft_de_velden(bucket, teller_, met_model, caplog):
    bucket.bestanden["uploads/" + UPLOAD_ID] = JPEG
    stand = met_model(etiket_model(GOED))

    resultaat = etiket.handler(aanvraag({"uploadId": UPLOAD_ID}), None)

    assert resultaat["statusCode"] == 200
    assert inhoud(resultaat) == dict(GOED, ontbreekt=[])
    assert stand.schemas == [etiket_domein.SCHEMA]
    _, _, foto, formaat = stand.model.gevraagd[0]
    assert (foto, formaat) == (JPEG, "image/jpeg")
    assert len(teller_.gevraagd) == 1
    # In het logboek alleen of het lukte, niet het antwoord.
    assert "etiket gelukt" in caplog.text and "Cantina" not in caplog.text


def test_etiket_herkent_het_formaat_aan_de_inhoud(bucket, teller_, met_model):
    bucket.bestanden["uploads/" + UPLOAD_ID] = b"\x89PNG\r\n\x1a\n" + b"0" * 50
    stand = met_model(etiket_model(GOED))
    assert etiket.handler(aanvraag({"uploadId": UPLOAD_ID}), None)["statusCode"] == 200
    assert stand.model.gevraagd[0][3] == "image/png"


@pytest.mark.parametrize("upload_id", ["../web/index.html", "uploads/" + UPLOAD_ID, UPLOAD_ID.upper(), "", None, 7])
def test_etiket_met_een_upload_id_dat_geen_uuid_is_geeft_400_zonder_te_tellen(bucket, teller_, met_model, upload_id):
    stand = met_model(etiket_model(GOED))
    resultaat = etiket.handler(aanvraag({"uploadId": upload_id}), None)
    assert resultaat["statusCode"] == 400
    assert inhoud(resultaat)["fout"] == "ongeldig_bestand"
    assert teller_.gevraagd == [] and bucket.gelezen == [] and stand.model.gevraagd == []


def test_etiket_zonder_beheer_geeft_geen_toegang(bucket, teller_, met_model):
    bucket.bestanden["uploads/" + UPLOAD_ID] = JPEG
    stand = met_model(etiket_model(GOED))
    assert etiket.handler(aanvraag({"uploadId": UPLOAD_ID}, groepen="[leden]"), None)["statusCode"] == 403
    assert bucket.gelezen == [] and stand.model.gevraagd == []


def test_etiket_boven_de_grens_geeft_429_zonder_te_lezen(bucket, teller_, met_model):
    bucket.bestanden["uploads/" + UPLOAD_ID] = JPEG
    stand = met_model(etiket_model(GOED))
    teller_.vol = True
    assert etiket.handler(aanvraag({"uploadId": UPLOAD_ID}), None)["statusCode"] == 429
    assert bucket.gelezen == [] and stand.model.gevraagd == []


def test_etiket_zonder_bestand_geeft_400(bucket, teller_, met_model):
    stand = met_model(etiket_model(GOED))
    resultaat = etiket.handler(aanvraag({"uploadId": UPLOAD_ID}), None)
    assert resultaat["statusCode"] == 400
    assert inhoud(resultaat)["fout"] == "ongeldig_bestand"
    assert stand.model.gevraagd == []


def test_etiket_met_een_te_groot_bestand_leest_het_niet(bucket, teller_, met_model):
    bucket.bestanden["uploads/" + UPLOAD_ID] = JPEG + b"0" * (5 * 1024 * 1024)
    stand = met_model(etiket_model(GOED))
    assert etiket.handler(aanvraag({"uploadId": UPLOAD_ID}), None)["statusCode"] == 400
    assert bucket.gelezen == [] and stand.model.gevraagd == []


@pytest.mark.parametrize(
    "bestand",
    [b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", b"<!DOCTYPE html>", b"GIF89a" + b"0" * 20, b"%PDF-1.7"],
)
def test_etiket_met_iets_anders_dan_een_foto_gaat_niet_naar_het_model(bucket, teller_, met_model, bestand):
    bucket.bestanden["uploads/" + UPLOAD_ID] = bestand
    stand = met_model(etiket_model(GOED))
    resultaat = etiket.handler(aanvraag({"uploadId": UPLOAD_ID}), None)
    assert resultaat["statusCode"] == 400
    assert inhoud(resultaat)["fout"] == "ongeldig_bestand"
    assert stand.model.gevraagd == []


def test_etiket_met_een_fout_van_het_model_geeft_503(bucket, teller_, monkeypatch):
    bucket.bestanden["uploads/" + UPLOAD_ID] = JPEG

    def stuk(schema):
        def vraag(*_):
            raise model.ModelNietBeschikbaar("tijd")

        return vraag

    monkeypatch.setattr(model, "vraag_model_met_foto", stuk)
    resultaat = etiket.handler(aanvraag({"uploadId": UPLOAD_ID}), None)
    assert resultaat["statusCode"] == 503
    assert inhoud(resultaat)["fout"] == "model_niet_beschikbaar"


def test_etiket_en_herkennen_delen_de_teller(bucket, teller_, met_model, monkeypatch):
    from test_herkennen import SOAVE
    from test_herkennen import model_dat_antwoordt as herken_model

    from wijnclub.handlers import herken

    bucket.bestanden["uploads/" + UPLOAD_ID] = JPEG
    met_model(etiket_model(GOED))
    etiket.handler(aanvraag({"uploadId": UPLOAD_ID}), None)
    monkeypatch.setattr(model, "vraag_model", lambda schema: herken_model({}))
    herken.handler(aanvraag({"bericht": SOAVE}), None)
    assert len({a["Key"]["tellerId"] for a in teller_.gevraagd}) == 1
    assert len(teller_.gevraagd) == 2
