"""De web-app op telefoonformaat, met de eisen uit hoofdstuk 10 van de bouwspecificatie.

Elke test draait op 375 x 667 en 320 x 568 px, behalve wat er zonder scrollen in beeld moet staan (M4):
dat geldt alleen op 375 x 667. Alle inhoud is voorbeeldinhoud van het prototype; er gaat niets naar de API.

De schermen veranderen nog. De tests leunen daarom op adressen, rollen en de vaste onderdelen
(hoofdknop, onderkant, panelen), en zo weinig mogelijk op de teksten van knoppen.
"""
import re
from pathlib import Path

import pytest
from playwright.sync_api import expect
from telefoon_metingen import buiten_beeld, geen_overtredingen, scherm_klopt

# Een echte foto om in het camerascherm te kiezen: een van de voorbeeldfoto's van het prototype.
FOTO = Path(__file__).resolve().parents[2] / "app" / "public" / "voorbeeld" / "candido.jpg"

# Schermen die zonder voorbereiding te openen zijn. Beheer staat in het prototype open voor iedereen.
# "avond" is het aanbod tijdens de lopende avond; dat zet de test klaar met een proefactie.
SCHERMEN = [
    "#/", "avond", "#/mijn-bestelling", "#/marc", "#/beheer", "#/beheer/nieuw", "#/beheer/afleveren", "#/beheer/namens",
    "#/beheer/voorraad", "#/beheer/plannen", "#/beheer/plannen/lijst-48", "#/beheer/leden",
]


def inloggen(pagina):
    """De eerste login zoals een lid hem doet (design-v4, 01 tot en met 03): e-mailadres, de code, 18 of ouder."""
    pagina.goto(pagina.adres + "/#/welkom")
    # Opnieuw laden: stond het inloggen al open op een latere stap, dan begint het weer bij het e-mailadres.
    pagina.reload()
    pagina.locator("#email").fill("lid-1@voorbeeld.nl")
    pagina.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    pagina.locator("#code").fill("12345678")
    # Stap 3 alleen als het profiel de huidige voorwaarden nog niet bevestigd heeft.
    ja = pagina.get_by_role("button", name=re.compile("Ja, kom binnen", re.I))
    for _ in range(50):
        if ja.is_visible():
            ja.click()
            break
        if not re.search(r"#/welkom$", pagina.url):
            break
        pagina.wait_for_timeout(100)
    expect(pagina).not_to_have_url(re.compile(r"#/welkom$"))


def naar_de_avond(pagina):
    """Bestellen kan alleen tijdens de avond. De gouden voorbeeldbalk van het prototype springt erheen."""
    pagina.goto(pagina.adres + "/#/")
    pagina.locator(".voorbeeld").click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Spring naar de lopende avond", re.I)).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)


def meer_knop(pagina):
    """De plusknop van de eerste wijn die nog te koop is."""
    knop = pagina.get_by_role("button", name=re.compile(r"^Eén fles meer van ")).first
    expect(knop).to_be_visible(timeout=15_000)
    return knop


def test_eerste_login(telefoon):
    """M1, M2, M5 en M6 op de schermen van het inloggen."""
    telefoon.goto(telefoon.adres + "/#/welkom")
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    email = telefoon.locator("#email")
    assert email.evaluate("e => parseFloat(getComputedStyle(e).fontSize)") >= 16
    assert email.get_attribute("autocomplete") == "email"
    telefoon.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    code = telefoon.locator("#code")
    # M6: geen inzoomen op een iPhone, het cijfertoetsenbord, en de code uit de mail invullen.
    assert code.evaluate("e => parseFloat(getComputedStyle(e).fontSize)") >= 16
    assert code.get_attribute("inputmode") == "numeric"
    assert code.get_attribute("autocomplete") == "one-time-code"
    inloggen(telefoon)


@pytest.mark.parametrize("scherm", SCHERMEN)
def test_elk_scherm(telefoon, scherm):
    """M1, M2 en M5: geen horizontaal scrollen, tikvlakken van 44 px, leesbare tekst."""
    inloggen(telefoon)
    if scherm == "avond":
        naar_de_avond(telefoon)
    else:
        telefoon.goto(telefoon.adres + "/" + scherm)
    # scherm_klopt wacht zelf tot wat in beeld schuift stilstaat.
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}


def test_flessen_kiezen(telefoon):
    """M2: kiezen gaat met een min- en een plusknop; de rij met flessen is een tekening."""
    inloggen(telefoon)
    naar_de_avond(telefoon)
    meer = meer_knop(telefoon)
    naam = meer.get_attribute("aria-label").removeprefix("Eén fles meer van ")
    keuze = telefoon.get_by_role("group", name=f"Aantal flessen van {naam}")
    meer.click()
    meer.click()
    meer.click()
    keuze.get_by_role("button", name=f"Eén fles minder van {naam}").click()
    expect(keuze).to_contain_text("2 GEKOZEN")
    expect(keuze.locator(".flessenrij")).to_have_attribute("aria-hidden", "true")
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}


def _naar_de_bon(pagina):
    inloggen(pagina)
    naar_de_avond(pagina)
    meer_knop(pagina).click()
    pagina.goto(pagina.adres + "/#/bestelling")
    expect(pagina.get_by_role("radiogroup", name="Brengen of halen")).to_be_visible()


def _betaal(pagina, gelukt=True):
    """De betaalpagina van Mollie staat in het prototype in een paneel; daar kies je wat er gebeurt."""
    paneel = pagina.get_by_role("dialog")
    # Na een dubbele tik op Betaal sluit de tweede tik in WebKit het paneel weer: die tik valt naast het paneel.
    # De bestelling staat er dan wel; de knop op de bon opent de betaalpagina opnieuw.
    expect(pagina.locator("h1")).to_be_visible()
    if paneel.count() == 0:
        pagina.locator(".onderkant .hoofdknop").click()
    expect(paneel).to_be_visible()
    paneel.get_by_role("button", name=re.compile("lukt$" if gelukt else "mislukt", re.I)).click()
    expect(paneel).to_have_count(0)
    # Het paneel sluit met een stap terug in de geschiedenis. Wacht daarop: herladen of een nieuw adres
    # breekt anders af als die stap er net doorheen komt.
    pagina.wait_for_function("() => !(history.state && history.state.blad)")


def test_bestellen(telefoon):
    """M10: zonder brengen of halen geen bestelling; daarna meteen betalen, en de bon is betaald."""
    _naar_de_bon(telefoon)
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    betaal = telefoon.locator(".onderkant .hoofdknop")
    keuzes = telefoon.get_by_role("radiogroup", name="Brengen of halen").get_by_role("radio")
    if telefoon.locator("[role=radio][aria-checked=true]").count() == 0:
        expect(betaal).to_be_disabled()
    keuzes.last.click()
    expect(betaal).to_be_enabled()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    betaal.dblclick()
    expect(telefoon).to_have_url(re.compile(r"#/bon/"))
    _betaal(telefoon)
    expect(telefoon.locator("h1")).to_contain_text(re.compile("Betaald", re.I))
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}


def test_niet_betaald_en_vervallen(gewone_telefoon):
    """Mislukt de betaling, dan houdt Marc de flessen vast tot de termijn. Daarna vervalt de bon en komt de voorraad terug."""
    pagina = gewone_telefoon
    _naar_de_bon(pagina)
    pagina.get_by_role("radiogroup", name="Brengen of halen").get_by_role("radio").first.click()
    pagina.locator(".onderkant .hoofdknop").click()
    _betaal(pagina, gelukt=False)
    expect(pagina.locator("h1")).to_contain_text(re.compile("Niet betaald", re.I))
    expect(pagina.locator(".onderkant .hoofdknop")).to_contain_text(re.compile("opnieuw", re.I))
    # Zet de termijn in het verleden, zoals na 15 minuten; de klok van het prototype laat de bon dan vervallen.
    pagina.evaluate("""() => {
      const sleutel = Object.keys(sessionStorage).find((k) => k.startsWith('wijnclub'));
      const s = JSON.parse(sessionStorage.getItem(sleutel));
      for (const b of s.bestellingen) if (b.status === 'open' && b.lidId === 'lid-1') b.betaalVoor = '2000-01-01T00:00:00Z';
      sessionStorage.setItem(sleutel, JSON.stringify(s));
    }""")
    pagina.reload()
    expect(pagina.locator("h1")).to_contain_text(re.compile("Vervallen", re.I), timeout=5_000)


def test_dubbel_tikken_geeft_een_bestelling(gewone_telefoon):
    """M10: tel de bestellingen van het lid voor en na een dubbele tik."""
    pagina = gewone_telefoon
    _naar_de_bon(pagina)
    # De staat van het prototype staat in de opslag van het tabblad, onder een sleutel die met wijnclub begint.
    tel = """() => {
      const sleutel = Object.keys(sessionStorage).find((k) => k.startsWith('wijnclub'));
      return JSON.parse(sessionStorage.getItem(sleutel)).bestellingen.length;
    }"""
    voor = pagina.evaluate(tel)
    pagina.get_by_role("radiogroup", name="Brengen of halen").get_by_role("radio").first.click()
    pagina.locator(".onderkant .hoofdknop").dblclick()
    expect(pagina).to_have_url(re.compile(r"#/bon/"))
    assert pagina.evaluate(tel) == voor + 1


def test_bon_zonder_scrollen(gewone_telefoon):
    """M4 en M10: brengen of halen, het totaal en Betaal staan in beeld zonder te scrollen."""
    _naar_de_bon(gewone_telefoon)
    assert buiten_beeld(gewone_telefoon, "[role=radiogroup]", ".bon-totaal-rij", ".onderkant .hoofdknop") == []


# In het prototype loopt er altijd een veiling: de instelling "De veiling loopt altijd" in de voorbeeldbalk staat aan.
LOPENDE_VEILINGEN = """() => {
  const sleutel = Object.keys(sessionStorage).find((k) => k.startsWith('wijnclub'));
  return JSON.parse(sessionStorage.getItem(sleutel)).biedingen
    .filter((b) => b.biedingStatus === 'open' && b.geopend).map((b) => b.wijnId);
}"""


def test_bieden(telefoon):
    """Bieden kan zonder voorbereiding: een bod vraagt een bevestiging (M10) en daarna sta je bovenaan."""
    inloggen(telefoon)
    telefoon.goto(telefoon.adres + "/#/veiling/bieding-1")
    bied = telefoon.locator(".onderkant .hoofdknop")
    expect(bied).to_be_enabled()
    bied.click()
    paneel = telefoon.get_by_role("dialog")
    expect(paneel.get_by_role("radiogroup", name="Kies je bod")).to_be_visible()
    # M4: het gekozen bod, de melding dat het bindend is en Bevestig staan in beeld, ook op 320 x 568.
    bevestig = paneel.get_by_role("button", name=re.compile("^Bevestig", re.I))
    expect(bevestig).to_be_in_viewport(ratio=1)
    expect(paneel.locator(".trede.gekozen")).to_be_in_viewport(ratio=1)
    bevestig.click()
    expect(paneel).to_have_count(0)
    expect(bied).to_be_disabled()
    expect(bied).to_contain_text(re.compile("bovenaan", re.I))


def test_bod_loopt_mee_met_vegen(telefoon):
    """Het gekozen bod verspringt tijdens het vegen, niet pas bij het loslaten, en keert meteen om."""
    inloggen(telefoon)
    telefoon.goto(telefoon.adres + "/#/veiling/bieding-1")
    telefoon.locator(".onderkant .hoofdknop").click()
    paneel = telefoon.get_by_role("dialog")
    gekozen = paneel.locator(".trede.gekozen .bedrag-groot")
    treden = paneel.locator("[role=radio] .bedrag-groot").all_text_contents()
    assert len(treden) == 3
    hoogste, midden, laagste = treden
    expect(gekozen).to_have_text(laagste)

    # hover wacht tot het paneel stilstaat: het schuift van onderaf het scherm in.
    paneel.locator(".trede.gekozen").hover()
    vak = paneel.locator(".trede.gekozen").bounding_box()
    x, y = vak["x"] + vak["width"] / 2, vak["y"] + vak["height"] / 2
    telefoon.mouse.move(x, y)
    telefoon.mouse.down()
    telefoon.mouse.move(x, y - 30)
    expect(gekozen).to_have_text(midden)
    telefoon.mouse.move(x, y - 60)
    expect(gekozen).to_have_text(hoogste)
    # Voorbij het eind van de ladder gebeurt er niets, en omkeren werkt meteen.
    telefoon.mouse.move(x, y - 200)
    expect(gekozen).to_have_text(hoogste)
    telefoon.mouse.move(x, y - 170)
    expect(gekozen).to_have_text(midden)
    telefoon.mouse.up()
    # De tik die op het slepen volgt, kiest niet alsnog het bedrag onder de muis.
    expect(gekozen).to_have_text(midden)
    expect(paneel.get_by_role("button", name=re.compile("^Bevestig", re.I))).to_contain_text(re.sub(r"\D", "", midden))


def test_bod_scrollt_met_het_wiel(telefoon):
    """Muiswiel en trackpad: omhoog scrollen is een hoger bod, één klik van het wiel is één trede."""
    inloggen(telefoon)
    telefoon.goto(telefoon.adres + "/#/veiling/bieding-1")
    telefoon.locator(".onderkant .hoofdknop").click()
    paneel = telefoon.get_by_role("dialog")
    ladder = paneel.get_by_role("radiogroup", name="Kies je bod")
    gekozen = paneel.locator(".trede.gekozen .bedrag-groot")
    hoogste, midden, laagste = paneel.locator("[role=radio] .bedrag-groot").all_text_contents()
    expect(gekozen).to_have_text(laagste)

    def wiel(delta_y):
        # Een gemaakte gebeurtenis: het wiel van Playwright werkt niet in WebKit op telefoonformaat.
        # Geeft terug of de ladder het scrollen van het paneel tegenhield.
        tegengehouden = ladder.evaluate(
            "(el, dy) => !el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, bubbles: true, cancelable: true }))", delta_y
        )
        telefoon.wait_for_timeout(150)
        return tegengehouden

    assert wiel(-100)
    expect(gekozen).to_have_text(midden)
    wiel(-100)
    expect(gekozen).to_have_text(hoogste)
    wiel(-100)
    expect(gekozen).to_have_text(hoogste)
    wiel(100)
    expect(gekozen).to_have_text(midden)
    # Een trackpad stuurt kleine stapjes: die tellen op tot één trede. Elke reeks gaat in één keer
    # naar de browser, zodat een trage machine er geen pauze tussen legt.
    stapjes = (
        "(el, n) => { for (let i = 0; i < n; i++)"
        " el.dispatchEvent(new WheelEvent('wheel', { deltaY: 10, bubbles: true, cancelable: true })) }"
    )
    ladder.evaluate(stapjes, 2)
    telefoon.wait_for_timeout(150)
    expect(gekozen).to_have_text(midden)
    telefoon.wait_for_timeout(600)
    ladder.evaluate(stapjes, 3)
    expect(gekozen).to_have_text(laagste)


def test_veiling_loopt_altijd(gewone_telefoon):
    """Voor het testen: er loopt altijd precies één veiling, en na de hamer begint er een nieuwe."""
    pagina = gewone_telefoon
    inloggen(pagina)
    assert pagina.evaluate(LOPENDE_VEILINGEN) == ["bieding-1"]
    pagina.locator(".voorbeeld").click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Laat de hamer vallen", re.I)).click()
    pagina.wait_for_function(f"() => {{ const nu = ({LOPENDE_VEILINGEN})(); return nu.length === 1 && nu[0] !== 'bieding-1'; }}")
    # De afgelopen ronde blijft staan, en vanaf het aanbod is de nieuwe te bereiken.
    nieuw = pagina.evaluate(LOPENDE_VEILINGEN)[0]
    pagina.goto(pagina.adres + "/#/veiling/" + nieuw)
    expect(pagina.locator(".onderkant .hoofdknop")).to_be_enabled()


def test_mijn_bestelling(telefoon):
    """Wat je bestelt staat onder Je bestellingen. Het oude adres van Mijn flessen komt daar ook uit."""
    _naar_de_bon(telefoon)
    telefoon.get_by_role("radiogroup", name="Brengen of halen").get_by_role("radio").first.click()
    telefoon.locator(".onderkant .hoofdknop").click()
    _betaal(telefoon)
    telefoon.goto(telefoon.adres + "/#/flessen")
    expect(telefoon).to_have_url(re.compile(r"#/flessen$"))
    expect(telefoon.locator(".bon-rij")).to_have_count(1)
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    telefoon.locator(".bon-rij").click()
    expect(telefoon).to_have_url(re.compile(r"#/bon/"))


def test_uitloggen_begint_opnieuw(gewone_telefoon):
    """Na uitloggen begint het inloggen weer bij het e-mailadres. Een passkey valt buiten de pilot (roadmap 22)."""
    pagina = gewone_telefoon
    inloggen(pagina)
    pagina.locator(".voorbeeld").click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("^Log uit", re.I)).click()
    expect(pagina.locator("#email")).to_be_visible()
    assert geen_overtredingen(scherm_klopt(pagina)) == {}


def test_terugknop_sluit_paneel(telefoon):
    """M9: de terugknop van de telefoon sluit eerst een open paneel en laat het scherm staan."""
    inloggen(telefoon)
    telefoon.goto(telefoon.adres + "/#/marc")
    telefoon.get_by_role("button", name=re.compile("Voorwaarden", re.I)).click()
    paneel = telefoon.get_by_role("dialog")
    expect(paneel).to_be_visible()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    telefoon.go_back()
    expect(paneel).to_have_count(0)
    expect(telefoon).to_have_url(re.compile(r"#/marc$"))
    # Het kruisje sluit het paneel ook, en laat geen lege stap achter in de geschiedenis.
    telefoon.get_by_role("button", name=re.compile("Voorwaarden", re.I)).click()
    paneel.get_by_role("button", name="Sluit").click()
    expect(paneel).to_have_count(0)
    telefoon.wait_for_function("() => !(history.state && history.state.blad)")
    telefoon.go_back()
    expect(telefoon).not_to_have_url(re.compile(r"#/marc$"))


def plak_het_bericht(pagina):
    """Laat het bericht dat bij Plak tekst klaarstaat lezen en ga terug naar de camera. Met de foto gaat het mee."""
    pagina.get_by_role("button", name="Plak tekst").click()
    pagina.get_by_role("button", name="Lees het bericht").click()
    pagina.get_by_role("button", name="Maak de foto opnieuw").click()


def test_nieuwe_fles(telefoon):
    """Marc maakt een fles: foto, nakijken, in de voorraad, dan op een avond. Elke stap voldoet aan M1, M2 en M5."""
    telefoon.goto(telefoon.adres + "/#/beheer/nieuw")
    # De sluiter is een bestandsveld dat op een telefoon de camera aan de achterkant opent.
    sluiter = telefoon.get_by_label("Maak de foto")
    expect(sluiter).to_have_attribute("capture", "environment")
    expect(sluiter).to_have_attribute("accept", "image/*")
    # Eerst het WhatsApp-bericht, dan de foto: zo staan prijs en aantal straks klaar voor de avond.
    plak_het_bericht(telefoon)
    # Iets anders dan een foto gaat niet door.
    sluiter.set_input_files({"name": "etiket.svg", "mimeType": "image/svg+xml", "buffer": b"<svg xmlns='http://www.w3.org/2000/svg'/>"})
    expect(telefoon.get_by_role("alert")).to_contain_text("JPEG")
    sluiter.set_input_files(FOTO)
    expect(telefoon.get_by_role("textbox", name="Naam")).to_have_value(re.compile("Soave", re.I))
    # De gemaakte foto staat op het nakijkscherm, niet de voorbeeldfoto.
    expect(telefoon.get_by_role("button", name="Maak de foto opnieuw").locator("img")).to_have_attribute("src", re.compile("^blob:"))
    # Prijs en aantal horen bij een avond, niet bij de fles.
    expect(telefoon.get_by_role("textbox", name="Prijs per fles")).to_have_count(0)
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    telefoon.get_by_role("button", name=re.compile("Bewaar in de voorraad", re.I)).click()
    expect(telefoon.locator("h1")).to_contain_text(re.compile("Klaar", re.I))
    expect(telefoon.get_by_text(re.compile("staat in de voorraad", re.I))).to_be_visible()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    # Op een avond zetten: het concept van volgende week, als veiling of op de lijst.
    telefoon.get_by_role("button", name=re.compile("Zet op een avond", re.I)).click()
    paneel = telefoon.get_by_role("dialog")
    paneel.get_by_role("radiogroup", name="Welke avond?").get_by_role("radio", name=re.compile("volgende week", re.I)).click()
    soort = paneel.get_by_role("radiogroup", name="Lijst of veiling")
    expect(soort).to_be_visible()
    soort.get_by_role("radio", name=re.compile("Veiling", re.I)).click()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    soort.get_by_role("radio", name=re.compile("Lijst", re.I)).click()
    # Prijs en aantal uit het WhatsApp-bericht staan al klaar.
    paneel.get_by_role("button", name=re.compile("Zet klaar voor", re.I)).click()
    expect(telefoon.get_by_text(re.compile("klaar voor", re.I))).to_be_visible()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    # Zonder camera bij de hand kan het prototype verder met de voorbeeldfoto.
    telefoon.get_by_role("button", name=re.compile("Nog een fles", re.I)).click()
    telefoon.get_by_role("button", name="Gebruik de voorbeeldfoto").click()
    expect(telefoon.get_by_role("textbox", name="Naam")).to_have_value(re.compile("Soave", re.I))


def test_beheermenu_is_een_rij(gewone_telefoon):
    """Op de telefoon is het menu van het beheer een rij bovenaan, zonder woordmerk; het zijmenu is er alleen breed.
    Op de camera staat het menu niet: die heeft het hele scherm nodig."""
    gewone_telefoon.goto(gewone_telefoon.adres + "/#/beheer/voorraad")
    menu = gewone_telefoon.get_by_role("navigation", name="Beheer")
    expect(menu).to_be_visible()
    links = menu.get_by_role("link")
    expect(links).to_have_count(4)
    hoogtes = {round(links.nth(i).bounding_box()["y"]) for i in range(4)}
    assert len(hoogtes) == 1, hoogtes
    expect(menu.locator(".woordmerk")).to_be_hidden()
    gewone_telefoon.goto(gewone_telefoon.adres + "/#/beheer/nieuw")
    expect(gewone_telefoon.get_by_label("Maak de foto")).to_be_attached()
    expect(gewone_telefoon.get_by_role("navigation", name="Beheer")).to_be_hidden()


def test_leden(telefoon):
    """Beheer: de leden op de telefoon. Via Afleveren naar Leden, uitnodigen (alleen met het vinkje 18 jaar), het
    adres wijzigen en een lid verwijderen na een bevestiging. Alle leden zijn verzonnen; er gaat geen mail weg."""
    telefoon.goto(telefoon.adres + "/#/beheer/afleveren")
    telefoon.get_by_role("link", name="Leden").click()
    expect(telefoon).to_have_url(re.compile(r"#/beheer/leden$"))
    tabel = telefoon.get_by_role("table", name="Leden")
    expect(tabel.get_by_role("row").filter(has_text="Lid 4")).to_contain_text("Nog niet ingelogd")
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}

    # Uitnodigen: zonder vinkje gaat er niets weg.
    telefoon.get_by_role("button", name="Lid uitnodigen").click()
    blad = telefoon.get_by_role("dialog")
    blad.get_by_role("textbox", name="Naam").fill("Lid 6")
    blad.get_by_role("textbox", name="E-mail").fill("lid-6@voorbeeld.nl")
    stuur = blad.get_by_role("button", name="Stuur de uitnodiging")
    expect(stuur).to_be_disabled()
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}
    blad.get_by_role("checkbox", name="18 jaar of ouder").click()
    stuur.click()
    expect(telefoon.get_by_text("Lid 6 is uitgenodigd")).to_be_visible()
    rij = tabel.get_by_role("row").filter(has_text="Lid 6")
    expect(rij).to_contain_text("Geen adres")
    expect(rij).to_contain_text("Nog niet ingelogd")

    # Een e-mailadres dat al lid is.
    telefoon.get_by_role("button", name="Lid uitnodigen").click()
    blad.get_by_role("textbox", name="Naam").fill("Lid 7")
    blad.get_by_role("textbox", name="E-mail").fill("lid-6@voorbeeld.nl")
    blad.get_by_role("checkbox", name="18 jaar of ouder").click()
    blad.get_by_role("button", name="Stuur de uitnodiging").click()
    expect(blad.get_by_role("alert")).to_have_text("Dit e-mailadres is al lid.")
    telefoon.keyboard.press("Escape")
    expect(blad).to_have_count(0)

    # Het adres wijzigen.
    rij.get_by_role("button", name="Adres van Lid 6").click()
    blad.get_by_role("textbox", name="Straat en huisnummer").fill("Voorbeeldstraat 6")
    blad.get_by_role("textbox", name="Postcode").fill("1234ab")
    blad.get_by_role("textbox", name="Plaats").fill("Roermond")
    blad.get_by_role("button", name="Bewaar het adres").click()
    expect(telefoon.get_by_text("Het adres van Lid 6 is gewijzigd.")).to_be_visible()
    expect(rij).to_contain_text("Adres bekend")

    # Verwijderen vraagt eerst of het zeker is; Toch niet laat het lid staan.
    rij.get_by_role("button", name="Verwijder Lid 6").click()
    expect(blad).to_contain_text("Dit kun je niet terugdraaien.")
    blad.get_by_role("button", name="Toch niet").click()
    expect(rij).to_have_count(1)
    rij.get_by_role("button", name="Verwijder Lid 6").click()
    blad.get_by_role("button", name="Verwijder Lid 6").click()
    expect(telefoon.get_by_text("Lid 6 is verwijderd")).to_be_visible()
    expect(rij).to_have_count(0)
