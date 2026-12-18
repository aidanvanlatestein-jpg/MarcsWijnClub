"""Over deze wijn: de knop op het nakijkscherm van een nieuwe fles, en het blok met bronnen bij de wijn.

De knop staat achter een schakelaar (VITE_OVER_WIJN, zie app/src/schakelaars.ts). Een gewone build heeft hem
uit; de tests lezen van de gebouwde app of hij aan staat en controleren dan wat bij die stand hoort. Met de
schakelaar aan bouwen en testen:

    cd app && VITE_OVER_WIJN=aan npm run build && cd ..
    pytest tests/web/test_over_wijn_scherm.py

De app zoekt hier niet echt: de tekst en de bronnen zijn voorbeeldinhoud van het prototype.
"""
import re

from playwright.sync_api import expect
from telefoon_metingen import geen_overtredingen, scherm_klopt
from test_kenmerken_scherm import naar_het_nakijkscherm
from test_telefoon import inloggen, naar_de_avond

ZOEK = re.compile(r"^Zoek op het web$", re.I)


def schakelaar_aan(pagina):
    return pagina.locator(".app").get_attribute("data-over-wijn") == "aan"


def sectie(pagina):
    return pagina.locator("section.over-beheer")


def test_zoeken_op_het_nakijkscherm_alleen_met_de_schakelaar(telefoon):
    """Zoeken geeft een tekst die Marc kan aanpassen, met de bronnen eronder. Haal weg zet de knop terug."""
    naar_het_nakijkscherm(telefoon)
    if not schakelaar_aan(telefoon):
        expect(sectie(telefoon)).to_have_count(0)
        expect(telefoon.get_by_role("button", name=ZOEK)).to_have_count(0)
        return
    telefoon.get_by_role("button", name=ZOEK).click()
    tekst = telefoon.get_by_role("textbox", name="Over deze wijn")
    expect(tekst).to_have_value(re.compile("^Voorbeeld"))
    bronnen = sectie(telefoon).get_by_role("list", name="Bronnen").get_by_role("link")
    expect(bronnen).to_have_count(2)
    for i in range(2):
        # Een bron opent buiten de app en krijgt niets mee.
        expect(bronnen.nth(i)).to_have_attribute("href", re.compile(r"^https://"))
        expect(bronnen.nth(i)).to_have_attribute("target", "_blank")
        expect(bronnen.nth(i)).to_have_attribute("rel", re.compile("noopener.*noreferrer"))
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}

    sectie(telefoon).get_by_role("button", name="Haal weg").click()
    expect(tekst).to_have_count(0)
    expect(telefoon.get_by_role("button", name=ZOEK)).to_be_visible()


def test_zonder_naam_valt_er_niets_te_zoeken(gewone_telefoon):
    pagina = gewone_telefoon
    naar_het_nakijkscherm(pagina)
    if not schakelaar_aan(pagina):
        return
    pagina.get_by_role("textbox", name="Naam").fill("")
    expect(pagina.get_by_role("button", name=ZOEK)).to_be_disabled()


def test_een_lid_ziet_de_tekst_met_bronnen_bij_de_wijn(gewone_telefoon):
    """Marc zoekt, bewaart de fles en zet hem op tafel. Het lid ziet het blok apart van Marcs tekst.

    Zonder schakelaar bewaart de app geen tekst over de wijn en ziet het lid het blok niet.
    """
    pagina = gewone_telefoon
    inloggen(pagina)
    naar_de_avond(pagina)
    naar_het_nakijkscherm(pagina, met_bericht=True)
    aan = schakelaar_aan(pagina)
    if aan:
        pagina.get_by_role("button", name=ZOEK).click()
        expect(pagina.get_by_role("textbox", name="Over deze wijn")).to_have_value(re.compile("^Voorbeeld"))
    pagina.get_by_role("button", name=re.compile("Bewaar in de voorraad", re.I)).click()
    expect(pagina.locator("h1")).to_contain_text(re.compile("Klaar", re.I))
    pagina.get_by_role("button", name=re.compile("Zet op een avond", re.I)).click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Zet klaar voor deze avond", re.I)).click()
    expect(pagina.get_by_text(re.compile("klaar voor deze avond", re.I))).to_be_visible()

    pagina.goto(pagina.adres + "/#/beheer")
    knop = pagina.get_by_role("button", name=re.compile(r"^Zet de .* op tafel$", re.I))
    for _ in range(10):
        if pagina.get_by_text("Alles staat op tafel.").count():
            break
        knop.click()
    expect(pagina.get_by_text("Alles staat op tafel.")).to_be_visible()

    pagina.goto(pagina.adres + "/#/")
    pagina.locator("article.feed-wijn").filter(has_text=re.compile("Soave", re.I)).first.get_by_text(
        re.compile("Soave", re.I)
    ).first.click()
    expect(pagina.locator("h1")).to_contain_text(re.compile("Soave", re.I))
    blok = pagina.locator("section.over-wijn")
    if not aan:
        expect(blok).to_have_count(0)
        return
    expect(blok.get_by_role("heading", name="Over deze wijn")).to_be_visible()
    expect(blok).to_contain_text(re.compile("Opgezocht op het web", re.I))
    expect(blok.get_by_role("list", name="Bronnen").get_by_role("link")).to_have_count(2)
    # Het is niet Marcs tekst: zijn naam staat er niet onder.
    expect(blok.locator(".door")).to_have_count(0)
    assert geen_overtredingen(scherm_klopt(pagina)) == {}


def test_een_wijn_zonder_tekst_van_het_web_toont_het_blok_niet(gewone_telefoon):
    pagina = gewone_telefoon
    inloggen(pagina)
    naar_de_avond(pagina)
    pagina.goto(pagina.adres + "/#/wijn/wijn-h")
    expect(pagina.locator("h1")).to_be_visible()
    expect(pagina.locator("section.over-wijn")).to_have_count(0)
