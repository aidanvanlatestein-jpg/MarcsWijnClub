"""De regels voor leden: uitnodigen, het adres, het profiel en de bevestiging van 18 jaar (domein/leden.py).

Alleen verzonnen leden: lid-1, Lid 1, Voorbeeldstraat 1, lid-1@voorbeeld.nl.
"""
import pytest

from wijnclub.domein import leden

ADRES = {"straat": "Voorbeeldstraat 1", "postcode": "1234 AB", "plaats": "Roermond"}
NU = "2026-12-17T10:00:00Z"


def uitnodiging(**anders):
    inhoud = {"naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "volwassen": True}
    inhoud.update(anders)
    return inhoud


# ---- Uitnodigen ----

def test_een_geldige_uitnodiging():
    uit = leden.controleer_uitnodiging(uitnodiging(naam="  Lid 1 ", email=" Lid-1@Voorbeeld.NL "))
    assert uit == leden.Uitnodiging(naam="Lid 1", email="lid-1@voorbeeld.nl", adres=None)


def test_een_uitnodiging_met_adres():
    uit = leden.controleer_uitnodiging(uitnodiging(adres={**ADRES, "postcode": "1234ab"}))
    assert uit.adres == ADRES


@pytest.mark.parametrize("naam", ["", "   ", "x" * 81, "Lid\n1", "Lid\r1", None, 12])
def test_de_naam_is_verplicht_kort_en_op_een_regel(naam):
    with pytest.raises(ValueError):
        leden.controleer_uitnodiging(uitnodiging(naam=naam))


def test_een_naam_van_precies_80_tekens_mag():
    assert leden.controleer_uitnodiging(uitnodiging(naam="x" * 80)).naam == "x" * 80


@pytest.mark.parametrize(
    "email", ["", "lid-1", "lid-1@", "@voorbeeld.nl", "lid 1@voorbeeld.nl", "lid-1@voorbeeld", None, "a" * 250 + "@v.nl"]
)
def test_een_ongeldig_e_mailadres(email):
    with pytest.raises(ValueError):
        leden.controleer_uitnodiging(uitnodiging(email=email))


@pytest.mark.parametrize("volwassen", [False, None, "true", 1])
def test_marc_moet_18_jaar_of_ouder_bevestigen(volwassen):
    with pytest.raises(ValueError):
        leden.controleer_uitnodiging(uitnodiging(volwassen=volwassen))
    inhoud = uitnodiging()
    del inhoud["volwassen"]
    with pytest.raises(ValueError):
        leden.controleer_uitnodiging(inhoud)


def test_een_onbekend_veld_in_de_uitnodiging():
    with pytest.raises(ValueError):
        leden.controleer_uitnodiging(uitnodiging(eersteLoginOp=NU))


def test_het_nieuwe_lid_heeft_de_sub_als_lidid():
    lid = leden.nieuw_lid("sub-1", leden.controleer_uitnodiging(uitnodiging(adres=ADRES)), NU)
    assert lid == {
        "lidId": "sub-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "uitgenodigdOp": NU,
        "volwassenVolgensMarc": True, "adres": ADRES,
    }
    assert leden.schrijf_nieuw_lid(lid)["ConditionExpression"] == "attribute_not_exists(lidId)"


def test_de_mail_heeft_de_link_en_geen_wachtwoord_of_code():
    onderwerp, tekst = leden.uitnodigingsmail("Lid 1", "https://d1234.cloudfront.net")
    assert onderwerp
    assert "https://d1234.cloudfront.net" in tekst
    assert "Log in met dit e-mailadres, je krijgt dan een code" in tekst
    assert "wachtwoord" not in tekst.lower()


# ---- Het adres ----

@pytest.mark.parametrize("postcode, verwacht", [
    ("1234 AB", "1234 AB"), ("1234AB", "1234 AB"), ("1234 ab", "1234 AB"), ("1234ab", "1234 AB"), (" 1234 Ab ", "1234 AB"),
    ("0234 AB", None), ("123 AB", None), ("12345 AB", None), ("1234 A", None), ("1234  AB", None), ("AB 1234", None), ("", None),
])
def test_postcode(postcode, verwacht):
    assert leden.lees_postcode(postcode) == verwacht


@pytest.mark.parametrize("leeg", [None, {}, {"straat": "", "postcode": " ", "plaats": ""}])
def test_leeg_adres_is_wissen(leeg):
    assert leden.controleer_adres(leeg) is None


@pytest.mark.parametrize("fout", [
    {**ADRES, "straat": "Voorbeeldstraat"},
    {**ADRES, "straat": "Voorbeeldstraat 1" + "x" * 84},
    {**ADRES, "plaats": ""},
    {**ADRES, "plaats": "x" * 61},
    {**ADRES, "postcode": "12 AB"},
    {**ADRES, "straat": "Voorbeeldstraat 1\nRoermond"},
    {"straat": "Voorbeeldstraat 1", "postcode": "1234 AB"},
    {**ADRES, "land": "NL"},
    "Voorbeeldstraat 1, 1234 AB Roermond",
])
def test_ongeldig_adres(fout):
    with pytest.raises(ValueError):
        leden.controleer_adres(fout)


def test_grenzen_van_het_adres():
    adres = leden.controleer_adres({"straat": "1" + "x" * 99, "postcode": "9999zz", "plaats": "p" * 60})
    assert adres == {"straat": "1" + "x" * 99, "postcode": "9999 ZZ", "plaats": "p" * 60}


def test_adres_zetten_en_wissen():
    assert leden.zet_adres("lid-1", ADRES)["ExpressionAttributeValues"] == {":adres": ADRES}
    wissen = leden.zet_adres("lid-1", None)
    assert wissen["UpdateExpression"] == "REMOVE adres"
    assert wissen["ConditionExpression"] == "attribute_exists(lidId)"


def test_het_overzicht_noemt_het_adres_niet():
    lid = {"lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "adres": ADRES, "uitgenodigdOp": NU}
    assert leden.overzicht(lid) == {
        "lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "heeftAdres": True, "ingelogd": False,
        "uitgenodigdOp": NU,
    }
    assert leden.overzicht({**lid, "eersteLoginOp": NU})["ingelogd"] is True


# ---- Het profiel ----

@pytest.mark.parametrize("veld", ["email", "uitgenodigdOp", "volwassenVolgensMarc", "eersteLoginOp", "lidId", "volwassenBevestigdOp"])
def test_een_lid_kan_deze_velden_nooit_zelf_zetten(veld):
    with pytest.raises(ValueError):
        leden.controleer_profiel({veld: "x"})


def test_bevestigen_met_de_huidige_voorwaarden():
    wijziging = leden.controleer_profiel({"volwassen": True, "voorwaardenVersie": leden.VOORWAARDEN_VERSIE})
    assert wijziging.bevestigt
    argumenten = leden.werk_profiel_bij("lid-1", wijziging, NU)
    gezet = {argumenten["ExpressionAttributeNames"][k.split(" = ")[0]]: argumenten["ExpressionAttributeValues"][k.split(" = ")[1]]
             for k in argumenten["UpdateExpression"][len("SET "):].split(", ")}
    assert gezet == {"volwassenBevestigdOp": NU, "voorwaardenVersie": leden.VOORWAARDEN_VERSIE, "voorwaardenGeaccepteerdOp": NU}
    assert argumenten["ConditionExpression"] == "attribute_exists(lidId)"


@pytest.mark.parametrize("inhoud", [
    {"volwassen": True, "voorwaardenVersie": "2020-01-01"},
    {"volwassen": True},
    {"voorwaardenVersie": leden.VOORWAARDEN_VERSIE},
    {"volwassen": "ja", "voorwaardenVersie": leden.VOORWAARDEN_VERSIE},
])
def test_een_verkeerde_voorwaardenversie(inhoud):
    with pytest.raises(ValueError):
        leden.controleer_profiel(inhoud)


def test_nee_bij_18_jaar_verandert_niets():
    wijziging = leden.controleer_profiel({"volwassen": False})
    assert not wijziging.bevestigt
    assert leden.werk_profiel_bij("lid-1", wijziging, NU) is None


def test_naam_telefoon_levering_en_adres_wijzigen():
    wijziging = leden.controleer_profiel({
        "naam": "Lid 1", "telefoon": "+31 6 00000000", "leveringVoorkeur": "halen", "adres": {**ADRES, "postcode": "1234ab"},
    })
    assert wijziging.zet == {"naam": "Lid 1", "telefoon": "+31 6 00000000", "leveringVoorkeur": "halen", "adres": ADRES}
    assert wijziging.velden == ["adres", "leveringVoorkeur", "naam", "telefoon"]
    argumenten = leden.werk_profiel_bij("lid-1", wijziging, NU)
    assert argumenten["UpdateExpression"].startswith("SET ")


def test_telefoon_en_adres_wissen():
    wijziging = leden.controleer_profiel({"telefoon": "", "adres": None})
    assert wijziging.wis == ("telefoon", "adres")
    argumenten = leden.werk_profiel_bij("lid-1", wijziging, NU)
    assert argumenten["UpdateExpression"] == "REMOVE #w0, #w1"
    assert "ExpressionAttributeValues" not in argumenten


@pytest.mark.parametrize("inhoud", [
    {"leveringVoorkeur": "bewaren"}, {"telefoon": "bel me"}, {"telefoon": "1" * 21}, {"naam": ""}, {"adres": {"straat": "x"}},
])
def test_ongeldige_waarden_in_het_profiel(inhoud):
    with pytest.raises(ValueError):
        leden.controleer_profiel(inhoud)


def test_eerste_login_maar_een_keer():
    argumenten = leden.zet_eerste_login("lid-1", NU)
    assert argumenten["ConditionExpression"] == "attribute_exists(lidId) AND attribute_not_exists(eersteLoginOp)"


def test_het_eigen_profiel_heeft_het_adres_en_mag_bestellen():
    lid = {
        "lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "adres": ADRES, "uitgenodigdOp": NU,
        "volwassenVolgensMarc": True, "eersteLoginOp": NU,
    }
    assert leden.eigen_profiel(lid) == {
        "lidId": "lid-1", "naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "adres": ADRES, "magBestellen": False,
    }
    bevestigd = {**lid, "volwassenBevestigdOp": NU, "voorwaardenVersie": leden.VOORWAARDEN_VERSIE, "voorwaardenGeaccepteerdOp": NU}
    assert leden.eigen_profiel(bevestigd)["magBestellen"] is True


# ---- Mag bestellen ----

@pytest.mark.parametrize("lid, mag", [
    (None, False),
    ({"lidId": "lid-1"}, False),
    ({"lidId": "lid-1", "volwassenVolgensMarc": True}, False),
    ({"lidId": "lid-1", "volwassenBevestigdOp": NU}, False),
    ({"lidId": "lid-1", "volwassenBevestigdOp": NU, "voorwaardenVersie": "2020-01-01"}, False),
    ({"lidId": "lid-1", "volwassenBevestigdOp": NU, "voorwaardenVersie": leden.VOORWAARDEN_VERSIE}, True),
])
def test_mag_bestellen(lid, mag):
    assert leden.mag_bestellen(lid) is mag
