"""Het voorstel (onderwerp 30, stap B): de app stelt een avond voor uit de voorraad, Marc kijkt hem na.

Het voorstel staat achter de schakelaar VITE_VOORSTEL en heeft VITE_VOORRAAD_TELT nodig (zie app/src/schakelaars.ts).
Een gewone build heeft beide uit; de tests lezen van de gebouwde app of het voorstel aan staat en controleren dan wat
bij die stand hoort. Met de schakelaars aan bouwen en testen:

    cd app && VITE_VOORRAAD_TELT=aan VITE_VOORSTEL=aan npm run build && cd ..
    pytest tests/web/test_voorstel.py

Alle inhoud is voorbeeldinhoud van het prototype.
"""
import json
import re

from playwright.sync_api import expect
from telefoon_metingen import geen_overtredingen, scherm_klopt

OPSLAG = "wijnclub-voorbeeld-6"


def voorstel_aan(pagina):
    return pagina.locator(".app").get_attribute("data-voorstel") == "aan"


def huisregels_aan(pagina):
    """Het voorstel staat in het voorbeeld uit tot Marc het aanzet in de huisregels."""
    pagina.goto(pagina.adres + "/#/beheer/huisregels")
    expect(pagina.locator("h1")).to_have_text("Huisregels")
    pagina.get_by_role("checkbox", name=re.compile("Stel avonden voor", re.I)).click()
    pagina.get_by_role("button", name="Bewaar").click()
    expect(pagina.get_by_role("status")).to_have_text("Bewaard.")


def vraag_voorstel(pagina):
    pagina.goto(pagina.adres + "/#/beheer/plannen")
    pagina.get_by_role("button", name="Stel een avond voor").click()


def sluit_de_avond_van_nu(pagina):
    pagina.goto(pagina.adres + "/#/beheer")
    pagina.get_by_role("button", name=re.compile("Begin de avond", re.I)).click()
    pagina.locator(".beheer-links").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Sluit de avond", re.I)).click()
    expect(pagina.get_by_text("DE AVOND IS GESLOTEN", exact=True)).to_be_visible()
    pagina.locator(".push").filter(has_text=re.compile("gesloten", re.I)).click()


def server(pagina):
    """Wat de voorbeeldserver in de browser bewaart."""
    return json.loads(pagina.evaluate(f"window.sessionStorage.getItem('{OPSLAG}')"))


def test_zonder_schakelaar_geen_knop_en_geen_huisregels(telefoon):
    telefoon.goto(telefoon.adres + "/#/beheer/plannen")
    knop = telefoon.get_by_role("button", name="Stel een avond voor")
    if voorstel_aan(telefoon):
        expect(knop).to_be_visible()
        return
    expect(knop).to_have_count(0)
    expect(telefoon.get_by_role("navigation", name="Beheer").get_by_role("link", name="Huisregels")).to_have_count(0)
    # Een oud adres naar de huisregels opent Plannen.
    telefoon.goto(telefoon.adres + "/#/beheer/huisregels")
    expect(telefoon.locator("h1")).to_have_text("Plannen")
    telefoon.goto(telefoon.adres + "/#/beheer/voorraad")
    telefoon.get_by_role("region", name="Kaarten").get_by_role("button", name=re.compile("Montepulciano", re.I)).click()
    expect(telefoon.get_by_role("checkbox", name="Deze wil ik erop")).to_have_count(0)


def test_een_voorstel_vragen_nakijken_wisselen_en_aankondigen(gewone_telefoon):
    pagina = gewone_telefoon
    if not voorstel_aan(pagina):
        return

    # Marc wil de Primitivo erop.
    pagina.goto(pagina.adres + "/#/beheer/voorraad")
    pagina.get_by_role("region", name="Kaarten").get_by_role("button", name=re.compile("Primitivo", re.I)).click()
    vinkje = pagina.get_by_role("dialog").get_by_role("checkbox", name="Deze wil ik erop")
    vinkje.click()
    expect(vinkje).to_have_attribute("aria-checked", "true")
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # De huisregels staan uit: dan zegt het blok dat.
    vraag_voorstel(pagina)
    expect(pagina.get_by_role("status")).to_contain_text("Het voorstel staat uit")
    assert geen_overtredingen(scherm_klopt(pagina)) == {}
    pagina.get_by_role("button", name=re.compile("Huisregels", re.I)).click()
    expect(pagina).to_have_url(re.compile(r"#/beheer/huisregels$"))
    assert geen_overtredingen(scherm_klopt(pagina)) == {}
    huisregels_aan(pagina)

    # Eerst de avond van nu dicht, zodat het voorstel aangekondigd kan worden.
    sluit_de_avond_van_nu(pagina)
    vraag_voorstel(pagina)
    expect(pagina).to_have_url(re.compile(r"#/beheer/plannen/lijst-\d+$"))
    expect(pagina.get_by_label("Titel", exact=True)).to_have_value("Lijst van de week")
    # De instellingen komen uit de huisregels, niet van de vorige avond (roadmap 29, O3).
    expect(pagina.locator("main")).not_to_contain_text("Overgenomen van")
    expect(pagina.get_by_text("Stap 1 van 2")).to_be_visible()
    pagina.get_by_role("tab", name="Wijnen").click()
    main = pagina.locator("main")
    expect(main).to_contain_text("Voorstel van de app")
    rijen = pagina.locator("main .beheer-wijn")
    expect(rijen).to_have_count(5)
    expect(rijen.filter(has_text="Primitivo")).to_contain_text("Jij wilde deze erop")
    expect(rijen.filter(has_text="Albariño")).to_contain_text("Ligt er het langst")
    assert geen_overtredingen(scherm_klopt(pagina)) == {}

    # Het concept onthoudt het voorstel.
    eerst = next(c for c in server(pagina)["concepten"] if c.get("voorstel"))["voorstel"]["kaartIds"]
    assert len(eerst) == 5 and "kaart-primitivo" in eerst

    # Marc wisselt de laatste rode wijn voor de Verdejo.
    laatste = rijen.nth(4)
    # De wijn zelf is de knop "Wijzig …", naast de pijlen voor de volgorde (onderwerp 29, O5).
    laatste.get_by_role("button", name=re.compile("^Wijzig ")).click()
    pagina.get_by_role("dialog").get_by_role("button", name="Haal van de avond").click()
    expect(rijen).to_have_count(4)
    pagina.get_by_role("button", name=re.compile(r"\+ Uit de voorraad", re.I)).click()
    paneel = pagina.get_by_role("dialog")
    paneel.get_by_role("button", name=re.compile("Verdejo", re.I)).click()
    velden = paneel.get_by_role("group", name=re.compile("Prijs en aantal van .*Verdejo", re.I))
    velden.get_by_label("Prijs per fles").fill("9,75")
    paneel.locator(".kies-voet").get_by_role("button").click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)
    expect(rijen).to_have_count(5)
    expect(main).not_to_contain_text("Voorstel van de app")
    # De wijnen die bleven, houden hun reden.
    expect(rijen.filter(has_text="Primitivo")).to_contain_text("Jij wilde deze erop")

    # Aankondigen zoals altijd. De app telt dat Marc één wijn wisselde, en het vinkje van de Primitivo gaat uit.
    # Sinds O5 van onderwerp 29: Kondig aan opent de controle als paneel, en pas de knop daarin kondigt aan.
    pagina.get_by_role("button", name=re.compile("^Kondig aan$", re.I)).click()
    controle = pagina.get_by_role("dialog", name=re.compile("Kondig deze avond aan", re.I))
    controle.get_by_role("button", name=re.compile("^Kondig aan$", re.I)).click()
    expect(pagina).to_have_url(re.compile(r"#/beheer$"))
    staat = server(pagina)
    assert staat["lijst"]["gewisseld"] == 1
    assert staat["lijst"]["voorstel"]["kaartIds"] == eerst
    primitivo = next(k for k in staat["voorraad"] if k["kaartId"] == "kaart-primitivo")
    assert "voorkeur" not in primitivo


def test_bij_een_bijna_lege_voorraad_de_reden(telefoon):
    if not voorstel_aan(telefoon):
        return
    huisregels_aan(telefoon)
    # Het eerste voorstel neemt bijna alles; daarna ligt er nog één wijn die mee kan.
    vraag_voorstel(telefoon)
    expect(telefoon).to_have_url(re.compile(r"#/beheer/plannen/lijst-\d+$"))
    vraag_voorstel(telefoon)
    status = telefoon.get_by_role("status")
    expect(status).to_contain_text("Er ligt maar één wijn klaar die mee kan. Je wilde er vijf.")
    expect(status).to_contain_text("te weinig voor een voorstel")
    expect(telefoon).to_have_url(re.compile(r"#/beheer/plannen$"))
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    status.get_by_role("button", name=re.compile("Naar de voorraad", re.I)).click()
    expect(telefoon).to_have_url(re.compile(r"#/beheer/voorraad$"))


def test_nieuwe_avond_volgt_de_huisregels_als_ze_aan_staan(telefoon):
    """Met het voorstel aan gaan de huisregels voor de vorige avond (roadmap 29, O3); staan ze uit, dan de vorige."""
    if not voorstel_aan(telefoon):
        return
    telefoon.goto(telefoon.adres + "/#/beheer/plannen")
    telefoon.get_by_role("button", name="Nieuwe avond").click()
    expect(telefoon.locator("main")).to_contain_text("Overgenomen van de avond van")

    huisregels_aan(telefoon)
    telefoon.goto(telefoon.adres + "/#/beheer/plannen")
    telefoon.get_by_role("button", name="Nieuwe avond").click()
    expect(telefoon).to_have_url(re.compile(r"#/beheer/plannen/lijst-\d+$"))
    expect(telefoon.get_by_label("Titel", exact=True)).to_have_value("Lijst van de week")
    expect(telefoon.locator("main")).not_to_contain_text("Overgenomen van")
    lijst_id = telefoon.url.rsplit("/", 1)[1]
    nieuw = next(c for c in server(telefoon)["concepten"] if c["lijstId"] == lijst_id)
    assert nieuw["wijnen"] == [] and "voorstel" not in nieuw and "overgenomenVan" not in nieuw
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}


def test_huisregels_controleren_wat_marc_typt(telefoon):
    if not voorstel_aan(telefoon):
        return
    telefoon.goto(telefoon.adres + "/#/beheer/huisregels")
    telefoon.get_by_label("rood", exact=True).fill("4")
    telefoon.get_by_role("button", name="Bewaar").click()
    expect(telefoon.get_by_role("alert")).to_have_text("De kleuren tellen op tot 6, maar je wilt 5 wijnen.")
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    telefoon.get_by_label("Hoeveel wijnen", exact=True).fill("6")
    telefoon.get_by_role("button", name="Bewaar").click()
    expect(telefoon.get_by_role("status")).to_have_text("Bewaard.")


def test_huisregels_in_het_zijmenu_op_een_laptop(laptop):
    if not voorstel_aan(laptop):
        return
    laptop.goto(laptop.adres + "/#/beheer/plannen")
    laptop.get_by_role("navigation", name="Beheer").get_by_role("link", name="Huisregels").click()
    expect(laptop).to_have_url(re.compile(r"#/beheer/huisregels$"))
    expect(laptop.get_by_role("navigation", name="Beheer").get_by_role("link", name="Huisregels")).to_have_attribute("aria-current", "page")
    assert geen_overtredingen(scherm_klopt(laptop)) == {}
