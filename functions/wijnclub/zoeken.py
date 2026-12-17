"""De route naar het web: de Web Search API van Amazon Bedrock AgentCore. Zie docs/bouwspecificatie.md, hoofdstuk 5.

`zoek(vragen)` stuurt elke zoekvraag naar `InvokeWebSearch` en geeft de resultaten terug zoals de dienst ze gaf:
een lijst van `title`, `url` en `text`. De regels in `domein/over.py` beslissen wat daarvan bruikbaar is.

- Geen sleutel: de rol van de functie mag `bedrock-agentcore:InvokeWebSearch` op het ene beheerde gereedschap
  `web-search.v1`, in de eigen regio. De zoekvraag blijft in het eigen AWS-account.
- De app haalt zelf nooit een pagina op. Het adres hieronder is vast; een link uit een zoekresultaat of uit het
  antwoord van het model wordt nergens opgevraagd.
- De zoekvragen gaan tegelijk uit, zodat zoeken en schrijven samen binnen de 30 seconden van de functie passen.
- Lukt geen enkele zoekvraag, dan volgt ZoekenNietBeschikbaar. Lukt er één, dan gaat de functie daarmee door.

De API is van november 2026. De boto3 in de runtime van Lambda kent `invoke_web_search` misschien nog niet;
dan ondertekent deze module dezelfde aanvraag zelf, met het adres en de naam die de client van de dienst geeft.

In het logboek komt alleen de soort fout, nooit de zoekvraag of een resultaat.
"""
from __future__ import annotations

import json
import logging
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Sequence

import boto3
from botocore.auth import SigV4Auth
from botocore.awsrequest import AWSRequest
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from botocore.httpsession import URLLib3Session

logger = logging.getLogger(__name__)

GEREEDSCHAP = "web-search.v1"
TIJDSLIMIET = 6.0  # seconden per zoekvraag
VERBINDEN = 2.0
MAX_ANTWOORD = 1_000_000  # bytes; een antwoord daarboven wordt niet gelezen

_client: Any = None


class ZoekenNietBeschikbaar(Exception):
    """De zoekdienst gaf geen antwoord. `reden` is een korte soort, voor het logboek."""

    def __init__(self, reden: str) -> None:
        super().__init__(reden)
        self.reden = reden


def _maak_client() -> Any:
    """De client voor bedrock-agentcore, één keer per opstart, in de regio van de functie."""
    global _client
    if _client is None:
        _client = boto3.client(
            "bedrock-agentcore",
            config=Config(read_timeout=TIJDSLIMIET, connect_timeout=VERBINDEN, retries={"total_max_attempts": 1}),
        )
    return _client


def _ondertekend(client: Any, inhoud: Dict[str, Any]) -> Dict[str, Any]:
    """Dezelfde aanvraag zonder de methode van de SDK: POST naar het vaste pad, ondertekend met SigV4."""
    aanvraag = AWSRequest(
        method="POST",
        url="{}/web-search/{}/invoke".format(client.meta.endpoint_url.rstrip("/"), GEREEDSCHAP),
        data=json.dumps(inhoud).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    inlog = boto3.Session().get_credentials()
    if inlog is None:
        raise ZoekenNietBeschikbaar("geen_inlog")
    naam = client.meta.service_model.signing_name
    SigV4Auth(inlog.get_frozen_credentials(), naam, client.meta.region_name).add_auth(aanvraag)
    antwoord = URLLib3Session(timeout=(VERBINDEN, TIJDSLIMIET)).send(aanvraag.prepare())
    if antwoord.status_code != 200:
        raise ZoekenNietBeschikbaar("status_{}".format(antwoord.status_code))
    if len(antwoord.content) > MAX_ANTWOORD:
        raise ZoekenNietBeschikbaar("te_groot")
    gelezen = json.loads(antwoord.content)
    if not isinstance(gelezen, dict):
        raise ZoekenNietBeschikbaar("geen_json")
    return gelezen


def _zoek_een(vraag: str, aantal: int) -> List[Any]:
    client = _maak_client()
    try:
        if hasattr(client, "invoke_web_search"):
            antwoord = client.invoke_web_search(webSearchId=GEREEDSCHAP, searchQuery=vraag, maxResults=aantal)
        else:
            antwoord = _ondertekend(client, {"searchQuery": vraag, "maxResults": aantal})
    except ClientError as fout:
        code = str(fout.response.get("Error", {}).get("Code", "onbekend"))
        raise ZoekenNietBeschikbaar("status_{}".format(code)) from None
    except (BotoCoreError, ValueError) as fout:
        raise ZoekenNietBeschikbaar(type(fout).__name__) from None
    resultaten = antwoord.get("results")
    return resultaten if isinstance(resultaten, list) else []


def zoek(vragen: Sequence[str], aantal: int) -> List[Any]:
    """De resultaten van alle zoekvragen achter elkaar, in de volgorde van de vragen. Hoogstens `aantal` per vraag."""
    if not vragen:
        return []

    def een(vraag: str) -> Any:
        try:
            return _zoek_een(vraag, aantal)
        except ZoekenNietBeschikbaar as fout:
            return fout

    with ThreadPoolExecutor(max_workers=len(vragen)) as tegelijk:
        uitkomsten = list(tegelijk.map(een, vragen))
    fouten = [uitkomst for uitkomst in uitkomsten if isinstance(uitkomst, ZoekenNietBeschikbaar)]
    for fout in fouten:
        logger.warning("zoekvraag mislukt: %s", fout.reden)
    if len(fouten) == len(uitkomsten):
        raise ZoekenNietBeschikbaar(fouten[0].reden)
    return [resultaat for uitkomst in uitkomsten if isinstance(uitkomst, list) for resultaat in uitkomst]
