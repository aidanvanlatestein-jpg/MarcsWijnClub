"""Bestellen, betalen, de melding van Mollie en verlopen: de handlers tegen DynamoDB en SSM in het geheugen (moto).

Mollie is nagebootst (`NepMollie`): er gaat nooit een aanroep naar Mollie, en er wordt nooit echt betaald. De leden zijn
verzonnen. Gelijktijdigheid is nagespeeld zoals in test_transacties.py.
"""
import json
import logging
from datetime import datetime, timedelta, timezone

import boto3
import pytest

from wijnclub import gebruikers, mollie, opslag
from wijnclub.domein import tijd
from wijnclub.handlers import beheer_lijsten, bestellen, bestellingen, betalen, mollie_melding, verlopen

NU = datetime(2026, 12, 15, 19, 0, tzinfo=timezone.utc)
SITE = "https://d111111abcdef8.cloudfront.net"
LEVERING = {
    "brengen": {"van": "2026-12-17T17:00:00Z", "tot": "2026-12-17T19:00:00Z"},
    "halen": {"van": "2026-12-19T09:00:00Z", "tot": "2026-12-19T12:00:00Z", "waar": "Bij Marc"},
}
# Verzonnen gegevens; ze mogen nergens in het logboek komen.
NAAM, EMAIL, STRAAT = "Voorbeeld Lid", "lid-1@voorbeeld.invalid", "Voorbeeldstraat 1"


class NepMollie:
    """Mollie in het geheugen: betalingen met een status, en dezelfde Idempotency-Key geeft dezelfde betaling."""

    def __init__(self):
        self.betalingen = {}
        self.sleutels = {}
        self.aangemaakt = []
        self.opgehaald = []
        self.kapot = False

    def maak_betaling(self, *, bedrag, omschrijving, redirect_url, webhook_url, idempotentie):
        if self.kapot:
            raise mollie.MollieFout("verbinding")
        self.aangemaakt.append({"bedrag": bedrag, "omschrijving": omschrijving, "redirect": redirect_url, "webhook": webhook_url,
                                "sleutel": idempotentie})
        if idempotentie not in self.sleutels:
            betaling_id = "tr_nep{}".format(len(self.betalingen) + 1)
            self.sleutels[idempotentie] = betaling_id
            self.betalingen[betaling_id] = mollie.Betaling(status="open", terugbetaald=False)
        betaling_id = self.sleutels[idempotentie]
        return betaling_id, "https://www.mollie.com/checkout/test-mode?id={}".format(betaling_id)

    def haal_betaling(self, betaling_id):
        self.opgehaald.append(betaling_id)
        if self.kapot:
            raise mollie.MollieFout("verbinding")
        if betaling_id not in self.betalingen:
            raise mollie.MollieFout("status_404")
        return self.betalingen[betaling_id]

    def zet(self, betaling_id, status, terugbetaald=False):
        self.betalingen[betaling_id] = mollie.Betaling(status=status, terugbetaald=terugbetaald)


@pytest.fixture
def klok(monkeypatch):
    stand = {"nu": NU}
    monkeypatch.setattr(tijd, "nu", lambda: stand["nu"])
    monkeypatch.setattr(bestellen, "_pauze", lambda: None)
    return stand


@pytest.fixture
def nep(monkeypatch):
    nep = NepMollie()
    monkeypatch.setattr(mollie, "maak_betaling", nep.maak_betaling)
    monkeypatch.setattr(mollie, "haal_betaling", nep.haal_betaling)
    return nep


@pytest.fixture
def avond(tabellen, zet, klok, nep, monkeypatch):
    boto3.client("ssm", region_name="eu-west-1").put_parameter(Name="/wijnclub/test/site-adres", Value=SITE, Type="String")
    monkeypatch.setenv("SITE_ADRES_PARAMETER", "/wijnclub/test/site-adres")
    monkeypatch.setenv("API_DOMEIN", "abc123.execute-api.eu-west-1.amazonaws.com")
    monkeypatch.setattr(gebruikers, "_site_adres", None)
    monkeypatch.setattr(gebruikers, "_ssm", None)
    zet("lijsten", {"lijstId": "l-1", "status": "open", "titel": "Week 51", "openVan": "2026-12-15T18:30:00Z",
                    "openTot": "2026-12-15T21:00:00Z", "levering": LEVERING})
    zet("wijnen", {"wijnId": "w-a", "lijstId": "l-1", "soort": "vast", "naam": "Verdejo 2024", "korteNaam": "Verdejo", "prijs": 975,
                   "voorraad": 6, "partij": 6, "volgorde": 1, "letter": "A", "opTafelSinds": "2026-12-15T18:40:00Z"})
    zet("wijnen", {"wijnId": "w-b", "lijstId": "l-1", "soort": "vast", "naam": "Chianti 2021", "korteNaam": "Chianti", "prijs": 1600,
                   "voorraad": 2, "partij": 2, "volgorde": 2, "letter": "B", "opTafelSinds": "2026-12-15T18:45:00Z"})
    zet("wijnen", {"wijnId": "w-c", "lijstId": "l-1", "soort": "vast", "naam": "Barbera 2022", "prijs": 1200, "voorraad": 6,
                   "volgorde": 3, "letter": "C"})
    for lid in ("lid-1", "lid-2"):
        zet("leden", {"lidId": lid, "naam": NAAM, "email": EMAIL, "volwassenBevestigdOp": "2026-12-01T10:00:00Z",
                      "voorwaardenVersie": "2026-12-17",
                      "adres": {"straat": STRAAT, "postcode": "1234 AB", "plaats": "Roermond"}})
    return "l-1"


def aanvraag(route, lid="lid-1", inhoud=None, groepen=None, **pad):
    claims = {"sub": lid}
    if groepen:
        claims["cognito:groups"] = groepen
    event = {"routeKey": route, "requestContext": {"authorizer": {"jwt": {"claims": claims}}}, "pathParameters": pad}
    if inhoud is not None:
        event["body"] = json.dumps(inhoud)
    return event


def bestel(regels, lid="lid-1", sleutel="poging-0001", levering="halen", **extra):
    inhoud = {"regels": regels, "levering": levering, "sleutel": sleutel, **extra}
    uit = bestellen.handler(aanvraag("POST /api/bestellingen", lid, inhoud), None)
    return uit["statusCode"], json.loads(uit["body"])


def melding(betaling_id):
    koppen = {"content-type": "application/x-www-form-urlencoded"}
    uit = mollie_melding.handler({"body": "id={}".format(betaling_id), "headers": koppen}, None)
    return uit["statusCode"]


def voorraad(lees, wijn_id):
    return int(lees("wijnen", wijnId=wijn_id)["voorraad"])


def feed():
    return [rij.get("tekst") for rij in opslag.feed_van("l-1")]


def stappen(bestelling_id):
    return [rij["stap"] for rij in sorted(opslag.tijdlijn_van(bestelling_id), key=lambda r: r["tijdstipId"])]


class TestBestellen:
    def test_bestellen_houdt_de_flessen_vast_en_start_meteen_de_betaling(self, avond, lees, nep):
        status, uit = bestel([{"wijnId": "w-a", "aantal": 2}, {"wijnId": "w-b", "aantal": 1}], bestelduur=42)
        assert status == 201
        assert uit["status"] == "open" and uit["totaal"] == 3550 and uit["betaalVoor"] == "2026-12-15T19:15:00Z"
        assert uit["betaalUrl"] == "https://www.mollie.com/checkout/test-mode?id=tr_nep1"
        assert "lidId" not in uit
        assert (voorraad(lees, "w-a"), voorraad(lees, "w-b")) == (4, 1)
        opgeslagen = lees("bestellingen", bestellingId=uit["bestellingId"])
        assert opgeslagen["betaalpogingen"] == ["tr_nep1"] and opgeslagen["bestelduur"] == 42
        assert lees("betalingen", mollieBetalingId="tr_nep1")["bestellingId"] == uit["bestellingId"]
        aangemaakt = nep.aangemaakt[0]
        assert aangemaakt["bedrag"] == 3550
        assert aangemaakt["redirect"] == "{}/#/bon/{}".format(SITE, uit["bestellingId"])
        assert aangemaakt["webhook"] == "https://abc123.execute-api.eu-west-1.amazonaws.com/api/webhooks/mollie"
        assert aangemaakt["sleutel"] == uit["bestellingId"] + "#1"
        assert NAAM not in aangemaakt["omschrijving"]
        assert stappen(uit["bestellingId"]) == ["gemaakt", "betaling-gestart"]
        assert lees("leden", lidId="lid-1")["leveringVoorkeur"] == "halen"

    def test_de_prijs_komt_uit_de_opslag(self, avond, lees):
        status, uit = bestel([{"wijnId": "w-a", "aantal": 1, "prijs": 1}])
        assert status == 201 and uit["regels"][0]["prijs"] == 975 and uit["totaal"] == 975

    def test_dezelfde_sleutel_twee_keer_geeft_dezelfde_bestelling_zonder_nieuwe_betaling(self, avond, lees, nep):
        _, eerste = bestel([{"wijnId": "w-a", "aantal": 2}])
        status, tweede = bestel([{"wijnId": "w-a", "aantal": 2}])
        assert status == 201 and tweede["bestellingId"] == eerste["bestellingId"]
        assert "betaalUrl" not in tweede
        assert voorraad(lees, "w-a") == 4
        assert len(nep.aangemaakt) == 1

    def test_twee_leden_kopen_samen_meer_dan_er_is(self, avond, lees):
        assert bestel([{"wijnId": "w-b", "aantal": 2}], lid="lid-1")[0] == 201
        status, uit = bestel([{"wijnId": "w-a", "aantal": 1}, {"wijnId": "w-b", "aantal": 1}], lid="lid-2")
        assert (status, uit["fout"], uit["wijnen"]) == (409, "uitverkocht", ["w-b"])
        assert voorraad(lees, "w-a") == 6

    def test_de_laatste_fles_is_op_in_de_feed(self, avond, lees):
        assert bestel([{"wijnId": "w-b", "aantal": 2}])[0] == 201
        assert voorraad(lees, "w-b") == 0
        assert lees("wijnen", wijnId="w-b")["opSinds"] == "2026-12-15T19:00:00Z"
        assert feed() == ["de Chianti is op"]

    def test_een_verouderde_stand_wordt_opnieuw_gelezen(self, avond, lees, zet, monkeypatch):
        # Tussen lezen en schrijven nam een ander lid 4 flessen: de eerste poging faalt, de tweede is de laatste fles.
        echt = opslag.lees
        gelezen = {"keer": 0}

        def lees_oud(naam, **sleutel):
            item = echt(naam, **sleutel)
            if naam == "wijnen" and gelezen["keer"] == 0:
                gelezen["keer"] += 1
                zet("wijnen", {"wijnId": "w-a", "lijstId": "l-1", "soort": "vast", "naam": "Verdejo 2024", "korteNaam": "Verdejo",
                               "prijs": 975, "voorraad": 2, "volgorde": 1, "opTafelSinds": "2026-12-15T18:40:00Z"})
            return item

        monkeypatch.setattr(opslag, "lees", lees_oud)
        status, _ = bestel([{"wijnId": "w-a", "aantal": 2}])
        assert status == 201
        assert voorraad(lees, "w-a") == 0
        assert feed() == ["de Verdejo is op"]

    def test_een_wijn_die_klaarstaat_is_niet_op_tafel(self, avond, lees):
        status, uit = bestel([{"wijnId": "w-a", "aantal": 1}, {"wijnId": "w-c", "aantal": 1}])
        assert (status, uit["fout"]) == (409, "niet_op_tafel")
        assert voorraad(lees, "w-a") == 6

    def test_een_gesloten_avond_is_dicht(self, avond, zet):
        zet("lijsten", {"lijstId": "l-1", "status": "gesloten", "openTot": "2026-12-15T21:00:00Z"})
        status, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        assert (status, uit["fout"]) == (409, "avond_dicht")

    def test_na_open_tot_is_de_avond_dicht(self, avond, klok):
        klok["nu"] = datetime(2026, 12, 15, 21, 0, tzinfo=timezone.utc)
        assert bestel([{"wijnId": "w-a", "aantal": 1}])[1]["fout"] == "avond_dicht"

    def test_zonder_bevestiging_van_18_jaar_niet_bestellen(self, avond, zet, lees):
        zet("leden", {"lidId": "lid-1", "naam": NAAM})
        assert bestel([{"wijnId": "w-a", "aantal": 1}])[:1] == (403,)
        # Een lid zonder rij krijgt ook 403, en er ontstaat geen halve rij.
        status, uit = bestel([{"wijnId": "w-a", "aantal": 1}], lid="lid-onbekend")
        assert (status, uit["fout"]) == (403, "niet_bevestigd")
        assert lees("leden", lidId="lid-onbekend") is None

    def test_brengen_zonder_adres(self, avond, zet):
        zet("leden", {"lidId": "lid-1", "volwassenBevestigdOp": "2026-12-01T10:00:00Z", "voorwaardenVersie": "2026-12-17"})
        assert bestel([{"wijnId": "w-a", "aantal": 1}], levering="brengen")[1]["fout"] == "geen_adres"
        assert bestel([{"wijnId": "w-a", "aantal": 1}], levering="halen")[0] == 201

    @pytest.mark.parametrize("regels, levering, code", [
        ([], "halen", "ongeldige_regels"),
        ([{"wijnId": "w-x", "aantal": 1}], "halen", "ongeldige_regels"),
        ([{"wijnId": "w-a", "aantal": 25}], "halen", "ongeldige_regels"),
        ([{"wijnId": "w-a", "aantal": 1}], None, "geen_levering"),
        ([{"wijnId": "w-a", "aantal": 1}], "bewaren", "onbekende_levering"),
        ([{"wijnId": "w-a", "aantal": 1}], 7, "onbekende_levering"),
    ])
    def test_een_aanvraag_die_niet_klopt(self, avond, regels, levering, code):
        status, uit = bestel(regels, levering=levering)
        assert (status, uit["fout"]) == (400, code)

    def test_een_levering_die_de_avond_niet_aanbiedt(self, avond, zet):
        zet("lijsten", {"lijstId": "l-1", "status": "open", "openTot": "2026-12-15T21:00:00Z", "levering": {"halen": LEVERING["halen"]}})
        assert bestel([{"wijnId": "w-a", "aantal": 1}], levering="brengen")[1]["fout"] == "levering_niet_aangeboden"

    def test_lukt_mollie_niet_dan_blijft_de_bestelling_en_kan_het_lid_betalen(self, avond, nep, lees):
        nep.kapot = True
        status, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        assert status == 201 and "betaalUrl" not in uit
        assert stappen(uit["bestellingId"]) == ["gemaakt", "betaling-niet-gestart"]
        nep.kapot = False
        start = betalen.handler(aanvraag("POST /api/mijn/betalingen", inhoud={"bestellingId": uit["bestellingId"]}), None)
        assert start["statusCode"] == 201
        assert json.loads(start["body"]) == {"betaalUrl": "https://www.mollie.com/checkout/test-mode?id=tr_nep1"}

    def test_aanhoudende_drukte_geeft_503(self, avond, monkeypatch):
        def altijd_botsing(stappen):
            raise opslag.Afgebroken([{"Code": "TransactionConflict"}])

        monkeypatch.setattr(opslag, "schrijf", altijd_botsing)
        status, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        assert (status, uit["fout"]) == (503, "fout")


class TestBetalen:
    @pytest.fixture
    def bon(self, avond):
        status, uit = bestel([{"wijnId": "w-b", "aantal": 2}])
        assert status == 201
        return uit["bestellingId"]

    def start(self, bestelling_id, lid="lid-1"):
        uit = betalen.handler(aanvraag("POST /api/mijn/betalingen", lid, {"bestellingId": bestelling_id}), None)
        return uit["statusCode"], json.loads(uit["body"])

    def test_een_tweede_poging_is_een_nieuwe_betaling(self, bon, lees, nep):
        status, uit = self.start(bon)
        assert status == 201 and uit["betaalUrl"].endswith("tr_nep2")
        assert lees("bestellingen", bestellingId=bon)["betaalpogingen"] == ["tr_nep1", "tr_nep2"]
        assert [a["sleutel"] for a in nep.aangemaakt] == [bon + "#1", bon + "#2"]

    def test_dezelfde_poging_twee_keer_geeft_een_betaling(self, bon, lees, nep, monkeypatch):
        # Twee tikken op Betaal tegelijk lezen dezelfde stand; Mollie geeft met dezelfde sleutel dezelfde betaling.
        echt = opslag.lees("bestellingen", bestellingId=bon)
        monkeypatch.setattr(opslag, "lees", lambda naam, **sleutel: dict(echt))
        assert self.start(bon)[0] == 201
        assert self.start(bon)[0] == 201
        monkeypatch.undo()
        assert lees("bestellingen", bestellingId=bon)["betaalpogingen"] == ["tr_nep1", "tr_nep2"]
        assert len(nep.betalingen) == 2

    def test_een_bestelling_van_een_ander_is_niet_gevonden(self, bon):
        assert self.start(bon, lid="lid-2") == (404, {"fout": "niet_gevonden", "bericht": "Deze bon is er niet (meer)."})
        assert self.start("b-bestaat-niet")[0] == 404

    def test_na_de_houdtijd_niet_meer_te_betalen(self, bon, klok):
        klok["nu"] = NU + timedelta(minutes=15)
        assert self.start(bon)[1]["fout"] == "niet_open"

    def test_lukt_mollie_niet_dan_503(self, bon, nep):
        nep.kapot = True
        assert self.start(bon)[0] == 503


class TestMelding:
    @pytest.fixture
    def bon(self, avond):
        _, uit = bestel([{"wijnId": "w-a", "aantal": 2}])
        return uit["bestellingId"]

    def test_paid_zet_de_bon_op_betaald_met_een_lid_nam_in_de_feed(self, bon, lees, nep):
        nep.zet("tr_nep1", "paid")
        assert melding("tr_nep1") == 200
        opgeslagen = lees("bestellingen", bestellingId=bon)
        assert (opgeslagen["status"], opgeslagen["mollieBetalingId"]) == ("betaald", "tr_nep1")
        assert opgeslagen["betaaldOp"] == "2026-12-15T19:00:00Z"
        assert feed() == ["een lid nam 2 × Verdejo"]
        assert stappen(bon) == ["gemaakt", "betaling-gestart", "melding-mollie", "betaald"]
        assert [r["mollieStatus"] for r in opslag.tijdlijn_van(bon) if r["stap"] == "melding-mollie"] == ["paid"]

    def test_dezelfde_melding_twee_keer_telt_een_keer(self, bon, lees, nep):
        nep.zet("tr_nep1", "paid")
        assert melding("tr_nep1") == 200
        assert melding("tr_nep1") == 200
        assert feed() == ["een lid nam 2 × Verdejo"]
        assert not lees("bestellingen", bestellingId=bon).get("controleNodig")

    def test_een_mislukte_betaling_verandert_niets(self, bon, lees, nep):
        nep.zet("tr_nep1", "failed")
        assert melding("tr_nep1") == 200
        assert lees("bestellingen", bestellingId=bon)["status"] == "open"
        assert feed() == []

    def test_dubbel_betaald_vraagt_controle(self, bon, lees, nep, caplog):
        TestBetalen.start(None, bon)
        nep.zet("tr_nep1", "paid")
        nep.zet("tr_nep2", "paid")
        assert melding("tr_nep1") == 200
        with caplog.at_level(logging.INFO):
            assert melding("tr_nep2") == 200
        opgeslagen = lees("bestellingen", bestellingId=bon)
        assert (opgeslagen["status"], opgeslagen["mollieBetalingId"], opgeslagen["controleNodig"]) == ("betaald", "tr_nep1", True)
        assert "signaal=controle-nodig bestellingId={}".format(bon) in caplog.text

    def test_betaald_na_verlopen_vraagt_controle(self, bon, lees, nep, klok):
        nep.zet("tr_nep1", "expired")
        klok["nu"] = NU + timedelta(minutes=16)
        verlopen.handler({}, None)
        assert lees("bestellingen", bestellingId=bon)["status"] == "verlopen"
        nep.zet("tr_nep1", "paid")
        assert melding("tr_nep1") == 200
        opgeslagen = lees("bestellingen", bestellingId=bon)
        assert (opgeslagen["status"], opgeslagen["controleNodig"]) == ("verlopen", True)
        assert voorraad(lees, "w-a") == 6

    def test_een_terugbetaling_zet_de_bon_op_terugbetaald(self, bon, lees, nep):
        nep.zet("tr_nep1", "paid")
        melding("tr_nep1")
        nep.zet("tr_nep1", "paid", terugbetaald=True)
        assert melding("tr_nep1") == 200
        assert lees("bestellingen", bestellingId=bon)["status"] == "terugbetaald"
        assert stappen(bon)[-1] == "terugbetaald"

    def test_een_onbekend_nummer_geeft_200_en_wordt_gelogd(self, avond, nep, caplog):
        with caplog.at_level(logging.INFO):
            assert melding("tr_onbekend") == 200
        assert "onbekend nummer" in caplog.text and "tr_onbekend" not in caplog.text
        assert nep.opgehaald == []

    @pytest.mark.parametrize("inhoud", ["id=https://ergens.example/", "id=tr_1&id=tr_2", "", "id=tr_a/../b", "x" * 2000])
    def test_een_vreemde_melding_gaat_niet_naar_mollie(self, avond, nep, inhoud):
        assert mollie_melding.handler({"body": inhoud}, None)["statusCode"] == 200
        assert nep.opgehaald == []

    def test_een_melding_in_base64(self, bon, lees, nep):
        import base64

        nep.zet("tr_nep1", "paid")
        uit = mollie_melding.handler({"body": base64.b64encode(b"id=tr_nep1").decode(), "isBase64Encoded": True}, None)
        assert uit["statusCode"] == 200
        assert lees("bestellingen", bestellingId=bon)["status"] == "betaald"

    def test_als_mollie_niet_antwoordt_probeert_mollie_het_later_opnieuw(self, bon, lees, nep):
        nep.kapot = True
        assert melding("tr_nep1") == 503
        assert lees("bestellingen", bestellingId=bon)["status"] == "open"


class TestVerlopen:
    def test_een_onbetaalde_bon_vervalt_en_de_wijn_is_weer_te_bestellen(self, avond, lees, nep, klok):
        _, uit = bestel([{"wijnId": "w-b", "aantal": 2}])
        assert feed() == ["de Chianti is op"]
        nep.zet("tr_nep1", "expired")
        klok["nu"] = NU + timedelta(minutes=14, seconds=59)
        assert verlopen.handler({}, None)["verlopen"] == 0
        klok["nu"] = NU + timedelta(minutes=15)
        assert verlopen.handler({}, None)["verlopen"] == 1
        opgeslagen = lees("bestellingen", bestellingId=uit["bestellingId"])
        assert (opgeslagen["status"], opgeslagen["verlopenOp"]) == ("verlopen", "2026-12-15T19:15:00Z")
        wijn = lees("wijnen", wijnId="w-b")
        assert int(wijn["voorraad"]) == 2 and "opSinds" not in wijn
        assert feed() == ["de Chianti is op", "de Chianti is weer te bestellen"]
        assert stappen(uit["bestellingId"])[-1] == "verlopen"
        # Een tweede ronde doet niets meer.
        assert verlopen.handler({}, None) == {"verlopen": 0, "betaald": 0, "wacht": 0, "mislukt": 0}

    def test_een_betaling_die_nog_loopt_houdt_de_bon_open(self, avond, lees, nep, klok):
        _, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        klok["nu"] = NU + timedelta(minutes=20)
        assert verlopen.handler({}, None)["wacht"] == 1
        assert lees("bestellingen", bestellingId=uit["bestellingId"])["status"] == "open"

    def test_een_eerdere_betaling_die_toch_slaagde_wordt_verwerkt(self, avond, lees, nep, klok):
        _, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        TestBetalen.start(None, uit["bestellingId"])
        nep.zet("tr_nep1", "paid")
        nep.zet("tr_nep2", "canceled")
        klok["nu"] = NU + timedelta(minutes=16)
        assert verlopen.handler({}, None)["betaald"] == 1
        opgeslagen = lees("bestellingen", bestellingId=uit["bestellingId"])
        assert (opgeslagen["status"], opgeslagen["mollieBetalingId"]) == ("betaald", "tr_nep1")
        assert nep.opgehaald == ["tr_nep1", "tr_nep2"]

    def test_een_bon_zonder_betaalpoging_vervalt_ook(self, avond, lees, nep, klok):
        nep.kapot = True
        _, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        nep.kapot = False
        klok["nu"] = NU + timedelta(minutes=15)
        assert verlopen.handler({}, None)["verlopen"] == 1
        assert voorraad(lees, "w-a") == 6

    def test_vervalt_een_bon_na_het_sluiten_dan_niets_in_de_feed(self, avond, lees, nep, klok, zet):
        bestel([{"wijnId": "w-b", "aantal": 2}])
        zet("lijsten", {"lijstId": "l-1", "status": "gesloten", "openTot": "2026-12-15T21:00:00Z"})
        nep.zet("tr_nep1", "expired")
        klok["nu"] = NU + timedelta(minutes=15)
        assert verlopen.handler({}, None)["verlopen"] == 1
        assert voorraad(lees, "w-b") == 2
        assert feed() == ["de Chianti is op"]

    def test_als_mollie_niet_antwoordt_wacht_de_bon_op_de_volgende_ronde(self, avond, lees, nep, klok):
        _, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        nep.kapot = True
        klok["nu"] = NU + timedelta(minutes=16)
        assert verlopen.handler({}, None)["mislukt"] == 1
        assert lees("bestellingen", bestellingId=uit["bestellingId"])["status"] == "open"


class TestJeBestellingen:
    def test_een_eigen_bestelling_en_niet_die_van_een_ander(self, avond):
        _, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        eigen = bestellingen.handler(aanvraag("GET /api/bestellingen/{id}", id=uit["bestellingId"]), None)
        assert eigen["statusCode"] == 200 and json.loads(eigen["body"])["status"] == "open"
        ander = bestellingen.handler(aanvraag("GET /api/bestellingen/{id}", lid="lid-2", id=uit["bestellingId"]), None)
        assert ander["statusCode"] == 404

    def test_terug_van_betalen_een_keer_per_poging(self, avond):
        _, uit = bestel([{"wijnId": "w-a", "aantal": 1}])
        for _ in range(2):
            terug = bestellingen.handler(aanvraag("POST /api/bestellingen/{id}/terug", id=uit["bestellingId"]), None)
            assert terug["statusCode"] == 200
        assert stappen(uit["bestellingId"]).count("terug-van-betalen") == 1
        TestBetalen.start(None, uit["bestellingId"])
        bestellingen.handler(aanvraag("POST /api/bestellingen/{id}/terug", id=uit["bestellingId"]), None)
        assert stappen(uit["bestellingId"]).count("terug-van-betalen") == 2
        ander = bestellingen.handler(aanvraag("POST /api/bestellingen/{id}/terug", lid="lid-2", id=uit["bestellingId"]), None)
        assert ander["statusCode"] == 404

    def test_je_bestellingen_van_deze_avond(self, avond, zet, klok):
        bestel([{"wijnId": "w-a", "aantal": 1}], sleutel="poging-0001")
        klok["nu"] = NU + timedelta(minutes=1)
        bestel([{"wijnId": "w-a", "aantal": 2}], sleutel="poging-0002")
        bestel([{"wijnId": "w-a", "aantal": 1}], lid="lid-2")
        zet("bestellingen", {"bestellingId": "b-oud", "lidId": "lid-1", "lijstId": "l-0", "soort": "lijst", "status": "betaald",
                             "aangemaakt": "2026-12-08T19:00:00Z", "regels": [], "totaal": 0})
        uit = bestellingen.handler(aanvraag("GET /api/mijn/bestellingen"), None)
        assert [b["totaal"] for b in json.loads(uit["body"])["bestellingen"]] == [1950, 975]


class TestTellers:
    def test_marc_ziet_de_tellers_van_de_avond(self, avond, nep):
        _, uit = bestel([{"wijnId": "w-a", "aantal": 2}])
        bestel([{"wijnId": "w-a", "aantal": 1}], sleutel="poging-0002")
        nep.zet("tr_nep1", "paid")
        melding("tr_nep1")
        route = aanvraag("GET /api/beheer/lijsten/{lijstId}", lid="lid-marc", groepen="[beheer]", lijstId="l-1")
        beheer = beheer_lijsten.handler(route, None)
        assert json.loads(beheer["body"])["tellers"] == {"flessen": 2, "bonnen": 1, "betaald": 1950}


def test_het_logboek_noemt_geen_lid_adres_of_bedrag(avond, nep, klok, caplog):
    # Het logboek van de functies zelf; boto3 logt op DEBUG en dat staat in Lambda uit.
    with caplog.at_level(logging.INFO):
        _, uit = bestel([{"wijnId": "w-a", "aantal": 2}], levering="brengen")
        bestel([{"wijnId": "w-b", "aantal": 9}])
        nep.zet("tr_nep1", "paid")
        melding("tr_nep1")
        melding("tr_onbekend")
        nep.kapot = True
        bestel([{"wijnId": "w-a", "aantal": 1}], sleutel="poging-0003")
        klok["nu"] = NU + timedelta(minutes=16)
        verlopen.handler({}, None)
    tekst = caplog.text
    for verboden in (NAAM, EMAIL, STRAAT, "1234 AB", "lid-1", "1950", "19,50", "19.50"):
        assert verboden not in tekst, verboden
