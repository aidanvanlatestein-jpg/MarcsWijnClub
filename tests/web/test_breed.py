"""Het beheer op een laptop: de brede indeling uit hoofdstuk 10 van de bouwspecificatie (M1, tweede deel).

Elke test draait op 1280 x 720 px, met muis en toetsenbord, in Chromium, WebKit en Firefox. De brede indeling
is alleen CSS: de opmaak is dezelfde als op de telefoon, dus deze tests zoeken dezelfde rollen en knoppen als
test_telefoon.py. Alle inhoud is voorbeeldinhoud van het prototype; er gaat niets naar de API.
"""
import re
import sys

import pytest
from playwright.sync_api import expect
from telefoon_metingen import geen_overtredingen, scherm_klopt
from test_telefoon import FOTO, _betaal
from test_uitkomsten import naar_de_bon_met

# Elk beheerscherm met een brede indeling (design-v4/DESIGN.md, "Breed scherm, alleen beheer").
SCHERMEN = [
    "#/beheer", "#/beheer/nieuw", "#/beheer/afleveren", "#/beheer/namens",
    "#/beheer/voorraad", "#/beheer/plannen", "#/beheer/plannen/lijst-48", "#/beheer/leden",
]

MENU = [
    ("De avond", r"#/beheer$"),
    ("Voorraad", r"#/beheer/voorraad$"),
    ("Plannen", r"#/beheer/plannen$"),
    ("Afleveren", r"#/beheer/afleveren$"),
    ("Leden", r"#/beheer/leden$"),
]


def vak(locator):
    vak_ = locator.bounding_box()
    assert vak_ is not None, "niet in beeld"
    return vak_


def zijmenu(pagina):
    return pagina.get_by_role("navigation", name="Beheer")


def sleep_bestand(pagina, naam, soort, inhoud):
    """Sleept een bestand op het sleepvlak, zoals Marc een foto uit Finder of Verkenner sleept."""
    overdracht = pagina.evaluate_handle(
        """([naam, soort, bytes]) => {
          const d = new DataTransfer();
          d.items.add(new File([new Uint8Array(bytes)], naam, { type: soort }));
          return d;
        }""",
        [naam, soort, list(inhoud)],
    )
    vlak = pagina.locator(".sluiter")
    vlak.dispatch_event("dragover", {"dataTransfer": overdracht})
    vlak.dispatch_event("drop", {"dataTransfer": overdracht})


@pytest.mark.parametrize("scherm", SCHERMEN)
def test_elk_beheerscherm(laptop, scherm):
    """Geen horizontaal scrollen, het zijmenu links, een werkvlak breder dan de telefoon, en M1, M2, M5, M6."""
    laptop.goto(laptop.adres + "/" + scherm)
    menu = zijmenu(laptop)
    expect(menu).to_be_visible()
    m = vak(menu)
    # Een zijmenu: links, smal, en de links staan onder elkaar.
    assert m["x"] < 300 and m["width"] <= 230, m
    links = menu.get_by_role("link")
    # Met het voorstel aan (onderwerp 30, stap B) staat Huisregels er als zesde bij.
    voorstel = laptop.locator(".app").get_attribute("data-voorstel") == "aan"
    expect(links).to_have_count(6 if voorstel else 5)
    assert vak(links.nth(0))["y"] < vak(links.nth(1))["y"]
    werkvlak = vak(laptop.locator("main"))
    assert werkvlak["width"] > 430, werkvlak
    assert werkvlak["x"] >= m["x"] + m["width"], (werkvlak, m)
    # Het woordmerk staat in het menu, niet nog eens in het werkvlak.
    expect(laptop.locator(".app > .kop:visible")).to_have_count(0)
    assert geen_overtredingen(scherm_klopt(laptop)) == {}


def test_menu_brengt_je_overal(laptop):
    """Het zijmenu brengt je naar elk van de vijf schermen; het huidige heeft aria-current. Ook met het toetsenbord."""
    laptop.goto(laptop.adres + "/#/beheer/voorraad")
    for woord, adres in MENU:
        zijmenu(laptop).get_by_role("link", name=woord).click()
        expect(laptop).to_have_url(re.compile(adres))
        expect(zijmenu(laptop).get_by_role("link", name=woord)).to_have_attribute("aria-current", "page")
        expect(zijmenu(laptop).locator("[aria-current]")).to_have_count(1)
    # Alleen met het toetsenbord: met Tab naar de link, die een zichtbare rand krijgt, en Enter volgt hem.
    laptop.goto(laptop.adres + "/#/beheer/voorraad")
    link = zijmenu(laptop).get_by_role("link", name="Plannen")
    # Safari op een Mac slaat links over met Tab, tenzij je Option erbij houdt (of het in de instellingen aanzet).
    tab = "Alt+Tab" if laptop.context.browser.browser_type.name == "webkit" and sys.platform == "darwin" else "Tab"
    for _ in range(10):
        laptop.keyboard.press(tab)
        if link.evaluate("e => e === document.activeElement"):
            break
    else:
        pytest.fail("met Tab kom je niet bij Plannen in het zijmenu")
    assert link.evaluate("e => e.matches(':focus-visible') && getComputedStyle(e).outlineStyle") not in (False, "none")
    laptop.keyboard.press("Enter")
    expect(laptop).to_have_url(re.compile(r"#/beheer/plannen$"))


def test_nieuwe_fles(laptop):
    """Van foto tot "Klaar." met dezelfde stappen als op de telefoon; het Blad is een venster in het midden."""
    laptop.goto(laptop.adres + "/#/beheer/nieuw")
    # Geen nagebootste camera, wel het sleepvlak; het blijft hetzelfde bestandsveld.
    expect(laptop.locator(".camera-kader")).to_be_hidden()
    expect(laptop.get_by_text("Sleep een foto hierheen, of kies een bestand")).to_be_visible()
    sluiter = laptop.get_by_label("Maak de foto")
    expect(sluiter).to_have_attribute("accept", "image/*")
    sluiter.set_input_files(FOTO)
    expect(laptop.get_by_role("textbox", name="Naam")).to_have_value(re.compile("Soave", re.I))
    # De foto links, het papier rechts.
    foto = vak(laptop.locator(".na-foto"))
    papier = vak(laptop.locator(".herkend"))
    assert foto["x"] + foto["width"] <= papier["x"], (foto, papier)
    assert geen_overtredingen(scherm_klopt(laptop)) == {}
    laptop.get_by_role("button", name=re.compile("Bewaar in de voorraad", re.I)).click()
    expect(laptop.locator("main h1")).to_contain_text(re.compile("Klaar", re.I))
    assert geen_overtredingen(scherm_klopt(laptop)) == {}
    laptop.get_by_role("button", name=re.compile("Zet op een avond", re.I)).click()
    paneel = laptop.get_by_role("dialog")
    expect(paneel).to_be_visible()
    p = vak(paneel)
    breedte, hoogte = laptop.maat
    assert p["width"] <= 520 and abs(p["x"] + p["width"] / 2 - breedte / 2) < 2, p
    paneel.get_by_role("radiogroup", name="Welke avond?").get_by_role("radio", name=re.compile("volgende week", re.I)).click()
    paneel.get_by_role("button", name=re.compile("Zet klaar voor", re.I)).click()
    expect(laptop.get_by_text(re.compile("klaar voor", re.I))).to_be_visible()


def test_foto_slepen(laptop):
    """Een gesleepte foto gaat door dezelfde controle en dezelfde stappen als een gekozen bestand."""
    laptop.goto(laptop.adres + "/#/beheer/nieuw")
    sleep_bestand(laptop, "etiket.jpg", "image/jpeg", FOTO.read_bytes())
    expect(laptop.get_by_role("textbox", name="Naam")).to_have_value(re.compile("Soave", re.I))
    expect(laptop.locator(".na-foto").locator("img")).to_have_attribute("src", re.compile("^blob:"))


def test_gesleept_bestand_dat_geen_foto_is(laptop):
    """Een pdf op het sleepvlak geeft de melding en verandert niets."""
    laptop.goto(laptop.adres + "/#/beheer/nieuw")
    sleep_bestand(laptop, "lijst.pdf", "application/pdf", b"%PDF-1.4\n%%EOF\n")
    expect(laptop.get_by_role("alert")).to_contain_text("JPEG")
    expect(laptop.get_by_label("Maak de foto")).to_be_attached()
    expect(laptop.get_by_role("textbox", name="Naam")).to_have_count(0)


def test_afleveren(laptop):
    """Rijen met kolommen onder een kopregel; een bestelling afronden werkt."""
    naar_de_bon_met(laptop, [1])
    laptop.get_by_role("radiogroup", name="Brengen of halen").get_by_role("radio").first.click()
    laptop.locator(".onderkant .hoofdknop").click()
    expect(laptop).to_have_url(re.compile(r"#/bon/"))
    _betaal(laptop)
    laptop.goto(laptop.adres + "/#/beheer/afleveren")
    tabel = laptop.get_by_role("table")
    koppen = tabel.get_by_role("columnheader")
    expect(koppen).to_have_count(6)
    expect(koppen.first).to_be_visible()
    rij = tabel.get_by_role("row").filter(has=laptop.get_by_role("cell")).first
    cellen = rij.get_by_role("cell")
    expect(cellen).to_have_count(6)
    # Alle cellen op één regel, van links naar rechts.
    vakken = [vak(cellen.nth(i)) for i in range(6)]
    assert all(vakken[i]["x"] < vakken[i + 1]["x"] for i in range(5)), vakken
    midden = [v["y"] + v["height"] / 2 for v in vakken]
    assert max(midden) - min(midden) < 30, midden
    # "Ik ben onderweg" staat boven de tabel, niet vast onderin.
    onderweg = vak(laptop.get_by_role("button", name=re.compile("onderweg", re.I)))
    assert onderweg["y"] < vak(tabel)["y"], onderweg
    assert geen_overtredingen(scherm_klopt(laptop)) == {}
    rij.get_by_role("button", name=re.compile("Gebracht", re.I)).click()
    expect(laptop.get_by_role("tab", name=re.compile("klaar", re.I))).to_contain_text("1")


def test_avond_sluiten_in_een_venster(laptop):
    """De avond sluiten opent het Blad in het midden van het scherm; Escape sluit het."""
    laptop.goto(laptop.adres + "/#/beheer")
    laptop.get_by_role("button", name=re.compile("Begin de avond", re.I)).click()
    laptop.get_by_role("button", name=re.compile("^Sluit de avond$", re.I)).first.click()
    paneel = laptop.get_by_role("dialog")
    expect(paneel).to_be_visible()
    p = vak(paneel)
    breedte, hoogte = laptop.maat
    assert abs(p["x"] + p["width"] / 2 - breedte / 2) < 2, p
    assert abs(p["y"] + p["height"] / 2 - hoogte / 2) < 2, p
    laptop.keyboard.press("Escape")
    expect(paneel).to_have_count(0)


def test_avond_in_twee_kolommen(laptop):
    """Links de lijsten die lang worden, rechts de tellers."""
    laptop.goto(laptop.adres + "/#/beheer")
    links = vak(laptop.locator(".avond-links"))
    tellers = vak(laptop.locator(".tellers"))
    assert links["x"] + links["width"] <= tellers["x"], (links, tellers)


def test_ledenscherm_blijft_een_kolom(laptop):
    """Een lid ziet ook op een laptop de kolom van hoogstens 430 px, zonder zijmenu."""
    laptop.goto(laptop.adres + "/#/")
    assert vak(laptop.locator(".app"))["width"] <= 430
    expect(zijmenu(laptop)).to_have_count(0)


def test_leden_als_tabel(laptop):
    """Breed staan de leden in een tabel met kolommen op één regel per lid; de link onder Afleveren is er niet."""
    laptop.goto(laptop.adres + "/#/beheer/leden")
    tabel = laptop.get_by_role("table", name="Leden")
    expect(tabel.get_by_role("columnheader")).to_have_count(4)
    expect(tabel.get_by_role("columnheader").first).to_be_visible()
    rij = tabel.get_by_role("row").filter(has_text="Lid 2")
    cellen = rij.get_by_role("cell")
    expect(cellen).to_have_count(4)
    hoogtes = {round(vak(cellen.nth(i))["y"] + vak(cellen.nth(i))["height"] / 2) for i in range(4)}
    assert max(hoogtes) - min(hoogtes) < 12, hoogtes
    # Verwijderen met de muis, met de bevestiging in een venster in het midden.
    rij.get_by_role("button", name="Verwijder Lid 2").click()
    blad = laptop.get_by_role("dialog")
    expect(blad).to_contain_text("Dit kun je niet terugdraaien.")
    blad.get_by_role("button", name="Verwijder Lid 2").click()
    expect(rij).to_have_count(0)
    laptop.goto(laptop.adres + "/#/beheer/afleveren")
    expect(laptop.locator("main").get_by_role("link", name="Leden")).to_be_hidden()
