"""De route naar het web (zoeken.py), met een nagebootste client. Er gaat niets naar AWS of naar het web."""
import json
from types import SimpleNamespace

import pytest
from botocore.exceptions import ClientError, ReadTimeoutError

from wijnclub import zoeken


class Client:
    """Een client met `invoke_web_search`, zoals een boto3 die de API kent."""

    def __init__(self, antwoorden):
        self.antwoorden = dict(antwoorden)
        self.gevraagd = []

    def invoke_web_search(self, **argumenten):
        self.gevraagd.append(argumenten)
        uit = self.antwoorden[argumenten["searchQuery"]]
        if isinstance(uit, Exception):
            raise uit
        return uit


def fout(code):
    return ClientError({"Error": {"Code": code, "Message": "intern detail"}}, "InvokeWebSearch")


@pytest.fixture
def met_client(monkeypatch):
    def zet(client):
        monkeypatch.setattr(zoeken, "_client", client)
        return client

    return zet


def test_elke_zoekvraag_gaat_naar_het_ene_gereedschap_en_de_resultaten_komen_in_volgorde(met_client):
    client = met_client(Client({
        "een": {"results": [{"url": "https://a.example/", "text": "a"}]},
        "twee": {"results": [{"url": "https://b.example/", "text": "b"}, {"url": "https://c.example/", "text": "c"}]},
    }))
    uit = zoeken.zoek(["een", "twee"], 5)
    assert [r["url"] for r in uit] == ["https://a.example/", "https://b.example/", "https://c.example/"]
    assert sorted(client.gevraagd, key=lambda a: a["searchQuery"]) == [
        {"webSearchId": "web-search.v1", "searchQuery": "een", "maxResults": 5},
        {"webSearchId": "web-search.v1", "searchQuery": "twee", "maxResults": 5},
    ]


def test_zonder_zoekvragen_wordt_er_niet_gezocht(met_client):
    client = met_client(Client({}))
    assert zoeken.zoek([], 5) == []
    assert client.gevraagd == []


def test_een_mislukte_zoekvraag_houdt_de_andere_niet_tegen(met_client):
    met_client(Client({"een": fout("ThrottlingException"), "twee": {"results": [{"url": "https://b.example/", "text": "b"}]}}))
    assert [r["url"] for r in zoeken.zoek(["een", "twee"], 5)] == ["https://b.example/"]


@pytest.mark.parametrize("oorzaak, reden", [
    (fout("AccessDeniedException"), "status_AccessDeniedException"),
    (fout("ServiceUnavailableException"), "status_ServiceUnavailableException"),
    (ReadTimeoutError(endpoint_url="https://voorbeeld.invalid"), "ReadTimeoutError"),
])
def test_lukt_geen_enkele_zoekvraag_dan_is_zoeken_niet_beschikbaar(met_client, oorzaak, reden):
    met_client(Client({"een": oorzaak, "twee": oorzaak}))
    with pytest.raises(zoeken.ZoekenNietBeschikbaar) as gevangen:
        zoeken.zoek(["een", "twee"], 5)
    assert gevangen.value.reden == reden
    # De reden is een soort fout, nooit de melding van de dienst.
    assert "intern detail" not in str(gevangen.value)


@pytest.mark.parametrize("antwoord", [{}, {"results": None}, {"results": "tekst"}])
def test_een_antwoord_zonder_lijst_geeft_geen_resultaten(met_client, antwoord):
    met_client(Client({"een": antwoord}))
    assert zoeken.zoek(["een"], 5) == []


# ---- Een boto3 die de API nog niet kent: dezelfde aanvraag, zelf ondertekend ----

class OudeClient:
    """Een client zonder `invoke_web_search`, met het adres en de naam van de dienst."""

    meta = SimpleNamespace(
        endpoint_url="https://bedrock-agentcore.eu-west-1.amazonaws.com",
        region_name="eu-west-1",
        service_model=SimpleNamespace(signing_name="bedrock-agentcore"),
    )


@pytest.fixture
def verstuurd(monkeypatch, met_client):
    """Vangt de ondertekende aanvraag en geeft het antwoord dat de test kiest."""
    stand = SimpleNamespace(aanvragen=[], status=200, inhoud=json.dumps({"results": [{"url": "https://a.example/", "text": "a"}]}).encode())

    class Sessie:
        def __init__(self, timeout=None):
            stand.timeout = timeout

        def send(self, aanvraag):
            stand.aanvragen.append(aanvraag)
            return SimpleNamespace(status_code=stand.status, content=stand.inhoud)

    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "verzonnen")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "verzonnen")
    monkeypatch.delenv("AWS_SESSION_TOKEN", raising=False)
    monkeypatch.delenv("AWS_PROFILE", raising=False)
    monkeypatch.setattr(zoeken, "URLLib3Session", Sessie)
    met_client(OudeClient())
    return stand


def test_zonder_de_methode_gaat_een_ondertekende_post_naar_het_vaste_pad(verstuurd):
    uit = zoeken.zoek(["Domaine Voorbeeld wine"], 5)
    assert [r["url"] for r in uit] == ["https://a.example/"]
    (aanvraag,) = verstuurd.aanvragen
    assert aanvraag.method == "POST"
    assert aanvraag.url == "https://bedrock-agentcore.eu-west-1.amazonaws.com/web-search/web-search.v1/invoke"
    assert json.loads(aanvraag.body) == {"searchQuery": "Domaine Voorbeeld wine", "maxResults": 5}
    assert "/eu-west-1/bedrock-agentcore/aws4_request" in aanvraag.headers["Authorization"]
    assert verstuurd.timeout == (zoeken.VERBINDEN, zoeken.TIJDSLIMIET)


@pytest.mark.parametrize("status, inhoud, reden", [
    (403, b"{}", "status_403"),
    (200, b"geen json", "JSONDecodeError"),
    (200, b"[]", "geen_json"),
    (200, b"x" * (zoeken.MAX_ANTWOORD + 1), "te_groot"),
])
def test_een_vreemd_antwoord_op_de_ondertekende_aanvraag(verstuurd, status, inhoud, reden):
    verstuurd.status, verstuurd.inhoud = status, inhoud
    with pytest.raises(zoeken.ZoekenNietBeschikbaar) as gevangen:
        zoeken.zoek(["een"], 5)
    assert gevangen.value.reden == reden
