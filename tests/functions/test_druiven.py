"""Druiven in de naam van een wijn: de vaste lijst die de druif aanvult als het model hem leeg liet. Zie domein/druiven.py.

Alle namen zijn verzonnen, op de druiven na.
"""
import json

import pytest
from test_etiket import GOED

from wijnclub.domein import druiven, etiket


@pytest.mark.parametrize(
    "naam, verwacht",
    [
        ("Chardonnay", "Chardonnay"),
        ("chardonnay", "Chardonnay"),
        ("CHARDONNAY Réserve", "Chardonnay"),
        ("Pinot Noir Vieilles Vignes", "Pinot Noir"),
        ("Cabernet Sauvignon Merlot", "Cabernet Sauvignon, Merlot"),
        ("Syrah - Grenache", "Syrah, Grenache"),
        ("Albarino Rías Baixas", "Albariño"),
        ("Nero d’Avola", "Nero d'Avola"),
        ("Gruner Veltliner Federspiel", "Grüner Veltliner"),
        ("Merlot Merlot", "Merlot"),
    ],
)
def test_een_druif_in_de_naam_wordt_gevonden(naam, verwacht):
    assert druiven.druif_in(naam) == verwacht


@pytest.mark.parametrize(
    "naam",
    [
        None,
        "",
        "Soave Classico",
        "Vino Nobile di Montepulciano",
        "Muscadet Sèvre et Maine",
        "Sauvignon",
        "Pinot",
        "Chardonnaysche Cuvée",
        "Kammerlot",
    ],
)
def test_geen_druif_of_alleen_een_deel_van_een_woord_geeft_niets(naam):
    assert druiven.druif_in(naam) is None


def test_de_lijst_heeft_geen_dubbele_namen():
    assert len(druiven.DRUIVEN) == len(set(druiven.DRUIVEN))


def test_elke_druif_uit_de_lijst_valt_binnen_de_grens_van_het_veld():
    assert all(len(druif) <= etiket.MAX_DRUIF for druif in druiven.DRUIVEN)
    assert len(", ".join(druiven.DRUIVEN[:5])) <= etiket.MAX_DRUIF


def test_het_etiket_vult_een_lege_druif_aan_uit_de_naam():
    """De fles uit de test van 20 december 2026: alleen Chardonnay als naam, en het model liet de druif leeg."""
    uit = etiket.lees_antwoord(json.dumps(dict(GOED, naam="Chardonnay", druif=None)))
    assert uit.druif == "Chardonnay"
    assert "druif" not in uit.ontbreekt


def test_wat_het_model_als_druif_las_wint():
    uit = etiket.lees_antwoord(json.dumps(dict(GOED, naam="Chardonnay", druif="Chardonnay, Viognier")))
    assert uit.druif == "Chardonnay, Viognier"


def test_een_druif_met_een_link_valt_weg_en_de_naam_vult_aan():
    uit = etiket.lees_antwoord(json.dumps(dict(GOED, naam="Merlot", druif="Zie https://voorbeeld.nl")))
    assert uit.druif == "Merlot"


def test_zonder_druif_in_de_naam_blijft_de_druif_leeg():
    uit = etiket.lees_antwoord(json.dumps(dict(GOED, druif=None)))
    assert uit.druif is None and uit.ontbreekt == ["druif"]
