"""Een betaling starten en de uitkomst van Mollie verwerken. Gedeeld door bestellen, betalen, de melding van Mollie en
de taak voor verlopen. Zie docs/bouwspecificatie.md, hoofdstuk 3: Betalen, Melding van Mollie en Verlopen.

- **Het adres van de site** voor de `redirectUrl` staat in een SSM-parameter (`SITE_ADRES_PARAMETER`), die de webstack
  schrijft. De functie leest hem één keer per opstart. Een omgevingsvariabele kan niet: de webstack hangt al af van
  de API-stack.
- **De `webhookUrl`** gaat rechtstreeks naar API Gateway (`API_DOMEIN`), niet via CloudFront.
- **De tijdlijn** wordt na de schrijfactie geschreven, nooit erin; zie `opslag.schrijf_tijdlijn`.
"""
from __future__ import annotations

import logging
import os
import secrets
import time
from datetime import datetime
from typing import Any, Dict, Mapping, Optional

import boto3

from wijnclub import mollie, opslag
from wijnclub.domein import bestelling as b

logger = logging.getLogger()

TABELLEN = ("lijsten", "wijnen", "bestellingen", "betalingen", "feed")

_site: Optional[str] = None


class GeenSiteAdres(Exception):
    pass


def site_adres() -> str:
    """Het adres van de site, zoals `https://d1234.cloudfront.net`, zonder schuine streep aan het eind."""
    global _site
    if _site is None:
        try:
            waarde = boto3.client("ssm").get_parameter(Name=os.environ["SITE_ADRES_PARAMETER"])["Parameter"]["Value"]
        except Exception:
            raise GeenSiteAdres() from None
        if not isinstance(waarde, str) or not waarde.startswith("https://"):
            raise GeenSiteAdres()
        _site = waarde.rstrip("/")
    return _site


def webhook_adres() -> str:
    return "https://{}/api/webhooks/mollie".format(os.environ["API_DOMEIN"])


def tijdlijn(bestelling_id: str, stap: str, nu: datetime, **extra: Any) -> None:
    """Schrijft een stap. Het kenmerk begint met de klok in nanoseconden, zodat stappen binnen dezelfde seconde op
    volgorde blijven; het willekeurige stuk erachter houdt twee functies op hetzelfde moment uit elkaars weg."""
    kenmerk = "{:019d}{}".format(time.time_ns(), secrets.token_hex(3))
    opslag.schrijf_tijdlijn(b.tijdlijn_rij(bestelling_id, stap, nu, kenmerk=kenmerk, **extra))


def start(bestelling: Mapping[str, Any], nu: datetime) -> Optional[str]:
    """Start een betaling bij Mollie voor een open bestelling en geeft de betaalUrl, of None als het niet lukte.

    Elke poging krijgt de sleutel `<bestellingId>#<poging>` als `Idempotency-Key`: komt dezelfde poging twee keer
    binnen, dan geeft Mollie dezelfde betaling terug en ontstaat er geen tweede. Lukt het starten niet, dan blijft
    de bestelling staan en kan het lid binnen de termijn opnieuw op Betaal tikken.
    """
    bestelling_id = bestelling["bestellingId"]
    poging = b.volgende_poging(bestelling)
    try:
        betaling_id, betaal_url = mollie.maak_betaling(
            bedrag=int(bestelling["totaal"]),
            omschrijving=b.omschrijving(bestelling_id),
            redirect_url="{}/#/bon/{}".format(site_adres(), bestelling_id),
            webhook_url=webhook_adres(),
            idempotentie=b.idempotentie_sleutel(bestelling_id, poging),
        )
    except (mollie.MollieFout, GeenSiteAdres) as fout:
        logger.warning("betalen: niet gestart (%s)", getattr(fout, "soort", "geen_site_adres"))
        tijdlijn(bestelling_id, "betaling-niet-gestart", nu)
        return None
    try:
        opslag.schrijf(b.betaling_stappen(tabellen=opslag.tabelnamen(*TABELLEN), bestelling=bestelling, betaling_id=betaling_id, nu=nu))
    except opslag.Afgebroken as fout:
        if not fout.redenen or fout.redenen[0].get("Code") != "ConditionalCheckFailed":
            raise
        # Mollie gaf met dezelfde sleutel dezelfde betaling terug; die staat al vast.
        return betaal_url
    tijdlijn(bestelling_id, "betaling-gestart", nu, poging=poging)
    return betaal_url


def _wijnen(bestelling: Mapping[str, Any]) -> Dict[str, Dict[str, Any]]:
    """De wijnen van de regels, voor de korte naam in de feed."""
    if not bestelling.get("lijstId"):
        return {}
    gelezen: Dict[str, Dict[str, Any]] = {}
    for regel in bestelling.get("regels") or []:
        wijn = opslag.lees("wijnen", wijnId=regel["wijnId"])
        if wijn is not None:
            gelezen[regel["wijnId"]] = wijn
    return gelezen


def verwerk(bestelling: Mapping[str, Any], betaling_id: str, betaling: mollie.Betaling, nu: datetime) -> None:
    """Verwerkt de status van één betaling voor één bestelling, zoals `besluit_na_melding` beslist.

    Faalt de voorwaarde op de status, dan leest de functie de bestelling opnieuw en beslist nog eens: zo is een tweede
    melding van dezelfde betaling niets, en een betaling voor een bestelling die intussen verliep `controleNodig`.
    """
    tabellen = opslag.tabelnamen(*TABELLEN)
    huidig: Optional[Mapping[str, Any]] = bestelling
    for _ in range(3):
        if huidig is None:
            return
        bestelling_id = huidig["bestellingId"]
        besluit = b.besluit_na_melding(
            str(huidig.get("status")), betaling.status, betaling_id=betaling_id,
            betaald_met=huidig.get("mollieBetalingId"), terugbetaald=betaling.terugbetaald,
        )
        if besluit.nieuwe_status == b.BETAALD:
            try:
                opslag.schrijf(b.betaald_transactie(
                    tabellen=tabellen, bestelling=huidig, betaling_id=betaling_id, wijnen=_wijnen(huidig), nu=nu
                ))
            except opslag.Afgebroken:
                huidig = opslag.lees("bestellingen", bestellingId=bestelling_id)
                continue
            tijdlijn(bestelling_id, "betaald", nu)
            return
        if besluit.nieuwe_status == b.TERUGBETAALD:
            if opslag.werk_bij(b.terugbetaald_wijziging(tabellen=tabellen, bestelling_id=bestelling_id, betaling_id=betaling_id, nu=nu)):
                tijdlijn(bestelling_id, "terugbetaald", nu)
                return
            huidig = opslag.lees("bestellingen", bestellingId=bestelling_id)
            continue
        if besluit.controle_nodig:
            opslag.werk_bij(b.controle_wijziging(tabellen=tabellen, bestelling_id=bestelling_id))
            # Een vaste regel voor het alarm in CloudWatch (week 7), met alleen het nummer van de bestelling.
            logger.warning("signaal=controle-nodig bestellingId=%s", bestelling_id)
        return
