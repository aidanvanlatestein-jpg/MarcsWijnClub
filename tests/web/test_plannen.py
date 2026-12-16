"""De voorraad en een avond plannen: wat Marc doet voordat leden iets zien.

Marc kiest een wijn uit de voorraad, plant een nieuwe avond in vier stappen en kondigt hem aan zodra de vorige avond
gesloten is. Daarna ziet een lid de nieuwe avond. Alle inhoud is voorbeeldinhoud van het prototype.
"""
import re
from datetime import datetime, timedelta

from playwright.sync_api import expect
from telefoon_metingen import geen_overtredingen, scherm_klopt
from test_telefoon import inloggen


def over_dagen(dagen, uur):
    """Een tijd voor een veld datetime-local, in de tijd van de browser."""
    moment = (datetime.now() + timedelta(days=dagen)).replace(hour=uur, minute=30, second=0, microsecond=0)
    return moment.strftime("%Y-%m-%dT%H:%M")


def test_de_voorraad_toont_wat_nog_niet_gepland_is(telefoon):
    telefoon.goto(telefoon.adres + "/#/beheer/voorraad")
    expect(telefoon.get_by_role("navigation", name="Beheer").get_by_role("link", name="Voorraad")).to_have_attribute("aria-current", "page")
    telefoon.get_by_role("tab", name=re.compile("Niet gepland", re.I)).click()
    kaarten = telefoon.get_by_role("region", name="Kaarten")
    expect(kaarten).to_contain_text("Montepulciano")
    expect(kaarten).not_to_contain_text("Verdejo")
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    kaarten.get_by_role("button", name=re.compile("Montepulciano", re.I)).click()
    paneel = telefoon.get_by_role("dialog")
    expect(paneel).to_contain_text(re.compile("Nog niet gepland", re.I))
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}


def test_een_avond_plannen_en_aankondigen(gewone_telefoon):
    pagina = gewone_telefoon
    inloggen(pagina)

    # Een nieuwe avond, stap 1: titel, begin en brengen. Het begin stelt de rest voor.
    pagina.goto(pagina.adres + "/#/beheer/plannen")
    pagina.get_by_role("button", name=re.compile("Nieuwe avond", re.I)).click()
    expect(pagina).to_have_url(re.compile(r"#/beheer/plannen/lijst-\d+$"))
    pagina.get_by_label("Titel", exact=True).fill("Proefavond")
    pagina.get_by_label("Begin", exact=True).fill(over_dagen(10, 19))
    expect(pagina.get_by_label("Einde", exact=True)).not_to_have_value("")
    pagina.get_by_role("button", name="Brengen").click()
    expect(pagina.get_by_label("Brengen vanaf")).not_to_have_value("")
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # Stap 2: een wijn uit de voorraad, met prijs en aantal.
    pagina.get_by_role("button", name=re.compile("Verder: wijnen", re.I)).click()
    pagina.get_by_role("button", name=re.compile(r"\+ Uit de voorraad", re.I)).click()
    paneel = pagina.get_by_role("dialog")
    paneel.get_by_role("button", name=re.compile("Montepulciano", re.I)).click()
    paneel.get_by_label("Prijs per fles").fill("9,50")
    paneel.get_by_label("Aantal flessen").fill("12")
    paneel.get_by_role("button", name=re.compile("^Zet klaar$", re.I)).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)
    expect(pagina.locator("main")).to_contain_text(re.compile("Montepulciano", re.I))
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # Stap 4: aankondigen kan nog niet, want de avond van nu loopt nog.
    pagina.get_by_role("tab", name="Controle").click()
    expect(pagina.get_by_text(re.compile("al een avond aangekondigd", re.I))).to_be_visible()
    expect(pagina.get_by_role("button", name=re.compile("Kondig aan", re.I))).to_be_disabled()
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # De avond van nu beginnen en sluiten.
    pagina.goto(pagina.adres + "/#/beheer")
    pagina.get_by_role("button", name=re.compile("Begin de avond", re.I)).click()
    pagina.locator(".beheer-links").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    expect(pagina.get_by_text("DE AVOND IS GESLOTEN", exact=True)).to_be_visible()

    # Nu kan het: aankondigen maakt van het concept de avond.
    pagina.goto(pagina.adres + "/#/beheer/plannen")
    pagina.get_by_role("button", name=re.compile("Proefavond", re.I)).click()
    pagina.get_by_role("tab", name="Controle").click()
    pagina.get_by_role("button", name=re.compile("Kondig aan", re.I)).click()
    expect(pagina).to_have_url(re.compile(r"#/beheer$"))
    # De melding "De avond is aangekondigd" tikt Marc weg.
    pagina.locator(".push").filter(has_text=re.compile("aangekondigd", re.I)).click()
    expect(pagina.locator(".push")).to_have_count(0)
    expect(pagina.get_by_text(re.compile("AANGEKONDIGD", re.I)).first).to_be_visible()
    expect(pagina.locator("main")).to_contain_text(re.compile("Montepulciano", re.I))

    # Een lid ziet de nieuwe avond met de wijn die klaarstaat.
    pagina.goto(pagina.adres + "/#/")
    expect(pagina.locator("main")).to_contain_text(re.compile("Montepulciano", re.I))
    assert geen_overtredingen(scherm_klopt(pagina)) == {}
