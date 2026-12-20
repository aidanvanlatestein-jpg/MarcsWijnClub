"""De regels die ook in de web-app staan, tegen dezelfde gevallen als app/src/gedeeld.test.ts."""
import json
from pathlib import Path

import pytest

from wijnclub.domein import avond, bestelling, bieding, geld, leden, over, tijd

GEVALLEN = json.loads((Path(__file__).parents[1] / "gedeeld" / "regels.json").read_text(encoding="utf-8"))
REGELS = {
    "leesEuro", "totaal", "hoogsteToegestaneBod", "nieuweEindtijd", "betaalVoor", "waaromNietAankondigen",
    "voorwaardenVersie", "postcode", "controleerAdres", "bronAdres", "verdeel",
}


def test_elke_regel_in_het_bestand_heeft_een_test():
    assert set(GEVALLEN) - {"uitleg"} == REGELS


@pytest.mark.parametrize("geval", GEVALLEN["leesEuro"], ids=lambda g: repr(g["invoer"]))
def test_lees_euro(geval):
    assert geld.lees_euro(geval["invoer"]) == geval["centen"]


@pytest.mark.parametrize("geval", GEVALLEN["totaal"])
def test_totaal(geval):
    assert geld.totaal(geval["regels"]) == geval["centen"]


@pytest.mark.parametrize("geval", GEVALLEN["hoogsteToegestaneBod"])
def test_hoogste_toegestane_bod(geval):
    assert bieding.hoogste_toegestane_bod({"minimaalVolgendBod": geval["minimaalVolgendBod"]}) == geval["hoogste"]


@pytest.mark.parametrize("geval", GEVALLEN["nieuweEindtijd"], ids=lambda g: g["nu"])
def test_nieuwe_eindtijd(geval):
    assert bieding.nieuwe_eindtijd(geval["eindtijd"], tijd.lees(geval["nu"])) == geval["nieuw"]


@pytest.mark.parametrize("geval", GEVALLEN["betaalVoor"], ids=lambda g: g["soort"])
def test_betaal_voor(geval):
    uit = bestelling.betaal_voor(soort=geval["soort"], aangemaakt=tijd.lees(geval["aangemaakt"]))
    assert tijd.iso(uit) == geval["betaalVoor"]


@pytest.mark.parametrize("geval", GEVALLEN["waaromNietAankondigen"], ids=lambda g: ",".join(g["redenen"]) or "mag")
def test_waarom_niet_aankondigen(geval):
    uit = avond.waarom_niet_aankondigen(geval["avond"], andere_open=geval["andereOpen"], nu=tijd.lees(geval["nu"]))
    assert uit == geval["redenen"]


@pytest.mark.parametrize("geval", GEVALLEN["verdeel"], ids=lambda g: g["uitleg"])
def test_verdeel(geval):
    assert avond.verdeel(geval["openVan"], geval["openTot"], geval["aantal"]) == geval["tijden"]


def test_voorwaardenversie():
    assert leden.VOORWAARDEN_VERSIE == GEVALLEN["voorwaardenVersie"]


@pytest.mark.parametrize("geval", GEVALLEN["postcode"], ids=lambda g: repr(g["invoer"]))
def test_postcode(geval):
    assert leden.lees_postcode(geval["invoer"]) == geval["postcode"]


@pytest.mark.parametrize("geval", GEVALLEN["controleerAdres"])
def test_controleer_adres(geval):
    if geval.get("fout"):
        with pytest.raises(ValueError):
            leden.controleer_adres(geval["invoer"])
    else:
        assert leden.controleer_adres(geval["invoer"]) == geval["adres"]


@pytest.mark.parametrize("geval", GEVALLEN["bronAdres"], ids=lambda g: repr(g["url"])[:40])
def test_bron_adres(geval):
    """Het adres van een bron bij Over deze wijn: alleen een gewoon https-adres mag op het scherm komen."""
    assert (over.veilige_url(geval["url"]) is not None) is geval["veilig"]
