"""De avond met de vlag apiAan aan: de web-app aan de API, in Chromium en WebKit op telefoonformaat, met de CSP.

Playwright onderschept config.json, Cognito (de nagebootste uit test_inloggen.py), elke aanroep onder /api en de
betaalpagina van Mollie: er gaat niets naar AWS of naar Mollie, en er wordt niets betaald. De nagebootste API
hieronder volgt de vormen uit contract/ en de regels uit hoofdstuk 3 en 5 van de bouwspecificatie, voor één
verzonnen lid (lid-1). Geen echte namen, adressen of bedragen van leden.

De stromen: bestellen, doorsturen naar de betaalpagina, terug op de bon en betaald; niet betaald en vervallen;
uitverkocht; terug van de bank zonder login; Marc zet een wijn op tafel en die verschijnt in het aanbod.
"""
import json
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlparse

import pytest
from conftest import GEWOON, _nieuwe_pagina
from playwright.sync_api import expect
from test_inloggen import NepCognito, _met_cognito, echt_inloggen

# De testbetaalpagina van Mollie heeft dit adres (hoofdstuk 1, Nagezocht op 17 december 2026). Playwright vangt
# hem af; de browser komt nooit bij Mollie.
MOLLIE = "https://www.mollie.com/checkout/test-mode"


def _utc(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def _nu():
    return datetime.now(timezone.utc).replace(microsecond=0)


class NepApi:
    """Genoeg API voor de avond: het aanbod met ?sinds=, bestellen, betalen, de bon, je bestellingen en Marcs knoppen.

    Eén avond, open, met twee wijnen: wijn-1 staat op tafel, wijn-2 staat klaar. Wat de app vraagt, staat in
    aanroepen; de test zet de status van een bon met zet_status, zoals de melding van Mollie dat doet."""

    def __init__(self):
        begin = _nu() - timedelta(minutes=20)
        self.avond = {
            "lijstId": "lijst-1",
            "titel": "Voorbeeldavond",
            "status": "open",
            "openVan": _utc(begin),
            "openTot": _utc(begin + timedelta(hours=3)),
            "levering": {
                "brengen": {"van": _utc(begin + timedelta(days=2)), "tot": _utc(begin + timedelta(days=2, hours=2))},
                "halen": {
                    "van": _utc(begin + timedelta(days=3)),
                    "tot": _utc(begin + timedelta(days=3, hours=2)),
                    "waar": "Voorbeeldstraat 1",
                },
            },
            "herinnerMij": False,
        }
        op_tafel = _utc(begin + timedelta(minutes=5))
        self.wijnen = [
            {"wijnId": "wijn-1", "naam": "Voorbeeldwijn Rood", "korteNaam": "Rood", "jaargang": 2022, "kleur": "rood",
             "land": "Frankrijk", "tekst": "Verzonnen wijn voor de test.", "prijs": 1450, "voorraad": 6, "partij": 6,
             "opTafelSinds": op_tafel, "opSinds": None, "letter": "A", "volgorde": 1},
            {"wijnId": "wijn-2", "naam": "Voorbeeldwijn Wit", "korteNaam": "Wit", "jaargang": 2023, "kleur": "wit",
             "land": "Italië", "tekst": "Nog een verzonnen wijn.", "prijs": 1100, "voorraad": 4,
             "opTafelSinds": None, "opSinds": None, "letter": "B", "volgorde": 2},
        ]
        self.feed = [{"tijdstipId": op_tafel + "#f1", "tijdstip": op_tafel, "soort": "wijn", "wijnId": "wijn-1"}]
        self.bestellingen = {}
        self.aanroepen = []
        self.sinds = []
        self.uitverkocht = False
        self.betaalpogingen = 0

    # ---- Wat de test doet ----

    def zet_status(self, bestelling_id, status):
        self.bestellingen[bestelling_id]["status"] = status
        if status == "betaald":
            self.bestellingen[bestelling_id]["betaaldOp"] = _utc(_nu())

    def aanroepen_van(self, soort):
        return [a for a in self.aanroepen if a.startswith(soort)]

    # ---- De vormen uit contract/ ----

    def _aanbod_wijn(self, w):
        return {k: v for k, v in w.items() if k not in ("letter", "volgorde")}

    def _beheer_wijn(self, w):
        uit = {k: v for k, v in w.items() if v is not None}
        uit.update(lijstId="lijst-1", soort="vast")
        return uit

    def _aanbod(self, sinds):
        wijnen = [self._aanbod_wijn(w) for w in self.wijnen if w["opTafelSinds"]]
        feed = [r for r in self.feed if sinds is None or r["tijdstipId"] >= sinds]
        uit = {"avond": self.avond, "wijnen": wijnen}
        if feed:
            uit["feed"] = feed
        return uit

    def _beheer_lijst(self):
        betaald = [b for b in self.bestellingen.values() if b["status"] == "betaald"]
        return {
            **{k: v for k, v in self.avond.items() if k != "herinnerMij"},
            "wijnen": [self._beheer_wijn(w) for w in self.wijnen],
            "tellers": {
                "flessen": sum(r["aantal"] for b in betaald for r in b["regels"]),
                "bonnen": len(betaald),
                "betaald": sum(b["totaal"] for b in betaald),
            },
        }

    def _json(self, route, status, inhoud):
        route.fulfill(status=status, content_type="application/json", body=json.dumps(inhoud))

    def _fout(self, route, status, fout, bericht, **extra):
        self._json(route, status, {"fout": fout, "bericht": bericht, **extra})

    def _bestel(self, route, aanvraag):
        assert re.fullmatch(r"[A-Za-z0-9-]{8,64}", aanvraag["sleutel"]), aanvraag
        assert aanvraag["levering"] in ("brengen", "halen")
        assert "lidId" not in aanvraag
        bestelling_id = "b-" + aanvraag["sleutel"].replace("-", "")[:32]
        if bestelling_id in self.bestellingen:
            self._json(route, 201, self.bestellingen[bestelling_id])
            return
        if self.uitverkocht:
            # Een ander lid was net eerder: de laatste flessen zijn weg.
            for w in self.wijnen:
                if any(r["wijnId"] == w["wijnId"] for r in aanvraag["regels"]):
                    w["voorraad"], w["opSinds"] = 0, _utc(_nu())
            self._fout(route, 409, "uitverkocht", "De Rood is net op. Er is niets besteld.", wijnen=["wijn-1"])
            return
        regels = []
        for r in aanvraag["regels"]:
            w = next(w for w in self.wijnen if w["wijnId"] == r["wijnId"])
            w["voorraad"] -= r["aantal"]
            regels.append(
                {"wijnId": w["wijnId"], "naam": w["korteNaam"], "jaargang": w["jaargang"], "aantal": r["aantal"], "prijs": w["prijs"]}
            )
        nu = _nu()
        bestelling = {
            "bestellingId": bestelling_id,
            "soort": "lijst",
            "lijstId": "lijst-1",
            "regels": regels,
            "totaal": sum(r["aantal"] * r["prijs"] for r in regels),
            "status": "open",
            "betaalVoor": _utc(nu + timedelta(minutes=15)),
            "levering": aanvraag["levering"],
            "ingevoerdDoor": "lid",
            "aangemaakt": _utc(nu),
        }
        self.bestellingen[bestelling_id] = bestelling
        self.betaalpogingen += 1
        self._json(route, 201, {**bestelling, "betaalUrl": f"{MOLLIE}?token=nep-{self.betaalpogingen}&bon={bestelling_id}"})

    def __call__(self, route):
        verzoek = route.request
        assert verzoek.headers.get("authorization", "").startswith("Bearer "), f"zonder token: {verzoek.url}"
        adres = urlparse(verzoek.url)
        pad = adres.path.removeprefix("/api")
        inhoud = json.loads(verzoek.post_data) if verzoek.post_data else None
        self.aanroepen.append(f"{verzoek.method} {pad}")
        if verzoek.method == "GET" and pad == "/aanbod":
            sinds = parse_qs(adres.query).get("sinds", [None])[0]
            self.sinds.append(sinds)
            self._json(route, 200, self._aanbod(sinds))
        elif verzoek.method == "POST" and pad == "/bestellingen":
            self._bestel(route, inhoud)
        elif verzoek.method == "GET" and pad == "/mijn/bestellingen":
            nieuwste = sorted(self.bestellingen.values(), key=lambda b: b["aangemaakt"], reverse=True)
            self._json(route, 200, {"bestellingen": nieuwste})
        elif pad.startswith("/bestellingen/"):
            delen = pad.split("/")
            bestelling = self.bestellingen.get(delen[2])
            if bestelling is None:
                self._fout(route, 404, "niet_gevonden", "Deze bon is er niet (meer).")
            else:
                self._json(route, 200, bestelling)
        elif verzoek.method == "POST" and pad == "/mijn/betalingen":
            bestelling = self.bestellingen[inhoud["bestellingId"]]
            if bestelling["status"] != "open":
                self._fout(route, 409, "niet_open", "Deze bon is niet meer open.")
            else:
                self.betaalpogingen += 1
                self._json(route, 201, {"betaalUrl": f"{MOLLIE}?token=nep-{self.betaalpogingen}&bon={bestelling['bestellingId']}"})
        elif verzoek.method == "GET" and pad == "/beheer/lijsten":
            self._json(route, 200, {"lijsten": [self._beheer_lijst()]})
        elif verzoek.method == "POST" and re.fullmatch(r"/beheer/wijnen/[^/]+/op-tafel", pad):
            w = next(w for w in self.wijnen if w["wijnId"] == pad.split("/")[3])
            nu = _utc(_nu())
            w["opTafelSinds"], w["partij"] = nu, w["voorraad"]
            self.feed.append({"tijdstipId": nu + "#f2", "tijdstip": nu, "soort": "wijn", "wijnId": w["wijnId"]})
            self._json(route, 200, self._beheer_wijn(w))
        elif verzoek.method == "POST" and pad == "/beheer/lijsten/lijst-1/feed":
            nu = _utc(_nu())
            rij = {"tijdstipId": nu + "#f3", "tijdstip": nu, "soort": "bericht", "tekst": inhoud["tekst"]}
            self.feed.append(rij)
            self._json(route, 201, rij)
        else:
            self._fout(route, 404, "niet_gevonden", "Niet gevonden.")


def _mollie(api):
    """De testbetaalpagina van Mollie, nagebootst: een knop terug naar de redirectUrl, de bon in de app."""

    def pagina(route):
        bon = parse_qs(urlparse(route.request.url).query)["bon"][0]
        terug = f"{api.site}/#/bon/{bon}"
        route.fulfill(
            status=200,
            content_type="text/html",
            body=f'<!doctype html><title>Testbetaling</title><a id="terug" href="{terug}">Terug naar de wijnclub</a>',
        )

    return pagina


@pytest.fixture
def api_telefoon(browser, adres):
    """Een telefoon met de vlag aan, een nagebootste Cognito en een nagebootste API en betaalpagina."""
    cognito = NepCognito()
    cognito.profiel.bevestigd = True
    api = NepApi()
    api.site = adres

    def voor_laden(context):
        _met_cognito(cognito)(context)
        context.route(re.compile(r".*/api/(?!mijn/profiel).*"), api)
        context.route(MOLLIE + "**", _mollie(api))

    context, pagina = _nieuwe_pagina(browser, adres, GEWOON, voor_laden=voor_laden)
    pagina.adres = adres
    pagina.api = api
    pagina.cognito = cognito
    yield pagina
    assert pagina.fouten == [], f"fouten in de pagina: {pagina.fouten}"
    context.close()


def _tot(pagina, voorwaarde, ms=5000):
    """Wacht tot de nagebootste API een aanroep zag: de app doet hem na het tekenen, niet ervoor."""
    for _ in range(ms // 100):
        if voorwaarde():
            return True
        pagina.wait_for_timeout(100)
    return voorwaarde()


def _kies_en_naar_de_bon(pagina):
    echt_inloggen(pagina, achttien=False)
    meer = pagina.get_by_role("button", name=re.compile(r"^Eén fles meer van Voorbeeld"))
    expect(meer.first).to_be_visible(timeout=10_000)
    meer.first.click()
    meer.first.click()
    pagina.goto(pagina.adres + "/#/bestelling")
    pagina.get_by_role("radiogroup", name="Brengen of halen").get_by_role("radio").first.click()


def _bestel(pagina):
    pagina.locator(".onderkant .hoofdknop").click()
    expect(pagina).to_have_url(re.compile(r"^https://www\.mollie\.com/checkout/test-mode\?"))


def test_bestellen_betalen_en_terug_op_de_bon(api_telefoon):
    """De hele stroom: bestellen, doorsturen naar de betaalpagina, terug op #/bon/{id}, en betaald zodra Mollie meldt."""
    pagina, api = api_telefoon, api_telefoon.api
    _kies_en_naar_de_bon(pagina)
    _bestel(pagina)
    [bestelling] = api.bestellingen.values()
    assert bestelling["regels"] == [{"wijnId": "wijn-1", "naam": "Rood", "jaargang": 2022, "aantal": 2, "prijs": 1450}]
    # Terug van de betaalpagina, zoals de redirectUrl van Mollie: de app meldt terug en kijkt naar de status.
    pagina.locator("#terug").click()
    expect(pagina).to_have_url(re.compile(r"#/bon/" + bestelling["bestellingId"] + "$"))
    expect(pagina.locator("h1")).to_contain_text(re.compile("Even kijken", re.I))
    assert _tot(pagina, lambda: api.aanroepen_van("POST /bestellingen/" + bestelling["bestellingId"] + "/terug"))
    # De melding van Mollie komt binnen: de volgende vraag naar de status geeft betaald.
    api.zet_status(bestelling["bestellingId"], "betaald")
    expect(pagina.locator("h1")).to_contain_text(re.compile("Betaald", re.I), timeout=10_000)
    expect(pagina.locator(".betaald-bon")).to_contain_text("29,00")
    # Je bestellingen komt van GET /api/mijn/bestellingen.
    pagina.goto(pagina.adres + "/#/mijn-bestelling")
    expect(pagina.get_by_role("region", name="Je bonnen")).to_contain_text("Betaald")
    assert _tot(pagina, lambda: api.aanroepen_van("GET /mijn/bestellingen"))


def test_de_aanvraag_volgt_het_contract(api_telefoon):
    """Regels, levering, een sleutel per poging en de bestelduur; nooit een lidId of een prijs."""
    pagina, api = api_telefoon, api_telefoon.api
    gezien = []

    def bij_verzoek(verzoek):
        if verzoek.method == "POST" and verzoek.url.endswith("/api/bestellingen"):
            gezien.append(json.loads(verzoek.post_data))

    pagina.on("request", bij_verzoek)
    _kies_en_naar_de_bon(pagina)
    _bestel(pagina)
    [aanvraag] = gezien
    assert set(aanvraag) == {"regels", "levering", "sleutel", "bestelduur"}
    assert aanvraag["regels"] == [{"wijnId": "wijn-1", "aantal": 2}]
    assert isinstance(aanvraag["bestelduur"], int) and 0 <= aanvraag["bestelduur"] <= 86400
    assert api.aanroepen_van("GET /aanbod")


def test_niet_betaald_en_vervallen(api_telefoon):
    """Komt er geen betaling binnen, dan zegt de bon "Niet betaald" met opnieuw betalen; na de termijn "Vervallen"."""
    pagina, api = api_telefoon, api_telefoon.api
    _kies_en_naar_de_bon(pagina)
    _bestel(pagina)
    [bestelling] = api.bestellingen.values()
    pagina.locator("#terug").click()
    expect(pagina.locator("h1")).to_contain_text(re.compile("Niet betaald", re.I), timeout=20_000)
    opnieuw = pagina.locator(".onderkant .hoofdknop")
    expect(opnieuw).to_contain_text(re.compile("opnieuw", re.I))
    # Opnieuw betalen start een nieuwe betaling: POST /api/mijn/betalingen en weer naar de betaalpagina.
    opnieuw.click()
    expect(pagina).to_have_url(re.compile(r"token=nep-2"))
    assert _tot(pagina, lambda: api.aanroepen_van("POST /mijn/betalingen"))
    pagina.locator("#terug").click()
    # De taak voor verlopen: na 15 minuten zonder betaling is de bon vervallen.
    api.zet_status(bestelling["bestellingId"], "verlopen")
    expect(pagina.locator("h1")).to_contain_text(re.compile("Vervallen", re.I), timeout=10_000)
    expect(pagina.locator(".onderkant .hoofdknop")).not_to_contain_text(re.compile("Betaal", re.I))


def test_uitverkocht(api_telefoon):
    """Een ander lid nam net de laatste flessen: 409 met uitverkocht, en de app zegt welke wijn op is."""
    pagina, api = api_telefoon, api_telefoon.api
    _kies_en_naar_de_bon(pagina)
    api.uitverkocht = True
    pagina.locator(".onderkant .hoofdknop").click()
    expect(pagina).to_have_url(re.compile(r"#/net-op$"))
    expect(pagina.locator("h1")).to_contain_text(re.compile("de rood is net op", re.I))
    expect(pagina.get_by_text("Er is niets besteld en niets betaald.", exact=False)).to_be_visible()
    assert api.bestellingen == {}
    # De 409 is hier de bedoeling; de browser meldt hem als fout in de console.
    pagina.fouten[:] = [f for f in pagina.fouten if "409" not in f]


def test_terug_van_de_bank_zonder_login(browser, adres):
    """Na de app van de bank opent de bon in een browser zonder login: iets zinnigs, zonder persoonsgegevens."""
    cognito = NepCognito()
    cognito.profiel.bevestigd = True
    api = NepApi()
    api.site = adres

    def voor_laden(context):
        _met_cognito(cognito)(context)
        context.route(re.compile(r".*/api/(?!mijn/profiel).*"), api)

    context, pagina = _nieuwe_pagina(browser, adres, GEWOON, voor_laden=voor_laden)
    try:
        pagina.adres = adres
        pagina.goto(adres + "/#/bon/b-0123456789abcdef")
        expect(pagina.locator("h1")).to_contain_text(re.compile("Terug van betalen", re.I))
        tekst = pagina.locator("main").inner_text()
        assert "€" not in tekst and "Lid 1" not in tekst and "Voorbeeldstraat" not in tekst
        # Zonder token vraagt de app niets aan de API.
        assert api.aanroepen == []
        # Inloggen opent daarna de bon zelf.
        pagina.get_by_role("button", name=re.compile("Log in", re.I)).click()
        expect(pagina.locator("#email")).to_be_visible()
        assert pagina.fouten == [], pagina.fouten
    finally:
        context.close()


@pytest.fixture
def marc_telefoon(browser, adres):
    cognito = NepCognito(groepen=("beheer",))
    cognito.profiel.bevestigd = True
    api = NepApi()

    def voor_laden(context):
        _met_cognito(cognito)(context)
        context.route(re.compile(r".*/api/(?!mijn/profiel).*"), api)

    context, pagina = _nieuwe_pagina(browser, adres, GEWOON, voor_laden=voor_laden)
    pagina.adres = adres
    pagina.api = api
    yield pagina
    assert pagina.fouten == [], f"fouten in de pagina: {pagina.fouten}"
    context.close()


def test_marc_zet_een_wijn_op_tafel_en_die_verschijnt_in_het_aanbod(marc_telefoon):
    """Marcs knop op de avond gaat naar de API; het aanbod pollt met ?sinds= en toont de nieuwe wijn."""
    pagina, api = marc_telefoon, marc_telefoon.api
    echt_inloggen(pagina, achttien=False)
    expect(pagina.get_by_role("button", name=re.compile(r"^Eén fles meer van Voorbeeldwijn Rood"))).to_be_visible(timeout=10_000)
    expect(pagina.get_by_role("button", name=re.compile(r"^Eén fles meer van Voorbeeldwijn Wit"))).to_have_count(0)
    pagina.goto(pagina.adres + "/#/beheer")
    knop = pagina.get_by_role("button", name=re.compile(r"^Zet de wit op tafel$", re.I))
    expect(knop).to_be_visible(timeout=10_000)
    knop.click()
    expect(pagina.get_by_text("Alles staat op tafel.")).to_be_visible()
    assert _tot(pagina, lambda: "POST /beheer/wijnen/wijn-2/op-tafel" in api.aanroepen)
    # Iets tegen de tafel zeggen gaat ook naar de API.
    pagina.locator("#bericht-tafel").fill("De witte staat koud.")
    pagina.get_by_role("button", name="Stuur").click()
    expect(pagina.locator("#bericht-tafel")).to_have_value("")
    assert _tot(pagina, lambda: "POST /beheer/lijsten/lijst-1/feed" in api.aanroepen)
    pagina.goto(pagina.adres + "/#/")
    expect(pagina.get_by_role("button", name=re.compile(r"^Eén fles meer van Voorbeeldwijn Wit"))).to_be_visible(timeout=10_000)
    expect(pagina.get_by_text("De witte staat koud.")).to_be_visible()
    # Na de eerste keer vraagt de app alleen wat nieuw is: ?sinds= met het tijdstip van de laatste rij.
    assert _tot(pagina, lambda: any(s is not None for s in api.sinds), ms=8000), api.sinds


