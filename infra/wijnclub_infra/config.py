"""Instellingen per omgeving. De waarden komen uit cdk.json of van de opdrachtregel."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple

OMGEVINGEN = ("test", "prod")

# Het taalmodel: de id van een inference-profiel van Bedrock binnen de EU. Herkennen (en straks het
# etiket) gebruikt Haiku, de tekstvoorstellen Sonnet: dat koos Aidan op 30 november 2026 na de test met
# het echte model (tests/model). Een ander model kan per omgeving met
#   -c taalmodel=eu.anthropic.claude-sonnet-5-5 -c taalmodel_teksten=eu.anthropic.claude-opus-5-5
TAALMODEL_STANDAARD = "eu.anthropic.claude-haiku-5-5"
TAALMODEL_TEKSTEN_STANDAARD = "eu.anthropic.claude-sonnet-5-5"

# De regio's waar het EU-profiel de vraag heen kan sturen. Het recht op het model achter het profiel
# geldt in elk ervan, alleen via het profiel. Nagekeken op 30 november 2026 in het account met
#   aws bedrock get-inference-profile --inference-profile-identifier eu.anthropic.claude-haiku-5-5
# en hetzelfde voor claude-sonnet-5-5 en claude-opus-5-5: alle drie deze zes regio's. Een profiel is
# onveranderlijk, dus de lijst verandert niet zolang het model hetzelfde blijft. Kijk hem opnieuw na
# bij een ander model.
TAALMODEL_REGIOS: Tuple[str, ...] = (
    "eu-central-1", "eu-north-1", "eu-south-1", "eu-south-2", "eu-west-1", "eu-west-3",
)


@dataclass(frozen=True)
class Omgeving:
    naam: str
    regio: str
    afzender_email: str
    taalmodel: str = TAALMODEL_STANDAARD
    taalmodel_teksten: str = TAALMODEL_TEKSTEN_STANDAARD
    taalmodel_regios: Tuple[str, ...] = TAALMODEL_REGIOS
    # De vlag apiAan in config.json van de web-app: echt inloggen via Cognito en de API. Standaard uit, zodat een
    # uitgerolde site het prototype met voorbeeldgegevens toont. Aan met: -c api_aan=true. De pipeline zet hem aan
    # voor test (test.yml) en niet voor productie (productie.yml); tests/infra/test_pijplijn.py houdt dat vast.
    api_aan: bool = False

    @property
    def site_adres_parameter(self) -> str:
        """De SSM-parameter met het adres van de site, zoals https://d1234.cloudfront.net. De webstack schrijft hem;
        een functie leest hem bij het opstarten. Een omgevingsvariabele kan niet: CloudFront komt na de API-stack
        en AWS kiest het adres. Gekozen op 30 november 2026 (bouwplan voor de avond)."""
        return "/wijnclub/{}/site-adres".format(self.naam)

    @property
    def is_prod(self) -> bool:
        return self.naam == "prod"

    def uploads_bucket(self, account: str) -> str:
        return uploads_bucket(self.naam, account, self.regio)

    def stacknaam(self, deel: str) -> str:
        return "Wijnclub-{}-{}".format(self.naam, deel)

    @property
    def mollie_geheim(self) -> str:
        """Naam van het geheim in Secrets Manager. De waarde staat nergens in de code."""
        return "wijnclub/{}/mollie-api-sleutel".format(self.naam)


def uploads_bucket(omgeving: str, account: str, regio: str) -> str:
    """De vaste naam van de bucket voor uploads. De webstack maakt hem; de API-stack kent hem zo zonder verwijzing.

    Een vaste naam, omdat de bucket naast de distributie moet staan (CORS kent alleen dat adres) en de functies in
    de API-stack staan, die vóór de webstack komt. Een verwijzing tussen die twee zou een kring maken. Het
    accountnummer en de regio maken de naam uniek in heel S3.
    """
    return "wijnclub-{}-uploads-{}-{}".format(omgeving, account, regio)


def uploads_adres(bucket: str, regio: str) -> str:
    """Het adres van de bucket in de eigen regio: waar de web-app de foto heen stuurt, en wat de CSP toestaat."""
    return "https://{}.s3.{}.amazonaws.com".format(bucket, regio)


def basis(profiel: str) -> str:
    """Het model achter een EU-profiel: de id zonder `eu.`."""
    return profiel[len("eu."):]


def _eu_profiel(naam: str, waarde: str) -> str:
    if not waarde.startswith("eu."):
        raise ValueError(
            "{} moet een inference-profiel binnen de EU zijn (begint met 'eu.'), niet '{}'".format(naam, waarde)
        )
    return waarde


def laad(app) -> Omgeving:
    naam = app.node.try_get_context("omgeving") or "test"
    regio = app.node.try_get_context("regio") or "eu-west-1"
    afzender = app.node.try_get_context("afzender_email") or ""
    taalmodel = _eu_profiel("taalmodel", app.node.try_get_context("taalmodel") or TAALMODEL_STANDAARD)
    teksten = _eu_profiel(
        "taalmodel_teksten", app.node.try_get_context("taalmodel_teksten") or TAALMODEL_TEKSTEN_STANDAARD
    )
    api_aan = str(app.node.try_get_context("api_aan") or "").lower() == "true"
    if naam not in OMGEVINGEN:
        raise ValueError("omgeving moet test of prod zijn, niet '{}'".format(naam))
    if "@" not in afzender:
        raise ValueError(
            "afzender_email ontbreekt. Cognito verstuurt de inlogcode via Amazon SES en heeft "
            "een geverifieerd afzenderadres nodig. Zet het in infra/cdk.json of geef het mee "
            "met: -c afzender_email=naam@jouwdomein.nl"
        )
    return Omgeving(
        naam=naam, regio=regio, afzender_email=afzender, taalmodel=taalmodel, taalmodel_teksten=teksten, api_aan=api_aan
    )
