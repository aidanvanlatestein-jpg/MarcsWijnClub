"""Ontwerp V10, "Super eenvoudig" (design-v10/DESIGN.md): het aanbod, afrekenen, de bon en de veiling als een gesprek
met Marc.

Dit staat achter de schakelaar VITE_V10 (app/src/schakelaars.ts). Een gewone build heeft hem uit; dan mag er niets van
te zien zijn en zien leden ontwerp V4. De tests lezen van de gebouwde app of de schakelaar aan staat. Met de schakelaar
aan bouwen en testen:

    cd app && VITE_V10=aan npm run build && cd ..
    pytest tests/web/test_gesprek.py

De regels zijn die van V4: zonder brengen of halen geen bestelling, betalen bij het bestellen, en een bod vraagt een
bevestiging. Alle inhoud is voorbeeldinhoud van het prototype; er gaat niets naar de API.
"""
import re

import pytest
from playwright.sync_api import expect
from telefoon_metingen import centen, geen_overtredingen, onderkant_te_hoog, scherm_klopt
from test_telefoon import inloggen, naar_de_avond


def v10_aan(pagina):
    return pagina.locator(".app").get_attribute("data-v10") == "aan"


def _alleen_met_v10(pagina):
    if not v10_aan(pagina):
        pytest.skip("deze build heeft VITE_V10 niet aan")


def _klopt(pagina):
    """M1, M2, M5 en M6, en M3: de grote actie onderaan is hoogstens een kwart van het scherm."""
    return geen_overtredingen({**scherm_klopt(pagina), "onderkant te hoog (M3)": onderkant_te_hoog(pagina)})


def _betaal(pagina, gelukt=True):
    """De nagebootste betaalpagina van het prototype, zoals in test_telefoon, met de knop van V10 op de bon."""
    paneel = pagina.get_by_role("dialog")
    expect(pagina.locator("h1")).to_be_attached()
    # Na een dubbele tik op Betaal sluit de tweede tik in WebKit het paneel weer. De bestelling staat er dan wel; de
    # knop op de bon opent de betaalpagina opnieuw.
    if paneel.count() == 0:
        pagina.locator(".g-actie .g-knop").click()
    expect(paneel).to_be_visible()
    paneel.get_by_role("button", name=re.compile("lukt$" if gelukt else "mislukt", re.I)).click()
    expect(paneel).to_have_count(0)
    pagina.wait_for_function("() => !(history.state && history.state.blad)")


def _bestel_knop(pagina):
    """De knop Bestel van de laatste wijn die nog te koop is."""
    knop = pagina.get_by_role("button", name=re.compile(r"^Bestel de ")).last
    expect(knop).to_be_visible(timeout=15_000)
    return knop


def _kies(pagina, flessen=2):
    """Opent het blad Hoeveel flessen? van een wijn, kiest een aantal en voegt toe. Geeft de prijs per fles in centen."""
    knop = _bestel_knop(pagina)
    prijs = centen(knop.inner_text())
    knop.click()
    blad = pagina.get_by_role("dialog")
    expect(blad.get_by_role("radiogroup", name="Hoeveel flessen?")).to_be_visible()
    blad.get_by_role("radio", name=f"{flessen} flessen" if flessen > 1 else "1 fles").click()
    toevoegen = blad.get_by_role("button", name=re.compile("^Toevoegen", re.I))
    assert centen(toevoegen.inner_text()) == flessen * prijs
    return blad, toevoegen, prijs


def test_zonder_schakelaar_blijft_het_v4(gewone_telefoon):
    """Een gewone build toont het aanbod van V4: de live-balk en de flessenrij, en geen gesprek."""
    pagina = gewone_telefoon
    inloggen(pagina)
    naar_de_avond(pagina)
    if v10_aan(pagina):
        expect(pagina.locator(".g-kop")).to_be_visible()
        expect(pagina.locator(".live-balk")).to_have_count(0)
    else:
        expect(pagina.locator(".live-balk")).to_be_visible()
        expect(pagina.locator(".g-kop, .g-ballon, .g-actie")).to_have_count(0)


def test_aanbod_en_hoeveel_flessen(telefoon):
    """Schermen 1 en 2: een wijn is een bericht met één knop; het blad kiest 1, 2 of 3 en de grote knop telt mee."""
    _alleen_met_v10(telefoon)
    inloggen(telefoon)
    naar_de_avond(telefoon)
    expect(telefoon.locator(".g-kop")).to_contain_text("Marc Kookt")
    # Zonder keuze is er geen knop Afrekenen.
    expect(telefoon.locator(".g-actie")).to_have_count(0)
    assert _klopt(telefoon) in ({}, {"onderkant te hoog (M3)": ["geen vaste onderkant gevonden"]})
    blad, toevoegen, prijs = _kies(telefoon, 2)
    # M4: de aantallen en Toevoegen staan in beeld, ook op 320 x 568.
    expect(toevoegen).to_be_in_viewport(ratio=1)
    expect(blad.get_by_role("radio").first).to_be_in_viewport(ratio=1)
    assert len(blad.get_by_role("radio").all()) == 3
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    toevoegen.click()
    expect(blad).to_have_count(0)
    telefoon.wait_for_function("() => !(history.state && history.state.blad)")
    afrekenen = telefoon.locator(".g-actie .g-knop")
    expect(afrekenen).to_contain_text(re.compile("Afrekenen", re.I))
    assert centen(afrekenen.inner_text()) == 2 * prijs
    expect(telefoon.locator(".g-actie")).to_contain_text("2 flessen in je bestelling")
    expect(telefoon.get_by_role("button", name=re.compile(r"^2 in je bestelling van de "))).to_be_visible()
    assert _klopt(telefoon) == {}


def test_aantal_wijzigen_en_weghalen(gewone_telefoon):
    """Een tik op "in je bestelling" opent het blad opnieuw: een ander aantal bewaren, of de wijn eruit halen."""
    pagina = gewone_telefoon
    _alleen_met_v10(pagina)
    inloggen(pagina)
    naar_de_avond(pagina)
    blad, toevoegen, _ = _kies(pagina, 2)
    toevoegen.click()
    expect(blad).to_have_count(0)
    pagina.get_by_role("button", name=re.compile(r"^2 in je bestelling van de ")).click()
    expect(blad.get_by_role("radio", name="2 flessen")).to_have_attribute("aria-checked", "true")
    blad.get_by_role("radio", name="1 fles").click()
    blad.get_by_role("button", name=re.compile("^Bewaar", re.I)).click()
    expect(blad).to_have_count(0)
    expect(pagina.locator(".g-actie")).to_contain_text("1 fles in je bestelling")
    pagina.get_by_role("button", name=re.compile(r"^1 in je bestelling van de ")).click()
    blad.get_by_role("button", name="Haal uit je bestelling").click()
    expect(blad).to_have_count(0)
    expect(pagina.locator(".g-actie")).to_have_count(0)


def test_link_naar_een_wijn_opent_het_blad(gewone_telefoon):
    """V10 heeft tijdens de avond geen wijnpagina: #/wijn/… opent het aanbod met het blad van die wijn."""
    pagina = gewone_telefoon
    _alleen_met_v10(pagina)
    inloggen(pagina)
    naar_de_avond(pagina)
    wijn_id = pagina.evaluate("""() => {
      const sleutel = Object.keys(sessionStorage).find((k) => k.startsWith('wijnclub'));
      const s = JSON.parse(sessionStorage.getItem(sleutel));
      return s.lijst.wijnen.find((w) => w.opTafelSinds && w.voorraad > 0).wijnId;
    }""")
    pagina.goto(pagina.adres + "/#/wijn/" + wijn_id)
    blad = pagina.get_by_role("dialog")
    expect(blad.get_by_role("radiogroup", name="Hoeveel flessen?")).to_be_visible()
    blad.get_by_role("button", name="Sluit").click()
    expect(blad).to_have_count(0)
    expect(pagina).to_have_url(re.compile(r"#/$"))
    expect(pagina.locator(".g-kop")).to_be_visible()


def _naar_afrekenen(pagina):
    inloggen(pagina)
    naar_de_avond(pagina)
    _, toevoegen, prijs = _kies(pagina, 2)
    toevoegen.click()
    pagina.locator(".g-actie .g-knop").click()
    expect(pagina).to_have_url(re.compile(r"#/bestelling$"))
    expect(pagina.get_by_role("radiogroup", name="Brengen of halen")).to_be_visible()
    return prijs


def test_afrekenen_en_betaald(telefoon):
    """Schermen 3 en 4, M10: zonder brengen of halen geen bestelling; daarna betalen, en de bon is betaald."""
    _alleen_met_v10(telefoon)
    prijs = _naar_afrekenen(telefoon)
    betaal = telefoon.locator(".g-actie .g-knop")
    if telefoon.locator("[role=radio][aria-checked=true]").count() == 0:
        expect(betaal).to_be_disabled()
    assert _klopt(telefoon) == {}
    telefoon.get_by_role("radiogroup", name="Brengen of halen").get_by_role("radio").first.click()
    expect(betaal).to_be_enabled()
    expect(betaal).to_contain_text("iDEAL")
    assert centen(betaal.inner_text()) == 2 * prijs
    # De zinnen in Marcs stem zijn een voorbeeld en staan zo gemarkeerd.
    expect(telefoon.locator("main")).to_contain_text("Voorbeeld: de zinnen van Marc in dit gesprek zijn verzonnen")
    assert _klopt(telefoon) == {}
    betaal.dblclick()
    expect(telefoon).to_have_url(re.compile(r"#/bon/"))
    _betaal(telefoon)
    expect(telefoon.locator("h1")).to_contain_text(re.compile("Betaald", re.I))
    expect(telefoon.locator("main")).to_contain_text("2 flessen")
    expect(telefoon.locator(".g-actie .g-knop")).to_contain_text(re.compile("Verder kijken", re.I))
    assert _klopt(telefoon) == {}
    # M10: de dubbele tik gaf één bestelling.
    aantal = telefoon.evaluate("""() => {
      const sleutel = Object.keys(sessionStorage).find((k) => k.startsWith('wijnclub'));
      const s = JSON.parse(sessionStorage.getItem(sleutel));
      return s.bestellingen.filter((b) => b.lidId === 'lid-1' && b.soort === 'lijst' && b.ingevoerdDoor === 'lid').length;
    }""")
    telefoon.locator(".g-actie .g-knop").click()
    expect(telefoon).to_have_url(re.compile(r"#/$"))
    assert aantal == telefoon.evaluate("""() => {
      const sleutel = Object.keys(sessionStorage).find((k) => k.startsWith('wijnclub'));
      const s = JSON.parse(sessionStorage.getItem(sleutel));
      return s.bestellingen.filter((b) => b.lidId === 'lid-1' && b.soort === 'lijst' && b.ingevoerdDoor === 'lid').length;
    }""")


def test_niet_betaald_en_vervallen(gewone_telefoon):
    """Mislukt de betaling, dan kan het lid het opnieuw proberen; na de termijn vervalt de bon."""
    pagina = gewone_telefoon
    _alleen_met_v10(pagina)
    _naar_afrekenen(pagina)
    pagina.get_by_role("radiogroup", name="Brengen of halen").get_by_role("radio").last.click()
    pagina.locator(".g-actie .g-knop").click()
    expect(pagina).to_have_url(re.compile(r"#/bon/"))
    _betaal(pagina, gelukt=False)
    expect(pagina.locator("h1")).to_contain_text(re.compile("Niet betaald", re.I))
    expect(pagina.locator("main")).to_contain_text("Er is niets afgeschreven.")
    expect(pagina.locator(".g-actie .g-knop")).to_contain_text(re.compile("opnieuw", re.I))
    assert _klopt(pagina) == {}
    pagina.evaluate("""() => {
      const sleutel = Object.keys(sessionStorage).find((k) => k.startsWith('wijnclub'));
      const s = JSON.parse(sessionStorage.getItem(sleutel));
      for (const b of s.bestellingen) if (b.status === 'open' && b.lidId === 'lid-1') b.betaalVoor = '2000-01-01T00:00:00Z';
      sessionStorage.setItem(sleutel, JSON.stringify(s));
    }""")
    pagina.reload()
    expect(pagina.locator("h1")).to_contain_text(re.compile("Vervallen", re.I), timeout=5_000)
    expect(pagina.locator("main")).to_contain_text("Je betaalde niet op tijd.")


def test_bieden_vraagt_een_bevestiging(telefoon):
    """Scherm 5: twee knoppen met een bedrag. Een bod is bindend, dus beide openen eerst Bod bevestigen (M10)."""
    _alleen_met_v10(telefoon)
    inloggen(telefoon)
    telefoon.goto(telefoon.adres + "/#/veiling/bieding-1")
    knoppen = telefoon.locator(".g-actie .g-twee .g-knop")
    expect(knoppen.first).to_be_enabled()
    laagste = centen(knoppen.first.inner_text())
    if knoppen.count() == 2:
        assert centen(knoppen.last.inner_text()) > laagste
    expect(telefoon.locator(".g-actie")).to_contain_text("Je betaalt alleen als je wint")
    assert _klopt(telefoon) == {}
    knoppen.first.click()
    paneel = telefoon.get_by_role("dialog")
    expect(paneel.get_by_role("radiogroup", name="Kies je bod")).to_be_visible()
    # Zonder bevestigen is er niet geboden.
    assert telefoon.evaluate("""() => {
      const sleutel = Object.keys(sessionStorage).find((k) => k.startsWith('wijnclub'));
      return JSON.parse(sessionStorage.getItem(sleutel)).biedingen.find((b) => b.wijnId === 'bieding-1').mijnBod ?? null;
    }""") is None
    bevestig = paneel.get_by_role("button", name=re.compile("^Bevestig", re.I))
    assert centen(bevestig.inner_text()) == laagste
    bevestig.click()
    expect(paneel).to_have_count(0)
    bovenaan = telefoon.locator(".g-actie .g-knop")
    expect(bovenaan).to_be_disabled()
    expect(bovenaan).to_contain_text(re.compile("bovenaan", re.I))
    expect(telefoon.get_by_role("region", name="Stand van de veiling")).to_contain_text(re.compile("Jij bent de hoogste", re.I))
    assert _klopt(telefoon) == {}
