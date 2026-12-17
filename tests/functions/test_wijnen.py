"""Een wijn van de lijst klaarzetten en wijzigen (domein/wijnen.py)."""
from datetime import datetime, timezone

import pytest

from wijnclub.domein import avond, wijnen

NU = datetime(2026, 12, 8, 12, 0, tzinfo=timezone.utc)
TABELLEN = {"lijsten": "t-lijsten", "wijnen": "t-wijnen", "feed": "t-feed"}
NIEUW = {"lijstId": "l-1", "naam": "Verdejo 2024", "prijs": 975, "voorraad": 12}


def fout_van(functie, *args, **kwargs):
    with pytest.raises(avond.AvondFout) as gevangen:
        functie(*args, **kwargs)
    return gevangen.value


def test_een_volledige_wijn():
    inhoud = {
        **NIEUW, "korteNaam": "Verdejo", "producent": " Bodega Voorbeeld ", "jaargang": 2024, "streek": "Rueda",
        "kleur": "wit", "land": "Spanje", "volheid": "licht", "kenmerkenBron": "marc", "druif": "Verdejo",
        "tekst": "Fris en strak.\nLekker bij vis.", "tekstBron": "zelf", "spijs": "Vis", "drinken": "Nu", "letter": "J",
    }
    uit = wijnen.controleer(inhoud, nieuw=True)
    assert uit["producent"] == "Bodega Voorbeeld"
    assert uit["tekst"] == "Fris en strak.\nLekker bij vis."
    assert set(uit) == set(inhoud)


@pytest.mark.parametrize("weg", ["lijstId", "naam", "prijs", "voorraad"])
def test_een_nieuwe_wijn_mist_een_verplicht_veld(weg):
    inhoud = {k: v for k, v in NIEUW.items() if k != weg}
    assert fout_van(wijnen.controleer, inhoud, nieuw=True).code == "ongeldige_wijn"


@pytest.mark.parametrize("anders", [
    {"prijs": 0}, {"prijs": 9.75}, {"prijs": "975"}, {"prijs": True}, {"prijs": 100_001},
    {"voorraad": 0}, {"voorraad": 1000}, {"jaargang": 1800}, {"jaargang": "2024"},
    {"naam": ""}, {"naam": "x" * 121}, {"naam": "twee\nregels"}, {"naam": "zie www.voorbeeld.nl"},
    {"korteNaam": "x" * 41}, {"kleur": "paars"}, {"volheid": "zwaar"}, {"kenmerkenBron": "lid"},
    {"tekstBron": "model"}, {"letter": "j"}, {"letter": "ABC"}, {"soort": "bieding"}, {"foto": "x"},
    {"lidId": "lid-1"}, {"volgorde": 3}, {"lijstId": ""},
])
def test_een_veld_dat_niet_klopt(anders):
    assert fout_van(wijnen.controleer, {**NIEUW, **anders}, nieuw=True).code == "ongeldige_wijn"


def test_wijzigen_mag_zonder_avond_en_met_volgorde():
    assert wijnen.controleer({"prijs": 1050, "volgorde": 3}, nieuw=False) == {"prijs": 1050, "volgorde": 3}
    assert fout_van(wijnen.controleer, {"lijstId": "l-2"}, nieuw=False).code == "ongeldige_wijn"


def test_de_eerste_wijn_krijgt_a_en_de_volgende_vrije_letter():
    assert wijnen.volgende_letter([]) == "A"
    bestaande = [{"soort": "vast", "letter": "A"}, {"soort": "vast", "letter": "C"}, {"soort": "bieding"}]
    assert wijnen.volgende_letter(bestaande) == "D"
    assert wijnen.volgende_letter([{"soort": "vast", "letter": "B"}]) == "C"
    assert wijnen.volgende_letter([{"soort": "vast", "letter": "Z"}] * 26) == "AA"


def test_de_volgorde_komt_na_de_laatste():
    assert wijnen.volgende_volgorde([]) == 1
    assert wijnen.volgende_volgorde([{"volgorde": 2}, {"volgorde": 7}, {}]) == 8


def test_een_nieuwe_wijn_staat_klaar_en_niet_op_tafel():
    uit = wijnen.nieuwe_wijn(wijnen.controleer(NIEUW, nieuw=True), wijn_id="w-1", bestaande=[], nu=NU)
    assert uit == {
        **NIEUW, "wijnId": "w-1", "soort": "vast", "letter": "A", "volgorde": 1, "aangemaakt": "2026-12-08T12:00:00Z",
    }
    assert "opTafelSinds" not in uit


def test_marcs_letter_blijft():
    uit = wijnen.nieuwe_wijn({**NIEUW, "letter": "J"}, wijn_id="w-1", bestaande=[], nu=NU)
    assert uit["letter"] == "J"


@pytest.mark.parametrize("lijst, code", [(None, "niet_gevonden"), ({"status": "gesloten"}, "avond_dicht")])
def test_alleen_op_een_avond_die_niet_gesloten_is(lijst, code):
    assert fout_van(wijnen.controleer_avond, lijst).code == code


@pytest.mark.parametrize("status", ["concept", "aangekondigd", "open"])
def test_klaarzetten_kan_tot_de_avond_sluit(status):
    wijnen.controleer_avond({"status": status})


def test_klaarzetten_controleert_de_avond_in_dezelfde_transactie():
    wijn = wijnen.nieuwe_wijn(NIEUW, wijn_id="w-1", bestaande=[], nu=NU)
    controle, put = wijnen.klaarzet_stappen(tabellen=TABELLEN, wijn=wijn)
    assert controle["ConditionCheck"]["ConditionExpression"] == "#status IN (:concept, :aangekondigd, :open)"
    assert put["Put"]["ConditionExpression"] == "attribute_not_exists(wijnId)"
    assert put["Put"]["Item"]["prijs"] == {"N": "975"}


def test_wijzigen_alleen_zolang_de_wijn_niet_op_tafel_staat():
    wijn = {"wijnId": "w-1", "lijstId": "l-1", "soort": "vast"}
    stappen = wijnen.wijzig_stappen(tabellen=TABELLEN, wijn=wijn, velden={"prijs": 1050})
    update = stappen[1]["Update"]
    assert "attribute_not_exists(opTafelSinds)" in update["ConditionExpression"]
    assert update["ExpressionAttributeNames"] == {"#v0": "prijs"}
    assert fout_van(
        wijnen.wijzig_stappen, tabellen=TABELLEN, wijn={**wijn, "opTafelSinds": "2026-12-08T11:00:00Z"}, velden={"prijs": 1}
    ).code == "al_op_tafel"


def test_de_veiling_wijzig_je_hier_niet():
    wijn = {"wijnId": "w-9", "lijstId": "l-1", "soort": "bieding"}
    assert fout_van(wijnen.wijzig_stappen, tabellen=TABELLEN, wijn=wijn, velden={"naam": "x"}).code == "ongeldige_wijn"


def test_niets_te_wijzigen():
    assert wijnen.wijzig_stappen(tabellen=TABELLEN, wijn={"wijnId": "w-1", "lijstId": "l-1", "soort": "vast"}, velden={}) == []


def test_marc_ziet_nooit_wie_bood():
    uit = wijnen.beheer({"wijnId": "w-9", "lijstId": "l-1", "soort": "bieding", "naam": "Barolo", "hoogsteBieder": "lid-7"})
    assert "hoogsteBieder" not in uit


# ---- Over deze wijn: de opgezochte tekst met haar bronnen (domein/over.py) ----

OVER = {"tekst": "Een blend uit de Rhône.\nSmaak: Donker fruit.", "bronnen": [{"titel": "Domaine Voorbeeld", "url": "https://domaine-voorbeeld.example/"}]}


def test_een_wijn_met_een_tekst_over_de_wijn():
    assert wijnen.controleer({**NIEUW, "over": OVER}, nieuw=True)["over"] == OVER
    assert wijnen.controleer({"over": OVER}, nieuw=False) == {"over": OVER}


@pytest.mark.parametrize("over", [
    None, "tekst", {"tekst": "Zonder bronnen.", "bronnen": []}, {"tekst": "Alleen tekst."},
    {**OVER, "bronnen": [{"titel": "t", "url": "http://voorbeeld.example/"}]}, {**OVER, "tekst": "Zie www.voorbeeld.nl"},
])
def test_een_tekst_over_de_wijn_die_niet_klopt(over):
    assert fout_van(wijnen.controleer, {**NIEUW, "over": over}, nieuw=True).code == "ongeldige_wijn"


def test_wijzigen_met_null_haalt_de_tekst_over_de_wijn_weg():
    wijn = {"wijnId": "w-1", "lijstId": "l-1", "soort": "vast"}
    velden = wijnen.controleer({"prijs": 1050, "over": None}, nieuw=False)
    update = wijnen.wijzig_stappen(tabellen=TABELLEN, wijn=wijn, velden=velden)[1]["Update"]
    assert update["UpdateExpression"] == "SET #v1 = :v1 REMOVE #v0"
    assert update["ExpressionAttributeNames"] == {"#v0": "over", "#v1": "prijs"}
    assert set(update["ExpressionAttributeValues"]) == {":v1", ":vast"}

    alleen_weg = wijnen.wijzig_stappen(tabellen=TABELLEN, wijn=wijn, velden={"over": None})[1]["Update"]
    assert alleen_weg["UpdateExpression"] == "REMOVE #v0"
    assert set(alleen_weg["ExpressionAttributeValues"]) == {":vast"}


def test_marc_en_het_lid_zien_de_tekst_over_de_wijn():
    assert wijnen.beheer({"wijnId": "w-1", "naam": "Rouge", "over": OVER})["over"] == OVER
    assert "over" in avond.AANBOD_WIJN_VELDEN
