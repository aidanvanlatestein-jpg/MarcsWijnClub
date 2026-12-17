"""functions/wijnclub/mollie.py met een nagebootste Mollie. Er gaat nooit een aanroep naar Mollie in pytest.

De opener van urllib en Secrets Manager zijn nagebootst. De sleutel in deze tests is verzonnen.
"""
import io
import json
import logging
import urllib.error

import pytest

from wijnclub import mollie

NEP_SLEUTEL = "test_nepsleutelvoordetests"


class NepAntwoord(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


class NepOpener:
    """Legt elke aanvraag vast en geeft het volgende antwoord: een dict (JSON), bytes, of een uitzondering."""

    def __init__(self, *antwoorden):
        self.antwoorden = list(antwoorden)
        self.aanvragen = []

    def open(self, aanvraag, timeout=None):
        self.aanvragen.append((aanvraag, timeout))
        antwoord = self.antwoorden.pop(0)
        if isinstance(antwoord, Exception):
            raise antwoord
        if isinstance(antwoord, dict):
            antwoord = json.dumps(antwoord).encode()
        return NepAntwoord(antwoord)


class NepSecrets:
    def __init__(self, waarde=NEP_SLEUTEL, fout=None):
        self.waarde, self.fout, self.vragen = waarde, fout, []

    def get_secret_value(self, SecretId):
        self.vragen.append(SecretId)
        if self.fout:
            raise self.fout
        return {"SecretString": self.waarde}


@pytest.fixture
def secrets(monkeypatch):
    nep = NepSecrets()
    monkeypatch.setattr(mollie.boto3, "client", lambda naam: nep)
    monkeypatch.setattr(mollie, "_sleutel", None)
    monkeypatch.setenv("MOLLIE_GEHEIM", "wijnclub/test/mollie-api-sleutel")
    monkeypatch.setenv("OMGEVING", "test")
    return nep


def opener(monkeypatch, *antwoorden):
    nep = NepOpener(*antwoorden)
    monkeypatch.setattr(mollie, "_opener", nep)
    return nep


def http_fout(code, inhoud=b'{"title": "Unprocessable Entity", "detail": "geheim detail"}'):
    return urllib.error.HTTPError("https://api.mollie.com/v2/payments", code, "fout", {}, io.BytesIO(inhoud))


BETALING = {
    "id": "tr_WDqYK6vllg", "status": "open", "amount": {"currency": "EUR", "value": "30.50"},
    "_links": {"checkout": {"href": "https://www.mollie.com/checkout/select-method/WDqYK6vllg"}},
}


def maak(**anders):
    argumenten = dict(
        bedrag=3050, omschrijving="Wijnclub, bon 01234567", redirect_url="https://d1.cloudfront.net/#/bon/b-1",
        webhook_url="https://abc.execute-api.eu-west-1.amazonaws.com/api/webhooks/mollie", idempotentie="b-1#1",
    )
    argumenten.update(anders)
    return mollie.maak_betaling(**argumenten)


def test_een_betaling_aanmaken(monkeypatch, secrets):
    nep = opener(monkeypatch, BETALING)
    assert maak() == ("tr_WDqYK6vllg", "https://www.mollie.com/checkout/select-method/WDqYK6vllg")
    aanvraag, timeout = nep.aanvragen[0]
    assert (aanvraag.get_method(), aanvraag.full_url, timeout) == ("POST", "https://api.mollie.com/v2/payments", 5)
    assert json.loads(aanvraag.data) == {
        "amount": {"currency": "EUR", "value": "30.50"},
        "description": "Wijnclub, bon 01234567",
        "redirectUrl": "https://d1.cloudfront.net/#/bon/b-1",
        "webhookUrl": "https://abc.execute-api.eu-west-1.amazonaws.com/api/webhooks/mollie",
        "method": "ideal",
    }
    assert aanvraag.get_header("Authorization") == "Bearer " + NEP_SLEUTEL
    assert aanvraag.get_header("Idempotency-key") == "b-1#1"
    assert aanvraag.get_header("Content-type") == "application/json"


def test_de_sleutel_wordt_een_keer_per_opstart_gelezen(monkeypatch, secrets):
    opener(monkeypatch, BETALING, BETALING)
    maak()
    maak()
    assert secrets.vragen == ["wijnclub/test/mollie-api-sleutel"]


@pytest.mark.parametrize("omgeving, sleutel", [("test", "live_echtgeld"), ("prod", "test_nep"), ("", "test_nep"), ("test", "")])
def test_een_verkeerde_sleutel_voor_de_omgeving_gaat_niet_naar_mollie(monkeypatch, secrets, omgeving, sleutel):
    monkeypatch.setenv("OMGEVING", omgeving)
    secrets.waarde = sleutel
    nep = opener(monkeypatch)
    with pytest.raises(mollie.MollieFout):
        maak()
    assert nep.aanvragen == []


def test_zonder_sleutel_geen_aanroep(monkeypatch, secrets):
    secrets.fout = RuntimeError("ResourceNotFoundException")
    nep = opener(monkeypatch)
    with pytest.raises(mollie.MollieFout) as fout:
        maak()
    assert fout.value.soort == "geen_sleutel"
    assert nep.aanvragen == []


def test_een_time_out_is_een_fout_zonder_herhaling(monkeypatch, secrets):
    nep = opener(monkeypatch, TimeoutError("te traag"))
    with pytest.raises(mollie.MollieFout) as fout:
        maak()
    assert fout.value.soort == "verbinding"
    assert len(nep.aanvragen) == 1


def test_geen_verbinding_is_een_fout(monkeypatch, secrets):
    opener(monkeypatch, urllib.error.URLError("geen netwerk"))
    with pytest.raises(mollie.MollieFout):
        maak()


def test_een_fout_van_mollie_logt_alleen_status_en_titel(monkeypatch, secrets, caplog):
    opener(monkeypatch, http_fout(422))
    with caplog.at_level(logging.INFO):
        with pytest.raises(mollie.MollieFout) as fout:
            maak()
    assert fout.value.soort == "status_422"
    assert "422 Unprocessable Entity" in caplog.text
    assert "geheim detail" not in caplog.text
    assert NEP_SLEUTEL not in caplog.text


def test_een_fout_zonder_json_logt_alleen_de_status(monkeypatch, secrets, caplog):
    opener(monkeypatch, http_fout(500, b"<html>"))
    with caplog.at_level(logging.INFO):
        with pytest.raises(mollie.MollieFout):
            maak()
    assert "status 500" in caplog.text


@pytest.mark.parametrize("antwoord", [
    b"geen json",
    b"[]",
    {**BETALING, "id": "../../ergens"},
    {**BETALING, "_links": {}},
    {**BETALING, "_links": {"checkout": {"href": "http://onveilig.example"}}},
])
def test_een_vreemd_antwoord_is_een_fout(monkeypatch, secrets, antwoord):
    opener(monkeypatch, antwoord)
    with pytest.raises(mollie.MollieFout):
        maak()


def test_een_betaling_ophalen(monkeypatch, secrets):
    nep = opener(monkeypatch, {**BETALING, "status": "paid", "amountRefunded": {"currency": "EUR", "value": "0.00"}})
    assert mollie.haal_betaling("tr_WDqYK6vllg") == mollie.Betaling(status="paid", terugbetaald=False)
    aanvraag, timeout = nep.aanvragen[0]
    assert (aanvraag.get_method(), aanvraag.full_url, aanvraag.data, timeout) == (
        "GET", "https://api.mollie.com/v2/payments/tr_WDqYK6vllg", None, 5,
    )


@pytest.mark.parametrize("terug, verwacht", [("30.50", True), ("10.00", False), (None, False)])
def test_alleen_een_volledige_terugbetaling_telt(monkeypatch, secrets, terug, verwacht):
    betaling = {**BETALING, "status": "paid"}
    if terug:
        betaling["amountRefunded"] = {"currency": "EUR", "value": terug}
    opener(monkeypatch, betaling)
    assert mollie.haal_betaling("tr_WDqYK6vllg").terugbetaald is verwacht


@pytest.mark.parametrize("betaling_id", [
    "tr_", "tr_abc/../../x", "https://ergens.example/tr_1", "tr_" + "a" * 33, "re_abc", "tr_abc?x=1", "", None, 12,
])
def test_een_id_met_een_verkeerd_patroon_gaat_nooit_naar_mollie(monkeypatch, secrets, betaling_id):
    # SSRF: een id uit een melding van buiten komt pas in het pad als hij aan het patroon voldoet.
    nep = opener(monkeypatch)
    with pytest.raises(mollie.MollieFout) as fout:
        mollie.haal_betaling(betaling_id)
    assert fout.value.soort == "ongeldig_id"
    assert nep.aanvragen == []
    assert secrets.vragen == []


def test_een_vreemde_status_is_een_fout(monkeypatch, secrets):
    opener(monkeypatch, {**BETALING, "status": "Paid<script>"})
    with pytest.raises(mollie.MollieFout):
        mollie.haal_betaling("tr_WDqYK6vllg")


def test_alleen_de_vaste_adressen(monkeypatch, secrets):
    nep = opener(monkeypatch)
    with pytest.raises(mollie.MollieFout) as fout:
        mollie._vraag("GET", "https://api.mollie.com.ergens.example/v2/payments")
    assert fout.value.soort == "ander_adres"
    assert nep.aanvragen == []


def test_een_omleiding_wordt_niet_gevolgd():
    # Zo gaat de sleutel nooit mee naar een ander adres.
    assert mollie._GeenOmleiding().redirect_request(None, None, 302, "Found", {}, "https://ergens.example") is None
    assert any(isinstance(h, mollie._GeenOmleiding) for h in mollie._opener.handlers)
