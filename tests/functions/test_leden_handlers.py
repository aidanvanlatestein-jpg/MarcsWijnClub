"""De handlers leden en profiel, met de Stubber van botocore voor Cognito en SES en de tabel `leden` in het geheugen.

Er gaat niets naar AWS en er wordt geen mail verstuurd. Alleen verzonnen leden: lid-1, Lid 1, lid-1@voorbeeld.nl.
"""
import json
import logging

import boto3
import pytest
from botocore.stub import ANY, Stubber

from wijnclub import gebruikers, opslag
from wijnclub.domein import leden as domein
from wijnclub.handlers import leden, profiel

POOL = "eu-west-1_voorbeeld"
AFZENDER = "noreply@voorbeeld.nl"
SITE = "https://d1234.cloudfront.net"
ADRES = {"straat": "Voorbeeldstraat 1", "postcode": "1234 AB", "plaats": "Roermond"}
SUB = "11111111-2222-3333-4444-555555555555"


def aanvraag(route, inhoud=None, groepen="[beheer]", sub="beheer-1", lid_id=None):
    claims = {"sub": sub}
    if groepen is not None:
        claims["cognito:groups"] = groepen
    event = {"routeKey": route, "requestContext": {"authorizer": {"jwt": {"claims": claims}}}}
    if inhoud is not None:
        event["body"] = inhoud if isinstance(inhoud, str) else json.dumps(inhoud)
    if lid_id is not None:
        event["pathParameters"] = {"lidId": lid_id}
    return event


def body(uit):
    return json.loads(uit["body"])


class Tabel:
    """De tabel `leden` in het geheugen, met de voorwaarden zoals de regels ze vragen."""

    def __init__(self):
        self.rijen = {}
        self.kapot = False

    def lees_lid(self, lid_id):
        rij = self.rijen.get(lid_id)
        return dict(rij) if rij else None

    def alle_leden(self):
        return [dict(rij) for rij in self.rijen.values()]

    def schrijf_lid(self, argumenten):
        if self.kapot:
            raise RuntimeError("tabel weg")
        item = argumenten["Item"]
        assert argumenten["ConditionExpression"] == "attribute_not_exists(lidId)"
        if item["lidId"] in self.rijen:
            return False
        self.rijen[item["lidId"]] = dict(item)
        return True

    def werk_lid_bij(self, argumenten):
        lid_id = argumenten["Key"]["lidId"]
        rij = self.rijen.get(lid_id)
        voorwaarde = argumenten["ConditionExpression"]
        if rij is None or ("attribute_not_exists(eersteLoginOp)" in voorwaarde and "eersteLoginOp" in rij):
            return None
        namen = argumenten.get("ExpressionAttributeNames", {})
        waarden = argumenten.get("ExpressionAttributeValues", {})
        for deel in argumenten["UpdateExpression"].split(" REMOVE "):
            if deel.startswith("REMOVE "):
                deel = deel[len("REMOVE "):]
                for naam in deel.split(", "):
                    rij.pop(namen.get(naam, naam), None)
            elif deel.startswith("SET "):
                for toewijzing in deel[len("SET "):].split(", "):
                    naam, waarde = toewijzing.split(" = ")
                    rij[namen.get(naam, naam)] = waarden[waarde]
            else:
                for naam in deel.split(", "):
                    rij.pop(namen.get(naam, naam), None)
        return dict(rij)

    def verwijder_lid(self, lid_id):
        self.rijen.pop(lid_id, None)

    def verwijder_rijen_van_lid(self, naam, lid_id):
        return 0


@pytest.fixture
def tabel(monkeypatch):
    t = Tabel()
    for naam in ("lees_lid", "alle_leden", "schrijf_lid", "werk_lid_bij", "verwijder_lid", "verwijder_rijen_van_lid"):
        monkeypatch.setattr(opslag, naam, getattr(t, naam))
    return t


@pytest.fixture
def aws(monkeypatch):
    """Cognito en SES met de Stubber: elke aanroep moet vooraf verwacht zijn, en de test controleert dat ze allemaal kwamen."""
    for sleutel, waarde in (("AWS_ACCESS_KEY_ID", "nep"), ("AWS_SECRET_ACCESS_KEY", "nep"), ("AWS_DEFAULT_REGION", "eu-west-1")):
        monkeypatch.setenv(sleutel, waarde)
    monkeypatch.setenv("USER_POOL_ID", POOL)
    monkeypatch.setenv("AFZENDER_EMAIL", AFZENDER)
    monkeypatch.setattr(gebruikers, "_site_adres", SITE)
    cognito = boto3.client("cognito-idp", region_name="eu-west-1")
    ses = boto3.client("sesv2", region_name="eu-west-1")
    monkeypatch.setattr(gebruikers, "_cognito", cognito)
    monkeypatch.setattr(gebruikers, "_ses", ses)
    with Stubber(cognito) as c, Stubber(ses) as s:
        yield c, s
        c.assert_no_pending_responses()
        s.assert_no_pending_responses()


def verwacht_aanmaken(cognito, email="lid-1@voorbeeld.nl"):
    cognito.add_response(
        "admin_create_user",
        {"User": {"Username": SUB, "Attributes": [{"Name": "sub", "Value": SUB}, {"Name": "email", "Value": email}]}},
        {
            "UserPoolId": POOL,
            "Username": email,
            "UserAttributes": [{"Name": "email", "Value": email}, {"Name": "email_verified", "Value": "true"}],
            "MessageAction": "SUPPRESS",
        },
    )


def verwacht_mail(ses, naar="lid-1@voorbeeld.nl"):
    ses.add_response(
        "send_email", {"MessageId": "m-1"},
        {"FromEmailAddress": AFZENDER, "Destination": {"ToAddresses": [naar]}, "Content": ANY},
    )


UITNODIGING = {"naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "volwassen": True}


# ---- Alleen beheer (punt C3) ----

@pytest.mark.parametrize("route", sorted(leden.ROUTES))
@pytest.mark.parametrize("groepen", [None, "[leden]", "[]"])
def test_elke_route_alleen_voor_beheer(tabel, aws, route, groepen):
    uit = leden.handler(aanvraag(route, UITNODIGING, groepen=groepen, lid_id="lid-1"), None)
    assert uit["statusCode"] == 403
    assert body(uit)["fout"] == "geen_toegang"
    assert tabel.rijen == {}


def test_zonder_token(tabel):
    assert leden.handler({"routeKey": "GET /api/beheer/leden"}, None)["statusCode"] == 401
    assert profiel.handler({"routeKey": "GET /api/mijn/profiel"}, None)["statusCode"] == 401


# ---- Uitnodigen ----

def test_uitnodigen_maakt_gebruiker_rij_en_mail(tabel, aws, caplog):
    cognito, ses = aws
    verwacht_aanmaken(cognito)
    verwacht_mail(ses)
    caplog.set_level(logging.INFO)
    uit = leden.handler(aanvraag("POST /api/beheer/leden", {**UITNODIGING, "adres": ADRES}), None)
    assert uit["statusCode"] == 201
    assert body(uit)["uitnodigingVerstuurd"] is True
    assert body(uit)["lidId"] == SUB
    assert "adres" not in body(uit) and body(uit)["heeftAdres"] is True
    rij = tabel.rijen[SUB]
    assert rij["volwassenVolgensMarc"] is True and rij["adres"] == ADRES and rij["uitgenodigdOp"]
    # Geen naam, e-mailadres of adres in het logboek.
    for verboden in ("lid-1@voorbeeld.nl", "Lid 1", "Voorbeeldstraat"):
        assert verboden not in caplog.text


def test_de_mail_heeft_de_link_en_gaat_vanaf_de_afzender(tabel, aws, monkeypatch):
    cognito, _ = aws
    verwacht_aanmaken(cognito)
    verstuurd = []
    monkeypatch.setattr(gebruikers, "stuur_mail", lambda naar, onderwerp, tekst: verstuurd.append((naar, onderwerp, tekst)))
    leden.handler(aanvraag("POST /api/beheer/leden", UITNODIGING), None)
    ((naar, onderwerp, tekst),) = verstuurd
    assert naar == "lid-1@voorbeeld.nl"
    assert SITE in tekst and "code" in tekst


def test_een_lid_dat_al_bestaat(tabel, aws):
    cognito, _ = aws
    cognito.add_client_error("admin_create_user", service_error_code="UsernameExistsException")
    uit = leden.handler(aanvraag("POST /api/beheer/leden", UITNODIGING), None)
    assert uit["statusCode"] == 409
    assert body(uit)["fout"] == "al_lid"
    assert tabel.rijen == {}


@pytest.mark.parametrize("inhoud", [
    {**UITNODIGING, "volwassen": False}, {**UITNODIGING, "email": "geen-adres"}, {**UITNODIGING, "naam": ""}, "geen json", [],
])
def test_een_ongeldige_uitnodiging(tabel, aws, inhoud):
    uit = leden.handler(aanvraag("POST /api/beheer/leden", inhoud), None)
    assert uit["statusCode"] == 400
    assert body(uit)["fout"] == "ongeldig_lid"


@pytest.mark.parametrize("hoe", ["bestaat", "kapot"])
def test_schrijven_van_de_rij_mislukt_en_de_gebruiker_gaat_weer_weg(tabel, aws, hoe):
    cognito, _ = aws
    verwacht_aanmaken(cognito)
    if hoe == "bestaat":
        tabel.rijen[SUB] = {"lidId": SUB}
    else:
        tabel.kapot = True
    cognito.add_response("admin_user_global_sign_out", {}, {"UserPoolId": POOL, "Username": SUB})
    cognito.add_response("admin_delete_user", {}, {"UserPoolId": POOL, "Username": SUB})
    uit = leden.handler(aanvraag("POST /api/beheer/leden", UITNODIGING), None)
    assert uit["statusCode"] == 500
    assert body(uit) == {"fout": "fout", "bericht": "Er ging iets mis. Probeer het opnieuw."}


def test_de_mail_mislukt_en_toch_201(tabel, aws):
    cognito, ses = aws
    verwacht_aanmaken(cognito)
    ses.add_client_error("send_email", service_error_code="MessageRejected")
    uit = leden.handler(aanvraag("POST /api/beheer/leden", UITNODIGING), None)
    assert uit["statusCode"] == 201
    assert body(uit)["uitnodigingVerstuurd"] is False
    assert SUB in tabel.rijen


def test_zonder_site_adres_geen_mail(tabel, aws, monkeypatch):
    cognito, _ = aws
    monkeypatch.setattr(gebruikers, "_site_adres", None)
    monkeypatch.delenv("SITE_ADRES_PARAMETER", raising=False)
    verwacht_aanmaken(cognito)
    uit = leden.handler(aanvraag("POST /api/beheer/leden", UITNODIGING), None)
    assert uit["statusCode"] == 201
    assert body(uit)["uitnodigingVerstuurd"] is False


def test_opnieuw_uitnodigen(tabel, aws):
    _, ses = aws
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "uitgenodigdOp": "2026-12-01T10:00:00Z"}
    verwacht_mail(ses)
    uit = leden.handler(aanvraag("POST /api/beheer/leden/{lidId}/uitnodiging", lid_id="lid-1"), None)
    assert uit["statusCode"] == 200
    assert body(uit)["uitnodigingVerstuurd"] is True
    assert tabel.rijen["lid-1"]["uitgenodigdOp"] > "2026-12-01T10:00:00Z"


def test_opnieuw_uitnodigen_van_een_onbekend_lid(tabel, aws):
    uit = leden.handler(aanvraag("POST /api/beheer/leden/{lidId}/uitnodiging", lid_id="lid-9"), None)
    assert uit["statusCode"] == 404


# ---- Bijhouden ----

def test_de_lijst_zonder_adressen(tabel, aws):
    tabel.rijen["lid-2"] = {"lidId": "lid-2", "naam": "Lid 2", "email": "lid-2@voorbeeld.nl", "eersteLoginOp": "2026-12-02T10:00:00Z"}
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "adres": ADRES}
    uit = leden.handler(aanvraag("GET /api/beheer/leden"), None)
    assert uit["statusCode"] == 200
    lijst = body(uit)["leden"]
    assert [lid["lidId"] for lid in lijst] == ["lid-1", "lid-2"]
    assert [lid["ingelogd"] for lid in lijst] == [False, True]
    assert "Voorbeeldstraat" not in uit["body"]


def test_adres_zetten_en_wissen(tabel, aws):
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl"}
    uit = leden.handler(aanvraag("PUT /api/beheer/leden/{lidId}/adres", {"adres": {**ADRES, "postcode": "1234ab"}}, lid_id="lid-1"), None)
    assert uit["statusCode"] == 200 and body(uit)["heeftAdres"] is True
    assert tabel.rijen["lid-1"]["adres"] == ADRES
    uit = leden.handler(aanvraag("PUT /api/beheer/leden/{lidId}/adres", {"adres": None}, lid_id="lid-1"), None)
    assert body(uit)["heeftAdres"] is False and "adres" not in tabel.rijen["lid-1"]


def test_adres_van_een_onbekend_lid_en_een_fout_adres(tabel, aws):
    uit = leden.handler(aanvraag("PUT /api/beheer/leden/{lidId}/adres", {"adres": ADRES}, lid_id="lid-9"), None)
    assert uit["statusCode"] == 404
    uit = leden.handler(aanvraag("PUT /api/beheer/leden/{lidId}/adres", {"adres": {**ADRES, "postcode": "12"}}, lid_id="lid-9"), None)
    assert uit["statusCode"] == 400 and body(uit)["fout"] == "ongeldig_adres"
    assert "Voorbeeldstraat" not in uit["body"]


# ---- Verwijderen ----

def verwacht_groepen(cognito, groepen, lid_id="lid-1"):
    cognito.add_response(
        "admin_list_groups_for_user", {"Groups": [{"GroupName": g} for g in groepen]}, {"UserPoolId": POOL, "Username": lid_id}
    )


def test_verwijderen_eerst_de_toegang_dan_de_rij(tabel, aws):
    cognito, _ = aws
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1"}
    verwacht_groepen(cognito, [])
    cognito.add_response("admin_user_global_sign_out", {}, {"UserPoolId": POOL, "Username": "lid-1"})
    cognito.add_response("admin_delete_user", {}, {"UserPoolId": POOL, "Username": "lid-1"})
    uit = leden.handler(aanvraag("DELETE /api/beheer/leden/{lidId}", lid_id="lid-1"), None)
    assert uit["statusCode"] == 200 and body(uit) == {"lidId": "lid-1"}
    assert tabel.rijen == {}


def test_een_lid_van_beheer_verwijder_je_niet(tabel, aws):
    cognito, _ = aws
    tabel.rijen["beheer-1"] = {"lidId": "beheer-1"}
    verwacht_groepen(cognito, ["beheer"], lid_id="beheer-1")
    uit = leden.handler(aanvraag("DELETE /api/beheer/leden/{lidId}", lid_id="beheer-1"), None)
    assert uit["statusCode"] == 409 and body(uit)["fout"] == "lid_is_beheer"
    assert "beheer-1" in tabel.rijen


def test_verwijderen_stopt_halverwege_en_draait_opnieuw(tabel, aws):
    cognito, _ = aws
    tabel.rijen["lid-1"] = {"lidId": "lid-1"}
    # Eerste keer: uitloggen lukt, verwijderen in Cognito valt om. De rij blijft staan.
    verwacht_groepen(cognito, [])
    cognito.add_response("admin_user_global_sign_out", {}, {"UserPoolId": POOL, "Username": "lid-1"})
    cognito.add_client_error("admin_delete_user", service_error_code="InternalErrorException")
    uit = leden.handler(aanvraag("DELETE /api/beheer/leden/{lidId}", lid_id="lid-1"), None)
    assert uit["statusCode"] == 500
    assert "lid-1" in tabel.rijen
    # Tweede keer: de gebruiker is er (deels) niet meer; dat telt als gelukt.
    cognito.add_client_error("admin_list_groups_for_user", service_error_code="UserNotFoundException")
    cognito.add_client_error("admin_user_global_sign_out", service_error_code="UserNotFoundException")
    cognito.add_response("admin_delete_user", {}, {"UserPoolId": POOL, "Username": "lid-1"})
    uit = leden.handler(aanvraag("DELETE /api/beheer/leden/{lidId}", lid_id="lid-1"), None)
    assert uit["statusCode"] == 200
    assert tabel.rijen == {}
    # Derde keer: alles is al weg, en het gaat nog steeds goed.
    cognito.add_client_error("admin_list_groups_for_user", service_error_code="UserNotFoundException")
    cognito.add_client_error("admin_user_global_sign_out", service_error_code="UserNotFoundException")
    cognito.add_client_error("admin_delete_user", service_error_code="UserNotFoundException")
    assert leden.handler(aanvraag("DELETE /api/beheer/leden/{lidId}", lid_id="lid-1"), None)["statusCode"] == 200


def test_onbekende_route(tabel, aws):
    assert leden.handler(aanvraag("PATCH /api/beheer/leden"), None)["statusCode"] == 404


# ---- Het profiel ----

def lid_aanvraag(route, inhoud=None, sub="lid-1"):
    return aanvraag(route, inhoud, groepen=None, sub=sub)


def test_profiel_zonder_rij_is_geen_lid(tabel):
    for route, inhoud in (("GET /api/mijn/profiel", None), ("PUT /api/mijn/profiel", {"naam": "Lid 1"})):
        uit = profiel.handler(lid_aanvraag(route, inhoud), None)
        assert uit["statusCode"] == 403
        assert body(uit)["fout"] == "geen_lid"


def test_eerste_login_wordt_maar_een_keer_gezet(tabel, monkeypatch):
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "adres": ADRES}
    uit = profiel.handler(lid_aanvraag("GET /api/mijn/profiel"), None)
    assert uit["statusCode"] == 200
    assert body(uit)["adres"] == ADRES and body(uit)["magBestellen"] is False
    eerste = tabel.rijen["lid-1"]["eersteLoginOp"]
    monkeypatch.setattr(profiel.tijd, "iso", lambda moment: "2099-01-01T00:00:00Z")
    profiel.handler(lid_aanvraag("GET /api/mijn/profiel"), None)
    assert tabel.rijen["lid-1"]["eersteLoginOp"] == eerste


def test_het_lid_komt_uit_het_token(tabel):
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl"}
    tabel.rijen["lid-2"] = {"lidId": "lid-2", "naam": "Lid 2", "email": "lid-2@voorbeeld.nl"}
    event = lid_aanvraag("GET /api/mijn/profiel", sub="lid-2")
    event["pathParameters"] = {"lidId": "lid-1"}
    assert body(profiel.handler(event, None))["lidId"] == "lid-2"


def test_bevestigen_van_18_jaar(tabel, caplog):
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl"}
    caplog.set_level(logging.INFO)
    uit = profiel.handler(lid_aanvraag("PUT /api/mijn/profiel", {"volwassen": True, "voorwaardenVersie": domein.VOORWAARDEN_VERSIE}), None)
    assert uit["statusCode"] == 200
    assert body(uit)["magBestellen"] is True
    rij = tabel.rijen["lid-1"]
    assert rij["voorwaardenVersie"] == domein.VOORWAARDEN_VERSIE and rij["volwassenBevestigdOp"] == rij["voorwaardenGeaccepteerdOp"]
    assert "volwassenBevestigdOp" in caplog.text


def test_nee_bij_18_jaar_verandert_niets(tabel):
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl"}
    uit = profiel.handler(lid_aanvraag("PUT /api/mijn/profiel", {"volwassen": False}), None)
    assert uit["statusCode"] == 200 and body(uit)["magBestellen"] is False
    assert tabel.rijen["lid-1"] == {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl"}


@pytest.mark.parametrize("inhoud", [
    {"email": "ander@voorbeeld.nl"}, {"volwassenVolgensMarc": True}, {"eersteLoginOp": "2026-01-01T00:00:00Z"},
    {"volwassen": True, "voorwaardenVersie": "2020-01-01"}, "geen json",
])
def test_een_ongeldig_profiel(tabel, inhoud):
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl"}
    uit = profiel.handler(lid_aanvraag("PUT /api/mijn/profiel", inhoud), None)
    assert uit["statusCode"] == 400 and body(uit)["fout"] == "ongeldig_profiel"
    assert tabel.rijen["lid-1"]["email"] == "lid-1@voorbeeld.nl"


def test_logboek_van_het_profiel_zonder_waarden(tabel, caplog):
    tabel.rijen["lid-1"] = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl"}
    caplog.set_level(logging.INFO)
    profiel.handler(lid_aanvraag("PUT /api/mijn/profiel", {"adres": ADRES, "telefoon": "+31 6 00000000"}), None)
    assert "adres" in caplog.text and "telefoon" in caplog.text
    assert "Voorbeeldstraat" not in caplog.text and "00000000" not in caplog.text


def test_een_storing_geeft_een_algemene_fout(monkeypatch):
    def kapot(lid_id):
        raise RuntimeError("tabel weg: /var/task/wijnclub")

    monkeypatch.setattr(opslag, "lees_lid", kapot)
    uit = profiel.handler(lid_aanvraag("GET /api/mijn/profiel"), None)
    assert uit["statusCode"] == 500 and "/var/task" not in uit["body"]


# ---- Het adres van de site uit SSM ----

@pytest.fixture
def nep_ssm(monkeypatch):
    for sleutel, waarde in (("AWS_ACCESS_KEY_ID", "nep"), ("AWS_SECRET_ACCESS_KEY", "nep"), ("AWS_DEFAULT_REGION", "eu-west-1")):
        monkeypatch.setenv(sleutel, waarde)
    monkeypatch.setenv("SITE_ADRES_PARAMETER", "/wijnclub/test/site-adres")
    monkeypatch.setattr(gebruikers, "_site_adres", None)
    client = boto3.client("ssm", region_name="eu-west-1")
    monkeypatch.setattr(gebruikers, "_ssm", client)
    with Stubber(client) as stub:
        yield stub
        stub.assert_no_pending_responses()


def _parameter(waarde):
    return {"Parameter": {"Name": "/wijnclub/test/site-adres", "Type": "String", "Value": waarde}}


def test_site_adres_een_keer_uit_ssm(nep_ssm):
    nep_ssm.add_response("get_parameter", _parameter(SITE + "/"), {"Name": "/wijnclub/test/site-adres"})
    assert gebruikers.site_adres() == SITE
    # De tweede keer uit het geheugen: de Stubber heeft maar één antwoord.
    assert gebruikers.site_adres() == SITE


def test_site_adres_leeg_als_ssm_faalt_en_later_opnieuw(nep_ssm):
    nep_ssm.add_client_error("get_parameter", "ParameterNotFound")
    assert gebruikers.site_adres() == ""
    nep_ssm.add_response("get_parameter", _parameter(SITE), {"Name": "/wijnclub/test/site-adres"})
    assert gebruikers.site_adres() == SITE


def test_site_adres_zonder_https_telt_niet(nep_ssm):
    nep_ssm.add_response("get_parameter", _parameter("http://d1234.cloudfront.net"), {"Name": "/wijnclub/test/site-adres"})
    assert gebruikers.site_adres() == ""
