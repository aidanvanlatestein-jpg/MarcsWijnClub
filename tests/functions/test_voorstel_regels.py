"""Het voorstel en de huisregels (onderwerp 30, stap B). De gedeelde gevallen staan in test_gedeeld.py; hier wat
alleen aan de kant van Python getest hoeft te worden. Alle kaarten zijn verzonnen."""
import copy

import pytest

from wijnclub.domein import huisregels, tijd, voorstel

NU = tijd.lees("2026-12-20T10:00:00Z")

REGELS = {
    "aan": True, "weekdag": "donderdag", "begintijd": "19:30", "duurMinuten": 150, "titel": "Lijst van de week",
    "levering": {"brengen": True, "halen": True, "waar": "bij Marc"}, "aantalWijnen": 3, "minimumWijnen": 2,
    "mix": {"wit": 1, "rood": 2}, "minFlessen": 6, "prijsgrens": 1500, "dagenVooraf": 3,
}


def kaart(kaart_id, kleur="rood", prijs=1200, flessen=12, aangemaakt="2026-10-01T09:00:00Z", **extra):
    return {"kaartId": kaart_id, "naam": kaart_id, "kleur": kleur, "prijs": prijs, "flessen": flessen,
            "aangemaakt": aangemaakt, "foto": "/voorbeeld/x.jpg", "tekst": "Voorbeeld.", **extra}


def test_redenen_zijn_vaste_codes():
    assert voorstel.REDENEN == ("voorkeur", "restant", "ligt_het_langst", "vult_de_mix")


def test_aantal_is_alles_wat_er_ligt_en_prijs_van_de_kaart():
    uit = voorstel.stel_voor([kaart("k-wit", "wit", 1800, 18), kaart("k-a", flessen=7), kaart("k-b", flessen=24)], REGELS, None, NU)
    assert [(w["kaartId"], w["prijs"], w["aantal"]) for w in uit["wijnen"]] == [("k-wit", 1800, 18), ("k-a", 1200, 7), ("k-b", 1200, 24)]


def test_minder_dan_min_flessen_valt_af():
    uit = voorstel.stel_voor([kaart("k-wit", "wit"), kaart("k-a", flessen=5), kaart("k-b")], REGELS, None, NU)
    assert [w["kaartId"] for w in uit["wijnen"]] == ["k-wit", "k-b"]
    assert uit["tekort"] == {"nodig": 3, "gevonden": 2, "kleuren": {"rood": 1}}


def test_een_wijn_op_de_grens_telt_als_erboven():
    uit = voorstel.stel_voor([kaart("k-wit", "wit", 1500), kaart("k-a", prijs=1400), kaart("k-b", prijs=1450)], REGELS, None, NU)
    assert {w["kaartId"] for w in uit["wijnen"]} == {"k-wit", "k-a", "k-b"}


def test_restant_gaat_voor_wat_langer_ligt():
    kaarten = [kaart("k-wit", "wit"), kaart("k-oud", aangemaakt="2026-01-01T09:00:00Z"),
               kaart("k-ouder", aangemaakt="2025-01-01T09:00:00Z"), kaart("k-op", aangemaakt="2026-11-01T09:00:00Z")]
    uit = voorstel.stel_voor(kaarten, REGELS, {"wijnen": [{"kaartId": "k-op", "voorraad": 0}]}, NU)
    redenen = {w["kaartId"]: w["reden"] for w in uit["wijnen"]}
    assert redenen == {"k-wit": "ligt_het_langst", "k-op": "restant", "k-ouder": "ligt_het_langst"}


def test_zonder_volheid_van_goedkoop_naar_duur():
    kaarten = [kaart("k-wit", "wit", 1600), kaart("k-duur", prijs=2000, volheid="licht"), kaart("k-goedkoop", prijs=900)]
    uit = voorstel.stel_voor(kaarten, REGELS, None, NU)
    assert [w["kaartId"] for w in uit["wijnen"]] == ["k-wit", "k-goedkoop", "k-duur"]
    assert [w["volgorde"] for w in uit["wijnen"]] == [1, 2, 3]


@pytest.mark.parametrize("tekst,venster", [
    (None, (None, None)), (12, (None, None)), ("Nu tot 2028", (None, 2028)), ("Vanaf 2030", (2030, None)),
    ("tussen 2024 en 2026 en daarna 2031", (2024, 2031)),
])
def test_drinkvenster(tekst, venster):
    assert voorstel.drinkvenster(tekst) == venster


def test_buiten_het_drinkvenster_valt_af_maar_in_het_laatste_jaar_niet():
    assert voorstel.mag_mee(kaart("k", drinken="Nu tot 2026"), REGELS, NU)
    assert not voorstel.mag_mee(kaart("k", drinken="Nu tot 2025"), REGELS, NU)
    assert not voorstel.mag_mee(kaart("k", drinken="Vanaf 2027"), REGELS, NU)


def test_huisregels_geven_een_schone_kopie():
    invoer = copy.deepcopy(REGELS)
    uit = huisregels.controleer_huisregels(invoer)
    assert uit == REGELS
    uit["mix"]["rood"] = 9
    assert invoer["mix"]["rood"] == 2


@pytest.mark.parametrize("fout", [None, [], "huisregels", {"aan": True}])
def test_huisregels_die_geen_object_zijn(fout):
    with pytest.raises(ValueError):
        huisregels.controleer_huisregels(fout)


def test_mix_met_true_telt_niet_als_getal():
    with pytest.raises(ValueError):
        huisregels.controleer_huisregels({**REGELS, "mix": {"wit": True, "rood": 2}})
