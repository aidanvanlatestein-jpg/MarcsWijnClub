"""Vanzelf plannen (onderwerp 30, stap D): de regels in domein/vanzelf.py, naast de gedeelde gevallen.

De naam is test_vanzelf_regels.py, omdat tests/web/test_vanzelf.py anders dezelfde modulenaam zou hebben.
"""
from datetime import datetime, timedelta, timezone

import pytest

from wijnclub.domein import huisregels, tijd, vanzelf
from wijnclub.domein.avond import REDENEN as AANKONDIG_REDENEN

HUISREGELS = {
    "aan": True,
    "weekdag": "donderdag",
    "begintijd": "19:30",
    "duurMinuten": 150,
    "titel": "Lijst van de week",
    "levering": {"brengen": True, "halen": False},
    "aantalWijnen": 2,
    "minimumWijnen": 1,
    "mix": {"wit": 1, "rood": 1},
    "minFlessen": 6,
    "prijsgrens": 1200,
    "dagenVooraf": 3,
}
ZIN = "Voorbeeldzin: donderdag {wijnen}."


def test_de_redenen_zijn_uniek_en_botsen_niet_met_die_van_aankondigen():
    assert len(set(vanzelf.REDENEN)) == len(vanzelf.REDENEN)
    assert not set(vanzelf.REDENEN) & set(AANKONDIG_REDENEN)


def test_de_standen():
    assert vanzelf.STANDEN == ("vraag", "doe-maar")


@pytest.mark.parametrize(
    "rij, uit",
    [([], ""), (["A"], "A"), (["A", "B"], "A en B"), (["A", "B", "C", "D"], "A, B, C en D"), (["A", "", "B"], "A en B")],
)
def test_namen(rij, uit):
    assert vanzelf.namen(rij) == uit


def test_de_langste_aankondiging_past_als_inleiding():
    """Een zin van 500 tekens met twaalf namen van 120 tekens blijft onder MAX_INLEIDING."""
    from wijnclub.domein.avond import MAX_INLEIDING

    zin = "x" * (vanzelf.MAX_ZIN - len(vanzelf.PLEK)) + vanzelf.PLEK
    assert len(vanzelf.aankondiging(vanzelf.controleer_zin(zin), ["n" * 120] * 12)) <= MAX_INLEIDING


def test_buiten_rust_houdt_de_tijdzone_van_de_invoer():
    laat = datetime(2026, 12, 21, 22, 0, tzinfo=timezone.utc)  # 23:00 in Nederland
    assert vanzelf.buiten_rust(laat) == datetime(2026, 12, 22, 8, 0, tzinfo=timezone.utc)
    overdag = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)
    assert vanzelf.buiten_rust(overdag) is overdag


def test_de_aankondiging_valt_nooit_in_de_rust_en_nooit_binnen_een_dag():
    """Elk kwartier over twee weken, ook over de wissel naar wintertijd heen."""
    moment = datetime(2026, 10, 18, 0, 0, tzinfo=timezone.utc)
    for _ in range(14 * 24 * 4):
        uit = vanzelf.momenten(tijd.iso(moment))
        melding, kondig = tijd.lees(uit["meldingOp"]), tijd.lees(uit["kondigAanOp"])
        assert not vanzelf.in_rust(melding) and not vanzelf.in_rust(kondig)
        assert melding >= moment
        assert kondig - melding >= vanzelf.BEDENKTIJD
        # Hoogstens een dag plus de rust (11,5 uur) plus een uur door de wissel van zomer- naar wintertijd.
        assert kondig - moment <= timedelta(hours=24 + 11.5 + 1)
        moment += timedelta(minutes=15)


def test_terug_naar_vraag_verandert_de_invoer_niet():
    voor = {"stand": "doe-maar", "aankondiging": ZIN}
    na = vanzelf.terug_naar_vraag(voor, vanzelf.TEGENGEHOUDEN, datetime(2026, 12, 22, 10, tzinfo=timezone.utc))
    assert voor == {"stand": "doe-maar", "aankondiging": ZIN}
    assert na["stand"] == "vraag"


def test_na_tekort_en_kaart_veranderd_gaat_de_stand_terug():
    assert set(vanzelf.TERUG_NA) <= set(vanzelf.TERUG_REDENEN)


def test_huisregels_zonder_de_velden_van_stap_d_blijven_zoals_ze_waren():
    assert huisregels.controleer_huisregels(HUISREGELS) == HUISREGELS
    assert "stand" not in huisregels.controleer_huisregels(HUISREGELS)


def test_doe_maar_vraagt_een_zin_en_twee_dagen():
    goed = {**HUISREGELS, "stand": "doe-maar", "aankondiging": ZIN, "dagenVooraf": 2}
    assert huisregels.controleer_huisregels(goed)["stand"] == "doe-maar"
    for fout in (
        {**goed, "aankondiging": ""},
        {**goed, "dagenVooraf": 1},
        {k: v for k, v in goed.items() if k != "aankondiging"},
        {**goed, "onbekend": 1},
    ):
        with pytest.raises(ValueError):
            huisregels.controleer_huisregels(fout)


def test_mag_vanzelf_met_de_huisregels_zoals_ze_bewaard_zijn():
    """De gecontroleerde huisregels gaan zo de regel in: alle velden die mag_vanzelf leest, staan erin."""
    regels = huisregels.controleer_huisregels({**HUISREGELS, "stand": "doe-maar", "aankondiging": ZIN})
    avond = {
        "titel": "Lijst van de week",
        "openVan": "2026-12-24T18:30:00Z",
        "openTot": "2026-12-24T21:00:00Z",
        "levering": {"brengen": True},
        "wijnen": [{"kaartId": "kaart-1", "voorraad": 6}, {"kaartId": "kaart-2", "voorraad": 12}],
        "voorstel": {"gemaaktOp": "2026-12-21T09:00:00Z"},
    }
    kaarten = [{"kaartId": "kaart-1", "flessen": 0, "prijs": 1100}, {"kaartId": "kaart-2", "flessen": 3, "prijs": 1600}]
    nu = datetime(2026, 12, 22, 9, tzinfo=timezone.utc)
    assert vanzelf.mag_vanzelf(regels, avond, kaarten, andere_open=False, schakelaar=True, nu=nu) == []
    assert vanzelf.mag_vanzelf(regels, avond, kaarten, andere_open=False, schakelaar=False, nu=nu) == ["stand_vraag"]
