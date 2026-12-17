"""Leden tegen DynamoDB in het geheugen (moto): het voorwaardelijk schrijven bij uitnodigen, eersteLoginOp maar één
keer, het profiel, het adres en verwijderen. Alleen verzonnen leden."""
from wijnclub import opslag
from wijnclub.domein import leden

ADRES = {"straat": "Voorbeeldstraat 1", "postcode": "1234 AB", "plaats": "Roermond"}
NU = "2026-12-17T10:00:00Z"
LATER = "2026-12-18T10:00:00Z"


def nieuw(lid_id="lid-1", **anders):
    inhoud = {"naam": "Lid 1", "email": "lid-1@voorbeeld.nl", "volwassen": True, **anders}
    return leden.nieuw_lid(lid_id, leden.controleer_uitnodiging(inhoud), NU)


def test_uitnodigen_schrijft_alleen_als_de_rij_er_nog_niet_is(tabellen, lees):
    assert opslag.schrijf_lid(leden.schrijf_nieuw_lid(nieuw(adres=ADRES))) is True
    # Dezelfde sub nog eens: de voorwaarde faalt en de eerste rij blijft zoals hij was.
    assert opslag.schrijf_lid(leden.schrijf_nieuw_lid({**nieuw(), "naam": "Iemand anders"})) is False
    rij = lees("leden", lidId="lid-1")
    assert rij["naam"] == "Lid 1" and rij["adres"] == ADRES and rij["volwassenVolgensMarc"] is True


def test_eerste_login_wordt_maar_een_keer_gezet(tabellen, lees):
    opslag.schrijf_lid(leden.schrijf_nieuw_lid(nieuw()))
    na = opslag.werk_lid_bij(leden.zet_eerste_login("lid-1", NU))
    assert na["eersteLoginOp"] == NU
    assert opslag.werk_lid_bij(leden.zet_eerste_login("lid-1", LATER)) is None
    assert lees("leden", lidId="lid-1")["eersteLoginOp"] == NU
    # Een lid zonder rij krijgt er geen.
    assert opslag.werk_lid_bij(leden.zet_eerste_login("lid-9", NU)) is None
    assert lees("leden", lidId="lid-9") is None


def test_profiel_bijwerken_en_bevestigen(tabellen, lees):
    opslag.schrijf_lid(leden.schrijf_nieuw_lid(nieuw()))
    wijziging = leden.controleer_profiel({
        "telefoon": "+31 6 00000000", "leveringVoorkeur": "brengen", "adres": ADRES,
        "volwassen": True, "voorwaardenVersie": leden.VOORWAARDEN_VERSIE,
    })
    na = opslag.werk_lid_bij(leden.werk_profiel_bij("lid-1", wijziging, NU))
    assert leden.mag_bestellen(na)
    assert na["adres"] == ADRES and na["voorwaardenGeaccepteerdOp"] == NU
    wissen = leden.controleer_profiel({"telefoon": None, "adres": None})
    na = opslag.werk_lid_bij(leden.werk_profiel_bij("lid-1", wissen, LATER))
    assert "telefoon" not in na and "adres" not in na
    assert na["email"] == "lid-1@voorbeeld.nl"
    # Een verwijderd lid kan zijn profiel niet terugschrijven.
    assert opslag.werk_lid_bij(leden.werk_profiel_bij("lid-9", wijziging, NU)) is None
    assert lees("leden", lidId="lid-9") is None


def test_adres_zetten_wissen_en_opnieuw_uitnodigen(tabellen, lees):
    opslag.schrijf_lid(leden.schrijf_nieuw_lid(nieuw()))
    assert opslag.werk_lid_bij(leden.zet_adres("lid-1", ADRES))["adres"] == ADRES
    assert "adres" not in opslag.werk_lid_bij(leden.zet_adres("lid-1", None))
    assert opslag.werk_lid_bij(leden.zet_adres("lid-9", ADRES)) is None
    assert opslag.werk_lid_bij(leden.zet_uitgenodigd("lid-1", LATER))["uitgenodigdOp"] == LATER


def test_alle_leden_en_verwijderen(tabellen, lees):
    for i in range(1, 4):
        opslag.schrijf_lid(leden.schrijf_nieuw_lid(nieuw("lid-{}".format(i), email="lid-{}@voorbeeld.nl".format(i))))
    assert sorted(lid["lidId"] for lid in opslag.alle_leden()) == ["lid-1", "lid-2", "lid-3"]
    opslag.verwijder_lid("lid-2")
    opslag.verwijder_lid("lid-2")  # herhalen mag
    assert lees("leden", lidId="lid-2") is None
    assert opslag.lees_lid("lid-2") is None
    assert opslag.lees_lid("lid-1")["naam"] == "Lid 1"
    # weergaven en tikken bestaan nog niet: dan is er niets te verwijderen.
    assert opslag.verwijder_rijen_van_lid("weergaven", "lid-1") == 0


def test_verwijderen_in_weergaven_als_die_tabel_er_is(tabellen, db, monkeypatch):
    # weergaven komt later (bouwspecificatie, hoofdstuk 2); de sleutel is wijnId + lidId.
    db.create_table(
        TableName="t-weergaven",
        KeySchema=[{"AttributeName": "wijnId", "KeyType": "HASH"}, {"AttributeName": "lidId", "KeyType": "RANGE"}],
        AttributeDefinitions=[{"AttributeName": "wijnId", "AttributeType": "S"}, {"AttributeName": "lidId", "AttributeType": "S"}],
        BillingMode="PAY_PER_REQUEST",
    )
    monkeypatch.setenv("TABEL_WEERGAVEN", "t-weergaven")
    for wijn in ("w-1", "w-2"):
        for lid in ("lid-1", "lid-2"):
            db.put_item(TableName="t-weergaven", Item={"wijnId": {"S": wijn}, "lidId": {"S": lid}})
    assert opslag.verwijder_rijen_van_lid("weergaven", "lid-1") == 2
    over = db.scan(TableName="t-weergaven")["Items"]
    assert sorted(item["lidId"]["S"] for item in over) == ["lid-2", "lid-2"]
    assert opslag.verwijder_rijen_van_lid("weergaven", "lid-1") == 0
