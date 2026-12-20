import json
import re
from datetime import datetime, timedelta, timezone

import pytest

from wijnclub.domein import avond as a
from wijnclub.domein import tijd

NU = datetime(2026, 12, 8, 12, 0, tzinfo=timezone.utc)


def concept(**anders):
    basis = {
        "titel": "Lijst van de week",
        "openVan": "2026-12-15T18:30:00Z",
        "openTot": "2026-12-15T21:00:00Z",
        "levering": {"brengen": {"van": "2026-12-17T17:00:00Z", "tot": "2026-12-17T19:00:00Z"}},
        "wijnen": 3,
    }
    basis.update(anders)
    return basis


def test_een_volledig_concept_mag():
    assert a.waarom_niet_aankondigen(concept(), andere_open=False, nu=NU) == []


def test_hoogstens_een_avond_tegelijk():
    assert a.waarom_niet_aankondigen(concept(), andere_open=True, nu=NU) == [a.ANDERE_AVOND]


def test_een_leeg_concept_geeft_alle_redenen_in_volgorde():
    leeg = {"titel": " ", "levering": {}, "wijnen": 0}
    assert a.waarom_niet_aankondigen(leeg, andere_open=True, nu=NU) == [
        a.ANDERE_AVOND, a.GEEN_TITEL, a.GEEN_TIJD, a.GEEN_LEVERING, a.GEEN_WIJN,
    ]


def test_het_einde_ligt_na_het_begin():
    uit = a.waarom_niet_aankondigen(concept(openTot="2026-12-15T18:30:00Z"), andere_open=False, nu=NU)
    assert uit == [a.TIJD_OMGEKEERD]


def test_een_avond_in_het_verleden_kan_niet():
    uit = a.waarom_niet_aankondigen(concept(openVan="2026-12-08T12:00:00Z"), andere_open=False, nu=NU)
    assert uit == [a.BEGIN_VOORBIJ]


def test_halen_alleen_is_genoeg():
    halen = {"halen": {"van": "2026-12-19T09:00:00Z", "tot": "2026-12-19T11:00:00Z", "waar": "bij Marc"}}
    assert a.waarom_niet_aankondigen(concept(levering=halen), andere_open=False, nu=NU) == []


def test_de_hamer_valt_uiterlijk_op_het_einde():
    uit = a.waarom_niet_aankondigen(concept(veilingEindtijd="2026-12-15T21:30:00Z"), andere_open=False, nu=NU)
    assert uit == [a.HAMER_BUITEN_AVOND]


def test_de_hamer_mag_op_het_einde_vallen():
    assert a.waarom_niet_aankondigen(concept(veilingEindtijd="2026-12-15T21:00:00Z"), andere_open=False, nu=NU) == []


def test_een_veiling_alleen_is_geen_avond():
    uit = a.waarom_niet_aankondigen(concept(wijnen=0, veilingEindtijd="2026-12-15T20:00:00Z"), andere_open=False, nu=NU)
    assert uit == [a.GEEN_WIJN]


def test_de_hamer_valt_na_het_begin():
    uit = a.waarom_niet_aankondigen(concept(veilingEindtijd="2026-12-15T18:00:00Z"), andere_open=False, nu=NU)
    assert uit == [a.HAMER_BUITEN_AVOND]


def test_elke_reden_staat_in_de_lijst():
    assert set(a.REDENEN) == {
        a.ANDERE_AVOND, a.GEEN_TITEL, a.GEEN_TIJD, a.TIJD_OMGEKEERD, a.BEGIN_VOORBIJ, a.GEEN_LEVERING, a.GEEN_WIJN,
        a.HAMER_BUITEN_AVOND,
    }


# ---- Velden van een avond ----

TABELLEN = {"lijsten": "t-lijsten", "wijnen": "t-wijnen", "feed": "t-feed"}
BRENGEN = {"brengen": {"van": "2026-12-17T17:00:00Z", "tot": "2026-12-17T19:00:00Z"}}


def lijst(**anders):
    basis = {
        "lijstId": "l-1", "status": a.CONCEPT, "titel": "Lijst van de week",
        "openVan": "2026-12-15T18:30:00Z", "openTot": "2026-12-15T21:00:00Z", "levering": BRENGEN,
    }
    basis.update(anders)
    return basis


def fout_van(functie, *args, **kwargs):
    with pytest.raises(a.AvondFout) as gevangen:
        functie(*args, **kwargs)
    return gevangen.value


@pytest.mark.parametrize("inhoud, code", [
    ({"titel": ""}, "ongeldige_avond"),
    ({"titel": "x" * 121}, "ongeldige_avond"),
    ({"titel": "twee\nregels"}, "ongeldige_avond"),
    ({"titel": 7}, "ongeldige_avond"),
    ({"inleiding": "x" * 2001}, "ongeldige_avond"),
    ({"onbekend": 1}, "ongeldige_avond"),
    ({"lidId": "lid-1"}, "ongeldige_avond"),
    ({"openVan": "morgen"}, "ongeldig_moment"),
    ({"openVan": "2026-12-15T21:00:00Z", "openTot": "2026-12-15T18:30:00Z"}, "ongeldig_moment"),
    ({"openVan": "2026-12-15T21:00:00Z", "openTot": "2026-12-15T21:00:00Z"}, "ongeldig_moment"),
    ({"levering": {}}, "geen_levering_aangeboden"),
    ({"levering": {"halen": {"van": "2026-12-19T09:00:00Z", "tot": "2026-12-19T11:00:00Z"}}}, "geen_ophaalplek"),
    ({"levering": {"brengen": "ja"}}, "ongeldige_levering"),
])
def test_velden_die_niet_kloppen(inhoud, code):
    assert fout_van(a.controleer_velden, inhoud).code == code


def test_velden_worden_opgeschoond():
    uit = a.controleer_velden({"titel": "  Week 51 ", "inleiding": " Voor bij de kerst.\nTot dan. ", "levering": BRENGEN})
    assert uit == {"titel": "Week 51", "inleiding": "Voor bij de kerst.\nTot dan.", "levering": BRENGEN}


def test_een_nieuw_concept():
    uit = a.nieuwe_lijst({"titel": "Week 51"}, lijst_id="l-9", nu=NU)
    assert uit == {"lijstId": "l-9", "status": "concept", "aangemaakt": "2026-12-08T12:00:00Z", "titel": "Week 51"}


def test_een_nieuw_concept_kan_niet_meteen_aangekondigd_zijn():
    assert fout_van(a.nieuwe_lijst, {"titel": "x", "status": "aangekondigd"}, lijst_id="l-9", nu=NU).code == "ongeldige_avond"


# ---- Overgangen ----

def beoordeel(huidig, inhoud, andere_open=False, aantal=3, nu=NU, veiling=None):
    return a.beoordeel_wijziging(huidig, inhoud, andere_open=andere_open, aantal_wijnen=aantal, nu=nu, veiling_eindtijd=veiling)


def test_aankondigen_zet_beide_taken():
    uit = beoordeel(lijst(), {"status": "aangekondigd"})
    assert uit.status == "aangekondigd"
    assert uit.taken == ("open", "sluit")


def test_aankondigen_en_tegelijk_de_titel_wijzigen():
    uit = beoordeel(lijst(titel=None), {"status": "aangekondigd", "titel": "Week 51"})
    assert uit.velden == {"titel": "Week 51"}


def test_aankondigen_geeft_alle_redenen():
    fout = fout_van(beoordeel, lijst(titel=None, levering=None), {"status": "aangekondigd"}, andere_open=True, aantal=0)
    assert fout.code == "niet_aan_te_kondigen"
    assert fout.redenen == ["andere_avond", "geen_titel", "geen_levering", "geen_wijn"]


def test_aankondigen_vraagt_een_begin_minstens_een_minuut_vooruit():
    nu = tijd.lees("2026-12-15T18:29:30Z")
    assert fout_van(beoordeel, lijst(), {"status": "aangekondigd"}, nu=nu).redenen == ["begin_voorbij"]
    nu = tijd.lees("2026-12-15T18:28:59Z")
    assert beoordeel(lijst(), {"status": "aangekondigd"}, nu=nu).status == "aangekondigd"


def test_aankondigen_kijkt_naar_de_hamer():
    fout = fout_van(beoordeel, lijst(), {"status": "aangekondigd"}, veiling="2026-12-15T21:30:00Z")
    assert fout.redenen == ["hamer_buiten_avond"]


@pytest.mark.parametrize("huidig, naar", [
    ("concept", "open"), ("concept", "gesloten"), ("aangekondigd", "aangekondigd"), ("aangekondigd", "gesloten"),
    ("open", "aangekondigd"), ("open", "open"),
])
def test_verboden_overgangen(huidig, naar):
    assert fout_van(beoordeel, lijst(status=huidig), {"status": naar}).code == "ongeldige_overgang"


@pytest.mark.parametrize("naar", ["aangekondigd", "open", "gesloten"])
def test_een_gesloten_avond_verandert_niet(naar):
    assert fout_van(beoordeel, lijst(status="gesloten"), {"status": naar}).code == "avond_dicht"
    assert fout_van(beoordeel, lijst(status="gesloten"), {"titel": "x"}).code == "avond_dicht"


def test_een_onbekende_status():
    assert fout_van(beoordeel, lijst(), {"status": "concept"}).code == "ongeldige_avond"
    assert fout_van(beoordeel, lijst(), {"status": "live"}).code == "ongeldige_avond"


def test_eerder_beginnen_kan_alleen_vanuit_aangekondigd():
    uit = beoordeel(lijst(status="aangekondigd"), {"status": "open"})
    assert (uit.status, uit.velden, uit.taken) == ("open", {}, ())


def test_eerder_sluiten_kan_alleen_vanuit_open():
    uit = beoordeel(lijst(status="open"), {"status": "gesloten"})
    assert (uit.status, uit.velden, uit.taken) == ("gesloten", {}, ())


@pytest.mark.parametrize("naar", ["open", "gesloten"])
def test_beginnen_en_sluiten_zonder_andere_velden(naar):
    huidig = {"open": "aangekondigd", "gesloten": "open"}[naar]
    assert fout_van(beoordeel, lijst(status=huidig), {"status": naar, "titel": "x"}).code == "ongeldige_avond"


def test_een_concept_wijzigen_zet_geen_taken():
    uit = beoordeel(lijst(), {"openVan": "2026-12-15T19:00:00Z"})
    assert (uit.status, uit.velden, uit.taken) == (None, {"openVan": "2026-12-15T19:00:00Z"}, ())


def test_het_einde_voor_het_opgeslagen_begin_kan_niet():
    assert fout_van(beoordeel, lijst(), {"openTot": "2026-12-15T18:00:00Z"}).code == "ongeldig_moment"


def test_de_tijd_van_een_aangekondigde_avond_verzetten_zet_de_taken_opnieuw():
    uit = beoordeel(lijst(status="aangekondigd"), {"openTot": "2026-12-15T22:00:00Z"})
    assert uit.taken == ("open", "sluit")


def test_de_titel_van_een_aangekondigde_avond_wijzigen_zet_geen_taken():
    assert beoordeel(lijst(status="aangekondigd"), {"titel": "Week 51"}).taken == ()


def test_een_aangekondigde_avond_verzetten_naar_het_verleden_kan_niet():
    nu = tijd.lees("2026-12-15T18:00:00Z")
    uit = fout_van(beoordeel, lijst(status="aangekondigd"), {"openVan": "2026-12-15T18:00:30Z"}, nu=nu)
    assert uit.code == "ongeldig_moment"


def test_een_open_avond_verlengen_zet_alleen_de_taak_op_het_einde():
    nu = tijd.lees("2026-12-15T19:00:00Z")
    uit = beoordeel(lijst(status="open"), {"openTot": "2026-12-15T22:00:00Z"}, nu=nu)
    assert uit.taken == ("sluit",)


def test_een_open_avond_inkorten_tot_het_verleden_kan_niet():
    nu = tijd.lees("2026-12-15T19:00:00Z")
    assert fout_van(beoordeel, lijst(status="open"), {"openTot": "2026-12-15T19:00:30Z"}, nu=nu).code == "ongeldig_moment"


def test_het_begin_van_een_open_avond_ligt_vast():
    assert fout_van(beoordeel, lijst(status="open"), {"openVan": "2026-12-15T19:00:00Z"}).code == "ongeldig_moment"


# ---- De schrijfactie bij een wijziging ----

def stap(stappen, soort, positie=0):
    return stappen[positie][soort]


def gezet(update):
    """Welk veld welke waarde krijgt in een UpdateExpression met #vN = :vN."""
    namen, waarden = update["ExpressionAttributeNames"], update["ExpressionAttributeValues"]
    return {namen["#v{}".format(i)]: waarden[":v{}".format(i)] for i in range(len([n for n in namen if n.startswith("#v")]))}


def test_aankondigen_schrijft_de_status_met_de_voorwaarde_op_de_oude():
    wijziging = beoordeel(lijst(), {"status": "aangekondigd"})
    stappen = a.wijziging_stappen(tabellen=TABELLEN, lijst=lijst(), wijziging=wijziging, nu=NU)
    update = stap(stappen, "Update")
    assert update["ConditionExpression"] == "#status = :huidig"
    assert update["ExpressionAttributeValues"][":huidig"] == {"S": "concept"}
    assert gezet(update) == {"status": {"S": "aangekondigd"}, "aangekondigdOp": {"S": "2026-12-08T12:00:00Z"}}
    assert len(stappen) == 1


def test_eerder_beginnen_zet_het_begin_op_nu():
    huidig = lijst(status="aangekondigd")
    stappen = a.wijziging_stappen(tabellen=TABELLEN, lijst=huidig, wijziging=beoordeel(huidig, {"status": "open"}), nu=NU)
    assert gezet(stap(stappen, "Update")) == {"status": {"S": "open"}, "openVan": {"S": "2026-12-08T12:00:00Z"}}


def test_eerder_sluiten_schrijft_marc_sloot_de_avond_in_de_feed():
    huidig = lijst(status="open")
    wijziging = beoordeel(huidig, {"status": "gesloten"})
    stappen = a.wijziging_stappen(tabellen=TABELLEN, lijst=huidig, wijziging=wijziging, nu=NU, kenmerk="abc123")
    assert gezet(stap(stappen, "Update")) == {"status": {"S": "gesloten"}, "geslotenOp": {"S": "2026-12-08T12:00:00Z"}}
    put = stap(stappen, "Put", 1)
    assert put["TableName"] == "t-feed"
    assert put["Item"] == {
        "lijstId": {"S": "l-1"}, "tijdstipId": {"S": "2026-12-08T12:00:00Z#abc123"},
        "tijdstip": {"S": "2026-12-08T12:00:00Z"}, "soort": {"S": "gebeurtenis"}, "tekst": {"S": "Marc sloot de avond"},
    }


def test_niets_te_wijzigen_is_geen_schrijfactie():
    assert a.wijziging_stappen(tabellen=TABELLEN, lijst=lijst(), wijziging=a.Wijziging({}), nu=NU) == []


# ---- Taken ----

def test_de_taken_van_een_avond():
    open_, sluit = a.taken_voor(lijst(), ("open", "sluit"))
    assert (open_.naam, open_.expressie, open_.invoer) == ("l-1-open", "at(2026-12-15T18:30:00)", {"soort": "open", "lijstId": "l-1"})
    assert (sluit.naam, sluit.expressie, sluit.invoer) == ("l-1-sluit", "at(2026-12-15T21:00:00)", {"soort": "sluit", "lijstId": "l-1"})


@pytest.mark.parametrize("soort, van, naar, moment", [
    ("open", "aangekondigd", "open", "openVan"), ("sluit", "open", "gesloten", "openTot"),
])
def test_een_taak_heeft_de_status_en_het_moment_als_voorwaarde(soort, van, naar, moment):
    uit = a.taak_wijziging(tabellen=TABELLEN, invoer={"soort": soort, "lijstId": "l-1"}, nu=NU)
    assert uit["TableName"] == "t-lijsten"
    assert uit["Key"] == {"lijstId": {"S": "l-1"}}
    assert uit["ConditionExpression"] == "#status = :van AND #moment <= :grens"
    assert uit["ExpressionAttributeNames"] == {"#status": "status", "#moment": moment}
    waarden = uit["ExpressionAttributeValues"]
    assert (waarden[":van"], waarden[":naar"]) == ({"S": van}, {"S": naar})
    # Een taak mag een minuut te vroeg afgaan.
    assert waarden[":grens"] == {"S": tijd.iso(NU + timedelta(minutes=1))}


def test_de_taak_op_het_einde_schrijft_geslotenop():
    uit = a.taak_wijziging(tabellen=TABELLEN, invoer={"soort": "sluit", "lijstId": "l-1"}, nu=NU)
    assert "geslotenOp = :nu" in uit["UpdateExpression"]


@pytest.mark.parametrize("invoer", [None, {}, {"soort": "veiling", "lijstId": "l-1"}, {"soort": "open"}, {"soort": "open", "lijstId": ""}])
def test_een_taak_met_vreemde_invoer(invoer):
    with pytest.raises(ValueError):
        a.taak_wijziging(tabellen=TABELLEN, invoer=invoer, nu=NU)


# ---- De feed ----

def test_een_rij_in_de_feed_heeft_een_tijdstip_en_zes_willekeurige_tekens():
    rij = a.feed_rij("l-1", "wijn", NU, wijn_id="w-1")
    tijdstip, kenmerk = rij["tijdstipId"].split("#")
    assert tijdstip == rij["tijdstip"] == "2026-12-08T12:00:00Z"
    assert re.fullmatch(r"[a-z0-9]{6}", kenmerk)
    assert set(rij) == {"lijstId", "tijdstipId", "tijdstip", "soort", "wijnId"}


def test_twee_rijen_in_dezelfde_seconde_botsen_niet():
    assert len({a.feed_rij("l-1", "bericht", NU, tekst="x")["tijdstipId"] for _ in range(50)}) == 50


@pytest.mark.parametrize("soort, extra", [
    ("wijn", {}), ("wijn", {"wijn_id": "w-1", "tekst": "x"}), ("bericht", {}), ("bericht", {"tekst": "x", "wijn_id": "w-1"}),
    ("lid", {"tekst": "x"}),
])
def test_een_rij_heeft_een_wijn_of_een_tekst(soort, extra):
    with pytest.raises(ValueError):
        a.feed_rij("l-1", soort, NU, **extra)


def test_een_rij_in_de_feed_bevat_nooit_een_lid():
    # Elke rij die de regels maken, heeft alleen de velden van de feed: geen lidId en geen naam.
    rijen = [
        a.feed_rij("l-1", "wijn", NU, wijn_id="w-1"),
        a.feed_rij("l-1", "bericht", NU, tekst="Proost"),
        a.bericht_stappen(tabellen=TABELLEN, lijst=lijst(status="open"), tekst="Proost", nu=NU)[0],
    ]
    huidig = lijst(status="open")
    sluiten = a.wijziging_stappen(tabellen=TABELLEN, lijst=huidig, wijziging=beoordeel(huidig, {"status": "gesloten"}), nu=NU)
    tafel = a.op_tafel_stappen(tabellen=TABELLEN, lijst=huidig, wijn=wijn(), nu=NU)
    for stappen in (sluiten, tafel):
        rijen.append({k: list(v.values())[0] for k, v in stap(stappen, "Put", len(stappen) - 1)["Item"].items()})
    for rij in rijen:
        assert set(rij) <= {"lijstId", *a.FEED_VELDEN}
        assert "lid" not in json.dumps(rij).lower()


@pytest.mark.parametrize("tekst", ["", "   ", "x" * 281, "twee\nregels", "kijk op https://voorbeeld.nl", "zie www.voorbeeld.nl", None, 5])
def test_een_bericht_dat_niet_mag(tekst):
    assert fout_van(a.controleer_bericht, tekst).code == "ongeldig_bericht"


def test_een_bericht_van_280_tekens_mag():
    assert a.controleer_bericht(" " + "x" * 280 + " ") == "x" * 280


def test_een_bericht_alleen_bij_een_open_avond():
    assert fout_van(a.bericht_stappen, tabellen=TABELLEN, lijst=lijst(status="aangekondigd"), tekst="Proost", nu=NU).code == "avond_dicht"


def test_een_bericht_controleert_de_avond_in_dezelfde_transactie():
    rij, stappen = a.bericht_stappen(tabellen=TABELLEN, lijst=lijst(status="open"), tekst=" Proost ", nu=NU, kenmerk="k1k1k1")
    assert rij["tekst"] == "Proost" and rij["soort"] == "bericht"
    assert stap(stappen, "ConditionCheck")["ConditionExpression"] == "#status = :open"
    assert stap(stappen, "Put", 1)["ConditionExpression"] == "attribute_not_exists(tijdstipId)"


# ---- Op tafel ----

def wijn(**anders):
    basis = {"wijnId": "w-1", "lijstId": "l-1", "soort": "vast", "naam": "Verdejo", "prijs": 975, "voorraad": 12}
    basis.update(anders)
    return basis


def test_op_tafel_zet_optafelsinds_en_partij_en_schrijft_de_feed():
    stappen = a.op_tafel_stappen(tabellen=TABELLEN, lijst=lijst(status="open"), wijn=wijn(), nu=NU, kenmerk="abcdef")
    assert stap(stappen, "ConditionCheck")["TableName"] == "t-lijsten"
    update = stap(stappen, "Update", 1)
    assert update["UpdateExpression"] == "SET opTafelSinds = :nu, partij = :voorraad"
    assert "attribute_not_exists(opTafelSinds)" in update["ConditionExpression"]
    assert "voorraad = :voorraad" in update["ConditionExpression"]
    assert update["ExpressionAttributeValues"][":voorraad"] == {"N": "12"}
    assert stap(stappen, "Put", 2)["Item"]["wijnId"] == {"S": "w-1"}
    assert stap(stappen, "Put", 2)["Item"]["soort"] == {"S": "wijn"}


@pytest.mark.parametrize("status", ["concept", "aangekondigd", "gesloten"])
def test_op_tafel_alleen_bij_een_open_avond(status):
    assert fout_van(a.op_tafel_stappen, tabellen=TABELLEN, lijst=lijst(status=status), wijn=wijn(), nu=NU).code == "avond_dicht"


def test_op_tafel_kan_maar_een_keer():
    staat = wijn(opTafelSinds="2026-12-08T11:00:00Z")
    assert fout_van(a.op_tafel_stappen, tabellen=TABELLEN, lijst=lijst(status="open"), wijn=staat, nu=NU).code == "al_op_tafel"


@pytest.mark.parametrize("anders", [{"soort": "bieding"}, {"lijstId": "l-2"}])
def test_op_tafel_alleen_een_wijn_van_de_lijst_van_deze_avond(anders):
    assert fout_van(a.op_tafel_stappen, tabellen=TABELLEN, lijst=lijst(status="open"), wijn=wijn(**anders), nu=NU).code == "niet_gevonden"


def test_op_tafel_zonder_avond():
    assert fout_van(a.op_tafel_stappen, tabellen=TABELLEN, lijst=None, wijn=wijn(), nu=NU).code == "niet_gevonden"


# ---- Het aanbod ----

KLAAR = wijn(wijnId="w-klaar", letter="A", volgorde=1, kenmerkenBron="model", tekstBron="zelf", aangemaakt="x")
OP_TAFEL = wijn(wijnId="w-tafel", letter="B", volgorde=2, partij=12, opTafelSinds="2026-12-15T18:41:00Z")
OP = wijn(wijnId="w-op", volgorde=3, voorraad=0, partij=6, opTafelSinds="2026-12-15T18:45:00Z", opSinds="2026-12-15T19:00:00Z")
VEILING = {
    "wijnId": "w-9", "lijstId": "l-1", "soort": "bieding", "naam": "Barolo", "biedingStatus": "klaar", "startbod": 30000,
    "minimaleVerhoging": 1000, "minimaalVolgendBod": 30000, "eindtijd": "2026-12-15T20:30:00Z", "hoogsteBieder": "lid-7",
}


def rij(moment, kenmerk, **inhoud):
    return {"lijstId": "l-1", "tijdstipId": "{}#{}".format(moment, kenmerk), "tijdstip": moment, **inhoud}


FEED = [
    rij("2026-12-15T18:45:00Z", "bbbbbb", soort="wijn", wijnId="w-op"),
    rij("2026-12-15T18:41:00Z", "aaaaaa", soort="wijn", wijnId="w-tafel"),
    rij("2026-12-15T18:50:00Z", "cccccc", soort="bericht", tekst="Proost"),
]


def test_zonder_avond_alleen_een_lege_lijst():
    assert a.bouw_aanbod(None, [], [], "lid-1") == {"wijnen": []}
    assert a.bouw_aanbod(lijst(), [KLAAR], [], "lid-1") == {"wijnen": []}


def test_bij_een_aangekondigde_avond_alle_wijnen_die_klaarstaan():
    uit = a.bouw_aanbod(lijst(status="aangekondigd", inleiding="Tot dan."), [KLAAR, OP_TAFEL], [], "lid-1")
    assert uit["avond"] == {
        "lijstId": "l-1", "titel": "Lijst van de week", "inleiding": "Tot dan.", "status": "aangekondigd",
        "openVan": "2026-12-15T18:30:00Z", "openTot": "2026-12-15T21:00:00Z", "levering": BRENGEN, "herinnerMij": False,
    }
    assert [w["wijnId"] for w in uit["wijnen"]] == ["w-klaar", "w-tafel"]
    assert "feed" not in uit and "veiling" not in uit


@pytest.mark.parametrize("status", ["open", "gesloten"])
def test_daarna_alleen_wat_op_tafel_staat_of_stond(status):
    uit = a.bouw_aanbod(lijst(status=status), [KLAAR, OP_TAFEL, OP], FEED, "lid-1")
    assert [w["wijnId"] for w in uit["wijnen"]] == ["w-tafel", "w-op"]
    assert uit["wijnen"][1] == {
        "wijnId": "w-op", "naam": "Verdejo", "prijs": 975, "voorraad": 0, "partij": 6,
        "opTafelSinds": "2026-12-15T18:45:00Z", "opSinds": "2026-12-15T19:00:00Z",
    }


def test_een_lid_ziet_geen_letter_volgorde_of_bron():
    tekst = json.dumps(a.bouw_aanbod(lijst(status="aangekondigd"), [KLAAR], [], "lid-1"))
    for veld in ("letter", "volgorde", "kenmerkenBron", "tekstBron", "aangemaakt", "soort"):
        assert '"{}"'.format(veld) not in tekst


def test_de_feed_op_volgorde_zonder_lijstid():
    uit = a.bouw_aanbod(lijst(status="open"), [OP_TAFEL], FEED, "lid-1")
    assert [rij["tijdstipId"][-6:] for rij in uit["feed"]] == ["aaaaaa", "bbbbbb", "cccccc"]
    assert all("lijstId" not in rij for rij in uit["feed"])


def test_met_sinds_alleen_de_nieuwe_rijen_maar_wel_de_actuele_voorraad():
    uit = a.bouw_aanbod(lijst(status="open"), [OP_TAFEL, OP], FEED, "lid-1", sinds="2026-12-15T18:45:00Z")
    # sinds is inclusief: de web-app laat rijen vallen die ze al kent.
    assert [rij["tijdstipId"][-6:] for rij in uit["feed"]] == ["bbbbbb", "cccccc"]
    assert [w["voorraad"] for w in uit["wijnen"]] == [12, 0]


def test_met_sinds_na_de_laatste_rij_geen_feed():
    uit = a.bouw_aanbod(lijst(status="open"), [OP_TAFEL], FEED, "lid-1", sinds="2026-12-15T19:00:00Z")
    assert "feed" not in uit
    assert uit["avond"]["status"] == "open"


def test_de_veiling_zonder_hoogste_bieder_met_een_lege_biedlog():
    uit = a.bouw_aanbod(lijst(status="open"), [OP_TAFEL, VEILING], [], "lid-7")
    assert uit["veiling"]["mijnBodIsHoogste"] is True
    assert uit["veiling"]["biedlog"] == []
    assert "hoogsteBieder" not in uit["veiling"]
    assert "lid-7" not in json.dumps(uit)
    assert [w["wijnId"] for w in uit["wijnen"]] == ["w-tafel"]


def test_alleen_brengen_en_halen_van_de_levering():
    uit = a.bouw_aanbod(lijst(status="open", levering={"brengen": {**BRENGEN["brengen"], "intern": "x"}}), [], [], "lid-1")
    assert uit["avond"]["levering"] == BRENGEN


# ---- Beheer ----

def test_marc_ziet_ook_wat_klaarstaat_maar_nooit_wie_bood():
    uit = a.beheer_lijst(lijst(status="concept", aangemaakt="2026-12-08T12:00:00Z", intern="x"), [KLAAR, VEILING])
    assert uit["status"] == "concept" and "intern" not in uit
    assert [w["wijnId"] for w in uit["wijnen"]] == ["w-klaar", "w-9"]
    assert uit["wijnen"][0]["letter"] == "A"
    assert "hoogsteBieder" not in json.dumps(uit)


def test_telling_van_de_wijnen_en_de_hamer():
    assert a.telling([KLAAR, OP_TAFEL, VEILING]) == (2, "2026-12-15T20:30:00Z")
    assert a.telling([]) == (0, None)


def test_elke_foutcode_heeft_een_status_en_een_melding():
    for code, (status, bericht) in a.FOUTEN.items():
        assert status in (400, 404, 409), code
        assert bericht and "lid" not in bericht.lower()


# ---- Een avond die vanzelf loopt (roadmap onderwerp 30, stap C) ----

ZES = ["2026-12-15T18:30:00Z", "2026-12-15T18:54:00Z", "2026-12-15T19:18:00Z", "2026-12-15T19:42:00Z",
       "2026-12-15T20:06:00Z", "2026-12-15T20:30:00Z"]


def test_zes_wijnen_in_tweeenhalf_uur():
    assert a.verdeel("2026-12-15T18:30:00Z", "2026-12-15T21:00:00Z", 6) == ZES


def test_een_wijn_komt_op_het_begin():
    assert a.verdeel("2026-12-15T18:30:00Z", "2026-12-15T21:00:00Z", 1) == ["2026-12-15T18:30:00Z"]


def test_een_avond_korter_dan_een_halfuur():
    assert a.verdeel("2026-12-15T18:30:00Z", "2026-12-15T18:55:00Z", 2) == ["2026-12-15T18:30:00Z"] * 2


def test_vanzelf_is_waar_of_weg():
    assert a.controleer_velden({"vanzelf": True}) == {"vanzelf": True}
    assert a.controleer_velden({"vanzelf": False}) == {"vanzelf": None}
    assert fout_van(a.controleer_velden, {"vanzelf": "ja"}).code == "ongeldige_avond"
    assert "vanzelf" not in a.nieuwe_lijst({"vanzelf": False}, lijst_id="l-9", nu=NU)
    assert a.nieuwe_lijst({"vanzelf": True}, lijst_id="l-9", nu=NU)["vanzelf"] is True


def test_een_tijd_binnen_de_avond():
    assert a.controleer_gepland(lijst(), "2026-12-15T21:00:00Z", nu=NU) == "2026-12-15T21:00:00Z"
    assert fout_van(a.controleer_gepland, lijst(), "2026-12-15T18:29:00Z", nu=NU).code == "tijd_buiten_avond"
    assert fout_van(a.controleer_gepland, lijst(), "2026-12-15T21:01:00Z", nu=NU).code == "tijd_buiten_avond"
    assert fout_van(a.controleer_gepland, lijst(), "straks", nu=NU).code == "ongeldige_wijn"


def test_een_tijd_op_een_open_avond_ligt_in_de_toekomst():
    nu = tijd.lees("2026-12-15T19:00:00Z")
    assert fout_van(a.controleer_gepland, lijst(status="open"), "2026-12-15T19:00:30Z", nu=nu).code == "ongeldig_moment"
    assert a.controleer_gepland(lijst(status="open"), "2026-12-15T19:10:00Z", nu=nu)


def test_aankondigen_met_vanzelf_zet_ook_de_taken_tafel():
    uit = a.beoordeel_wijziging(
        lijst(vanzelf=True), {"status": "aangekondigd"}, andere_open=False, aantal_wijnen=6, nu=NU, geplande=ZES
    )
    assert uit.taken == ("open", "sluit", "tafel")


def test_aankondigen_met_een_tijd_buiten_de_avond():
    fout = fout_van(
        a.beoordeel_wijziging, lijst(vanzelf=True), {"status": "aangekondigd"}, andere_open=False, aantal_wijnen=1,
        nu=NU, geplande=["2026-12-15T21:30:00Z"],
    )
    assert fout.code == "tijd_buiten_avond"


def test_zonder_vanzelf_tellen_de_tijden_niet():
    uit = a.beoordeel_wijziging(
        lijst(), {"status": "aangekondigd"}, andere_open=False, aantal_wijnen=1, nu=NU, geplande=["2026-12-15T21:30:00Z"]
    )
    assert uit.taken == ("open", "sluit")


def test_vanzelf_aanzetten_na_aankondigen_zet_de_taken_tafel():
    uit = a.beoordeel_wijziging(lijst(status="aangekondigd"), {"vanzelf": True}, andere_open=False, aantal_wijnen=6, nu=NU, geplande=ZES)
    assert uit.taken == ("tafel",)


def test_vanzelf_aanzetten_op_een_open_avond_kan_niet():
    fout = fout_van(a.beoordeel_wijziging, lijst(status="open"), {"vanzelf": True}, andere_open=False, aantal_wijnen=1, nu=NU)
    assert fout.code == "ongeldige_overgang"


def test_een_vanzelf_avond_verzetten_buiten_de_tijden_kan_niet():
    fout = fout_van(
        a.beoordeel_wijziging, lijst(status="aangekondigd", vanzelf=True), {"openVan": "2026-12-15T19:00:00Z"},
        andere_open=False, aantal_wijnen=6, nu=NU, geplande=ZES,
    )
    assert fout.code == "tijd_buiten_avond"


def test_ik_doe_het_zelf_wist_de_tijden():
    huidig = lijst(status="open", vanzelf=True)
    wijziging = a.beoordeel_wijziging(huidig, {"vanzelf": False}, andere_open=False, aantal_wijnen=2, nu=NU)
    assert wijziging.wis_gepland and wijziging.taken == ()
    wijnen = [
        wijn(wijnId="w-1", opTafelGepland=ZES[0], opTafelSinds=ZES[0]),
        wijn(wijnId="w-2", opTafelGepland=ZES[1]),
        wijn(wijnId="w-3"),
    ]
    stappen = a.wijziging_stappen(tabellen=TABELLEN, lijst=huidig, wijziging=wijziging, nu=NU, wijnen=wijnen)
    assert stappen[0]["Update"]["UpdateExpression"] == "REMOVE #v0"
    assert stappen[0]["Update"]["ExpressionAttributeNames"]["#v0"] == "vanzelf"
    assert [s["Update"]["Key"] for s in stappen[1:]] == [{"wijnId": {"S": "w-2"}}]
    assert stappen[1]["Update"]["UpdateExpression"] == "REMOVE opTafelGepland"


def test_de_taak_tafel_heeft_een_naam_die_in_scheduler_past():
    lijst_id = "l-" + "a" * 32
    wijn_id = "w-" + "0123456789abcdef" * 2
    lang = "{}-tafel-{}".format(lijst_id, wijn_id)
    assert len(lang) > a.MAX_TAAKNAAM
    [taak] = a.taken_voor({"lijstId": lijst_id}, ("tafel",), [wijn(wijnId=wijn_id, lijstId=lijst_id, opTafelGepland=ZES[2])])
    assert taak.naam == lijst_id + "-tafel-0123456789abcdef"
    assert len(taak.naam) <= a.MAX_TAAKNAAM
    assert taak.expressie == "at(2026-12-15T19:18:00)"
    assert taak.invoer == {"soort": "tafel", "lijstId": lijst_id, "wijnId": wijn_id}


def test_geen_taak_tafel_voor_een_wijn_zonder_tijd_op_tafel_of_de_veiling():
    wijnen = [wijn(wijnId="w-1"), wijn(wijnId="w-2", opTafelGepland=ZES[0], opTafelSinds=ZES[0]),
              wijn(wijnId="w-3", soort="bieding", opTafelGepland=ZES[1])]
    assert a.taken_voor(lijst(), ("tafel",), wijnen) == []


def test_een_te_lange_naam_faalt():
    with pytest.raises(ValueError):
        a.taaknaam_tafel("l-" + "a" * 60, "w-1")


VANZELF = dict(status="open", vanzelf=True)
NA_BEGIN = tijd.lees("2026-12-15T18:30:20Z")


def test_de_taak_zet_de_wijn_op_tafel_met_de_voorwaarden_erbij():
    stappen = a.tafel_stappen(
        tabellen=TABELLEN, lijst=lijst(**VANZELF), wijn=wijn(opTafelGepland=ZES[0]), nu=NA_BEGIN, kenmerk="abcdef"
    )
    assert [list(s)[0] for s in stappen] == ["ConditionCheck", "Update", "Put"]
    assert stappen[0]["ConditionCheck"]["ConditionExpression"] == "#status = :open AND vanzelf = :waar"
    update = stappen[1]["Update"]
    assert update["ConditionExpression"].endswith("AND opTafelGepland <= :grens")
    assert update["ExpressionAttributeValues"][":grens"] == {"S": "2026-12-15T18:31:20Z"}


def test_de_zin_komt_direct_na_de_wijn_in_de_feed():
    stappen = a.tafel_stappen(
        tabellen=TABELLEN, lijst=lijst(**VANZELF), wijn=wijn(opTafelGepland=ZES[0], zin="Hier begint het."), nu=NA_BEGIN,
        kenmerk="abcdef",
    )
    wijnrij, zinrij = stappen[2]["Put"]["Item"], stappen[3]["Put"]["Item"]
    assert wijnrij["soort"] == {"S": "wijn"}
    assert zinrij["soort"] == {"S": "bericht"} and zinrij["tekst"] == {"S": "Hier begint het."}
    assert zinrij["tijdstipId"]["S"] > wijnrij["tijdstipId"]["S"]
    assert zinrij["tijdstip"] == {"S": "2026-12-15T18:30:21Z"}


def test_marcs_knop_schrijft_de_zin_ook():
    stappen = a.op_tafel_stappen(tabellen=TABELLEN, lijst=lijst(status="open"), wijn=wijn(zin="Proef maar."), nu=NU)
    assert stappen[-1]["Put"]["Item"]["tekst"] == {"S": "Proef maar."}


def test_een_taak_die_te_vroeg_afgaat_doet_niets():
    vroeg = tijd.lees("2026-12-15T18:52:00Z")
    fout = fout_van(a.tafel_stappen, tabellen=TABELLEN, lijst=lijst(**VANZELF), wijn=wijn(opTafelGepland=ZES[1]), nu=vroeg)
    assert fout.code == a.TE_VROEG


def test_een_taak_een_minuut_te_vroeg_mag():
    bijna = tijd.lees("2026-12-15T18:53:10Z")
    assert a.tafel_stappen(tabellen=TABELLEN, lijst=lijst(**VANZELF), wijn=wijn(opTafelGepland=ZES[1]), nu=bijna)


def test_een_taak_voor_een_wijn_die_al_op_tafel_staat_doet_niets():
    staat = wijn(opTafelGepland=ZES[0], opTafelSinds="2026-12-15T18:29:00Z")
    assert fout_van(a.tafel_stappen, tabellen=TABELLEN, lijst=lijst(**VANZELF), wijn=staat, nu=NA_BEGIN).code == "al_op_tafel"


def test_een_taak_nadat_de_tijd_verschoven_is_doet_niets():
    later = wijn(opTafelGepland="2026-12-15T19:30:00Z")
    assert fout_van(a.tafel_stappen, tabellen=TABELLEN, lijst=lijst(**VANZELF), wijn=later, nu=NA_BEGIN).code == a.TE_VROEG


def test_een_taak_na_ik_doe_het_zelf_doet_niets():
    assert fout_van(a.tafel_stappen, tabellen=TABELLEN, lijst=lijst(status="open"), wijn=wijn(), nu=NA_BEGIN).code == a.NIET_VANZELF
    assert fout_van(a.tafel_stappen, tabellen=TABELLEN, lijst=lijst(**VANZELF), wijn=wijn(), nu=NA_BEGIN).code == a.NIET_GEPLAND


def test_een_wijn_zonder_flessen_komt_niet_op_tafel():
    leeg = wijn(opTafelGepland=ZES[0], voorraad=0)
    assert fout_van(a.tafel_stappen, tabellen=TABELLEN, lijst=lijst(**VANZELF), wijn=leeg, nu=NA_BEGIN).code == a.GEEN_VOORRAAD


def test_een_taak_bij_een_avond_die_nog_niet_open_is():
    fout = fout_van(
        a.tafel_stappen, tabellen=TABELLEN, lijst=lijst(status="aangekondigd", vanzelf=True), wijn=wijn(opTafelGepland=ZES[0]),
        nu=NA_BEGIN,
    )
    assert fout.code == "avond_dicht"


@pytest.mark.parametrize("invoer", [
    {"soort": "tafel", "lijstId": "l-1"}, {"soort": "tafel", "wijnId": "w-1"}, {"soort": "tafel", "lijstId": "", "wijnId": "w-1"},
    {"soort": "open", "lijstId": "l-1", "wijnId": "w-1"}, "tafel",
])
def test_een_taak_tafel_met_vreemde_invoer(invoer):
    with pytest.raises(ValueError):
        a.tafel_invoer(invoer)


def test_leden_zien_geen_tijd_of_zin():
    klaar = wijn(wijnId="w-klaar", opTafelGepland=ZES[0], zin="Geheim tot het zover is.")
    uit = a.bouw_aanbod(lijst(status="aangekondigd", vanzelf=True), [klaar], [], "lid-1")
    assert "opTafelGepland" not in uit["wijnen"][0] and "zin" not in uit["wijnen"][0]
    assert "vanzelf" not in uit["avond"]


def test_marc_ziet_de_tijd_de_zin_en_vanzelf():
    uit = a.beheer_lijst(lijst(vanzelf=True), [wijn(opTafelGepland=ZES[0], zin="Proef maar.")])
    assert uit["vanzelf"] is True
    assert uit["wijnen"][0]["opTafelGepland"] == ZES[0] and uit["wijnen"][0]["zin"] == "Proef maar."
