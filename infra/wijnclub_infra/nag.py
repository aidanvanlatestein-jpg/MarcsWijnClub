"""cdk-nag: de regels van AwsSolutions op elke stack, met de uitzonderingen en de reden erbij.

`controleer` hangt de regels als validatie aan de app; een bevinding laat `cdk synth` falen. Een uitzondering geldt
voor één stack of één construct en, waar het kan, voor één bevinding: `AwsSolutions-IAM5[Resource::…]`. cdk-nag 3
kent geen patronen meer, dus een bevinding staat er letterlijk, per omgeving ingevuld. Komt er een nieuwe bevinding,
los die dan op of zet hem hier met de reden erbij. Punten uit docs/beveiliging.md staan met hun nummer genoemd: is
zo'n punt gebouwd, haal de uitzondering dan weg.
"""
from __future__ import annotations

from typing import Mapping, Optional, Sequence

import aws_cdk as cdk
from cdk_nag import AwsSolutionsChecks
from constructs import IConstruct


def controleer(scope: IConstruct) -> None:
    cdk.Validations.of(scope).add_plugins(AwsSolutionsChecks(scope))


def _uitzondering(regel: str, reden: str, voor: Optional[Sequence[str]] = None) -> list:
    """Eén uitzondering per bevinding in `voor`; zonder `voor` voor de hele regel."""
    if voor is None:
        return [cdk.Acknowledgment(id=regel, reason=reden)]
    return [cdk.Acknowledgment(id="{}[{}]".format(regel, bevinding), reason=reden) for bevinding in voor]


def _erken(construct: IConstruct, *uitzonderingen: list) -> None:
    cdk.Validations.of(construct).acknowledge(*[u for lijst in uitzonderingen for u in lijst])


def _omgeving(stack: cdk.Stack) -> str:
    """`test` uit `Wijnclub-test-Api`."""
    return stack.stack_name.split("-")[1]


# Het basisrecht van een Lambda-functie: alleen naar het eigen logboek schrijven.
_LOGBOEK = _uitzondering(
    "AwsSolutions-IAM4",
    "AWSLambdaBasicExecutionRole geeft alleen het recht om naar CloudWatch Logs te schrijven; een eigen beleid "
    "zou hetzelfde zeggen.",
    ["Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"],
)


def uitzonderingen_omgeving(stacks: Mapping[str, cdk.Stack]) -> None:
    """De uitzonderingen voor de vier stacks van een omgeving (opbouw.bouw)."""
    naam = _omgeving(stacks["api"])
    regio = stacks["api"].region
    _erken(stacks["inloggen"], *[
        _uitzondering(
            "AwsSolutions-COG2",
            "MFA voor de groep beheer is punt B3 in docs/beveiliging.md. Leden loggen in met een code per e-mail.",
        ),
        _uitzondering(
            "AwsSolutions-COG8",
            "Het plus-abonnement van Cognito kost per gebruiker; voor een pilot van 20 tot 30 leden niet nodig.",
        ),
    ])

    api = [
        _uitzondering(
            "AwsSolutions-APIG1",
            "Een toegangslogboek op de API is punt B8 in docs/beveiliging.md.",
        ),
        _LOGBOEK,
        _uitzondering(
            "AwsSolutions-IAM5",
            "grant_read_data van CDK geeft lezen op de tabel en haar indexen (index/*); alleen lezen, alleen deze tabel.",
            _indexen(stacks["api"]),
        ),
        _uitzondering(
            "AwsSolutions-IAM5",
            "Uploads mag alleen schrijven en Etiket alleen lezen, beide alleen onder uploads/ in de eigen bucket. Welke "
            "sleutel, kiest de server per upload (punt C4 in docs/beveiliging.md).",
            ["Resource::arn:aws:s3:::wijnclub-{}-uploads-<AWS::AccountId>-{}/uploads/*".format(naam, regio)],
        ),
        _uitzondering(
            "AwsSolutions-IAM5",
            "BeheerLijsten zet per avond twee taken (<lijstId>-open en <lijstId>-sluit) in EventBridge Scheduler. De "
            "namen ontstaan pas bij het aankondigen; het recht geldt alleen voor CreateSchedule en UpdateSchedule in de "
            "eigen schemagroep van de omgeving.",
            ["Resource::arn:aws:scheduler:{}:<AWS::AccountId>:schedule/wijnclub-{}/l-*".format(regio, naam)],
        ),
        _uitzondering(
            "AwsSolutions-IAM5",
            "Leden mag alleen ses:SendEmail, met de voorwaarde ses:FromAddress op het afzenderadres. SES toetst elke "
            "identiteit in de mail, in de proefomgeving ook die van de ontvanger; die staat niet vast.",
            ["Resource::arn:aws:ses:{}:<AWS::AccountId>:identity/*".format(regio)],
        ),
    ]
    _erken(stacks["api"], *api)
    # Alleen voor de route van de melding van Mollie, niet voor de hele stack.
    _erken(
        stacks["api"].node.find_child("Api").node.find_child("POST--api--webhooks--mollie"),
        _uitzondering(
                "AwsSolutions-APIG4",
                "De melding van Mollie komt zonder token en Mollie ondertekent hem niet (punt C2 in docs/beveiliging.md). "
                "De functie vertrouwt de inhoud niet: ze controleert het patroon van het nummer, haalt de status zelf op "
                "bij Mollie en verwerkt dezelfde melding één keer. De route heeft een eigen grens van 5 per seconde.",
        ),
    )

    web = stacks["web"]
    bestanden = web.get_logical_id(web.node.find_child("Bestanden").node.default_child)
    _erken(web, *[
        _uitzondering(
            "AwsSolutions-S1",
            "Een toegangslogboek op de buckets valt onder punt B8 in docs/beveiliging.md. De buckets zijn niet publiek.",
        ),
        _uitzondering(
            "AwsSolutions-CFR1",
            "Geen beperking op land: leden kunnen op reis zijn, en de site toont alleen het aanbod na inloggen.",
        ),
        _uitzondering(
            "AwsSolutions-CFR2",
            "AWS WAF met een grens per IP-adres is punt B4 in docs/beveiliging.md.",
        ),
        _uitzondering(
            "AwsSolutions-CFR3",
            "Een standaardlogboek op CloudFront is punt B8 in docs/beveiliging.md.",
        ),
        _uitzondering(
            "AwsSolutions-CFR4",
            "Zonder eigen domein geldt de ingestelde TLS 1.2 niet op het adres van CloudFront; dat is punt B7 in "
            "docs/beveiliging.md en vervalt met het eigen domein.",
        ),
        # De functie die BucketDeployment van CDK zelf meebrengt, om app/dist naar de bucket te zetten.
        _LOGBOEK,
        _uitzondering(
            "AwsSolutions-IAM5",
            "BucketDeployment van CDK: lezen uit de bucket van de CDK-bootstrap, schrijven in de bucket van de web-app "
            "en CloudFront ongeldig maken. De rechten komen uit CDK en staan niet in te stellen.",
            [
                "Action::s3:GetBucket*",
                "Action::s3:GetObject*",
                "Action::s3:List*",
                "Action::s3:Abort*",
                "Action::s3:DeleteObject*",
                "Resource::*",
                "Resource::arn:aws:s3:::cdk-hnb659fds-assets-<AWS::AccountId>-{}/*".format(regio),
                "Resource::<{}.Arn>/*".format(bestanden),
            ],
        ),
        _uitzondering(
            "AwsSolutions-L1",
            "De runtime van de functie van BucketDeployment kiest CDK; hij gaat mee met een nieuwe versie van aws-cdk-lib.",
        ),
    ])


def uitzonderingen_github(stack: cdk.Stack) -> None:
    """De uitzonderingen voor Wijnclub-GitHub."""
    _erken(stack, *[
        _uitzondering(
            "AwsSolutions-IAM5",
            "De rol voor pull requests mag alleen DescribeStacks en GetTemplate op de stacks van de wijnclub "
            "(Wijnclub-*), voor cdk diff. Het id achter de stacknaam verandert bij elke nieuwe stack.",
            ["Resource::arn:aws:cloudformation:{}:<AWS::AccountId>:stack/Wijnclub-*/*".format(stack.region)],
        ),
    ])


# De tabellen met een index die de functies mogen lezen, met de uitvoer van de stack Data waarmee de API ze kent. CDK
# maakt die naam uit het logische id van de tabel; hij verandert alleen als de tabel een ander id krijgt.
_INDEXEN = (
    "PublishOutputFnGetAttLijsten42CB9DDBArnD1D3358F",
    "PublishOutputFnGetAttWijnen8735CCD5ArnA11B564B",
    "PublishOutputFnGetAttBestellingenB685C5D2ArnB8E9DE1A",
)


def _indexen(api: cdk.Stack) -> list:
    """De indexen van de tabellen die de functies mogen lezen, zoals cdk-nag ze noemt."""
    data = "Wijnclub-{}-Data".format(_omgeving(api))
    return [
        'Resource::{{"Fn::GetStackOutput":{{"StackName":"{}","Region":"{}","OutputName":"{}"}}}}/index/*'.format(
            data, api.region, uitvoer
        )
        for uitvoer in _INDEXEN
    ]
