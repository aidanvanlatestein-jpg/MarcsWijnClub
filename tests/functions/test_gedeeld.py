"""De regels die ook in de web-app staan, tegen dezelfde gevallen als app/src/gedeeld.test.ts."""
import json
from pathlib import Path

import pytest

from wijnclub.domein import avond, bestelling, bieding, geld, huisregels, leden, over, tijd, vanzelf, voorraad, voorstel

GEVALLEN = json.loads((Path(__file__).parents[1] / "gedeeld" / "regels.json").read_text(encoding="utf-8"))
REGELS = {
    "leesEuro", "totaal", "hoogsteToegestaneBod", "nieuweEindtijd", "betaalVoor", "waaromNietAankondigen",
    "voorwaardenVersie", "postcode", "controleerAdres", "bronAdres", "voorraad", "stelVoor", "controleerHuisregels", "verdeel",
    "vanzelf",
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


VOORRAAD = GEVALLEN["voorraad"]


def test_elke_voorraadregel_heeft_een_test():
    assert set(VOORRAAD) == {
        "vrij", "magKlaarzetten", "naKlaarzetten", "naWijzigen", "naWeghalen", "naSluiten", "controleerTelling",
    }


@pytest.mark.parametrize("geval", VOORRAAD["vrij"])
def test_vrij(geval):
    assert voorraad.vrij(geval["kaart"]) == geval["uit"]


@pytest.mark.parametrize("geval", VOORRAAD["magKlaarzetten"])
def test_mag_klaarzetten(geval):
    assert voorraad.mag_klaarzetten(geval["kaart"], geval["aantal"]) is geval["uit"]


@pytest.mark.parametrize("geval", VOORRAAD["naKlaarzetten"])
def test_na_klaarzetten(geval):
    assert voorraad.na_klaarzetten(geval["kaart"], geval["aantal"]) == geval["uit"]


@pytest.mark.parametrize("geval", VOORRAAD["naWijzigen"])
def test_na_wijzigen(geval):
    assert voorraad.na_wijzigen(geval["kaart"], geval["was"], geval["wordt"]) == geval["uit"]


@pytest.mark.parametrize("geval", VOORRAAD["naWeghalen"])
def test_na_weghalen(geval):
    assert voorraad.na_weghalen(geval["kaart"], geval["aantal"]) == geval["uit"]


@pytest.mark.parametrize("geval", VOORRAAD["naSluiten"])
def test_na_sluiten(geval):
    assert voorraad.na_sluiten(geval["kaart"], geval["rest"]) == geval["uit"]


@pytest.mark.parametrize("geval", VOORRAAD["controleerTelling"], ids=lambda g: repr(g["invoer"]))
def test_controleer_telling(geval):
    if geval.get("fout"):
        with pytest.raises(ValueError):
            voorraad.controleer_telling(geval["invoer"])
    else:
        assert voorraad.controleer_telling(geval["invoer"]) == geval["uit"]


# ---- Het voorstel en de huisregels (onderwerp 30, stap B) ----

VOORSTEL = GEVALLEN["stelVoor"]


def test_elke_voorstelregel_heeft_een_test():
    assert set(VOORSTEL) == {"voorstel", "drinkvenster"}


@pytest.mark.parametrize("geval", VOORSTEL["voorstel"], ids=lambda g: g["naam"])
def test_stel_voor(geval):
    """Dezelfde invoer geeft hetzelfde voorstel, ook twee keer na elkaar en met de kaarten in een andere volgorde."""
    nu = tijd.lees(geval["nu"])
    eerst = voorstel.stel_voor(geval["kaarten"], geval["huisregels"], geval["vorigeAvond"], nu)
    assert eerst == geval["uit"]
    assert voorstel.stel_voor(geval["kaarten"], geval["huisregels"], geval["vorigeAvond"], nu) == eerst
    assert voorstel.stel_voor(list(reversed(geval["kaarten"])), geval["huisregels"], geval["vorigeAvond"], nu) == eerst


@pytest.mark.parametrize("geval", VOORSTEL["drinkvenster"], ids=lambda g: repr(g["drinken"]))
def test_drinkvenster(geval):
    assert list(voorstel.drinkvenster(geval["drinken"])) == geval["uit"]


@pytest.mark.parametrize("geval", GEVALLEN["controleerHuisregels"])
def test_controleer_huisregels(geval):
    if geval.get("fout"):
        with pytest.raises(ValueError):
            huisregels.controleer_huisregels(geval["invoer"])
    else:
        assert huisregels.controleer_huisregels(geval["invoer"]) == geval["uit"]


# ---- Vanzelf plannen (onderwerp 30, stap D) ----

VANZELF = GEVALLEN["vanzelf"]


def test_elke_vanzelfregel_heeft_een_test():
    assert set(VANZELF) == {"magVanzelf", "momenten", "aankondiging", "controleerZin", "terugNaarVraag"}


@pytest.mark.parametrize("geval", VANZELF["magVanzelf"], ids=lambda g: g["uitleg"])
def test_mag_vanzelf(geval):
    uit = vanzelf.mag_vanzelf(
        geval["huisregels"],
        geval["avond"],
        geval["kaarten"],
        andere_open=geval["andereOpen"],
        schakelaar=geval["schakelaar"],
        nu=tijd.lees(geval["nu"]),
    )
    assert uit == geval["redenen"]


@pytest.mark.parametrize("geval", VANZELF["momenten"], ids=lambda g: g["uitleg"])
def test_momenten(geval):
    assert vanzelf.momenten(geval["gemaaktOp"]) == {"meldingOp": geval["meldingOp"], "kondigAanOp": geval["kondigAanOp"]}


@pytest.mark.parametrize("geval", VANZELF["aankondiging"], ids=lambda g: g["uit"][:30])
def test_aankondiging(geval):
    assert vanzelf.aankondiging(geval["zin"], geval["namen"]) == geval["uit"]


@pytest.mark.parametrize("geval", VANZELF["controleerZin"], ids=lambda g: repr(g["invoer"])[:30])
def test_controleer_zin(geval):
    if geval.get("fout"):
        with pytest.raises(ValueError):
            vanzelf.controleer_zin(geval["invoer"])
    else:
        assert vanzelf.controleer_zin(geval["invoer"]) == geval["uit"]


@pytest.mark.parametrize("geval", VANZELF["terugNaarVraag"], ids=lambda g: g["reden"])
def test_terug_naar_vraag(geval):
    nu = tijd.lees(geval["nu"])
    if geval.get("fout"):
        with pytest.raises(ValueError):
            vanzelf.terug_naar_vraag(geval["huisregels"], geval["reden"], nu)
    else:
        assert vanzelf.terug_naar_vraag(geval["huisregels"], geval["reden"], nu) == geval["uit"]
