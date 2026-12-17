"""Echt inloggen via Cognito, met de vlag apiAan aan, in Chromium en WebKit op telefoonformaat, met de CSP.

Playwright onderschept config.json, elke aanroep naar Cognito en het profiel (/api/mijn/profiel): er gaat niets naar
AWS. De nagebootste Cognito
hieronder kent één code, geeft verzonnen tokens zonder echte handtekening, roteert het refresh-token en
onthoudt wat er is ingetrokken. Geen echte adressen of leden: lid-1@voorbeeld.nl is verzonnen.
"""
import base64
import json
import re
import time
from pathlib import Path

import pytest
from conftest import CSP, GEWOON, REGIO, _nieuwe_pagina
from playwright.sync_api import expect

EMAIL = "lid-1@voorbeeld.nl"
CODE = "48291736"
COGNITO = "https://cognito-idp.{}.amazonaws.com/".format(REGIO)
CONFIG = {"regio": REGIO, "userPoolId": REGIO + "_voorbeeld", "clientId": "client-1", "api": "/api", "apiAan": True}
CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "POST",
    "Access-Control-Expose-Headers": "x-amzn-requestid, x-amzn-errortype",
}


def _jwt(inhoud):
    def deel(o):
        return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")

    return "{}.{}.handtekening".format(deel({"alg": "RS256", "kid": "voorbeeld"}), deel(inhoud))


class NepCognito:
    """Genoeg Cognito voor de web-app: InitiateAuth, RespondToAuthChallenge, GetTokensFromRefreshToken, RevokeToken."""

    def __init__(self, groepen=()):
        self.groepen = list(groepen)
        self.aanroepen = []
        self.geldig = set()
        self.ingetrokken = []
        self.volgnummer = 0
        self.profiel = NepProfiel()

    def _tokens(self):
        self.volgnummer += 1
        exp = int(time.time()) + 3600
        refresh = "refresh-{}".format(self.volgnummer)
        self.geldig.add(refresh)
        return {
            "AccessToken": _jwt({"sub": "lid-1", "token_use": "access", "exp": exp}),
            "IdToken": _jwt({"sub": "lid-1", "token_use": "id", "exp": exp, "cognito:groups": self.groepen}),
            "RefreshToken": refresh,
            "ExpiresIn": 3600,
            "TokenType": "Bearer",
        }

    def _fout(self, route, soort):
        route.fulfill(
            status=400,
            headers={**CORS, "Content-Type": "application/x-amz-json-1.1", "x-amzn-errortype": soort},
            body=json.dumps({"__type": soort, "message": "nagebootst"}),
        )

    def _ja(self, route, inhoud):
        route.fulfill(status=200, headers={**CORS, "Content-Type": "application/x-amz-json-1.1"}, body=json.dumps(inhoud))

    def __call__(self, route):
        verzoek = route.request
        if verzoek.method == "OPTIONS":
            route.fulfill(status=204, headers=CORS)
            return
        actie = (verzoek.headers.get("x-amz-target") or "").split(".")[-1]
        inhoud = json.loads(verzoek.post_data or "{}")
        self.aanroepen.append(actie)
        if actie == "InitiateAuth":
            assert inhoud["AuthFlow"] == "USER_AUTH"
            assert inhoud["AuthParameters"]["PREFERRED_CHALLENGE"] == "EMAIL_OTP"
            self._ja(route, {"ChallengeName": "EMAIL_OTP", "Session": "sessie-1", "ChallengeParameters": {}})
        elif actie == "RespondToAuthChallenge":
            if inhoud["ChallengeResponses"]["EMAIL_OTP_CODE"] != CODE:
                self._fout(route, "CodeMismatchException")
            else:
                self._ja(route, {"AuthenticationResult": self._tokens(), "ChallengeParameters": {}})
        elif actie == "GetTokensFromRefreshToken":
            oud = inhoud["RefreshToken"]
            if oud not in self.geldig:
                self._fout(route, "NotAuthorizedException")
            else:
                self.geldig.discard(oud)
                self._ja(route, {"AuthenticationResult": self._tokens()})
        elif actie == "RevokeToken":
            self.ingetrokken.append(inhoud["Token"])
            self.geldig.discard(inhoud["Token"])
            self._ja(route, {})
        else:
            self._fout(route, "InvalidParameterException")


class NepProfiel:
    """GET en PUT /api/mijn/profiel zoals handlers/profiel.py ze geeft, voor het verzonnen lid-1."""

    def __init__(self):
        self.bestaat = True
        self.bevestigd = False
        self.aanroepen = []

    def _profiel(self):
        profiel = {"lidId": "lid-1", "naam": "Lid 1", "email": EMAIL, "magBestellen": self.bevestigd}
        if self.bevestigd:
            op = "2026-12-17T10:00:00Z"
            profiel.update(volwassenBevestigdOp=op, voorwaardenVersie=VOORWAARDEN_VERSIE, voorwaardenGeaccepteerdOp=op)
        return profiel

    def __call__(self, route):
        verzoek = route.request
        self.aanroepen.append(verzoek.method)
        assert verzoek.headers.get("authorization", "").startswith("Bearer "), "het profiel zonder token"
        if not self.bestaat:
            fout = {"fout": "geen_lid", "bericht": "Je bent geen lid (meer) van de wijnclub."}
            route.fulfill(status=403, content_type="application/json", body=json.dumps(fout))
            return
        if verzoek.method == "PUT":
            inhoud = json.loads(verzoek.post_data or "{}")
            if inhoud.get("volwassen") is True:
                assert inhoud.get("voorwaardenVersie") == VOORWAARDEN_VERSIE
                self.bevestigd = True
        route.fulfill(status=200, content_type="application/json", body=json.dumps(self._profiel()))


VOORWAARDEN_VERSIE = json.loads((Path(__file__).parents[1] / "gedeeld" / "regels.json").read_text())["voorwaardenVersie"]


def _met_cognito(cognito):
    def voor_laden(context):
        context.route("**/config.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(CONFIG)))
        context.route(COGNITO + "**", cognito)
        context.route(COGNITO, cognito)
        context.route("**/api/mijn/profiel", cognito.profiel)
        # Met de vlag aan vraagt de app het aanbod en je bestellingen aan de API. Hier een aangekondigde avond
        # zonder bestellingen; test_avond_api.py toetst de avond zelf.
        context.route(re.compile(r".*/api/(aanbod|mijn/bestellingen)(\?.*)?$"), nep_aanbod)

    return voor_laden


AANGEKONDIGD = {
    "avond": {
        "lijstId": "lijst-1", "titel": "Voorbeeldavond", "status": "aangekondigd",
        "openVan": "2036-12-18T18:30:00Z", "openTot": "2036-12-18T21:30:00Z",
        "levering": {"halen": {"van": "2036-12-20T10:00:00Z", "tot": "2036-12-20T12:00:00Z", "waar": "Voorbeeldstraat 1"}},
        "herinnerMij": False,
    },
    "wijnen": [{"wijnId": "wijn-1", "naam": "Voorbeeldwijn", "prijs": 1450, "voorraad": 6, "opTafelSinds": None, "opSinds": None}],
}


def nep_aanbod(route):
    """GET /api/aanbod en GET /api/mijn/bestellingen, met het token, in de vorm van contract/."""
    assert route.request.headers.get("authorization", "").startswith("Bearer "), "de API zonder token"
    inhoud = {"bestellingen": []} if "/mijn/bestellingen" in route.request.url else AANGEKONDIGD
    route.fulfill(status=200, content_type="application/json", body=json.dumps(inhoud))


@pytest.fixture
def cognito(request):
    """Een nieuwe nagebootste Cognito per test. Met @pytest.mark.groepen(...) zit het lid in die groepen."""
    groepen = request.node.get_closest_marker("groepen")
    return NepCognito(groepen=groepen.args if groepen else ())


@pytest.fixture
def echte_telefoon(browser, adres, cognito):
    """Een telefoon met de vlag aan en een nagebootste Cognito, met de CSP van CloudFront."""
    context, pagina = _nieuwe_pagina(browser, adres, GEWOON, voor_laden=_met_cognito(cognito))
    pagina.adres = adres
    pagina.cognito = cognito
    yield pagina
    assert pagina.fouten == [], f"fouten in de pagina: {pagina.fouten}"
    context.close()


def _opslag(pagina):
    return pagina.evaluate("() => Object.fromEntries(Object.entries(localStorage))")


def _alle_opslag(pagina):
    return pagina.evaluate("() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)])")


def echt_inloggen(pagina, achttien=True):
    pagina.goto(pagina.adres + "/#/")
    pagina.locator("#email").fill(EMAIL)
    pagina.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    pagina.locator("#code").fill(CODE)
    if achttien:
        pagina.get_by_role("button", name=re.compile("Ja, kom binnen", re.I)).click()
    expect(pagina.locator(".login")).to_have_count(0)


def test_inloggen_in_drie_stappen(echte_telefoon):
    pagina = echte_telefoon
    pagina.goto(pagina.adres + "/#/")
    # Met de vlag aan geen voorbeeldtekst en geen knop die de code invult.
    expect(pagina.locator("#email")).to_have_value("")
    pagina.locator("#email").fill(EMAIL)
    pagina.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    expect(pagina.locator("#code")).to_be_visible()
    expect(pagina.get_by_text("Elke code van acht cijfers werkt")).to_have_count(0)
    expect(pagina.get_by_role("button", name="Opnieuw sturen")).to_be_visible()
    pagina.locator("#code").fill(CODE)
    pagina.get_by_role("button", name=re.compile("Ja, kom binnen", re.I)).click()
    expect(pagina.locator(".login")).to_have_count(0)
    assert pagina.cognito.aanroepen == ["InitiateAuth", "RespondToAuthChallenge"]
    # Ja staat in het profiel, met de huidige voorwaarden.
    assert pagina.cognito.profiel.aanroepen == ["GET", "PUT"]
    assert pagina.cognito.profiel.bevestigd
    # Alleen het refresh-token en de stap 18 of ouder in localStorage; nergens een access- of id-token.
    assert _opslag(pagina) == {"wijnclub-sessie": "refresh-1", "wijnclub-achttien": "ja"}
    assert "eyJ" not in _alle_opslag(pagina)
    # Uitloggen vergeet de stap op dit toestel; bij de volgende keer zegt het profiel dat hij al gedaan is.
    pagina.get_by_role("button", name=re.compile("voorbeeld", re.I)).first.click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Log uit", re.I)).click()
    pagina.wait_for_function("() => localStorage.getItem('wijnclub-achttien') === null")
    echt_inloggen(pagina, achttien=False)
    assert pagina.cognito.profiel.aanroepen == ["GET", "PUT", "GET"]


def test_stap_drie_overgeslagen_als_het_profiel_al_bevestigd_is(echte_telefoon):
    """Een lid dat op een ander toestel al ja zei: na de code meteen binnen, zonder de vraag."""
    pagina = echte_telefoon
    pagina.cognito.profiel.bevestigd = True
    echt_inloggen(pagina, achttien=False)
    assert pagina.cognito.profiel.aanroepen == ["GET"]
    expect(pagina.get_by_text("Ben je 18 of ouder?")).to_have_count(0)


def test_nee_bij_achttien(echte_telefoon):
    """Nee: het lid kan niet bestellen en niet bieden, het profiel verandert niet, en uitloggen kan."""
    pagina = echte_telefoon
    pagina.goto(pagina.adres + "/#/")
    pagina.locator("#email").fill(EMAIL)
    pagina.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    pagina.locator("#code").fill(CODE)
    expect(pagina.get_by_role("heading", name="Welkom, Lid 1.")).to_be_visible()
    pagina.get_by_role("button", name="Nee").click()
    expect(pagina.get_by_role("alert")).to_contain_text("Je kunt niet bestellen en niet bieden.")
    assert pagina.cognito.profiel.aanroepen == ["GET"]
    pagina.get_by_role("button", name="Log uit").click()
    expect(pagina.locator("#email")).to_be_visible()
    pagina.wait_for_function("() => localStorage.getItem('wijnclub-sessie') === null")


def test_geen_lid_meer(echte_telefoon):
    """Een verwijderd lid met nog een geldige code: geen rij in leden, dus de app laat hem niet binnen."""
    pagina = echte_telefoon
    pagina.cognito.profiel.bestaat = False
    pagina.goto(pagina.adres + "/#/")
    pagina.locator("#email").fill(EMAIL)
    pagina.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    pagina.locator("#code").fill(CODE)
    expect(pagina.get_by_role("alert")).to_contain_text("geen lid (meer)")
    expect(pagina.get_by_role("button", name=re.compile("Ja, kom binnen", re.I))).to_have_count(0)
    # De 403 is hier de bedoeling; de browser meldt hem als fout in de console.
    pagina.fouten[:] = [f for f in pagina.fouten if "403" not in f]
    pagina.get_by_role("button", name="Log uit").click()
    expect(pagina.locator("#email")).to_be_visible()


def test_een_verkeerde_code(echte_telefoon):
    pagina = echte_telefoon
    pagina.goto(pagina.adres + "/#/")
    pagina.locator("#email").fill(EMAIL)
    pagina.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    pagina.locator("#code").fill("00000000")
    expect(pagina.get_by_role("alert")).to_have_text("Deze code klopt niet of is verlopen. Vraag een nieuwe aan.")
    expect(pagina.locator("#code")).to_have_value("")
    assert _opslag(pagina) == {}
    # Daarna lukt het met de goede code.
    pagina.locator("#code").fill(CODE)
    expect(pagina.get_by_role("button", name=re.compile("Ja, kom binnen", re.I))).to_be_visible()
    # De 400 van Cognito is hier de bedoeling; de browser meldt hem als fout in de console.
    pagina.fouten[:] = [f for f in pagina.fouten if "400" not in f and "cognito-idp" not in f]


def test_de_code_plakken(echte_telefoon):
    """Een lid knipt de code uit de mail, of de hele zin, en plakt hem in het veld. Ook over een halve code heen."""
    pagina = echte_telefoon
    pagina.goto(pagina.adres + "/#/")
    pagina.locator("#email").fill(EMAIL)
    pagina.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    code = pagina.locator("#code")
    assert code.get_attribute("maxlength") is None
    code.press_sequentially("12")
    # Een echte plakactie, zoals Cmd+V of Plakken uit het menu, geeft de browser een ClipboardEvent met de tekst.
    code.evaluate(
        "(veld, tekst) => { const d = new DataTransfer(); d.setData('text/plain', tekst);"
        " veld.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }",
        "Je code is {} {}.".format(CODE[:4], CODE[4:]),
    )
    expect(pagina.get_by_role("button", name=re.compile("Ja, kom binnen", re.I))).to_be_visible()
    assert pagina.cognito.aanroepen == ["InitiateAuth", "RespondToAuthChallenge"]


def test_opnieuw_openen_en_ingelogd_blijven(echte_telefoon):
    pagina = echte_telefoon
    echt_inloggen(pagina)
    pagina.reload()
    expect(pagina.locator("main").first).to_be_visible()
    expect(pagina.locator(".login")).to_have_count(0)
    expect(pagina.locator("#email")).to_have_count(0)
    assert pagina.cognito.aanroepen[-1] == "GetTokensFromRefreshToken"
    # Het refresh-token is geroteerd: het oude is ongeldig, het nieuwe staat in localStorage.
    assert _opslag(pagina)["wijnclub-sessie"] == "refresh-2"


def test_een_diepe_link_opent_na_het_inloggen(echte_telefoon):
    pagina = echte_telefoon
    pagina.goto(pagina.adres + "/#/marc")
    pagina.locator("#email").fill(EMAIL)
    pagina.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    pagina.locator("#code").fill(CODE)
    pagina.get_by_role("button", name=re.compile("Ja, kom binnen", re.I)).click()
    expect(pagina).to_have_url(re.compile(r"#/marc$"))
    expect(pagina.locator(".login")).to_have_count(0)


def test_uitloggen_trekt_het_token_in(echte_telefoon):
    pagina = echte_telefoon
    echt_inloggen(pagina)
    pagina.get_by_role("button", name=re.compile("voorbeeld", re.I)).first.click()
    pagina.get_by_role("dialog").get_by_role("button", name=re.compile("Log uit", re.I)).click()
    expect(pagina.locator("#email")).to_be_visible()
    pagina.wait_for_function("() => localStorage.getItem('wijnclub-sessie') === null")
    pagina.reload()
    expect(pagina.locator("#email")).to_be_visible()
    assert pagina.cognito.ingetrokken == ["refresh-1"]


def test_beheer_dicht_voor_een_lid(echte_telefoon):
    """Zonder de groep beheer toont de app het aanbod in plaats van het beheer. De API controleert de groep zelf."""
    pagina = echte_telefoon
    echt_inloggen(pagina)
    pagina.goto(pagina.adres + "/#/beheer/nieuw")
    expect(pagina.locator(".aankondiging-kop, .feed-wijn").first).to_be_visible()
    expect(pagina.locator("main.camera")).to_have_count(0)


@pytest.mark.groepen("beheer")
def test_beheer_open_voor_de_groep_beheer(echte_telefoon):
    pagina = echte_telefoon
    echt_inloggen(pagina)
    pagina.goto(pagina.adres + "/#/beheer/nieuw")
    expect(pagina.locator("main.camera")).to_be_visible()


def test_zonder_vlag_blijft_het_inloggen_nagebootst(telefoon):
    """De vlag uit (app/public/config.json): elke code werkt, er gaat niets naar Cognito, met dezelfde CSP."""
    naar_cognito = []
    telefoon.on("request", lambda v: naar_cognito.append(v.url) if "cognito-idp" in v.url else None)
    telefoon.goto(telefoon.adres + "/#/welkom")
    telefoon.get_by_role("button", name=re.compile("Stuur mij een code", re.I)).click()
    expect(telefoon.get_by_text("Elke code van acht cijfers werkt", exact=False)).to_be_visible()
    telefoon.locator("#code").fill("12345678")
    telefoon.get_by_role("button", name=re.compile("Ja, kom binnen", re.I)).click()
    expect(telefoon.locator(".login")).to_have_count(0)
    assert naar_cognito == []
    assert _opslag(telefoon) == {}


def test_de_csp_staat_aan_en_een_overtreding_valt_op(telefoon):
    """De testserver stuurt de CSP van CloudFront mee, en een inline script wordt geweigerd en gemeld."""
    antwoord = telefoon.request.get(telefoon.adres + "/")
    assert "unsafe-" not in antwoord.headers["content-security-policy"]
    assert antwoord.headers["content-security-policy"] == CSP
    telefoon.evaluate("() => { const s = document.createElement('script'); s.textContent = 'window.inline = 1'; document.body.append(s) }")
    telefoon.wait_for_timeout(200)
    assert telefoon.evaluate("() => window.inline") is None
    assert any("CSP" in f or "Content Security Policy" in f for f in telefoon.fouten), telefoon.fouten
    telefoon.fouten.clear()
