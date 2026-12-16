"""De route naar het taalmodel (model.py), met de Stubber van botocore.

De tests roepen Bedrock nooit aan: de Stubber zet de antwoorden en fouten van bedrock-runtime klaar
en controleert de vraag. Fouten die botocore zelf maakt (time-out, geen verbinding) komen niet van
de dienst; die gooit een omhulsel om de client.
"""
import io
import json

import boto3
import pytest
from botocore.exceptions import ConnectTimeoutError, EndpointConnectionError, ReadTimeoutError
from botocore.response import StreamingBody
from botocore.stub import ANY, Stubber

from wijnclub import model
from wijnclub.domein import etiket, herkennen, tekst

PROFIEL = "eu.anthropic.claude-haiku-5-5"


def body(inhoud):
    ruw = json.dumps(inhoud).encode("utf-8")
    return StreamingBody(io.BytesIO(ruw), len(ruw))


def antwoord(tekst_="{}", stop_reason="end_turn", blokken=None):
    return {
        "body": body({
            "stop_reason": stop_reason,
            "content": blokken if blokken is not None else [
                {"type": "thinking", "thinking": ""},
                {"type": "text", "text": tekst_},
            ],
        }),
        "contentType": "application/json",
    }


class Bedrock:
    """Een echte client voor bedrock-runtime, met de Stubber erop. Maakt `model.py` er één."""

    def __init__(self):
        self.client = boto3.client(
            "bedrock-runtime", region_name="eu-west-1", aws_access_key_id="verzonnen", aws_secret_access_key="verzonnen"
        )
        self.stub = Stubber(self.client)
        self.gevraagd = []
        self.instellingen = []
        self.fouten = []  # fouten van botocore zelf, vóór de Stubber, op volgorde van de pogingen
        echt = self.client.invoke_model

        def invoke_model(**argumenten):
            self.gevraagd.append(argumenten)
            if self.fouten:
                fout = self.fouten.pop(0)
                if fout is not None:
                    raise fout
            return echt(**argumenten)

        self.client.invoke_model = invoke_model

    def goed(self, *args, **kwargs):
        self.stub.add_response("invoke_model", antwoord(*args, **kwargs), {
            "modelId": ANY, "body": ANY, "contentType": "application/json", "accept": "application/json",
        })

    def fout(self, code):
        self.stub.add_client_error("invoke_model", service_error_code=code, http_status_code=400)

    def vraag(self, nummer=0):
        return json.loads(self.gevraagd[nummer]["body"])


@pytest.fixture
def bedrock(monkeypatch):
    nep = Bedrock()

    def maak(dienst, config=None):
        assert dienst == "bedrock-runtime"
        nep.instellingen.append(config)
        return nep.client

    monkeypatch.setattr(model.boto3, "client", maak)
    monkeypatch.setattr(model, "_client", None)
    monkeypatch.setattr(model, "PAUZE", 0)
    monkeypatch.delenv("TAALMODEL", raising=False)
    with nep.stub:
        yield nep
        nep.stub.assert_no_pending_responses()


def mislukt(vraag):
    with pytest.raises(model.ModelNietBeschikbaar) as fout:
        vraag("i", "v")
    return fout.value.reden


# ---- Een goed antwoord ----

def test_een_goed_antwoord_geeft_alleen_de_tekst(bedrock):
    bedrock.goed('{"voorstellen": ["Fris."]}')
    assert model.vraag_model(tekst.SCHEMA)("de instructie", "de vraag") == '{"voorstellen": ["Fris."]}'


def test_de_vraag_stuurt_profiel_versie_instructie_grens_en_schema_mee(bedrock):
    bedrock.goed()
    model.vraag_model(tekst.SCHEMA)("de instructie", "de vraag")

    assert bedrock.gevraagd[0]["modelId"] == PROFIEL
    assert bedrock.vraag() == {
        "anthropic_version": "bedrock-2023-05-31",
        "max_tokens": model.MAX_TOKENS,
        "system": "de instructie",
        "messages": [{"role": "user", "content": "de vraag"}],
        "output_config": {"format": {"type": "json_schema", "schema": tekst.SCHEMA}},
    }


def test_de_client_heeft_eigen_tijden_en_herhaalt_niet_zelf(bedrock):
    bedrock.goed()
    model.vraag_model(tekst.SCHEMA)("i", "v")
    (config,) = bedrock.instellingen
    assert config.read_timeout == 20.0
    assert config.connect_timeout == 5.0
    assert config.retries == {"total_max_attempts": 1}


def test_het_profiel_komt_uit_de_omgeving(bedrock, monkeypatch):
    monkeypatch.setenv("TAALMODEL", "eu.anthropic.claude-sonnet-5-5")
    bedrock.goed()
    model.vraag_model(herkennen.SCHEMA)("i", "v")
    assert bedrock.gevraagd[0]["modelId"] == "eu.anthropic.claude-sonnet-5-5"


@pytest.mark.parametrize("taalmodel", ["anthropic.claude-haiku-5-5", "us.anthropic.claude-haiku-5-5", "global.anthropic.claude-haiku-5-5"])
def test_een_profiel_buiten_de_eu_wordt_geweigerd_zonder_aanroep(bedrock, monkeypatch, taalmodel):
    monkeypatch.setenv("TAALMODEL", taalmodel)
    assert mislukt(model.vraag_model(tekst.SCHEMA)) == "geen_eu_profiel"
    assert bedrock.gevraagd == []
    assert bedrock.instellingen == []


def test_de_client_wordt_een_keer_per_opstart_gemaakt(bedrock):
    bedrock.goed()
    bedrock.goed()
    vraag = model.vraag_model(tekst.SCHEMA)
    vraag("i", "v")
    model.vraag_model(herkennen.SCHEMA)("i", "v")
    assert len(bedrock.instellingen) == 1
    assert len(bedrock.gevraagd) == 2


def test_echt_antwoord_met_de_regels_erachter(bedrock):
    """Van model tot domein: het schema van herkennen en een antwoord dat de regels doorlopen."""
    bericht = "*Wijn J Soave Classico 2023*\n18 flessen beschikbaar €10,5 pfl"
    bedrock.goed(json.dumps({
        "naam": "Soave Classico", "producent": None, "jaargang": 2023, "aantal": 18, "prijs": "10,5", "tekst": None,
    }))
    herkend = herkennen.herken(bericht, model.vraag_model(herkennen.SCHEMA))
    assert (herkend.naam, herkend.jaargang, herkend.aantal, herkend.prijs) == ("Soave Classico", 2023, 18, 1050)
    assert bedrock.vraag()["output_config"]["format"]["schema"] == herkennen.SCHEMA


def test_alleen_tekstblokken_tellen(bedrock):
    bedrock.goed(blokken=[
        {"type": "text", "text": '{"a"'}, {"type": "thinking"}, {"type": "text", "text": ": 1}"},
    ])
    assert model.vraag_model(tekst.SCHEMA)("i", "v") == '{"a": 1}'


# ---- Weigering en tokengrens ----

def test_een_weigering_is_geen_antwoord(bedrock):
    bedrock.goed('{"voorstellen": []}', stop_reason="refusal")
    assert mislukt(model.vraag_model(tekst.SCHEMA)) == "weigering"


@pytest.mark.parametrize("reden", ["max_tokens", "model_context_window_exceeded"])
def test_de_tokengrens_is_geen_antwoord(bedrock, reden):
    """Een afgebroken antwoord is halve JSON. Liever niets dan half."""
    bedrock.goed('{"voorstellen": ["Fris', stop_reason=reden)
    assert mislukt(model.vraag_model(tekst.SCHEMA)) == "tokengrens"


# ---- Fouten van Bedrock ----

def test_een_time_out_wordt_niet_herhaald(bedrock):
    """Na 20 seconden wachten is er geen tijd meer voor een tweede poging binnen de 30 van de functie."""
    bedrock.fouten.append(ReadTimeoutError(endpoint_url="https://bedrock-runtime.eu-west-1.amazonaws.com"))
    assert mislukt(model.vraag_model(tekst.SCHEMA)) == "tijd"
    assert len(bedrock.gevraagd) == 1


def test_een_time_out_van_het_model_wordt_niet_herhaald(bedrock):
    bedrock.fout("ModelTimeoutException")
    assert mislukt(model.vraag_model(tekst.SCHEMA)) == "tijd"
    assert len(bedrock.gevraagd) == 1


SNEL_VAN_DE_DIENST = [
    ("ThrottlingException", "limiet"),
    ("ServiceQuotaExceededException", "limiet"),
    ("InternalServerException", "status_InternalServerException"),
    ("ServiceUnavailableException", "status_ServiceUnavailableException"),
    ("ModelErrorException", "status_ModelErrorException"),
]


def _verbinding():
    return EndpointConnectionError(endpoint_url="https://bedrock-runtime.eu-west-1.amazonaws.com")


def _verbinden_duurt_te_lang():
    return ConnectTimeoutError(endpoint_url="https://bedrock-runtime.eu-west-1.amazonaws.com")


@pytest.mark.parametrize("code", [code for code, _ in SNEL_VAN_DE_DIENST])
def test_een_snelle_fout_van_de_dienst_wordt_een_keer_herhaald(bedrock, code):
    bedrock.fout(code)
    bedrock.goed('{"ok": true}')
    assert model.vraag_model(tekst.SCHEMA)("i", "v") == '{"ok": true}'
    assert len(bedrock.gevraagd) == 2


@pytest.mark.parametrize("code, reden", SNEL_VAN_DE_DIENST)
def test_hoogstens_een_herhaling_na_een_fout_van_de_dienst(bedrock, code, reden):
    bedrock.fout(code)
    bedrock.fout(code)
    assert mislukt(model.vraag_model(tekst.SCHEMA)) == reden
    assert len(bedrock.gevraagd) == 2


@pytest.mark.parametrize("maak_fout", [_verbinding, _verbinden_duurt_te_lang])
def test_geen_verbinding_wordt_een_keer_herhaald(bedrock, maak_fout):
    bedrock.fouten.extend([maak_fout(), None])
    bedrock.goed('{"ok": true}')
    assert model.vraag_model(tekst.SCHEMA)("i", "v") == '{"ok": true}'
    assert len(bedrock.gevraagd) == 2


@pytest.mark.parametrize("maak_fout", [_verbinding, _verbinden_duurt_te_lang])
def test_hoogstens_een_herhaling_zonder_verbinding(bedrock, maak_fout):
    bedrock.fouten.extend([maak_fout(), maak_fout()])
    assert mislukt(model.vraag_model(tekst.SCHEMA)) == "verbinding"
    assert len(bedrock.gevraagd) == 2


@pytest.mark.parametrize("code", [
    "AccessDeniedException", "ValidationException", "ResourceNotFoundException", "EenOnbekendeFout",
])
def test_een_fout_in_vraag_of_rechten_wordt_niet_herhaald(bedrock, code):
    bedrock.fout(code)
    assert mislukt(model.vraag_model(tekst.SCHEMA)) == "status_{}".format(code)
    assert len(bedrock.gevraagd) == 1


def test_geen_toegang_zegt_in_het_logboek_wat_er_waarschijnlijk_ontbreekt(bedrock, caplog):
    bedrock.fout("AccessDeniedException")
    with pytest.raises(model.ModelNietBeschikbaar):
        model.vraag_model(tekst.SCHEMA)("geheime instructie", "geheime vraag")
    assert "formulier" in caplog.text
    assert "geheime" not in caplog.text


def test_het_logboek_houdt_alleen_de_soort(bedrock, caplog):
    bedrock.fout("ValidationException")
    with pytest.raises(model.ModelNietBeschikbaar):
        model.vraag_model(tekst.SCHEMA)("geheime instructie", "geheime vraag")
    assert "geheime" not in caplog.text


# ---- Een foto meesturen (het etiket) ----

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 20


def test_een_foto_gaat_als_blok_image_voor_de_vraag_in_hetzelfde_bericht(bedrock):
    bedrock.goed('{"naam": null}')
    uit = model.vraag_model_met_foto(etiket.SCHEMA)("de instructie", "lees het etiket", JPEG, "image/jpeg")

    assert uit == '{"naam": null}'
    vraag = bedrock.vraag()
    assert vraag["system"] == "de instructie"
    assert vraag["max_tokens"] == model.MAX_TOKENS
    assert vraag["output_config"] == {"format": {"type": "json_schema", "schema": etiket.SCHEMA}}
    assert vraag["messages"] == [{
        "role": "user",
        "content": [
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": "/9j/4DAwMDAwMDAwMDAwMDAwMDAwMDAw"}},
            {"type": "text", "text": "lees het etiket"},
        ],
    }]


def test_een_foto_deelt_de_fouten_van_de_tekstvraag(bedrock):
    bedrock.goed(stop_reason="refusal")
    with pytest.raises(model.ModelNietBeschikbaar) as fout:
        model.vraag_model_met_foto(etiket.SCHEMA)("i", "v", JPEG, "image/jpeg")
    assert fout.value.reden == "weigering"


def test_een_onbekend_formaat_gaat_niet_naar_het_model(bedrock):
    with pytest.raises(ValueError):
        model.vraag_model_met_foto(etiket.SCHEMA)("i", "v", b"<svg/>", "image/svg+xml")
    assert bedrock.gevraagd == []


def test_het_logboek_houdt_geen_foto(bedrock, caplog):
    bedrock.fout("ValidationException")
    with pytest.raises(model.ModelNietBeschikbaar):
        model.vraag_model_met_foto(etiket.SCHEMA)("i", "geheime vraag", JPEG, "image/jpeg")
    assert "geheime" not in caplog.text and "/9j/" not in caplog.text
