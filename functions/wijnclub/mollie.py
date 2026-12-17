"""De API van Mollie (v2), zonder pakket: alleen `urllib` uit de standaardbibliotheek. Zie docs/bouwspecificatie.md,
hoofdstuk 5 en de tabel "Nagezocht" in hoofdstuk 1.

Twee aanroepen: een betaling aanmaken en een betaling ophalen. Meer niet.

- **Vaste adressen.** Alleen `https://api.mollie.com/v2/payments` en `/v2/payments/{id}`. Een `id` komt uit een
  melding van buiten; die gaat pas in het pad als hij aan `BETALING_ID` voldoet. Zo kan een melding de functie niet
  laten verbinden met een ander adres (SSRF). Een omleiding volgt de functie niet, zodat de sleutel nooit naar een
  ander adres gaat.
- **Time-out:** 5 seconden per aanroep, zonder herhaling. De taak voor verlopen vraagt de status later toch zelf op.
- **De sleutel** staat in Secrets Manager (`MOLLIE_GEHEIM`), één keer gelezen per opstart. In `test` moet hij met
  `test_` beginnen en in `prod` met `live_` (`OMGEVING`); anders weigert de functie hem zonder aanroep. Zo wordt er
  bij bouwen en testen nooit echt betaald.
- **Het logboek:** bij een fout alleen de HTTP-status en het veld `title` van Mollie; nooit de sleutel of het hele
  antwoord.
"""
from __future__ import annotations

import json
import logging
import os
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Dict, Mapping, Optional, Tuple

import boto3

from wijnclub.domein import geld

logger = logging.getLogger()

API = "https://api.mollie.com/v2/payments"
TIJDSLIMIET = 5
BETALING_ID = re.compile(r"^tr_[A-Za-z0-9]{1,32}$")
SLEUTEL_VOOR = {"test": "test_", "prod": "live_"}


class MollieFout(Exception):
    """Mollie gaf geen bruikbaar antwoord. `soort` gaat naar het logboek, nooit naar de web-app."""

    def __init__(self, soort: str):
        super().__init__(soort)
        self.soort = soort


@dataclass(frozen=True)
class Betaling:
    """Wat de app van een betaling bij Mollie wil weten."""

    status: str
    terugbetaald: bool


class _GeenOmleiding(urllib.request.HTTPRedirectHandler):
    """Volg geen omleiding: de sleutel gaat alleen naar api.mollie.com."""

    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


_opener: Any = urllib.request.build_opener(_GeenOmleiding)
_sleutel: Optional[str] = None


def is_betaling_id(waarde: Any) -> bool:
    return isinstance(waarde, str) and BETALING_ID.match(waarde) is not None


def _lees_sleutel() -> str:
    global _sleutel
    if _sleutel is None:
        omgeving = os.environ.get("OMGEVING", "")
        voor = SLEUTEL_VOOR.get(omgeving)
        if voor is None:
            raise MollieFout("geen_omgeving")
        try:
            antwoord = boto3.client("secretsmanager").get_secret_value(SecretId=os.environ["MOLLIE_GEHEIM"])
        except Exception:
            # Het geheim ontbreekt of de functie mag er niet bij. De details van boto3 kunnen de naam bevatten,
            # niet de waarde; toch alleen de soort.
            raise MollieFout("geen_sleutel") from None
        waarde = str(antwoord.get("SecretString") or "").strip()
        if not waarde.startswith(voor):
            # Een live-sleutel in test of een testsleutel in prod: weigeren, zonder aanroep.
            raise MollieFout("verkeerde_sleutel")
        _sleutel = waarde
    return _sleutel


def _vraag(
    methode: str, adres: str, inhoud: Optional[Mapping[str, Any]] = None, koppen: Optional[Mapping[str, str]] = None
) -> Dict[str, Any]:
    if not (adres == API or adres.startswith(API + "/")):
        # Kan alleen door een fout in deze module; de adressen hieronder zijn vast.
        raise MollieFout("ander_adres")
    data = None if inhoud is None else json.dumps(inhoud).encode("utf-8")
    aanvraag = urllib.request.Request(adres, data=data, method=methode)
    aanvraag.add_header("Authorization", "Bearer " + _lees_sleutel())
    aanvraag.add_header("Accept", "application/json")
    if data is not None:
        aanvraag.add_header("Content-Type", "application/json")
    for naam, waarde in (koppen or {}).items():
        aanvraag.add_header(naam, waarde)
    try:
        with _opener.open(aanvraag, timeout=TIJDSLIMIET) as antwoord:
            tekst = antwoord.read()
    except urllib.error.HTTPError as fout:
        titel = ""
        try:
            titel = str(json.loads(fout.read() or b"{}").get("title") or "")[:80]
        except Exception:  # een antwoord zonder JSON heeft geen titel
            titel = ""
        logger.warning("mollie: status %s %s", fout.code, titel)
        raise MollieFout("status_{}".format(fout.code)) from None
    except (urllib.error.URLError, TimeoutError, OSError):
        logger.warning("mollie: geen verbinding of time-out")
        raise MollieFout("verbinding") from None
    try:
        uit = json.loads(tekst)
    except ValueError:
        raise MollieFout("geen_json") from None
    if not isinstance(uit, dict):
        raise MollieFout("geen_json")
    return uit


def maak_betaling(
    *, bedrag: int, omschrijving: str, redirect_url: str, webhook_url: str, idempotentie: str
) -> Tuple[str, str]:
    """Maakt een iDEAL-betaling aan en geeft `(id, betaalUrl)`. De betaalUrl is `_links.checkout.href`."""
    inhoud = {
        "amount": {"currency": "EUR", "value": geld.naar_mollie(bedrag)},
        "description": omschrijving,
        "redirectUrl": redirect_url,
        "webhookUrl": webhook_url,
        "method": "ideal",
    }
    uit = _vraag("POST", API, inhoud, {"Idempotency-Key": idempotentie})
    betaling_id = uit.get("id")
    betaal_url = ((uit.get("_links") or {}).get("checkout") or {}).get("href")
    if not isinstance(betaling_id, str) or not is_betaling_id(betaling_id):
        raise MollieFout("onbekend_antwoord")
    if not isinstance(betaal_url, str) or not betaal_url.startswith("https://"):
        raise MollieFout("onbekend_antwoord")
    return betaling_id, betaal_url


def haal_betaling(betaling_id: str) -> Betaling:
    """De status van één betaling, en of hij helemaal is terugbetaald (`amountRefunded` gelijk aan `amount`).

    Een `id` die niet aan het patroon voldoet, gaat nooit naar Mollie: MollieFout zonder aanroep.
    """
    if not is_betaling_id(betaling_id):
        raise MollieFout("ongeldig_id")
    uit = _vraag("GET", "{}/{}".format(API, betaling_id))
    status = uit.get("status")
    if not isinstance(status, str) or not re.match(r"^[a-z_]{1,20}$", status):
        raise MollieFout("onbekend_antwoord")
    bedrag = geld.van_mollie((uit.get("amount") or {}).get("value"))
    terug = geld.van_mollie((uit.get("amountRefunded") or {}).get("value"))
    return Betaling(status=status, terugbetaald=bedrag is not None and terug is not None and bedrag > 0 and terug >= bedrag)
