from datetime import datetime, timezone

from wijnclub.domein import avond as a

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
