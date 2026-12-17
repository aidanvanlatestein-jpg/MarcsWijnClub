"""POST /api/bestellingen: bestellen van de lijst. Zie docs/bouwspecificatie.md, hoofdstuk 3, "Bestellen van de lijst".

1. De regels en de sleutel; het `bestellingId` volgt uit het lid en de sleutel.
2. Het lid uit `leden`: zonder bevestiging van 18 jaar `403` met `niet_bevestigd`.
3. Stond de bestelling er al (dezelfde poging), dan die terug met `201`, zonder nieuwe betaling.
4. De avond die open is en de wijnen, sterk consistent. Naam en prijs komen uit de opslag, nooit uit de aanvraag. Dan
   de levering, en `waarom_niet_bestellen`: `avond_dicht`, `niet_op_tafel` of `uitverkocht`.
5. Eén transactie. Botst hij in de tijd of faalt een voorwaarde terwijl het volgens een nieuwe lezing wel kan, dan
   opnieuw, samen hoogstens drie keer; daarna `503`.
6. Gelukt: de levering als voorkeur op het lid, `gemaakt` in de tijdlijn, en meteen de betaling bij Mollie.
"""
from __future__ import annotations

import logging
import random
import time
from typing import Any, Dict, Mapping

from wijnclub import antwoord, beheer, betaling, lidaanroep, opslag
from wijnclub.domein import bestelling as b
from wijnclub.domein import dynamo, tijd
from wijnclub.lidaanroep import LidFout

logger = logging.getLogger()

POGINGEN = 3
TABELLEN = ("lijsten", "wijnen", "bestellingen", "feed")


def _pauze() -> None:
    time.sleep(random.uniform(0.05, 0.25))


def _antwoord(bestelling: Mapping[str, Any], betaal_url: Any = None) -> Dict[str, Any]:
    uit = b.voor_lid(bestelling)
    if betaal_url:
        uit["betaalUrl"] = betaal_url
    return antwoord.json_antwoord(201, uit)


def _bewaar_voorkeur(lid: str, levering: str) -> None:
    """De gekozen levering als voorkeur op het lid. Alleen op een bestaande rij, zodat er geen halve rij ontstaat."""
    tabel = opslag.tabelnamen("leden")["leden"]
    gelukt = opslag.werk_bij({
        "TableName": tabel,
        "Key": {"lidId": dynamo.waarde(lid)},
        "UpdateExpression": "SET leveringVoorkeur = :levering",
        "ConditionExpression": "attribute_exists(lidId)",
        "ExpressionAttributeValues": {":levering": dynamo.waarde(levering)},
    })
    if not gelukt:
        logger.info("bestellen: geen rij om de voorkeur op te bewaren")


def bestel(event: Mapping[str, Any], lid: str) -> Dict[str, Any]:
    try:
        inhoud = beheer.lees_inhoud(event)
    except beheer.OngeldigeInvoer:
        raise b.OngeldigeBestelling("ongeldige_regel") from None
    regels = b.valideer_regels(inhoud.get("regels"))
    bestelling_id = b.bestelling_id_uit_sleutel(lid, inhoud.get("sleutel"))
    levering = inhoud.get("levering")
    bestelduur = inhoud.get("bestelduur")

    lid_rij = opslag.lees("leden", lidId=lid)
    if lid_rij is None or not lid_rij.get("volwassenBevestigdOp"):
        raise LidFout("niet_bevestigd")

    bestaand = opslag.lees("bestellingen", bestellingId=bestelling_id)
    if bestaand is not None:
        return _antwoord(bestaand)

    for _ in range(POGINGEN):
        nu = tijd.nu()
        lijst = opslag.avond_met_status("open")
        if lijst is None:
            raise LidFout("avond_dicht")
        wijnen = {regel["wijnId"]: w for regel in regels if (w := opslag.lees("wijnen", wijnId=regel["wijnId"])) is not None}
        nieuw = b.nieuwe_bestelling(
            bestelling_id=bestelling_id, lid_id=lid, soort=b.LIJST, lijst_id=lijst["lijstId"], regels=regels,
            wijnen=wijnen, levering=levering if levering is None or isinstance(levering, str) else "?", ingevoerd_door="lid", aangemaakt=nu,
            aangeboden=b.aangeboden(lijst.get("levering")), heeft_adres=bool(lid_rij.get("adres")),
        )
        if isinstance(bestelduur, int) and not isinstance(bestelduur, bool) and 0 <= bestelduur <= 86400:
            nieuw["bestelduur"] = bestelduur
        reden = b.waarom_niet_bestellen(lijst, wijnen, regels, nu)
        if reden is not None:
            code, op = reden
            raise LidFout(code, wijnen=op) if code == b.UITVERKOCHT else LidFout(code)
        try:
            opslag.schrijf(b.reserveer_transactie(tabellen=opslag.tabelnamen(*TABELLEN), bestelling=nieuw, wijnen=wijnen, nu=nu))
        except opslag.Afgebroken as fout:
            if not dynamo.opnieuw_proberen(fout.redenen) and b.bestaat_al(fout.redenen, regels):
                bestaand = opslag.lees("bestellingen", bestellingId=bestelling_id)
                if bestaand is not None:
                    return _antwoord(bestaand)
            # Een botsing in de tijd, of de stand veranderde tussen lezen en schrijven: opnieuw lezen en beoordelen.
            _pauze()
            continue
        if isinstance(levering, str):
            _bewaar_voorkeur(lid, levering)
        betaling.tijdlijn(bestelling_id, "gemaakt", nu)
        return _antwoord(nieuw, betaling.start(nieuw, nu))
    logger.info("bestellen: na %s pogingen nog druk", POGINGEN)
    return antwoord.fout(503, "fout", "Het is even druk. Probeer het opnieuw.")


ROUTES = {"POST /api/bestellingen": bestel}


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    return lidaanroep.voer_uit(event, "bestellen", ROUTES)
