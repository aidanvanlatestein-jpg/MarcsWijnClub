"""Vanzelf plannen (onderwerp 30, stap D): met "Doe maar" kondigt de app een voorstel zelf aan, tenzij Marc het
tegenhoudt.

Dit staat achter de schakelaar VITE_VANZELF, die alleen werkt als VITE_VOORSTEL, VITE_VOORRAAD_TELT en
VITE_AVOND_VANZELF ook aan staan (zie app/src/schakelaars.ts). Een gewone build heeft alles uit; dan mag er niets van
te zien zijn. De tests lezen van de gebouwde app of de schakelaar aan staat. Met de schakelaars aan bouwen en testen:

    cd app && VITE_VOORRAAD_TELT=aan VITE_VOORSTEL=aan VITE_AVOND_VANZELF=aan VITE_VANZELF=aan npm run build && cd ..
    pytest tests/web/test_vanzelf.py

De klok van de browser loopt via Playwright: de test zet hem op maandag 4 januari 2027 om 10:00 en spoelt een dag
vooruit. De zin is een verzonnen voorbeeld, geen tekst van Marc. Alle inhoud is voorbeeldinhoud van het prototype.
"""
import re
from datetime import datetime, timezone

from playwright.sync_api import expect
from telefoon_metingen import geen_overtredingen, scherm_klopt
from test_voorstel import server, sluit_de_avond_van_nu, vraag_voorstel

ZIN = "Voorbeeldzin: donderdag {wijnen}."
# Maandag 4 januari 2027, 10:00 in Nederland: geen rust, en donderdag is drie dagen later.
MAANDAG = datetime(2027, 1, 4, 9, 0, tzinfo=timezone.utc)
DAG_EN_MINUUT = (24 * 60 + 1) * 60 * 1000


def vanzelf_aan(pagina):
    return pagina.locator(".app").get_attribute("data-vanzelf") == "aan"


def op_maandag(pagina):
    """De klok van de browser op maandag 10:00, met een nieuwe voorbeeldserver die vanaf dan rekent."""
    pagina.clock.install(time=MAANDAG)
    pagina.evaluate("window.sessionStorage.clear()")
    pagina.reload()
    pagina.wait_for_selector(".app")


def huisregels(pagina):
    pagina.goto(pagina.adres + "/#/beheer/huisregels")
    expect(pagina.locator("h1")).to_have_text("Huisregels")


def doe_maar(pagina):
    """Huisregels aan, op Doe maar met een zin. Eerst zonder zin: dat kan niet."""
    huisregels(pagina)
    pagina.get_by_role("checkbox", name=re.compile("Stel avonden voor", re.I)).click()
    pagina.get_by_role("radio", name="Doe maar").click()
    expect(pagina.locator("main")).to_contain_text("tegenhouden")
    pagina.get_by_role("button", name="Bewaar").click()
    expect(pagina.get_by_role("alert")).to_contain_text("Zonder zin kan Doe maar niet")
    assert geen_overtredingen(scherm_klopt(pagina)) == {}
    pagina.get_by_label("Je vaste zin").fill(ZIN)
    expect(pagina.locator("main")).to_contain_text("Zo ziet hij eruit met de wijnen van nu")
    pagina.get_by_role("button", name="Bewaar").click()
    expect(pagina.get_by_role("status").filter(has_text="Bewaard.")).to_be_visible()
    regels = server(pagina)["huisregels"]
    assert regels["stand"] == "doe-maar" and regels["aankondiging"] == ZIN


def voorstel_dat_vanzelf_gaat(pagina):
    sluit_de_avond_van_nu(pagina)
    vraag_voorstel(pagina)
    expect(pagina).to_have_url(re.compile(r"#/beheer/plannen/lijst-\d+$"))
    blok = pagina.get_by_role("status", name="Vanzelf aankondigen")
    expect(blok).to_contain_text(re.compile(r"Wordt dinsdag 5 jan\.? om 10:00 aangekondigd", re.I))
    expect(blok).to_contain_text(re.compile(r"Voorbeeldzin: donderdag Albariño, .+ en .+\."))
    assert geen_overtredingen(scherm_klopt(pagina)) == {}
    return blok


def test_zonder_schakelaar_is_er_niets_van_te_zien(telefoon):
    if vanzelf_aan(telefoon):
        return
    if telefoon.locator(".app").get_attribute("data-voorstel") == "aan":
        huisregels(telefoon)
        expect(telefoon.locator("main")).to_contain_text("Stel avonden voor")
    else:
        telefoon.goto(telefoon.adres + "/#/beheer/huisregels")
    expect(telefoon.get_by_role("radio", name=re.compile("Vraag mij eerst|Doe maar"))).to_have_count(0)
    expect(telefoon.get_by_label("Je vaste zin")).to_have_count(0)
    telefoon.goto(telefoon.adres + "/#/beheer/plannen")
    expect(telefoon.get_by_text(re.compile(r"^Wordt .* aangekondigd$", re.I))).to_have_count(0)
    expect(telefoon.get_by_role("button", name="Houd tegen")).to_have_count(0)


def test_de_klok_kondigt_aan_en_een_nieuwe_telling_zet_de_stand_terug(gewone_telefoon):
    pagina = gewone_telefoon
    if not vanzelf_aan(pagina):
        return
    op_maandag(pagina)
    doe_maar(pagina)
    voorstel_dat_vanzelf_gaat(pagina)
    lijst_id = pagina.url.rsplit("/", 1)[1]

    # Een dag later kondigt de klok de avond aan, met de zin en de namen als inleiding.
    pagina.clock.fast_forward(DAG_EN_MINUUT)
    expect(pagina.locator(".push")).to_contain_text(re.compile("is aangekondigd", re.I))
    staat = server(pagina)
    assert staat["lijst"]["lijstId"] == lijst_id
    assert staat["lijst"]["aangekondigdDoor"] == "taak"
    assert re.fullmatch(r"Voorbeeldzin: donderdag Albariño, .+ en .+\.", staat["lijst"]["inleiding"])
    assert staat["huisregels"]["stand"] == "doe-maar"
    pagina.locator(".push").click()

    # Na de avond telt Marc een kaart van die avond opnieuw: de app vraagt het hem voortaan weer eerst.
    pagina.goto(pagina.adres + "/#/beheer")
    pagina.get_by_role("button", name=re.compile("Begin de avond", re.I)).click()
    pagina.locator(".beheer-links").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    pagina.locator(".push").filter(has_text=re.compile("gesloten", re.I)).click()
    terug = pagina.locator(".beheer-blok", has_text=re.compile("Terug in de voorraad", re.I))
    terug.get_by_role("button", name=re.compile("Klopt dit nog.*Albariño", re.I)).click()
    pagina.get_by_role("dialog").get_by_role("button", name="Tel opnieuw").click()
    pagina.get_by_role("dialog").get_by_role("textbox", name="Hoeveel heb je er nu?").fill("17")
    pagina.get_by_role("dialog").get_by_role("button", name="Bewaar").click()
    expect(pagina.get_by_role("dialog")).to_contain_text("17 flessen")
    assert server(pagina)["huisregels"]["stand"] == "vraag"

    huisregels(pagina)
    expect(pagina.get_by_role("radio", name="Vraag mij eerst")).to_have_attribute("aria-checked", "true")
    expect(pagina.locator("main")).to_contain_text("Je telde een kaart van de vorige avond opnieuw.")
    assert geen_overtredingen(scherm_klopt(pagina)) == {}


def test_houd_tegen(gewone_telefoon):
    """Marc houdt het voorstel tegen: het blijft een concept, de klok doet niets, en de stand gaat naar Vraag mij eerst."""
    pagina = gewone_telefoon
    if not vanzelf_aan(pagina):
        return
    op_maandag(pagina)
    doe_maar(pagina)
    blok = voorstel_dat_vanzelf_gaat(pagina)
    lijst_id = pagina.url.rsplit("/", 1)[1]
    blok.get_by_role("button", name="Houd tegen").click()
    expect(pagina.locator("main")).to_contain_text("Je hield dit voorstel tegen")
    # Kondig aan blijft, voor als Marc het toch zelf wil.
    # De controle is een paneel (roadmap 29, O5): de hoofdknop opent het, met Kondig aan onderaan.
    pagina.get_by_role("button", name=re.compile("^(Kondig aan|Bekijk de controle)$", re.I)).click()
    controle = pagina.get_by_role("dialog")
    expect(controle.get_by_role("button", name=re.compile("^Kondig aan$", re.I))).to_be_enabled()
    assert geen_overtredingen(scherm_klopt(pagina)) == {}
    controle.get_by_role("button", name=re.compile("^(Terug|Nog niet)$")).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)

    pagina.clock.fast_forward(DAG_EN_MINUUT)
    pagina.clock.run_for(3000)
    staat = server(pagina)
    assert staat["lijst"]["lijstId"] != lijst_id
    assert any(c["lijstId"] == lijst_id and c.get("tegengehouden") for c in staat["concepten"])

    huisregels(pagina)
    expect(pagina.get_by_role("radio", name="Vraag mij eerst")).to_have_attribute("aria-checked", "true")
    expect(pagina.locator("main")).to_contain_text("Je hield het voorstel tegen.")
