"""De avond loopt vanzelf (roadmap 30, stap C): elke wijn komt op een geplande tijd op tafel.

Dit staat achter een schakelaar (VITE_AVOND_VANZELF, zie app/src/schakelaars.ts) tot Marc besluit of de avond zonder
hem mag lopen. Een gewone build heeft hem uit; dan mag er niets van te zien zijn. De tests lezen van de gebouwde app
of hij aan staat. Met de schakelaar aan bouwen en testen:

    cd app && VITE_AVOND_VANZELF=aan npm run build && cd ..
    pytest tests/web/test_avond_vanzelf.py

De klok van de browser loopt via Playwright, zodat de test niet op de avond hoeft te wachten. Alle inhoud is
voorbeeldinhoud van het prototype.
"""
import re
from datetime import datetime, timedelta

from playwright.sync_api import expect
from telefoon_metingen import geen_overtredingen, scherm_klopt
from test_plannen import over_dagen, prijs_en_aantal
from test_telefoon import inloggen

ZIN = "Deze staat al koud, proef maar."


def schakelaar_aan(pagina):
    return pagina.locator(".app").get_attribute("data-avond-vanzelf") == "aan"


def morgen(uur, minuut):
    """Een moment morgen, in de tijd van de browser (Europe/Amsterdam, zoals de test zelf draait)."""
    return (datetime.now() + timedelta(days=1)).replace(hour=uur, minute=minuut, second=0, microsecond=0)


def concept_met_twee_wijnen(pagina, titel):
    """Een concept voor morgen om 19:30, met brengen en de Verdejo en de Montepulciano, op de stap Wijnen."""
    pagina.goto(pagina.adres + "/#/beheer/plannen")
    pagina.get_by_role("button", name=re.compile("Nieuwe avond", re.I)).click()
    pagina.get_by_label("Titel", exact=True).fill(titel)
    pagina.get_by_label("Begin", exact=True).fill(over_dagen(1, 19))
    expect(pagina.get_by_label("Einde", exact=True)).not_to_have_value("")
    pagina.get_by_role("button", name="Brengen").click()
    pagina.get_by_role("tab", name="Wijnen").click()
    pagina.get_by_role("button", name=re.compile(r"\+ Uit de voorraad", re.I)).click()
    paneel = pagina.get_by_role("dialog")
    for wijn, prijs, aantal in (("Verdejo", "9,50", "12"), ("Montepulciano", "11", "6")):
        paneel.get_by_role("button", name=re.compile(wijn, re.I)).click()
        p, a = prijs_en_aantal(paneel, wijn)
        p.fill(prijs)
        a.fill(aantal)
    paneel.locator(".kies-voet").get_by_role("button", name=re.compile("Zet 2 wijnen klaar", re.I)).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)


def test_zonder_schakelaar_is_er_niets_van_te_zien(telefoon):
    """Met de schakelaar uit plant Marc precies zoals altijd: geen keuze, geen tijden, geen zin."""
    if schakelaar_aan(telefoon):
        return
    concept_met_twee_wijnen(telefoon, "Zoals altijd")
    expect(telefoon.get_by_role("button", name=re.compile("Wijzig .*verdejo", re.I))).to_be_visible()
    expect(telefoon.get_by_role("button", name=re.compile("op tijd op tafel", re.I))).to_have_count(0)
    expect(telefoon.get_by_label(re.compile("Tijd van de", re.I))).to_have_count(0)
    expect(telefoon.get_by_text(re.compile("Wat zeg je erbij", re.I))).to_have_count(0)
    telefoon.goto(telefoon.adres + "/#/beheer")
    expect(telefoon.locator("main")).to_contain_text(re.compile("Klaar om neer te zetten", re.I))
    expect(telefoon.get_by_text(re.compile("loopt vanzelf|Ik doe het zelf|komt om", re.I))).to_have_count(0)


def test_marc_plant_de_tijden_en_kan_zelf_verder(gewone_telefoon):
    """Met de schakelaar aan: tijden en een zin plannen, aankondigen, de klok zet de eerste wijn met zijn zin op
    tafel, en na "Ik doe het zelf" komt de tweede niet meer vanzelf. Een lid ziet nooit een tijd."""
    pagina = gewone_telefoon
    if not schakelaar_aan(pagina):
        return
    # De klok van de browser in handen van de test; herladen zodat de app hem gebruikt.
    pagina.clock.install(time=datetime.now())
    pagina.reload()
    inloggen(pagina)
    concept_met_twee_wijnen(pagina, "Vanzelf")

    # Wijnen: "Zet ze op tijd op tafel" geeft elke wijn een tijd en een vak voor de zin, onder zijn rij.
    pagina.get_by_role("button", name="Zet ze op tijd op tafel").click()
    expect(pagina.get_by_role("button", name="Zet ze op tijd op tafel")).to_have_attribute("aria-pressed", "true")
    verdejo = pagina.get_by_label(re.compile("Tijd van de .*verdejo", re.I))
    montepulciano = pagina.get_by_label(re.compile("Tijd van de .*montepulciano", re.I))
    expect(verdejo).to_have_value("19:30")
    expect(montepulciano).not_to_have_value("")
    montepulciano.fill("19:45")
    expect(montepulciano).to_have_value("19:45")
    pagina.get_by_label(re.compile("Wat zeg je bij de .*verdejo", re.I)).fill(ZIN)
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # Een tijd buiten de avond houdt aankondigen tegen: hij staat in de controle, met een link naar Wijnen.
    montepulciano.fill("06:00")
    expect(pagina.get_by_text("Deze tijd valt buiten de avond.")).to_be_visible()
    pagina.get_by_role("button", name="Bekijk de controle").click()
    controle = pagina.get_by_role("dialog")
    expect(controle.get_by_text("Een wijn staat op een tijd buiten de avond.")).to_be_visible()
    expect(controle.get_by_role("button", name="Kondig aan")).to_be_disabled()
    controle.get_by_role("button", name="Wijnen →").click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)
    pagina.get_by_label(re.compile("Tijd van de .*montepulciano", re.I)).fill("19:45")
    expect(pagina.get_by_text("Deze tijd valt buiten de avond.")).to_have_count(0)

    # De avond van nu beginnen en sluiten; dan aankondigen.
    pagina.goto(pagina.adres + "/#/beheer")
    pagina.get_by_role("button", name=re.compile("Begin de avond", re.I)).click()
    pagina.locator(".beheer-links").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    expect(pagina.get_by_text("DE AVOND IS GESLOTEN", exact=True)).to_be_visible()
    pagina.goto(pagina.adres + "/#/beheer/plannen")
    pagina.get_by_role("button", name=re.compile("Vanzelf", re.I)).click()
    pagina.get_by_role("button", name="Kondig aan").click()
    pagina.get_by_role("dialog").get_by_role("button", name="Kondig aan").click()
    expect(pagina).to_have_url(re.compile(r"#/beheer$"))
    pagina.locator(".push").filter(has_text=re.compile("aangekondigd", re.I)).click()

    # Marc ziet wanneer elke wijn komt, en kan zelf verder.
    klaar = pagina.locator(".beheer-blok", has_text=re.compile("Klaar om neer te zetten", re.I))
    expect(klaar).to_contain_text("komt om 19:30")
    expect(klaar).to_contain_text("komt om 19:45")
    expect(pagina.get_by_role("button", name="Ik doe het zelf")).to_be_visible()
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # Een lid ziet de avond, maar geen tijd en geen zin.
    pagina.goto(pagina.adres + "/#/")
    expect(pagina.locator("main")).to_contain_text(re.compile("Verdejo", re.I))
    expect(pagina.locator("main")).not_to_contain_text("19:45")
    expect(pagina.locator("main")).not_to_contain_text(ZIN)

    # Om 19:31 is de avond open en staat de Verdejo op tafel, met de zin erna.
    pagina.clock.set_system_time(morgen(19, 31))
    expect(pagina.locator("main")).to_contain_text(ZIN, timeout=10_000)
    pagina.goto(pagina.adres + "/#/beheer")
    tafel = pagina.locator(".beheer-blok", has_text=re.compile("Klaar om neer te zetten", re.I))
    expect(tafel).not_to_contain_text(re.compile("Verdejo", re.I))
    expect(tafel).to_contain_text(re.compile("Montepulciano", re.I))

    # "Ik doe het zelf": de Montepulciano komt om 19:45 niet meer vanzelf.
    pagina.get_by_role("button", name="Ik doe het zelf").click()
    pagina.get_by_role("dialog").get_by_role("button", name="Ik doe het zelf").click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)
    expect(pagina.get_by_text(re.compile("loopt vanzelf|komt om", re.I))).to_have_count(0)
    pagina.clock.set_system_time(morgen(19, 50))
    pagina.wait_for_timeout(2_000)
    expect(tafel).to_contain_text(re.compile("Montepulciano", re.I))


def test_marcs_pagina_noemt_het_alleen_als_voorbeeld(telefoon):
    """Op Marcs pagina staat het alleen met de schakelaar, en dan gemarkeerd als voorbeeld."""
    inloggen(telefoon)
    telefoon.goto(telefoon.adres + "/#/marc")
    expect(telefoon.get_by_text("Voorbeeldtekst. Marc schrijft deze tekst zelf.")).to_be_visible()
    zin = telefoon.get_by_text(re.compile("vaste tijd op tafel", re.I))
    if not schakelaar_aan(telefoon):
        expect(zin).to_have_count(0)
        return
    expect(zin).to_be_visible()
    expect(telefoon.get_by_text(re.compile("Voorbeeldzin over een avond die vanzelf loopt", re.I))).to_be_visible()
