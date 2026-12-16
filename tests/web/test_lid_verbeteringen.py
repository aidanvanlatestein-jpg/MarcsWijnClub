"""Onderwerp 25 van de roadmap, I9 en I11: wat een lid en Marc op het scherm zien.

I9: op Eenmaal andermaal staat geen aantekening uit het ontwerp meer.
I11: Sluit de avond in beheer vraagt eerst een bevestiging; Toch niet laat de avond open.

Alle inhoud is voorbeeldinhoud van het prototype; er gaat niets naar de API.
"""
import re

from playwright.sync_api import expect
from test_telefoon import inloggen, naar_de_avond


def _proef(pagina, label):
    """Een proefactie uit de gouden voorbeeldbalk van het prototype."""
    pagina.locator(".voorbeeld").click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile(label, re.I)).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)


def test_geen_ontwerpnotitie_bij_eenmaal_andermaal(gewone_telefoon):
    """I9: de regel over verlengen staat er, de zin over de klok voor de bouwer niet."""
    pagina = gewone_telefoon
    inloggen(pagina)
    naar_de_avond(pagina)
    _proef(pagina, "Spring naar de laatste minuten")
    toelichting = pagina.locator("main.eenmaal")
    expect(toelichting).to_contain_text("Een bod in de laatste twee minuten verlengt de veiling met twee minuten.")
    expect(pagina.locator("body")).not_to_contain_text("knipperen")
    expect(pagina.locator("body")).not_to_contain_text("De klok loopt rustig af")


def _naar_beheer(pagina):
    inloggen(pagina)
    naar_de_avond(pagina)
    pagina.goto(pagina.adres + "/#/beheer")
    expect(pagina.locator(".live-tekst")).to_contain_text("JE BENT LIVE")


def _tik_sluit_de_avond(pagina):
    pagina.locator(".beheer-links").get_by_role("button", name=re.compile("^Sluit de avond$", re.I)).click()
    blad = pagina.get_by_role("dialog")
    expect(blad).to_be_visible()
    expect(blad).to_contain_text("De avond sluiten?")
    expect(blad).to_contain_text("Dit kun je niet terugdraaien.")
    return blad


def test_sluit_de_avond_annuleren_laat_hem_open(gewone_telefoon):
    """I11: Toch niet sluit het blad en de avond blijft live."""
    pagina = gewone_telefoon
    _naar_beheer(pagina)
    blad = _tik_sluit_de_avond(pagina)
    blad.get_by_role("button", name=re.compile("Toch niet", re.I)).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)
    expect(pagina.locator(".live-tekst")).to_contain_text("JE BENT LIVE")
    expect(pagina.locator(".live-tekst")).not_to_contain_text("GESLOTEN")


def test_sluit_de_avond_na_bevestigen(gewone_telefoon):
    """I11: pas na de knop in het blad is de avond gesloten."""
    pagina = gewone_telefoon
    _naar_beheer(pagina)
    blad = _tik_sluit_de_avond(pagina)
    # Het blad alleen sluit nog niets.
    expect(pagina.locator(".live-tekst")).to_contain_text("JE BENT LIVE")
    blad.get_by_role("button", name=re.compile("^Sluit de avond$", re.I)).click()
    expect(pagina.get_by_role("dialog")).to_have_count(0)
    expect(pagina.locator(".live-tekst")).to_have_text("DE AVOND IS GESLOTEN")
