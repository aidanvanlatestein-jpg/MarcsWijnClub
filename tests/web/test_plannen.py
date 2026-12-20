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
    # De avond begint met de instellingen van de vorige (roadmap 29, O3): titel, tijden, brengen en halen staan er al.
    expect(pagina.get_by_text(re.compile("Overgenomen van de avond van", re.I))).to_be_visible()
    expect(pagina.get_by_label("Titel", exact=True)).to_have_value("Lijst van volgende week")
    expect(pagina.get_by_label("Begin", exact=True)).not_to_have_value("")
    expect(pagina.get_by_role("button", name="Brengen")).to_have_attribute("aria-pressed", "true")
    expect(pagina.get_by_role("button", name="Halen")).to_have_attribute("aria-pressed", "true")
    expect(pagina.get_by_label("Waar", exact=True)).not_to_have_value("")
    brengen_was = pagina.get_by_label("Brengen vanaf").input_value()
    assert brengen_was
    # Marc past aan wat afwijkt. Een ander begin schuift einde, brengen en halen mee.
    pagina.get_by_label("Titel", exact=True).fill("Proefavond")
    pagina.get_by_label("Begin", exact=True).fill(over_dagen(10, 19))
    begin = datetime.strptime(over_dagen(10, 19), "%Y-%m-%dT%H:%M")
    einde = datetime.strptime(pagina.get_by_label("Einde", exact=True).input_value(), "%Y-%m-%dT%H:%M")
    assert timedelta(0) < einde - begin <= timedelta(hours=12), (begin, einde)
    brengen = datetime.strptime(pagina.get_by_label("Brengen vanaf").input_value(), "%Y-%m-%dT%H:%M")
    assert brengen > begin and pagina.get_by_label("Brengen vanaf").input_value() != brengen_was
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # Stap 2: een wijn uit de voorraad, met prijs en aantal.
    pagina.get_by_role("button", name=re.compile("Verder: wijnen", re.I)).click()
    pagina.get_by_role("button", name=re.compile(r"\+ Uit de voorraad", re.I)).click()
    paneel = pagina.get_by_role("dialog")
    paneel.get_by_role("button", name=re.compile("Montepulciano", re.I)).click()
    paneel.get_by_label("Prijs per fles").fill("9,50")
    paneel.get_by_label("Aantal flessen").fill("12")
    paneel.get_by_role("button", name=re.compile("^Zet 1 wijn klaar$", re.I)).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)
    expect(pagina.locator("main")).to_contain_text(re.compile("Montepulciano", re.I))
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # Twee stappen (roadmap 29, O5): de volgorde en de veiling staan bij de wijnen.
    expect(pagina.get_by_role("tab")).to_have_count(2)
    expect(pagina.get_by_text("Stap 2 van 2", exact=True)).to_be_visible()
    expect(pagina.get_by_role("button", name=re.compile("Kies een fles voor de veiling", re.I))).to_be_visible()

    # Aankondigen kan nog niet, want de avond van nu loopt nog: de controle zegt waarom.
    pagina.get_by_role("button", name=re.compile("Bekijk de controle", re.I)).click()
    controle = pagina.get_by_role("dialog")
    expect(controle.get_by_text(re.compile("al een avond aangekondigd", re.I))).to_be_visible()
    expect(controle.get_by_role("button", name=re.compile("^Kondig aan$", re.I))).to_be_disabled()
    assert geen_overtredingen(scherm_klopt(pagina)) == {}
    controle.get_by_role("button", name="Terug", exact=True).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)

    # De avond van nu beginnen en sluiten.
    pagina.goto(pagina.adres + "/#/beheer")
    pagina.get_by_role("button", name=re.compile("Begin de avond", re.I)).click()
    pagina.locator(".beheer-links").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    expect(pagina.get_by_text("DE AVOND IS GESLOTEN", exact=True)).to_be_visible()

    # Nu kan het: aankondigen maakt van het concept de avond.
    pagina.goto(pagina.adres + "/#/beheer/plannen")
    pagina.get_by_role("button", name=re.compile("Proefavond", re.I)).click()
    # Het concept is compleet: Kondig aan staat meteen op het eerste scherm, met de controle als bevestiging.
    expect(pagina.get_by_role("tab", name="Gegevens")).to_have_attribute("aria-selected", "true")
    pagina.get_by_role("button", name=re.compile("^Kondig aan$", re.I)).click()
    controle = pagina.get_by_role("dialog", name=re.compile("Kondig deze avond aan", re.I))
    expect(controle).to_contain_text(re.compile("Zo zien leden het", re.I))
    expect(controle).to_contain_text(re.compile("Montepulciano", re.I))
    expect(controle.get_by_text(re.compile("Nog te doen", re.I))).to_have_count(0)
    controle.get_by_role("button", name=re.compile("^Kondig aan$", re.I)).click()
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


def nieuw_concept(pagina, titel):
    """Een leeg concept, op de stap Wijnen."""
    pagina.goto(pagina.adres + "/#/beheer/plannen")
    pagina.get_by_role("button", name=re.compile("Nieuwe avond", re.I)).click()
    pagina.get_by_label("Titel", exact=True).fill(titel)
    pagina.get_by_role("tab", name="Wijnen").click()


def prijs_en_aantal(paneel, wijn):
    velden = paneel.get_by_role("group", name=re.compile(f"Prijs en aantal van .*{wijn}", re.I))
    return velden.get_by_label("Prijs per fles"), velden.get_by_label("Aantal flessen")


def test_meerdere_wijnen_in_een_keer_klaarzetten(telefoon):
    """Roadmap 29, O1: de kiezer blijft open, elke gekozen kaart krijgt prijs en aantal, en één knop zet alles klaar."""
    nieuw_concept(telefoon, "Drie in een keer")
    telefoon.get_by_role("button", name=re.compile(r"\+ Uit de voorraad", re.I)).click()
    paneel = telefoon.get_by_role("dialog")
    knop = paneel.locator(".kies-voet").get_by_role("button")
    expect(knop).to_be_disabled()
    expect(knop).to_contain_text(re.compile("Kies een of meer wijnen", re.I))

    # Een tik kiest de kaart en zet de cursor in de prijs; de kiezer blijft open.
    verdejo = paneel.get_by_role("button", name=re.compile("Verdejo", re.I))
    verdejo.click()
    expect(verdejo).to_have_attribute("aria-pressed", "true")
    prijs, aantal = prijs_en_aantal(paneel, "Verdejo")
    expect(prijs).to_be_focused()
    prijs.fill("9,50")
    # Enter in de prijs gaat naar het aantal.
    prijs.press("Enter")
    expect(aantal).to_be_focused()
    aantal.fill("12")
    expect(knop).to_contain_text(re.compile("Zet 1 wijn klaar", re.I))

    paneel.get_by_role("button", name=re.compile("Montepulciano", re.I)).click()
    prijs, aantal = prijs_en_aantal(paneel, "Montepulciano")
    prijs.fill("11")
    aantal.fill("6")
    paneel.get_by_role("button", name=re.compile("Janasse", re.I)).click()
    expect(knop).to_contain_text(re.compile("Zet 3 wijnen klaar", re.I))
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}

    # De Janasse heeft nog geen prijs: de melding noemt de wijn, en er staat nog niets klaar.
    knop.click()
    expect(paneel.get_by_role("alert")).to_contain_text(re.compile("prijs van de .*Janasse", re.I))
    expect(telefoon.get_by_text("Nog geen wijnen. Kies ze uit de voorraad.")).to_be_visible()
    # Toch niet: nog een tik haalt hem weg.
    paneel.get_by_role("button", name=re.compile("Janasse", re.I)).click()
    expect(paneel.get_by_role("alert")).to_have_count(0)
    expect(knop).to_contain_text(re.compile("Zet 2 wijnen klaar", re.I))
    knop.click()

    # Het paneel is dicht en beide wijnen staan op de lijst, in de volgorde van het kiezen.
    expect(telefoon.get_by_role("dialog")).to_have_count(0)
    rijen = telefoon.locator("main .beheer-wijn")
    expect(rijen).to_have_count(2)
    expect(rijen.nth(0)).to_contain_text(re.compile(r"Verdejo.*€\s?9,50 · 12 flessen", re.I | re.S))
    expect(rijen.nth(1)).to_contain_text(re.compile(r"Montepulciano.*€\s?11,00 · 6 flessen", re.I | re.S))
    # Wat er al op staat, kan niet nog een keer.
    telefoon.get_by_role("button", name=re.compile(r"\+ Uit de voorraad", re.I)).click()
    expect(telefoon.get_by_role("dialog").get_by_role("button", name=re.compile("Verdejo", re.I))).to_be_disabled()


def test_meerdere_wijnen_op_de_avond_van_nu(telefoon):
    """Op de aangekondigde avond gaan de wijnen één voor één via de bron: allebei staan ze daarna klaar."""
    # Een nieuwe fles, zodat er twee kaarten zijn die nog niet op deze avond staan.
    telefoon.goto(telefoon.adres + "/#/beheer/nieuw")
    telefoon.get_by_role("button", name="Gebruik de voorbeeldfoto").click()
    telefoon.get_by_role("button", name=re.compile("Bewaar in de voorraad", re.I)).click()
    expect(telefoon.locator("h1")).to_contain_text(re.compile("Klaar", re.I))

    telefoon.goto(telefoon.adres + "/#/beheer")
    telefoon.get_by_role("button", name=re.compile(r"\+ Uit de voorraad", re.I)).click()
    paneel = telefoon.get_by_role("dialog")
    for wijn, prijs, aantal in (("Montepulciano", "12,50", "6"), ("Soave", "10,50", "18")):
        paneel.get_by_role("button", name=re.compile(wijn, re.I)).click()
        p, a = prijs_en_aantal(paneel, wijn)
        p.fill(prijs)
        a.fill(aantal)
    paneel.locator(".kies-voet").get_by_role("button", name=re.compile("Zet 2 wijnen klaar", re.I)).click()
    expect(telefoon.get_by_role("dialog")).to_have_count(0)
    klaar = telefoon.locator(".beheer-blok", has_text=re.compile("Klaar om neer te zetten", re.I))
    expect(klaar).to_contain_text(re.compile("Montepulciano", re.I))
    expect(klaar).to_contain_text(re.compile("Soave", re.I))


def test_enter_bewaart_prijs_en_aantal_van_een_wijn(telefoon):
    """Roadmap 29, O6a en O6b: bij één wijn staat de cursor in de prijs, en Enter in het aantal bewaart."""
    nieuw_concept(telefoon, "Enter bewaart")
    telefoon.get_by_role("button", name=re.compile(r"\+ Uit de voorraad", re.I)).click()
    paneel = telefoon.get_by_role("dialog")
    paneel.get_by_role("button", name=re.compile("Verdejo", re.I)).click()
    p, a = prijs_en_aantal(paneel, "Verdejo")
    p.fill("9")
    a.fill("12")
    paneel.locator(".kies-voet").get_by_role("button").click()
    # Wijzigen is het paneel voor één wijn: Enter bewaart.
    telefoon.locator("main .beheer-wijn").get_by_role("button", name="Wijzig").click()
    aantal = telefoon.get_by_role("dialog").get_by_label("Aantal flessen")
    aantal.fill("24")
    aantal.press("Enter")
    expect(telefoon.get_by_role("dialog")).to_have_count(0)
    expect(telefoon.locator("main .beheer-wijn")).to_contain_text("24 flessen")


def test_volgorde_wijzigen_en_weggooien_op_twee_stappen(telefoon):
    """Roadmap 29, O5: de pijlen en Wijzig staan in de lijst van Wijnen, en de controle wijst de weg."""
    inloggen(telefoon)
    # Het voorbeeldconcept van volgende week heeft twee wijnen.
    telefoon.goto(telefoon.adres + "/#/beheer/plannen/lijst-48")
    telefoon.get_by_role("tab", name="Wijnen").click()
    letters = telefoon.locator(".volgorde-rij")
    expect(letters).to_have_count(2)
    eerste = letters.nth(0).locator("strong").text_content()
    tweede = letters.nth(1).locator("strong").text_content()
    expect(letters.nth(0).get_by_role("button", name=re.compile("eerder$"))).to_be_disabled()
    letters.nth(0).get_by_role("button", name=re.compile("later$")).click()
    expect(letters.nth(0).locator("strong")).to_have_text(tweede)
    expect(letters.nth(1).locator("strong")).to_have_text(eerste)
    expect(letters.nth(0).locator(".volgorde-letter")).to_have_text("A")
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}

    # De wijn zelf is de knop om prijs en aantal te wijzigen.
    letters.nth(0).get_by_role("button", name=re.compile("^Wijzig ")).click()
    paneel = telefoon.get_by_role("dialog")
    paneel.get_by_label("Prijs per fles").fill("17,25")
    paneel.get_by_label("Prijs per fles").press("Enter")
    expect(telefoon.get_by_role("dialog")).to_have_count(0)
    expect(letters.nth(0)).to_contain_text("17,25")

    # Een titel die ontbreekt: de controle noemt hem en brengt Marc naar Gegevens.
    telefoon.get_by_role("tab", name="Gegevens").click()
    telefoon.get_by_label("Titel", exact=True).fill("")
    telefoon.get_by_role("button", name=re.compile("Verder: wijnen", re.I)).click()
    telefoon.get_by_role("button", name=re.compile("Bekijk de controle", re.I)).click()
    controle = telefoon.get_by_role("dialog")
    expect(controle.get_by_text("Geef de avond een titel.")).to_be_visible()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    controle.get_by_role("button", name=re.compile("^Gegevens")).click()
    expect(telefoon.get_by_role("dialog")).to_have_count(0)
    expect(telefoon.get_by_role("tab", name="Gegevens")).to_have_attribute("aria-selected", "true")

    # Weggooien staat onder Gegevens.
    telefoon.get_by_role("button", name="Gooi deze avond weg").click()
    telefoon.get_by_role("dialog").get_by_role("button", name="Gooi weg", exact=True).click()
    expect(telefoon).to_have_url(re.compile(r"#/beheer/plannen$"))
    expect(telefoon.get_by_text("Nog niets. Begin een nieuwe avond.")).to_be_visible()
