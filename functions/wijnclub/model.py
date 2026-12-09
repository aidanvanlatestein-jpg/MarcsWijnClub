"""De route naar het taalmodel: Claude via Amazon Bedrock. Zie docs/bouwspecificatie.md, hoofdstuk 5 en 7.

`vraag_model(schema)` geeft een functie met de vorm (instructie, vraag) -> str. De handlers geven die
als `vraag_model` mee aan `tekst.stel_voor()` en `herkennen.herken()`; de regels in `domein/` weten
niets van Bedrock. `vraag_model_met_foto(schema)` geeft (instructie, vraag, afbeelding, formaat) -> str,
voor `etiket.lees()`: de foto gaat als blok `image` in hetzelfde bericht als de vraag.

- Geen sleutel: de rol van de functie mag `bedrock:InvokeModel` op alleen het ene EU-profiel.
- Het model is de id van een inference-profiel uit TAALMODEL, standaard het EU-profiel van Claude
  Haiku 5.5. Een id die niet met `eu.` begint, wordt geweigerd zonder aanroep: de vraag mag de EU
  niet uit.
- De vraag is die van Anthropic zelf (InvokeModel met `anthropic_version`), met een vast JSON-schema.
- Weigert het model, stopt het op de tokengrens of is Bedrock niet bereikbaar, dan volgt
  ModelNietBeschikbaar. De handler antwoordt dan 503 en Marc vult zelf in.

In het logboek komt alleen de soort fout, nooit de instructie, de vraag, de foto of het antwoord.
"""
from __future__ import annotations

import base64
import json
import logging
import os
import time
from typing import Any, Callable, List, Mapping, Optional, Union

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError, ConnectTimeoutError, EndpointConnectionError, ReadTimeoutError

logger = logging.getLogger(__name__)

MODEL_STANDAARD = "eu.anthropic.claude-haiku-5-5"
ANTHROPIC_VERSIE = "bedrock-2023-05-31"
TIJDSLIMIET = 20.0  # seconden per poging; de functie zelf heeft er 30
VERBINDEN = 5.0  # seconden om verbinding te maken
MAX_TOKENS = 8000  # ruim voor drie voorstellen van 600 tekens, met het denken van het model erbij
PAUZE = 1.0  # seconden voor de ene herhaling

# Foutcodes van Bedrock per soort. Wat hier niet staat, wordt `status_<code>` zonder herhaling.
TIJD = ("ModelTimeoutException",)
LIMIET = ("ThrottlingException", "ServiceQuotaExceededException")
BIJ_BEDROCK = ("InternalServerException", "ServiceUnavailableException", "ModelErrorException")

_client: Any = None


class ModelNietBeschikbaar(Exception):
    """Het model gaf geen bruikbaar antwoord. `reden` is een korte soort, voor het logboek."""

    def __init__(self, reden: str) -> None:
        super().__init__(reden)
        self.reden = reden


def _maak_client() -> Any:
    """De client voor bedrock-runtime, één keer per opstart, in de regio van de functie."""
    global _client
    if _client is None:
        # Zelf herhalen, zie _vraag: botocore zou ook na een time-out herhalen, en dan past het niet
        # meer in de 30 seconden van de functie.
        _client = boto3.client(
            "bedrock-runtime",
            config=Config(
                read_timeout=TIJDSLIMIET,
                connect_timeout=VERBINDEN,
                retries={"total_max_attempts": 1},
            ),
        )
    return _client


def _model() -> str:
    model = os.environ.get("TAALMODEL") or MODEL_STANDAARD
    if not model.startswith("eu."):
        raise ModelNietBeschikbaar("geen_eu_profiel")
    return model


# Wat het model aan een foto mag krijgen: dezelfde formaten als een upload (domein/uploads.py).
FOTO_FORMATEN = ("image/jpeg", "image/png", "image/webp")

Inhoud = Union[str, List[Mapping[str, Any]]]


def _vraag(schema: Mapping[str, Any], instructie: str, vraag: Inhoud) -> str:
    model = _model()
    client = _maak_client()
    inhoud = json.dumps({
        "anthropic_version": ANTHROPIC_VERSIE,
        "max_tokens": MAX_TOKENS,
        "system": instructie,
        "messages": [{"role": "user", "content": vraag}],
        "output_config": {"format": {"type": "json_schema", "schema": dict(schema)}},
    })
    # Hoogstens één herhaling, en alleen na een fout die snel kwam: een volle limiet, een fout bij
    # Bedrock of een mislukte verbinding. Na een time-out is de tijd van de functie bijna op.
    poging = 0
    while True:
        poging += 1
        try:
            antwoord = client.invoke_model(
                modelId=model, body=inhoud, contentType="application/json", accept="application/json"
            )
            break
        except ReadTimeoutError:
            raise ModelNietBeschikbaar("tijd") from None
        except (EndpointConnectionError, ConnectTimeoutError):
            if poging > 1:
                raise ModelNietBeschikbaar("verbinding") from None
        except ClientError as fout:
            code = str(fout.response.get("Error", {}).get("Code", "onbekend"))
            if code in TIJD:
                raise ModelNietBeschikbaar("tijd") from None
            if code in LIMIET:
                if poging > 1:
                    raise ModelNietBeschikbaar("limiet") from None
            elif code in BIJ_BEDROCK:
                if poging > 1:
                    raise ModelNietBeschikbaar("status_{}".format(code)) from None
            else:
                if code == "AccessDeniedException":
                    logger.warning(
                        "Bedrock weigert de toegang: is het formulier voor de modellen van Anthropic ingevuld?"
                    )
                # Een fout in de vraag of in de rechten: opnieuw proberen helpt niet.
                raise ModelNietBeschikbaar("status_{}".format(code)) from None
        time.sleep(PAUZE)
    return _tekst(json.loads(antwoord["body"].read()))


def _tekst(antwoord: Mapping[str, Any]) -> str:
    reden: Optional[str] = antwoord.get("stop_reason")
    if reden == "refusal":
        raise ModelNietBeschikbaar("weigering")
    if reden in ("max_tokens", "model_context_window_exceeded"):
        raise ModelNietBeschikbaar("tokengrens")
    blokken = antwoord.get("content") or []
    return "".join(
        blok.get("text", "") for blok in blokken if isinstance(blok, dict) and blok.get("type") == "text"
    )


def vraag_model(schema: Mapping[str, Any]) -> Callable[[str, str], str]:
    """Een functie (instructie, vraag) -> str die het model vraagt om JSON in dit schema."""

    def vraag(instructie: str, tekst: str) -> str:
        return _vraag(schema, instructie, tekst)

    return vraag


def met_foto(vraag: str, afbeelding: bytes, formaat: str) -> List[Mapping[str, Any]]:
    """De inhoud van het bericht: eerst de foto als blok `image` in base64, dan de vraag als tekst."""
    if formaat not in FOTO_FORMATEN:
        raise ValueError("onbekend formaat")
    return [
        {
            "type": "image",
            "source": {"type": "base64", "media_type": formaat, "data": base64.b64encode(afbeelding).decode("ascii")},
        },
        {"type": "text", "text": vraag},
    ]


def vraag_model_met_foto(schema: Mapping[str, Any]) -> Callable[[str, str, bytes, str], str]:
    """Een functie (instructie, vraag, afbeelding, formaat) -> str: dezelfde aanroep, met een foto erbij."""

    def vraag(instructie: str, tekst: str, afbeelding: bytes, formaat: str) -> str:
        return _vraag(schema, instructie, met_foto(tekst, afbeelding, formaat))

    return vraag
