"""De voorraad telt mee (domein/voorraad.py): een avond van klaarzetten tot sluiten, op één kaart.

De losse gevallen staan in tests/gedeeld/regels.json onder `voorraad` en gelden ook voor app/src/voorraad.ts.
"""
import pytest

from wijnclub.domein import voorraad, wijnen


def met(kaart, flessen):
    return {**kaart, "flessen": flessen}


def test_een_kaart_die_niet_telt_mag_alles_en_verandert_niet():
    kaart = {"kaartId": "kaart-1", "naam": "Soave"}
    assert voorraad.vrij(kaart) is None
    assert voorraad.mag_klaarzetten(kaart, wijnen.MAX_VOORRAAD)
    for uit in (
        voorraad.na_klaarzetten(kaart, 6),
        voorraad.na_wijzigen(kaart, 6, 12),
        voorraad.na_weghalen(kaart, 6),
        voorraad.na_sluiten(kaart, 3),
    ):
        assert uit is None


def test_meer_vragen_dan_er_ligt_mag_niet():
    kaart = {"flessen": 5}
    assert voorraad.mag_klaarzetten(kaart, 5)
    assert not voorraad.mag_klaarzetten(kaart, 6)
    # Ook als het toch gebeurt, gaat de kaart nooit onder nul.
    assert voorraad.na_klaarzetten(kaart, 6) == 0


def test_een_avond_van_klaarzetten_tot_sluiten():
    """24 flessen; 12 klaar, verhoogd naar 18, verlaagd naar 10; 7 verkocht, 3 terug."""
    kaart = {"kaartId": "kaart-1", "flessen": 24, "prijs": 1250}
    kaart = met(kaart, voorraad.na_klaarzetten(kaart, 12))
    assert kaart["flessen"] == 12
    # Verhogen kan tot wat er nog ligt.
    assert voorraad.mag_klaarzetten(kaart, 18 - 12)
    kaart = met(kaart, voorraad.na_wijzigen(kaart, 12, 18))
    assert kaart["flessen"] == 6
    kaart = met(kaart, voorraad.na_wijzigen(kaart, 18, 10))
    assert kaart["flessen"] == 14
    kaart = met(kaart, voorraad.na_sluiten(kaart, 3))
    assert kaart["flessen"] == 17
    assert kaart["prijs"] == 1250


def test_een_wijn_van_de_avond_halen_geeft_alles_terug():
    kaart = {"flessen": 24}
    kaart = met(kaart, voorraad.na_klaarzetten(kaart, 12))
    assert voorraad.na_weghalen(kaart, 12) == 24


def test_sluiten_zonder_rest_verandert_niets():
    assert voorraad.na_sluiten({"flessen": 0}, 0) == 0


@pytest.mark.parametrize("inhoud", [{"flessen": wijnen.MAX_VOORRAAD + 1}, {"prijs": wijnen.MAX_PRIJS + 1}, {"prijs": 0}, []])
def test_een_telling_buiten_de_grenzen_is_een_fout(inhoud):
    with pytest.raises(ValueError):
        voorraad.controleer_telling(inhoud)
