"""cdk-nag: de regels van AwsSolutions op elke stack, met de uitzonderingen en de reden erbij.

`controleer` hangt de regels aan de app; een fout laat `cdk synth` falen. Een uitzondering geldt voor één stack en,
waar het kan, voor één bevinding (`applies_to`). Komt er een nieuwe bevinding, los die dan op of zet hem hier met
de reden erbij. Punten uit docs/beveiliging.md staan met hun nummer genoemd: is zo'n punt gebouwd, haal de
uitzondering dan weg.
"""
from __future__ import annotations

from typing import List, Mapping, Optional, Sequence, Union

import aws_cdk as cdk
from cdk_nag import AwsSolutionsChecks, NagPackSuppression, NagSuppressions, RegexAppliesTo
from constructs import IConstruct

AppliesTo = Union[str, RegexAppliesTo]


def controleer(scope: IConstruct) -> None:
    cdk.Aspects.of(scope).add(AwsSolutionsChecks())


def _uitzondering(regel: str, reden: str, voor: Optional[Sequence[AppliesTo]] = None) -> NagPackSuppression:
    return NagPackSuppression(id=regel, reason=reden, applies_to=list(voor) if voor else None)


def _regex(patroon: str) -> RegexAppliesTo:
    return RegexAppliesTo(regex="/{}/".format(patroon))


# Het basisrecht van een Lambda-functie: alleen naar het eigen logboek schrijven.
_LOGBOEK = _uitzondering(
    "AwsSolutions-IAM4",
    "AWSLambdaBasicExecutionRole geeft alleen het recht om naar CloudWatch Logs te schrijven; een eigen beleid "
    "zou hetzelfde zeggen.",
    ["Policy::arn:<AWS::Partition>:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"],
)


def uitzonderingen_omgeving(stacks: Mapping[str, cdk.Stack]) -> None:
    """De uitzonderingen voor de vier stacks van een omgeving (opbouw.bouw)."""
    NagSuppressions.add_stack_suppressions(stacks["inloggen"], [
        _uitzondering(
            "AwsSolutions-COG2",
            "MFA voor de groep beheer is punt B3 in docs/beveiliging.md. Leden loggen in met een code per e-mail.",
        ),
        _uitzondering(
            "AwsSolutions-COG8",
            "Het plus-abonnement van Cognito kost per gebruiker; voor een pilot van 20 tot 30 leden niet nodig.",
        ),
    ])

    api: List[NagPackSuppression] = [
        _uitzondering(
            "AwsSolutions-APIG1",
            "Een toegangslogboek op de API is punt B8 in docs/beveiliging.md.",
        ),
        _LOGBOEK,
        _uitzondering(
            "AwsSolutions-IAM5",
            "grant_read_data van CDK geeft lezen op de tabel en haar indexen (index/*); alleen lezen, alleen deze tabel.",
            [_regex(r"^Resource::.+/index/\*$")],
        ),
        _uitzondering(
            "AwsSolutions-IAM5",
            "Uploads mag alleen schrijven en Etiket alleen lezen, beide alleen onder uploads/ in de eigen bucket. Welke "
            "sleutel, kiest de server per upload (punt C4 in docs/beveiliging.md).",
            [_regex(r"^Resource::arn:aws:s3:::wijnclub-[a-z]+-uploads-<AWS::AccountId>-[a-z0-9-]+/uploads/\*$")],
        ),
        _uitzondering(
            "AwsSolutions-IAM5",
            "BeheerLijsten zet per avond twee taken (<lijstId>-open en <lijstId>-sluit) in EventBridge Scheduler. De "
            "namen ontstaan pas bij het aankondigen; het recht geldt alleen voor CreateSchedule en UpdateSchedule in de "
            "eigen schemagroep van de omgeving.",
            [_regex(r"^Resource::arn:aws:scheduler:[a-z0-9-]+:<AWS::AccountId>:schedule/wijnclub-[a-z]+/l-\*$")],
        ),
        _uitzondering(
            "AwsSolutions-IAM5",
            "Leden mag alleen ses:SendEmail, met de voorwaarde ses:FromAddress op het afzenderadres. SES toetst elke "
            "identiteit in de mail, in de proefomgeving ook die van de ontvanger; die staat niet vast.",
            [_regex(r"^Resource::arn:aws:ses:[a-z0-9-]+:<AWS::AccountId>:identity/\*$")],
        ),
    ]
    NagSuppressions.add_stack_suppressions(stacks["api"], api)
    # Alleen voor de route van de melding van Mollie, niet voor de hele stack.
    NagSuppressions.add_resource_suppressions_by_path(
        stacks["api"],
        "/{}/Api/POST--api--webhooks--mollie/Resource".format(stacks["api"].stack_name),
        [
            _uitzondering(
                "AwsSolutions-APIG4",
                "De melding van Mollie komt zonder token en Mollie ondertekent hem niet (punt C2 in docs/beveiliging.md). "
                "De functie vertrouwt de inhoud niet: ze controleert het patroon van het nummer, haalt de status zelf op "
                "bij Mollie en verwerkt dezelfde melding één keer. De route heeft een eigen grens van 5 per seconde.",
            )
        ],
    )

    NagSuppressions.add_stack_suppressions(stacks["web"], [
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
                _regex(r"^Resource::arn:aws:s3:::cdk-[a-z0-9]+-assets-<AWS::AccountId>-[a-z0-9-]+/\*$"),
                _regex(r"^Resource::<Bestanden[A-Za-z0-9]+\.Arn>/\*$"),
            ],
        ),
        _uitzondering(
            "AwsSolutions-L1",
            "De runtime van de functie van BucketDeployment kiest CDK; hij gaat mee met een nieuwe versie van aws-cdk-lib.",
        ),
    ])


def uitzonderingen_github(stack: cdk.Stack) -> None:
    """De uitzonderingen voor Wijnclub-GitHub."""
    NagSuppressions.add_stack_suppressions(stack, [
        _uitzondering(
            "AwsSolutions-IAM5",
            "De rol voor pull requests mag alleen DescribeStacks en GetTemplate op de stacks van de wijnclub "
            "(Wijnclub-*), voor cdk diff. Het id achter de stacknaam verandert bij elke nieuwe stack.",
            [_regex(r"^Resource::arn:aws:cloudformation:[a-z0-9-]+:<AWS::AccountId>:stack/Wijnclub-\*/\*$")],
        ),
    ])
