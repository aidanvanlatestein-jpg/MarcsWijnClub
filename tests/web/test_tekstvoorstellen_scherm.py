"""Tekstvoorstellen: steekwoorden en drie voorstellen op het nakijkscherm van een nieuwe fles.

Het blok staat achter een schakelaar (VITE_TEKSTVOORSTELLEN, zie app/src/schakelaars.ts). Een gewone build heeft het
uit; de tests lezen van de gebouwde app of het aan staat en controleren dan wat bij die stand hoort. Met de
schakelaar aan bouwen en testen, ook samen met Over deze wijn:

    cd app && VITE_TEKSTVOORSTELLEN=aan VITE_OVER_WIJN=aan npm run build && cd ..
    pytest tests/web/test_tekstvoorstellen_scherm.py

De app schrijft hier niet echt: de voorstellen zijn voorbeeldinhoud van het prototype.
"""
import re

from playwright.sync_api import expect
from telefoon_metingen import geen_overtredingen, scherm_klopt
from test_kenmerken_scherm import naar_het_nakijkscherm
from test_over_wijn_scherm import ZOEK
from test_over_wijn_scherm import schakelaar_aan as over_aan

STEL_VOOR = re.compile(r"^Stel een tekst voor$", re.I)


def schakelaar_aan(pagina):
    return pagina.locator(".app").get_attribute("data-tekstvoorstellen") == "aan"


def sectie(pagina):
    return pagina.locator("section.tekstvoorstellen")


def test_voorstellen_op_het_nakijkscherm_alleen_met_de_schakelaar(telefoon):
    """Steekwoorden geven drie voorstellen met gemarkeerde woorden. Gebruik deze zet een voorstel in Jouw tekst."""
    naar_het_nakijkscherm(telefoon)
    if not schakelaar_aan(telefoon):
        expect(sectie(telefoon)).to_have_count(0)
        return
    knop = telefoon.get_by_role("button", name=STEL_VOOR)
    expect(knop).to_be_disabled()
    telefoon.get_by_role("textbox", name="Steekwoorden").fill("fris, amandel, witte perzik, bij vis")
    knop.click()
    voorstellen = sectie(telefoon).get_by_role("list", name="Voorstellen").get_by_role("listitem")
    expect(voorstellen).to_have_count(3)
    # Elk voorstel is als voorbeeld gemarkeerd, en wat niet van Marc komt, is zichtbaar gemarkeerd.
    for i in range(3):
        expect(voorstellen.nth(i)).to_contain_text(re.compile("^Voorstel {}Voorbeeld:".format(i + 1)))
    expect(voorstellen.nth(0).locator("mark").first).to_be_visible()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}

    voorstellen.nth(0).get_by_role("button", name="Gebruik deze").click()
    expect(telefoon.get_by_role("textbox", name="Jouw tekst", exact=True)).to_have_value(re.compile("^Voorbeeld: zo begint"))


def test_met_over_deze_wijn_vertelt_het_tweede_voorstel_over_de_maker(gewone_telefoon):
    pagina = gewone_telefoon
    naar_het_nakijkscherm(pagina)
    if not (schakelaar_aan(pagina) and over_aan(pagina)):
        return
    pagina.get_by_role("button", name=ZOEK).click()
    expect(pagina.get_by_role("textbox", name="Over deze wijn")).to_have_value(re.compile("^Voorbeeld"))
    expect(sectie(pagina)).to_contain_text(re.compile("Feiten over de maker haalt ze uit Over deze wijn", re.I))
    pagina.get_by_role("textbox", name="Steekwoorden").fill("fris, amandel")
    pagina.get_by_role("button", name=STEL_VOOR).click()
    voorstellen = sectie(pagina).get_by_role("list", name="Voorstellen").get_by_role("listitem")
    expect(voorstellen.nth(1)).to_contain_text("Over deze wijn")
