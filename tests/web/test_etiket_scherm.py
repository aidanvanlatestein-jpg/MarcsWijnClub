"""Het etiket lezen in het scherm Nieuwe fles: de foto wordt verkleind voordat hij naar de bron gaat.

De testfoto maakt de test zelf in de browser: 4000 x 3000 px, geen echte foto. De voorbeeldbron leest het
etiket niet echt; hij geeft het voorbeeldetiket. Er gaat niets naar AWS. Zie tests/web/conftest.py.
"""
import base64
import re

from playwright.sync_api import expect
from telefoon_metingen import geen_overtredingen, scherm_klopt

GROOT = (4000, 3000)

MAAK_FOTO = """async ([breedte, hoogte]) => {
  const doek = document.createElement('canvas')
  doek.width = breedte
  doek.height = hoogte
  const tekenen = doek.getContext('2d')
  tekenen.fillStyle = '#7a1f2b'
  tekenen.fillRect(0, 0, breedte, hoogte)
  tekenen.fillStyle = '#f4ecd8'
  tekenen.fillRect(breedte / 4, hoogte / 4, breedte / 2, hoogte / 2)
  const blob = await new Promise((klaar) => doek.toBlob(klaar, 'image/jpeg', 0.9))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let tekst = ''
  for (let i = 0; i < bytes.length; i += 0x8000) tekst += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(tekst)
}"""

# De CSP staat fetch op een blob-adres niet toe (connect-src), net als op CloudFront. Daarom onthoudt de test bij
# elk blob-adres dat de app maakt het type, de grootte en de eerste bytes, en meet hij de maat aan het <img>.
ONTHOUD_BLOBS = """(() => {
  const echt = URL.createObjectURL.bind(URL)
  window.__blobs = {}
  URL.createObjectURL = (blob) => {
    const adres = echt(blob)
    const gegevens = { type: blob.type, grootte: blob.size }
    window.__blobs[adres] = gegevens
    blob.slice(0, 3).arrayBuffer().then((b) => { gegevens.kop = Array.from(new Uint8Array(b)) })
    return adres
  }
})()"""

MEET_FOTO = """async (img) => {
  await img.decode()
  return { ...window.__blobs[img.src], breedte: img.naturalWidth, hoogte: img.naturalHeight }
}"""


def maak_testfoto(pagina, maat=GROOT):
    return {"name": "etiket.jpg", "mimeType": "image/jpeg", "buffer": base64.b64decode(pagina.evaluate(MAAK_FOTO, list(maat)))}


def naar_nieuwe_fles(pagina):
    pagina.context.add_init_script(ONTHOUD_BLOBS)
    pagina.goto(pagina.adres + "/#/beheer/nieuw")
    pagina.reload()
    pagina.wait_for_function("() => window.__blobs !== undefined")


def meet(pagina):
    duim = pagina.get_by_role("button", name="Maak de foto opnieuw").locator("img")
    expect(duim).to_have_attribute("src", re.compile("^blob:"))
    pagina.wait_for_function("(img) => window.__blobs[img.src] && window.__blobs[img.src].kop", arg=duim.element_handle())
    return duim.evaluate(MEET_FOTO)


def test_een_grote_foto_wordt_een_jpeg_van_hoogstens_1600_px(telefoon):
    naar_nieuwe_fles(telefoon)
    foto = maak_testfoto(telefoon)
    assert len(foto["buffer"]) > 0

    telefoon.get_by_label("Maak de foto").set_input_files(foto)
    # Tijdens het lezen staat de foto in beeld, met wat de app doet.
    expect(telefoon.get_by_role("status")).to_contain_text("Ik lees het etiket")
    expect(telefoon.get_by_role("img", name="Je foto")).to_have_attribute("src", re.compile("^blob:"))

    # Het nakijkscherm toont de foto die de bron kreeg, en de velden van het etiket.
    expect(telefoon.get_by_role("textbox", name="Naam")).to_have_value(re.compile("Soave", re.I))
    gemeten = meet(telefoon)
    assert gemeten["type"] == "image/jpeg"
    assert gemeten["kop"] == [0xFF, 0xD8, 0xFF]
    assert (gemeten["breedte"], gemeten["hoogte"]) == (1600, 1200)
    assert gemeten["grootte"] < 5 * 1024 * 1024

    expect(telefoon.get_by_role("textbox", name="Land")).to_have_value("Italië")
    expect(telefoon.get_by_role("radiogroup", name="Kleur").get_by_role("radio", name="wit")).to_have_attribute("aria-checked", "true")
    assert geen_overtredingen(scherm_klopt(telefoon)) == {}


def test_een_staande_foto_blijft_staan(telefoon):
    naar_nieuwe_fles(telefoon)
    telefoon.get_by_label("Maak de foto").set_input_files(maak_testfoto(telefoon, (3000, 4000)))
    expect(telefoon.get_by_role("textbox", name="Naam")).to_have_value(re.compile("Soave", re.I))
    gemeten = meet(telefoon)
    assert (gemeten["type"], gemeten["breedte"], gemeten["hoogte"]) == ("image/jpeg", 1200, 1600)


def test_een_foto_alleen_leest_de_voorbeeldtekst_niet(telefoon):
    """De voorbeeldtekst die bij Plak tekst klaarstaat, is niet Marcs bericht: hij mag het etiket niet overschrijven."""
    naar_nieuwe_fles(telefoon)
    telefoon.get_by_label("Maak de foto").set_input_files(maak_testfoto(telefoon))
    expect(telefoon.get_by_role("textbox", name="Producent")).to_have_value("Cantina Voorbeeld")
    expect(telefoon.get_by_role("textbox", name="Jouw tekst")).to_have_value("")


def test_een_gelezen_bericht_gaat_mee_met_de_foto(telefoon):
    """Liet Marc zijn bericht eerst lezen, dan wint het bericht en vult het etiket aan."""
    naar_nieuwe_fles(telefoon)
    telefoon.get_by_role("button", name="Plak tekst").click()
    telefoon.get_by_role("button", name="Lees het bericht").click()
    expect(telefoon.get_by_role("textbox", name="Jouw tekst")).to_have_value(re.compile("amandel"))
    telefoon.get_by_role("button", name="Maak de foto opnieuw").click()
    telefoon.get_by_label("Maak de foto").set_input_files(maak_testfoto(telefoon))
    expect(telefoon.get_by_role("textbox", name="Land")).to_have_value("Italië")
    expect(telefoon.get_by_role("textbox", name="Jouw tekst")).to_have_value(re.compile("amandel"))


def test_een_foto_die_de_browser_niet_opent_geeft_een_melding(telefoon):
    """Bijvoorbeeld een HEIC in een browser die dat niet leest: een melding in de je-vorm, en Marc kan opnieuw."""
    telefoon.goto(telefoon.adres + "/#/beheer/nieuw")
    telefoon.get_by_label("Maak de foto").set_input_files(
        {"name": "etiket.heic", "mimeType": "image/heic", "buffer": b"\x00\x00\x00\x18ftypheic" + b"0" * 64}
    )
    expect(telefoon.get_by_role("alert")).to_contain_text("kan de app niet openen")
    expect(telefoon.get_by_role("textbox", name="Naam")).to_have_count(0)
