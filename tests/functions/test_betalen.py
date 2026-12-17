"""De regels voor betalen, verlopen, de tijdlijn en wat een lid en Marc van een bestelling zien (domein/bestelling.py)."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest

from wijnclub.domein import bestelling as b
from wijnclub.domein import geld

NU = datetime(2026, 11, 19, 15, 40, tzinfo=timezone.utc)
TABELLEN = {
    "lijsten": "t-lijsten", "wijnen": "t-wijnen", "bestellingen": "t-bestellingen", "betalingen": "t-betalingen", "feed": "t-feed",
}
BESTELLING = {
    "bestellingId": "b-0123456789abcdef", "lidId": "lid-1", "soort": "lijst", "lijstId": "lijst-1", "status": "open",
    "regels": [{"wijnId": "a", "naam": "Verdejo 2023", "aantal": Decimal("2"), "prijs": Decimal("950")},
               {"wijnId": "d", "naam": "Negroamaro 2022", "aantal": Decimal("1"), "prijs": Decimal("1150")}],
    "totaal": Decimal("3050"), "betaalVoor": "2026-11-19T15:55:00Z", "levering": "halen", "ingevoerdDoor": "lid",
    "aangemaakt": "2026-11-19T15:40:00Z", "voorraadGereserveerd": True, "betaalpogingen": ["tr_a1"],
    "mollieBetalingId": None, "controleNodig": False, "bestelduur": Decimal("40"),
}


# ---- Verlopen ----

def test_verlopen_met_een_wijn_die_op_was_wist_op_sinds_en_schrijft_weer_te_bestellen():
    wijnen = {"a": {"wijnId": "a", "voorraad": Decimal("0"), "korteNaam": "Verdejo"}, "d": {"wijnId": "d", "voorraad": Decimal("3")}}
    stappen = b.verloop_transactie(tabellen=TABELLEN, bestelling=BESTELLING, nu=NU, wijnen=wijnen, lijst_open=True)
    assert [list(stap)[0] for stap in stappen] == ["Update", "Update", "Update", "Put"]
    terug = stappen[1]["Update"]
    assert terug["UpdateExpression"] == "SET voorraad = voorraad + :aantal REMOVE opSinds"
    assert terug["ConditionExpression"] == "voorraad = :nul"
    assert terug["ExpressionAttributeValues"][":aantal"] == {"N": "2"}
    assert stappen[2]["Update"]["ConditionExpression"] == "voorraad > :nul"
    assert stappen[3]["Put"]["Item"]["tekst"] == {"S": "de Verdejo is weer te bestellen"}


def test_verlopen_na_het_sluiten_schrijft_niets_in_de_feed():
    wijnen = {"a": {"wijnId": "a", "voorraad": Decimal("0")}}
    stappen = b.verloop_transactie(tabellen=TABELLEN, bestelling=BESTELLING, nu=NU, wijnen=wijnen, lijst_open=False)
    assert [list(stap)[0] for stap in stappen] == ["Update", "Update", "Update"]
    assert "REMOVE opSinds" in stappen[1]["Update"]["UpdateExpression"]


# ---- Betaald, terugbetaald, controle ----

def test_betaald_zet_een_lid_nam_in_de_feed_zonder_naam_van_het_lid():
    wijnen = {"a": {"korteNaam": "Verdejo"}}
    stappen = b.betaald_transactie(tabellen=TABELLEN, bestelling=BESTELLING, betaling_id="tr_a1", wijnen=wijnen, nu=NU)
    assert stappen[0]["Update"]["ConditionExpression"] == "#status = :open"
    teksten = [stap["Put"]["Item"]["tekst"]["S"] for stap in stappen[1:]]
    assert teksten == ["een lid nam 2 × Verdejo", "een lid nam 1 × Negroamaro 2022"]
    for stap in stappen[1:]:
        assert set(stap["Put"]["Item"]) == {"lijstId", "tijdstipId", "tijdstip", "soort", "tekst"}


def test_een_gewonnen_fles_komt_bij_betalen_niet_in_de_feed():
    bieding = {**BESTELLING, "soort": "bieding", "lijstId": None}
    assert b.genomen_rijen(bieding, {}, NU) == []
    assert len(b.betaald_transactie(tabellen=TABELLEN, bestelling=bieding, betaling_id="tr_a1", wijnen={}, nu=NU)) == 1


def test_terugbetaald_alleen_vanuit_betaald_met_dezelfde_betaling():
    wijziging = b.terugbetaald_wijziging(tabellen=TABELLEN, bestelling_id="b-1", betaling_id="tr_a1", nu=NU)
    assert wijziging["ConditionExpression"] == "#status = :betaald AND mollieBetalingId = :betaling"
    assert wijziging["ExpressionAttributeValues"][":terug"] == {"S": "terugbetaald"}


def test_controle_nodig_raakt_de_status_niet():
    wijziging = b.controle_wijziging(tabellen=TABELLEN, bestelling_id="b-1")
    assert "status" not in wijziging["UpdateExpression"]
    assert wijziging["ExpressionAttributeValues"] == {":ja": {"BOOL": True}}


# ---- Betalen bij Mollie ----

def test_de_omschrijving_noemt_geen_lid():
    assert b.omschrijving("b-0123456789abcdef") == "Wijnclub, bon 01234567"
    assert b.omschrijving("x-1") == "Wijnclub, bon x-1"


def test_elke_poging_heeft_een_eigen_sleutel_bij_mollie():
    assert b.volgende_poging({}) == 1
    assert b.volgende_poging(BESTELLING) == 2
    assert b.idempotentie_sleutel("b-1", 2) == "b-1#2"


def test_een_betaling_vastleggen_is_een_rij_in_betalingen_en_een_poging_op_de_bestelling():
    stappen = b.betaling_stappen(tabellen=TABELLEN, bestelling=BESTELLING, betaling_id="tr_b2", nu=NU)
    rij = stappen[0]["Put"]
    assert rij["TableName"] == "t-betalingen"
    assert rij["ConditionExpression"] == "attribute_not_exists(mollieBetalingId)"
    assert rij["Item"] == {
        "mollieBetalingId": {"S": "tr_b2"}, "bestellingId": {"S": "b-0123456789abcdef"}, "lidId": {"S": "lid-1"},
        "bedrag": {"N": "3050"}, "aangemaakt": {"S": "2026-11-19T15:40:00Z"},
    }
    poging = stappen[1]["Update"]
    assert "list_append(if_not_exists(betaalpogingen, :leeg), :nieuw)" in poging["UpdateExpression"]
    assert poging["ExpressionAttributeValues"][":nieuw"] == {"L": [{"S": "tr_b2"}]}


# ---- Wat een lid en Marc zien ----

def test_een_lid_ziet_geen_interne_velden():
    uit = b.voor_lid(BESTELLING)
    assert set(uit) == {
        "bestellingId", "soort", "lijstId", "regels", "totaal", "status", "betaalVoor", "levering", "ingevoerdDoor", "aangemaakt",
    }
    assert uit["regels"][0] == {"wijnId": "a", "naam": "Verdejo 2023", "aantal": Decimal("2"), "prijs": Decimal("950")}


def test_een_gewonnen_fles_zonder_levering_heeft_levering_null():
    assert b.voor_lid({**BESTELLING, "soort": "bieding", "levering": None})["levering"] is None


def test_je_bestellingen_zijn_die_van_de_laatste_avond_en_gewonnen_flessen():
    bestellingen = [
        {**BESTELLING, "bestellingId": "b-oud", "lijstId": "lijst-0", "aangemaakt": "2026-11-12T19:00:00Z"},
        {**BESTELLING, "bestellingId": "b-1", "aangemaakt": "2026-11-19T19:00:00Z"},
        {**BESTELLING, "bestellingId": "b-2", "status": "verlopen", "aangemaakt": "2026-11-19T19:30:00Z"},
        {**BESTELLING, "bestellingId": "b-fles", "soort": "bieding", "lijstId": None, "aangemaakt": "2026-11-12T21:00:00Z"},
        {**BESTELLING, "bestellingId": "b-fles-oud", "soort": "bieding", "lijstId": None, "afgeleverdOp": "2026-11-14T10:00:00Z"},
    ]
    assert [x["bestellingId"] for x in b.mijn_bestellingen(bestellingen, "lijst-1")] == ["b-2", "b-1", "b-fles"]
    assert [x["bestellingId"] for x in b.mijn_bestellingen(bestellingen, None)] == ["b-fles"]


def test_de_tellers_tellen_alleen_betaalde_bonnen():
    bestellingen = [
        {**BESTELLING, "status": "betaald"},
        {**BESTELLING, "status": "betaald", "regels": [{"wijnId": "a", "aantal": Decimal("6")}], "totaal": Decimal("5700")},
        {**BESTELLING, "status": "open"},
        {**BESTELLING, "status": "verlopen"},
    ]
    assert b.tellers(bestellingen) == {"flessen": 9, "bonnen": 2, "betaald": 8750}
    assert b.tellers([]) == {"flessen": 0, "bonnen": 0, "betaald": 0}


# ---- De tijdlijn ----

def test_een_tijdlijnrij_heeft_geen_persoonsgegevens_en_vervalt_na_180_dagen():
    rij = b.tijdlijn_rij("b-1", "betaling-gestart", NU, poging=2, kenmerk="abc123")
    assert rij == {
        "bestellingId": "b-1", "tijdstipId": "2026-11-19T15:40:00Z#abc123", "tijdstip": "2026-11-19T15:40:00Z",
        "stap": "betaling-gestart", "poging": 2, "vervaltOp": int((NU + timedelta(days=180)).timestamp()),
    }
    for verboden in ("lidId", "naam", "adres", "bedrag", "totaal", "email"):
        assert verboden not in rij


def test_een_melding_van_mollie_in_de_tijdlijn_heeft_de_status():
    assert b.tijdlijn_rij("b-1", "melding-mollie", NU, mollie_status="paid")["mollieStatus"] == "paid"


@pytest.mark.parametrize("stap, extra", [
    ("onbekend", {}),
    ("betaling-gestart", {}),
    ("gemaakt", {"poging": 1}),
    ("melding-mollie", {}),
    ("betaald", {"mollie_status": "paid"}),
    ("betaling-gestart", {"poging": 0}),
    ("melding-mollie", {"mollie_status": "Paid; lid-1"}),
])
def test_een_tijdlijnrij_die_niet_klopt_wordt_geweigerd(stap, extra):
    with pytest.raises(ValueError):
        b.tijdlijn_rij("b-1", stap, NU, **extra)


@pytest.mark.parametrize("stappen, al", [
    ([], True),
    (["gemaakt"], True),
    (["gemaakt", "betaling-gestart"], False),
    (["gemaakt", "betaling-gestart", "terug-van-betalen"], True),
    (["gemaakt", "betaling-gestart", "terug-van-betalen", "betaling-gestart"], False),
])
def test_terug_van_betalen_hoogstens_een_keer_per_poging(stappen, al):
    assert b.terug_al_gemeld([{"stap": stap} for stap in stappen]) is al


# ---- Bedragen van Mollie ----

@pytest.mark.parametrize("waarde, cent", [
    ("9.50", 950), ("0.00", 0), ("1234.05", 123405), ("9.5", None), ("€9.50", None), (9.5, None), (None, None),
])
def test_een_bedrag_van_mollie_naar_centen(waarde, cent):
    assert geld.van_mollie(waarde) == cent
