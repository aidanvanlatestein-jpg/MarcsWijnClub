"""De avond tegen DynamoDB en EventBridge Scheduler in het geheugen (moto): de handlers en de transacties echt uitgevoerd.

Gelijktijdigheid wordt nagespeeld zoals in test_transacties.py: lezen, dan verandert er iets, dan schrijven. De voorwaarde
in de transactie moet dat tegenhouden.
"""
import json
from datetime import datetime, timedelta, timezone

import boto3
import pytest
from botocore.exceptions import ClientError

from wijnclub import opslag, taken
from wijnclub.domein import avond, tijd
from wijnclub.handlers import aanbod, beheer_lijsten, beheer_wijnen, taak

NU = datetime(2026, 12, 15, 12, 0, tzinfo=timezone.utc)
LEVERING = {"brengen": {"van": "2026-12-17T17:00:00Z", "tot": "2026-12-17T19:00:00Z"}}


@pytest.fixture
def klok(monkeypatch):
    stand = {"nu": NU}
    monkeypatch.setattr(tijd, "nu", lambda: stand["nu"])
    return stand


@pytest.fixture
def scheduler(tabellen, monkeypatch):
    """Scheduler in het geheugen, met de groep zoals de stack hem maakt. Binnen dezelfde mock_aws als de tabellen."""
    client = boto3.client("scheduler", region_name="eu-west-1")
    client.create_schedule_group(Name="wijnclub-test")
    monkeypatch.setenv("TAKEN_GROEP", "wijnclub-test")
    monkeypatch.setenv("TAKEN_DOEL", "arn:aws:lambda:eu-west-1:123456789012:function:Taak")
    monkeypatch.setenv("TAKEN_ROL", "arn:aws:iam::123456789012:role/TakenRol")
    monkeypatch.setattr(taken, "_client", None)
    return client


def beheer(handler, route, inhoud=None, **pad):
    claims = {"sub": "lid-marc", "cognito:groups": "[beheer]"}
    event = {"routeKey": route, "requestContext": {"authorizer": {"jwt": {"claims": claims}}}, "pathParameters": pad}
    if inhoud is not None:
        event["body"] = json.dumps(inhoud)
    uit = handler.handler(event, None)
    return uit["statusCode"], json.loads(uit["body"])


def lid(sinds=None):
    event = {"requestContext": {"authorizer": {"jwt": {"claims": {"sub": "lid-1"}}}}}
    if sinds:
        event["queryStringParameters"] = {"sinds": sinds}
    uit = aanbod.handler(event, None)
    assert uit["statusCode"] == 200
    return json.loads(uit["body"])


def plan_avond(van="2026-12-15T18:30:00Z", tot="2026-12-15T21:00:00Z", titel="Week 51"):
    inhoud = {"titel": titel, "openVan": van, "openTot": tot, "levering": LEVERING}
    status, gemaakt = beheer(beheer_lijsten, "POST /api/beheer/lijsten", inhoud)
    assert status == 201
    lijst_id = gemaakt["lijstId"]
    status, _ = beheer(beheer_wijnen, "POST /api/beheer/wijnen", {"lijstId": lijst_id, "naam": "Verdejo", "prijs": 975, "voorraad": 6})
    assert status == 201
    return lijst_id


def zet_status(lijst_id, status):
    return beheer(beheer_lijsten, "PUT /api/beheer/lijsten/{lijstId}", {"status": status}, lijstId=lijst_id)


def wijn_id(lijst_id, letter="A"):
    return next(w["wijnId"] for w in opslag.wijnen_van_lijst(lijst_id) if w.get("letter") == letter)


def draai_taak(soort, lijst_id):
    return taak.handler({"soort": soort, "lijstId": lijst_id}, None)["gedaan"]


class TestAankondigen:
    def test_aankondigen_zet_twee_taken_in_de_groep(self, tabellen, scheduler, klok, lees):
        lijst_id = plan_avond()
        status, uit = zet_status(lijst_id, "aangekondigd")
        assert status == 200 and uit["status"] == "aangekondigd"
        namen = sorted(s["Name"] for s in scheduler.list_schedules(GroupName="wijnclub-test")["Schedules"])
        assert namen == ["{}-open".format(lijst_id), "{}-sluit".format(lijst_id)]
        open_ = scheduler.get_schedule(Name="{}-open".format(lijst_id), GroupName="wijnclub-test")
        assert open_["ScheduleExpression"] == "at(2026-12-15T18:30:00)"
        assert json.loads(open_["Target"]["Input"]) == {"soort": "open", "lijstId": lijst_id}
        assert lees("lijsten", lijstId=lijst_id)["aangekondigdOp"] == "2026-12-15T12:00:00Z"

    def test_aankondigen_terwijl_er_al_een_avond_open_is(self, tabellen, scheduler, klok, lees):
        eerste = plan_avond()
        assert zet_status(eerste, "aangekondigd")[0] == 200
        tweede = plan_avond(van="2026-12-22T18:30:00Z", tot="2026-12-22T21:00:00Z", titel="Week 52")
        status, uit = zet_status(tweede, "aangekondigd")
        assert status == 409
        assert (uit["fout"], uit["redenen"]) == ("niet_aan_te_kondigen", ["andere_avond"])
        assert lees("lijsten", lijstId=tweede)["status"] == "concept"
        assert len(scheduler.list_schedules(GroupName="wijnclub-test")["Schedules"]) == 2

    def test_een_andere_tijd_werkt_de_taken_bij(self, tabellen, scheduler, klok):
        lijst_id = plan_avond()
        zet_status(lijst_id, "aangekondigd")
        status, _ = beheer(beheer_lijsten, "PUT /api/beheer/lijsten/{lijstId}", {"openTot": "2026-12-15T22:00:00Z"}, lijstId=lijst_id)
        assert status == 200
        sluit = scheduler.get_schedule(Name="{}-sluit".format(lijst_id), GroupName="wijnclub-test")
        assert sluit["ScheduleExpression"] == "at(2026-12-15T22:00:00)"


class TestTaken:
    def test_de_taak_opent_en_sluit_de_avond(self, tabellen, scheduler, klok, lees):
        lijst_id = plan_avond()
        zet_status(lijst_id, "aangekondigd")
        klok["nu"] = tijd.lees("2026-12-15T18:30:00Z")
        assert draai_taak("open", lijst_id) is True
        assert lees("lijsten", lijstId=lijst_id)["status"] == "open"
        klok["nu"] = tijd.lees("2026-12-15T21:00:01Z")
        assert draai_taak("sluit", lijst_id) is True
        gesloten = lees("lijsten", lijstId=lijst_id)
        assert (gesloten["status"], gesloten["geslotenOp"]) == ("gesloten", "2026-12-15T21:00:01Z")

    def test_dezelfde_taak_twee_keer_doet_de_tweede_keer_niets(self, tabellen, scheduler, klok, lees):
        lijst_id = plan_avond()
        zet_status(lijst_id, "aangekondigd")
        klok["nu"] = tijd.lees("2026-12-15T18:30:00Z")
        assert draai_taak("open", lijst_id) is True
        klok["nu"] = tijd.lees("2026-12-15T18:31:00Z")
        assert draai_taak("open", lijst_id) is False
        assert lees("lijsten", lijstId=lijst_id)["openVan"] == "2026-12-15T18:30:00Z"

    def test_een_taak_die_te_vroeg_afgaat_doet_niets(self, tabellen, scheduler, klok, lees):
        lijst_id = plan_avond()
        zet_status(lijst_id, "aangekondigd")
        klok["nu"] = tijd.lees("2026-12-15T18:00:00Z")
        assert draai_taak("open", lijst_id) is False
        assert lees("lijsten", lijstId=lijst_id)["status"] == "aangekondigd"

    def test_na_eerder_beginnen_doet_de_taak_op_het_begin_niets(self, tabellen, scheduler, klok, lees):
        lijst_id = plan_avond()
        zet_status(lijst_id, "aangekondigd")
        klok["nu"] = tijd.lees("2026-12-15T18:00:00Z")
        status, uit = zet_status(lijst_id, "open")
        assert (status, uit["status"], uit["openVan"]) == (200, "open", "2026-12-15T18:00:00Z")
        klok["nu"] = tijd.lees("2026-12-15T18:30:00Z")
        assert draai_taak("open", lijst_id) is False

    def test_na_eerder_sluiten_doet_de_taak_op_het_einde_niets(self, tabellen, scheduler, klok, lees):
        lijst_id = plan_avond()
        zet_status(lijst_id, "aangekondigd")
        klok["nu"] = tijd.lees("2026-12-15T18:30:00Z")
        draai_taak("open", lijst_id)
        klok["nu"] = tijd.lees("2026-12-15T20:00:00Z")
        assert zet_status(lijst_id, "gesloten")[0] == 200
        klok["nu"] = tijd.lees("2026-12-15T21:00:00Z")
        assert draai_taak("sluit", lijst_id) is False
        assert lees("lijsten", lijstId=lijst_id)["geslotenOp"] == "2026-12-15T20:00:00Z"
        assert [r["tekst"] for r in opslag.feed_van(lijst_id)] == ["Marc sloot de avond"]

    def test_een_taak_voor_een_avond_die_er_niet_is_doet_niets(self, tabellen, klok, lees):
        assert draai_taak("open", "l-bestaat-niet") is False
        assert lees("lijsten", lijstId="l-bestaat-niet") is None


class TestOpTafel:
    def open_avond(self, klok):
        lijst_id = plan_avond()
        zet_status(lijst_id, "aangekondigd")
        klok["nu"] = tijd.lees("2026-12-15T18:30:00Z")
        draai_taak("open", lijst_id)
        klok["nu"] = tijd.lees("2026-12-15T18:41:00Z")
        return lijst_id

    def test_op_tafel_zet_de_partij_en_schrijft_de_feed(self, tabellen, scheduler, klok, lees):
        lijst_id = self.open_avond(klok)
        status, uit = beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id))
        assert status == 200
        assert (uit["opTafelSinds"], uit["partij"], uit["voorraad"]) == ("2026-12-15T18:41:00Z", 6, 6)
        rijen = opslag.feed_van(lijst_id)
        assert [(r["soort"], r["wijnId"]) for r in rijen] == [("wijn", wijn_id(lijst_id))]
        assert "lidId" not in rijen[0]

    def test_twee_keer_op_tafel(self, tabellen, scheduler, klok):
        lijst_id = self.open_avond(klok)
        beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id))
        status, uit = beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id))
        assert (status, uit["fout"]) == (409, "al_op_tafel")
        assert len(opslag.feed_van(lijst_id)) == 1

    def test_op_tafel_bij_een_avond_die_net_sloot(self, db, tabellen, scheduler, klok, lees):
        lijst_id = self.open_avond(klok)
        # Marc leest de avond als open; daarna sluit de taak hem, en dan pas komt zijn tik.
        gelezen_lijst = lees("lijsten", lijstId=lijst_id)
        gelezen_wijn = lees("wijnen", wijnId=wijn_id(lijst_id))
        klok["nu"] = tijd.lees("2026-12-15T21:00:00Z")
        assert draai_taak("sluit", lijst_id) is True
        stappen = avond.op_tafel_stappen(tabellen=tabellen, lijst=gelezen_lijst, wijn=gelezen_wijn, nu=klok["nu"])
        with pytest.raises(ClientError) as fout:
            db.transact_write_items(TransactItems=stappen)
        assert fout.value.response["CancellationReasons"][0]["Code"] == "ConditionalCheckFailed"
        assert "opTafelSinds" not in lees("wijnen", wijnId=wijn_id(lijst_id))
        assert opslag.feed_van(lijst_id) == []

    def test_op_tafel_bij_een_gesloten_avond_via_de_handler(self, tabellen, scheduler, klok):
        lijst_id = self.open_avond(klok)
        zet_status(lijst_id, "gesloten")
        status, uit = beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id))
        assert (status, uit["fout"]) == (409, "avond_dicht")

    def test_een_wijn_op_tafel_wijzig_je_niet_meer(self, tabellen, scheduler, klok):
        lijst_id = self.open_avond(klok)
        beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id))
        status, uit = beheer(beheer_wijnen, "PUT /api/beheer/wijnen/{wijnId}", {"prijs": 1}, wijnId=wijn_id(lijst_id))
        assert (status, uit["fout"]) == (409, "al_op_tafel")

    def test_een_bericht_alleen_bij_een_open_avond(self, tabellen, scheduler, klok):
        lijst_id = self.open_avond(klok)
        route = "POST /api/beheer/lijsten/{lijstId}/feed"
        assert beheer(beheer_lijsten, route, {"tekst": "Proost"}, lijstId=lijst_id)[0] == 201
        zet_status(lijst_id, "gesloten")
        assert beheer(beheer_lijsten, route, {"tekst": "Nog eentje"}, lijstId=lijst_id)[1]["fout"] == "avond_dicht"


class TestVanzelf:
    """Een avond die vanzelf loopt (roadmap onderwerp 30, stap C): de taak tafel en Marcs knop op dezelfde wijn."""

    def plan(self, klok, zin=None):
        inhoud = {
            "titel": "Week 51", "openVan": "2026-12-15T18:30:00Z", "openTot": "2026-12-15T21:00:00Z",
            "levering": LEVERING, "vanzelf": True,
        }
        status, gemaakt = beheer(beheer_lijsten, "POST /api/beheer/lijsten", inhoud)
        assert status == 201 and gemaakt["vanzelf"] is True
        lijst_id = gemaakt["lijstId"]
        for naam, moment in (("Verdejo", "2026-12-15T18:30:00Z"), ("Chianti", "2026-12-15T19:30:00Z")):
            wijn = {"lijstId": lijst_id, "naam": naam, "prijs": 975, "voorraad": 6, "opTafelGepland": moment}
            if zin:
                wijn["zin"] = zin
            assert beheer(beheer_wijnen, "POST /api/beheer/wijnen", wijn)[0] == 201
        assert zet_status(lijst_id, "aangekondigd")[0] == 200
        klok["nu"] = tijd.lees("2026-12-15T18:30:00Z")
        draai_taak("open", lijst_id)
        return lijst_id

    def tafel(self, lijst_id, letter="A"):
        return taak.handler({"soort": "tafel", "lijstId": lijst_id, "wijnId": wijn_id(lijst_id, letter)}, None)["gedaan"]

    def test_aankondigen_zet_een_taak_tafel_per_wijn(self, tabellen, scheduler, klok):
        lijst_id = self.plan(klok)
        namen = sorted(s["Name"] for s in scheduler.list_schedules(GroupName="wijnclub-test")["Schedules"])
        tafel = [naam for naam in namen if "-tafel-" in naam]
        assert len(tafel) == 2 and all(len(naam) <= 64 for naam in namen)
        b = scheduler.get_schedule(Name=avond.taaknaam_tafel(lijst_id, wijn_id(lijst_id, "B")), GroupName="wijnclub-test")
        assert b["ScheduleExpression"] == "at(2026-12-15T19:30:00)"
        assert json.loads(b["Target"]["Input"]) == {"soort": "tafel", "lijstId": lijst_id, "wijnId": wijn_id(lijst_id, "B")}

    def test_de_taak_zet_de_wijn_op_tafel_met_de_zin(self, tabellen, scheduler, klok, lees):
        lijst_id = self.plan(klok, zin="Hier begint het.")
        assert self.tafel(lijst_id) is True
        assert lees("wijnen", wijnId=wijn_id(lijst_id))["opTafelSinds"] == "2026-12-15T18:30:00Z"
        rijen = opslag.feed_van(lijst_id)
        assert [(r["soort"], r.get("tekst")) for r in rijen] == [("wijn", None), ("bericht", "Hier begint het.")]
        # Een lid ziet de wijn en de zin, maar nooit een tijd.
        aanbod_ = lid()
        assert [w["naam"] for w in aanbod_["wijnen"]] == ["Verdejo"]
        assert "opTafelGepland" not in aanbod_["wijnen"][0] and "zin" not in aanbod_["wijnen"][0]

    def test_marc_eerst_dan_de_taak(self, tabellen, scheduler, klok):
        lijst_id = self.plan(klok)
        assert beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id))[0] == 200
        assert self.tafel(lijst_id) is False
        assert len(opslag.feed_van(lijst_id)) == 1

    def test_de_taak_eerst_dan_marc(self, tabellen, scheduler, klok):
        lijst_id = self.plan(klok)
        assert self.tafel(lijst_id) is True
        status, uit = beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id))
        assert (status, uit["fout"]) == (409, "al_op_tafel")
        assert len(opslag.feed_van(lijst_id)) == 1

    def test_tegelijk_wint_er_een(self, db, tabellen, scheduler, klok, lees):
        lijst_id = self.plan(klok)
        # De taak leest de avond en de wijn; dan tikt Marc op Op tafel; dan pas schrijft de taak.
        gelezen_lijst = lees("lijsten", lijstId=lijst_id)
        gelezen_wijn = lees("wijnen", wijnId=wijn_id(lijst_id))
        assert beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id))[0] == 200
        stappen = avond.tafel_stappen(tabellen=tabellen, lijst=gelezen_lijst, wijn=gelezen_wijn, nu=klok["nu"])
        with pytest.raises(ClientError) as fout:
            db.transact_write_items(TransactItems=stappen)
        assert fout.value.response["CancellationReasons"][1]["Code"] == "ConditionalCheckFailed"
        assert len(opslag.feed_van(lijst_id)) == 1

    def test_een_verschoven_tijd(self, tabellen, scheduler, klok, lees):
        lijst_id = self.plan(klok)
        klok["nu"] = tijd.lees("2026-12-15T18:40:00Z")
        route = "PUT /api/beheer/wijnen/{wijnId}"
        assert beheer(beheer_wijnen, route, {"opTafelGepland": "2026-12-15T20:00:00Z"}, wijnId=wijn_id(lijst_id, "B"))[0] == 200
        b = scheduler.get_schedule(Name=avond.taaknaam_tafel(lijst_id, wijn_id(lijst_id, "B")), GroupName="wijnclub-test")
        assert b["ScheduleExpression"] == "at(2026-12-15T20:00:00)"
        klok["nu"] = tijd.lees("2026-12-15T19:30:00Z")
        assert self.tafel(lijst_id, "B") is False
        klok["nu"] = tijd.lees("2026-12-15T20:00:00Z")
        assert self.tafel(lijst_id, "B") is True

    def test_ik_doe_het_zelf(self, tabellen, scheduler, klok, lees):
        lijst_id = self.plan(klok)
        assert self.tafel(lijst_id) is True
        status, uit = beheer(beheer_lijsten, "PUT /api/beheer/lijsten/{lijstId}", {"vanzelf": False}, lijstId=lijst_id)
        assert status == 200 and "vanzelf" not in uit
        assert "opTafelGepland" not in lees("wijnen", wijnId=wijn_id(lijst_id, "B"))
        # De wijn die al op tafel stond, houdt zijn tijd; die zegt dan alleen nog wanneer hij kwam.
        assert lees("wijnen", wijnId=wijn_id(lijst_id))["opTafelGepland"] == "2026-12-15T18:30:00Z"
        klok["nu"] = tijd.lees("2026-12-15T19:30:00Z")
        assert self.tafel(lijst_id, "B") is False
        assert len(opslag.feed_van(lijst_id)) == 1


class TestHetAanbod:
    def test_zonder_avond(self, tabellen):
        assert lid() == {"wijnen": []}

    def test_een_concept_ziet_een_lid_niet(self, tabellen, scheduler, klok):
        plan_avond()
        assert lid() == {"wijnen": []}

    def test_van_aankondiging_tot_terugblik(self, tabellen, scheduler, klok):
        lijst_id = plan_avond()
        beheer(beheer_wijnen, "POST /api/beheer/wijnen", {"lijstId": lijst_id, "naam": "Chianti", "prijs": 1600, "voorraad": 2})
        zet_status(lijst_id, "aangekondigd")
        aangekondigd = lid()
        assert aangekondigd["avond"]["status"] == "aangekondigd"
        assert [w["naam"] for w in aangekondigd["wijnen"]] == ["Verdejo", "Chianti"]

        klok["nu"] = tijd.lees("2026-12-15T18:30:00Z")
        draai_taak("open", lijst_id)
        assert lid()["wijnen"] == [] and lid()["avond"]["status"] == "open"

        klok["nu"] = tijd.lees("2026-12-15T18:41:00Z")
        beheer(beheer_wijnen, "POST /api/beheer/wijnen/{wijnId}/op-tafel", wijnId=wijn_id(lijst_id, "A"))
        klok["nu"] = tijd.lees("2026-12-15T18:50:00Z")
        beheer(beheer_lijsten, "POST /api/beheer/lijsten/{lijstId}/feed", {"tekst": "Proost"}, lijstId=lijst_id)
        open_ = lid()
        assert [w["naam"] for w in open_["wijnen"]] == ["Verdejo"]
        assert [r["soort"] for r in open_["feed"]] == ["wijn", "bericht"]

        nieuw = lid(sinds="2026-12-15T18:45:00Z")
        assert [r["tekst"] for r in nieuw["feed"]] == ["Proost"]
        assert nieuw["wijnen"][0]["voorraad"] == 6

        klok["nu"] = tijd.lees("2026-12-15T21:00:00Z")
        draai_taak("sluit", lijst_id)
        terugblik = lid()
        assert terugblik["avond"]["status"] == "gesloten"
        # Wat nooit op tafel kwam, staat niet in de terugblik.
        assert [w["naam"] for w in terugblik["wijnen"]] == ["Verdejo"]

    def test_een_open_avond_gaat_voor_een_aangekondigde_en_een_gesloten(self, zet, tabellen):
        zet("lijsten", {"lijstId": "dicht", "status": "gesloten", "titel": "x", "openVan": "2026-12-01T18:00:00Z",
                        "openTot": "2026-12-01T21:00:00Z", "levering": LEVERING})
        assert opslag.huidige_avond()["lijstId"] == "dicht"
        zet("lijsten", {"lijstId": "later", "status": "aangekondigd", "titel": "x", "openVan": "2026-12-22T18:00:00Z",
                        "openTot": "2026-12-22T21:00:00Z", "levering": LEVERING})
        assert opslag.huidige_avond()["lijstId"] == "later"
        zet("lijsten", {"lijstId": "nu", "status": "open", "titel": "x", "openVan": "2026-12-15T18:00:00Z",
                        "openTot": "2026-12-15T21:00:00Z", "levering": LEVERING})
        assert opslag.huidige_avond()["lijstId"] == "nu"

    def test_de_laatst_gesloten_avond(self, zet, tabellen):
        for lijst_id, tot in (("oud", "2026-11-01T21:00:00Z"), ("recent", "2026-12-01T21:00:00Z"), ("ouder", "2026-10-01T21:00:00Z")):
            zet("lijsten", {"lijstId": lijst_id, "status": "gesloten", "openTot": tot})
        assert opslag.huidige_avond()["lijstId"] == "recent"

    def test_alle_paginas_van_de_feed(self, zet, tabellen):
        moment = datetime(2026, 12, 15, 18, 0, tzinfo=timezone.utc)
        for i in range(5):
            zet("feed", avond.feed_rij("l-1", "bericht", moment + timedelta(minutes=i), tekst="r{}".format(i)))
        assert [r["tekst"] for r in opslag.feed_van("l-1")] == ["r0", "r1", "r2", "r3", "r4"]
        assert [r["tekst"] for r in opslag.feed_van("l-1", "2026-12-15T18:03:00Z")] == ["r3", "r4"]


class TestLezenInBeheer:
    def test_alle_avonden_ook_een_concept_zonder_tijd(self, zet, tabellen):
        zet("lijsten", {"lijstId": "zonder-tijd", "status": "concept", "titel": "Nog te plannen"})
        zet("lijsten", {"lijstId": "met-tijd", "status": "concept", "openVan": "2026-12-15T18:00:00Z", "openTot": "2026-12-15T21:00:00Z"})
        assert sorted(lijst["lijstId"] for lijst in opslag.alle_lijsten()) == ["met-tijd", "zonder-tijd"]

    def test_een_andere_avond_open(self, zet, tabellen):
        zet("lijsten", {"lijstId": "deze", "status": "aangekondigd", "openTot": "2026-12-15T21:00:00Z"})
        assert opslag.andere_avond_open("deze") is False
        assert opslag.andere_avond_open("andere") is True
