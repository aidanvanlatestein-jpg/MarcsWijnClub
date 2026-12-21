"""De HTTP API en de Lambda-functies. Zie docs/bouwspecificatie.md, hoofdstuk 5."""
from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Mapping, Optional

from aws_cdk import Duration, RemovalPolicy, Stack
from aws_cdk import aws_apigatewayv2 as apigwv2
from aws_cdk import aws_cognito as cognito
from aws_cdk import aws_dynamodb as dynamodb
from aws_cdk import aws_iam as iam
from aws_cdk import aws_lambda as lambda_
from aws_cdk import aws_logs as logs
from aws_cdk import aws_scheduler as scheduler
from aws_cdk import aws_secretsmanager as secretsmanager
from aws_cdk.aws_apigatewayv2_authorizers import HttpUserPoolAuthorizer
from aws_cdk.aws_apigatewayv2_integrations import HttpLambdaIntegration
from constructs import Construct

from .config import Omgeving, basis

FUNCTIES = Path(__file__).resolve().parents[2] / "functions"

# De melding van Mollie: de enige route zonder token, met een eigen grens van 5 per seconde en een piek van 10.
MELDING_PAD = "/api/webhooks/mollie"
MELDING_GRENS = 5
MELDING_PIEK = 10

# Het beheerde zoekgereedschap van Bedrock AgentCore (InvokeWebSearch); zie functions/wijnclub/zoeken.py.
ZOEKGEREEDSCHAP = "web-search.v1"


class ApiStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        *,
        omgeving: Omgeving,
        tabellen: Mapping[str, dynamodb.Table],
        user_pool: cognito.UserPool,
        user_pool_client: cognito.UserPoolClient,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # Alle functies delen dezelfde code. Die gebruikt alleen boto3 uit de runtime.
        self._code = lambda_.Code.from_asset(str(FUNCTIES), exclude=["**/__pycache__", "**/*.pyc"])

        # Elke aanroep vraagt een geldig token, tenzij een route dat uitdrukkelijk anders zegt.
        leden = HttpUserPoolAuthorizer("Leden", user_pool, user_pool_clients=[user_pool_client])
        self.api = apigwv2.HttpApi(
            self,
            "Api",
            description="Wijnclub {}".format(omgeving.naam),
            create_default_stage=False,
            default_authorizer=leden,
        )
        # De begrenzing voorkomt dat een fout of misbruik kosten opdrijft. 30 leden die elke 3 seconden pollen, zijn
        # ongeveer 10 aanroepen per seconde; 50 per seconde met een piek van 100 laat daar ruimte boven.
        stage = apigwv2.HttpStage(
            self,
            "Stage",
            http_api=self.api,
            stage_name="$default",
            auto_deploy=True,
            throttle=apigwv2.ThrottleSettings(rate_limit=50, burst_limit=100),
        )
        # CloudFront stuurt /api/* door naar dit adres.
        self.domein = "{}.execute-api.{}.{}".format(self.api.api_id, self.region, self.url_suffix)

        aanbod = self._functie(
            "Aanbod",
            "wijnclub.handlers.aanbod.handler",
            {
                "TABEL_LIJSTEN": tabellen["lijsten"].table_name,
                "TABEL_WIJNEN": tabellen["wijnen"].table_name,
                "TABEL_FEED": tabellen["feed"].table_name,
            },
        )
        tabellen["lijsten"].grant_read_data(aanbod)
        tabellen["wijnen"].grant_read_data(aanbod)
        tabellen["feed"].grant_read_data(aanbod)
        self.api.add_routes(
            path="/api/aanbod",
            methods=[apigwv2.HttpMethod.GET],
            integration=HttpLambdaIntegration("AanbodIntegratie", aanbod),
        )

        # Het taalmodel: herkennen en teksten, via Bedrock. Er is geen sleutel. Elke functie mag alleen
        # zijn eigen EU-profiel aanroepen (Haiku voor herkennen, Sonnet voor teksten) en alleen de teller
        # in `tellers` ophogen.
        for naam, handler, pad, profiel in (
            ("Herken", "wijnclub.handlers.herken.handler", "/api/beheer/herken", omgeving.taalmodel),
            ("Teksten", "wijnclub.handlers.teksten.handler", "/api/beheer/teksten", omgeving.taalmodel_teksten),
        ):
            functie = self._functie(
                naam,
                handler,
                {"TABEL_TELLERS": tabellen["tellers"].table_name, "TAALMODEL": profiel},
                tijdslimiet=Duration.seconds(30),
            )
            for recht in self._modelrechten(omgeving, profiel):
                functie.add_to_role_policy(recht)
            tabellen["tellers"].grant(functie, "dynamodb:UpdateItem")
            self.api.add_routes(
                path=pad,
                methods=[apigwv2.HttpMethod.POST],
                integration=HttpLambdaIntegration("{}Integratie".format(naam), functie),
            )

        # Over deze wijn: zoeken op het web en er een tekst van laten schrijven, met Haiku zoals het etiket: Sonnet
        # haalde in test de 30 seconden van de aanroep niet (20 december 2026).
        # Zoeken gaat via de Web Search API van Bedrock AgentCore: geen sleutel, alleen het ene beheerde
        # gereedschap in de eigen regio. De functie haalt zelf geen pagina's op.
        over = self._functie(
            "Over",
            "wijnclub.handlers.over.handler",
            {"TABEL_TELLERS": tabellen["tellers"].table_name, "TAALMODEL": omgeving.taalmodel},
            tijdslimiet=Duration.seconds(30),
        )
        for recht in self._modelrechten(omgeving, omgeving.taalmodel):
            over.add_to_role_policy(recht)
        over.add_to_role_policy(
            iam.PolicyStatement(
                actions=["bedrock-agentcore:InvokeWebSearch"],
                resources=[
                    "arn:{}:bedrock-agentcore:{}:aws:tool/{}".format(self.partition, self.region, ZOEKGEREEDSCHAP)
                ],
            )
        )
        tabellen["tellers"].grant(over, "dynamodb:UpdateItem")
        self.api.add_routes(
            path="/api/beheer/over",
            methods=[apigwv2.HttpMethod.POST],
            integration=HttpLambdaIntegration("OverIntegratie", over),
        )

        # Het etiket: een uploadlink voor één foto, en het lezen ervan. De bucket staat in de webstack, met een
        # vaste naam (config.uploads_bucket). Elke functie mag alleen bij uploads/*: Uploads alleen schrijven (dat
        # recht is nodig om de link te ondertekenen), Etiket alleen lezen.
        uploads_bucket = omgeving.uploads_bucket(self.account)
        uploads_map = "arn:{}:s3:::{}/uploads/*".format(self.partition, uploads_bucket)

        uploads = self._functie("Uploads", "wijnclub.handlers.uploads.handler", {"BUCKET_UPLOADS": uploads_bucket})
        uploads.add_to_role_policy(iam.PolicyStatement(actions=["s3:PutObject"], resources=[uploads_map]))
        self.api.add_routes(
            path="/api/beheer/uploads",
            methods=[apigwv2.HttpMethod.POST],
            integration=HttpLambdaIntegration("UploadsIntegratie", uploads),
        )

        etiket = self._functie(
            "Etiket",
            "wijnclub.handlers.etiket.handler",
            {
                "BUCKET_UPLOADS": uploads_bucket,
                "TABEL_TELLERS": tabellen["tellers"].table_name,
                "TAALMODEL": omgeving.taalmodel,
            },
            tijdslimiet=Duration.seconds(30),
            geheugen=512,
        )
        etiket.add_to_role_policy(iam.PolicyStatement(actions=["s3:GetObject"], resources=[uploads_map]))
        for recht in self._modelrechten(omgeving, omgeving.taalmodel):
            etiket.add_to_role_policy(recht)
        tabellen["tellers"].grant(etiket, "dynamodb:UpdateItem")
        self.api.add_routes(
            path="/api/beheer/etiket",
            methods=[apigwv2.HttpMethod.POST],
            integration=HttpLambdaIntegration("EtiketIntegratie", etiket),
        )

        self._leden(omgeving, tabellen, user_pool)
        self._avond(omgeving, tabellen)
        self._bestellen(omgeving, tabellen, stage)

    def _leden(self, omgeving: Omgeving, tabellen: Mapping[str, dynamodb.Table], user_pool: cognito.UserPool) -> None:
        """Leden uitnodigen, bijhouden en verwijderen (functie Leden), en het eigen profiel (functie Profiel).

        Leden mag in Cognito alleen vier admin-acties, op alleen deze gebruikerspool, en in SES alleen SendEmail vanaf
        het afzenderadres. Profiel mag alleen lezen en schrijven in `leden`: geen Cognito, geen SES.
        """
        functie = self._functie(
            "Leden",
            "wijnclub.handlers.leden.handler",
            {
                "TABEL_LEDEN": tabellen["leden"].table_name,
                "USER_POOL_ID": user_pool.user_pool_id,
                "AFZENDER_EMAIL": omgeving.afzender_email,
                "SITE_ADRES_PARAMETER": omgeving.site_adres_parameter,
            },
        )
        # Het adres van de site voor de link in de mail: alleen lezen, alleen deze ene parameter (webstack).
        functie.add_to_role_policy(
            iam.PolicyStatement(
                actions=["ssm:GetParameter"],
                resources=["arn:{}:ssm:{}:{}:parameter{}".format(
                    self.partition, self.region, self.account, omgeving.site_adres_parameter
                )],
            )
        )
        tabellen["leden"].grant(
            functie, "dynamodb:GetItem", "dynamodb:Scan", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"
        )
        # Verwijderen in weergaven en tikken komt erbij als die tabellen er zijn (bouwspecificatie, hoofdstuk 2).
        for naam in ("weergaven", "tikken"):
            if naam in tabellen:
                functie.add_environment("TABEL_{}".format(naam.upper()), tabellen[naam].table_name)
                tabellen[naam].grant(functie, "dynamodb:Scan", "dynamodb:DeleteItem", "dynamodb:DescribeTable")
        functie.add_to_role_policy(
            iam.PolicyStatement(
                actions=[
                    "cognito-idp:AdminCreateUser",
                    "cognito-idp:AdminDeleteUser",
                    "cognito-idp:AdminUserGlobalSignOut",
                    "cognito-idp:AdminListGroupsForUser",
                ],
                resources=[user_pool.user_pool_arn],
            )
        )
        # SendEmail toetst SES aan elke identiteit in de mail; in de proefomgeving ook aan die van de ontvanger.
        # Daarom alle identiteiten van dit account in deze regio, maar alleen vanaf het afzenderadres.
        functie.add_to_role_policy(
            iam.PolicyStatement(
                actions=["ses:SendEmail"],
                resources=["arn:{}:ses:{}:{}:identity/*".format(self.partition, self.region, self.account)],
                conditions={"StringEquals": {"ses:FromAddress": omgeving.afzender_email}},
            )
        )
        integratie = HttpLambdaIntegration("LedenIntegratie", functie)
        for pad, methoden in (
            ("/api/beheer/leden", [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.POST]),
            ("/api/beheer/leden/{lidId}", [apigwv2.HttpMethod.DELETE]),
            ("/api/beheer/leden/{lidId}/adres", [apigwv2.HttpMethod.PUT]),
            ("/api/beheer/leden/{lidId}/uitnodiging", [apigwv2.HttpMethod.POST]),
        ):
            self.api.add_routes(path=pad, methods=methoden, integration=integratie)

        profiel = self._functie("Profiel", "wijnclub.handlers.profiel.handler", {"TABEL_LEDEN": tabellen["leden"].table_name})
        tabellen["leden"].grant(profiel, "dynamodb:GetItem", "dynamodb:UpdateItem")
        self.api.add_routes(
            path="/api/mijn/profiel",
            methods=[apigwv2.HttpMethod.GET, apigwv2.HttpMethod.PUT],
            integration=HttpLambdaIntegration("ProfielIntegratie", profiel),
        )

    def _avond(self, omgeving: Omgeving, tabellen: Mapping[str, dynamodb.Table]) -> None:
        """De avond in beheer, en de taken die hem openen en sluiten. Zie het bouwplan voor de avond, deel 1.

        Elke functie krijgt alleen de acties die hij uitvoert, op alleen zijn eigen tabellen. Een transactie vraagt
        per stap het recht van die stap: PutItem, UpdateItem of ConditionCheckItem.
        """
        # De taak: opent de avond op openVan, sluit hem op openTot (UpdateItem op lijsten) en zet bij een avond die
        # vanzelf loopt een wijn op tafel op zijn tijd: de avond en de wijn lezen (GetItem), en de transactie van Op
        # tafel (ConditionCheckItem op lijsten, UpdateItem op wijnen, PutItem op feed). Niets anders.
        taak = self._functie(
            "Taak",
            "wijnclub.handlers.taak.handler",
            {
                "TABEL_LIJSTEN": tabellen["lijsten"].table_name,
                "TABEL_WIJNEN": tabellen["wijnen"].table_name,
                "TABEL_FEED": tabellen["feed"].table_name,
            },
        )
        tabellen["lijsten"].grant(taak, "dynamodb:UpdateItem", "dynamodb:GetItem", "dynamodb:ConditionCheckItem")
        tabellen["wijnen"].grant(taak, "dynamodb:GetItem", "dynamodb:UpdateItem")
        tabellen["feed"].grant(taak, "dynamodb:PutItem")

        # Eén schemagroep per omgeving, en één rol die alleen deze ene functie mag aanroepen.
        groepnaam = "wijnclub-{}".format(omgeving.naam)
        scheduler.CfnScheduleGroup(self, "Taken", name=groepnaam)
        rol = iam.Role(
            self,
            "TakenRol",
            assumed_by=iam.ServicePrincipal(
                "scheduler.amazonaws.com", conditions={"StringEquals": {"aws:SourceAccount": self.account}}
            ),
            description="EventBridge Scheduler roept de functie Taak aan",
        )
        rol.add_to_policy(iam.PolicyStatement(actions=["lambda:InvokeFunction"], resources=[taak.function_arn]))
        schemas = "arn:{}:scheduler:{}:{}:schedule/{}/l-*".format(self.partition, self.region, self.account, groepnaam)

        lijsten = self._functie(
            "BeheerLijsten",
            "wijnclub.handlers.beheer_lijsten.handler",
            {
                "TABEL_LIJSTEN": tabellen["lijsten"].table_name,
                "TABEL_WIJNEN": tabellen["wijnen"].table_name,
                "TABEL_FEED": tabellen["feed"].table_name,
                "TABEL_BESTELLINGEN": tabellen["bestellingen"].table_name,
                "TAKEN_GROEP": groepnaam,
                "TAKEN_DOEL": taak.function_arn,
                "TAKEN_ROL": rol.role_arn,
            },
        )
        tabellen["lijsten"].grant_read_data(lijsten)
        tabellen["lijsten"].grant(lijsten, "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:ConditionCheckItem")
        tabellen["wijnen"].grant_read_data(lijsten)
        # "Ik doe het zelf" wist opTafelGepland van de wijnen in dezelfde transactie als de avond.
        tabellen["wijnen"].grant(lijsten, "dynamodb:UpdateItem")
        tabellen["feed"].grant(lijsten, "dynamodb:PutItem")
        # De tellers per avond: de bestellingen van die avond, via lijst-index.
        tabellen["bestellingen"].grant(lijsten, "dynamodb:Query")
        # Taken aanmaken en bijwerken, alleen in de eigen groep, en alleen de eigen rol doorgeven aan Scheduler.
        self._mag_taken_zetten(lijsten, schemas, rol)

        wijnen = self._functie(
            "BeheerWijnen",
            "wijnclub.handlers.beheer_wijnen.handler",
            {
                "TABEL_LIJSTEN": tabellen["lijsten"].table_name,
                "TABEL_WIJNEN": tabellen["wijnen"].table_name,
                "TABEL_FEED": tabellen["feed"].table_name,
                "TAKEN_GROEP": groepnaam,
                "TAKEN_DOEL": taak.function_arn,
                "TAKEN_ROL": rol.role_arn,
            },
        )
        # Een tijd op een wijn van een avond die vanzelf loopt, zet of verschuift de taak tafel: dezelfde rechten op
        # taken als BeheerLijsten (aanmaken en bijwerken in de eigen groep, alleen de eigen rol doorgeven).
        self._mag_taken_zetten(wijnen, schemas, rol)
        tabellen["lijsten"].grant(wijnen, "dynamodb:GetItem", "dynamodb:ConditionCheckItem")
        tabellen["wijnen"].grant_read_data(wijnen)
        tabellen["wijnen"].grant(wijnen, "dynamodb:PutItem", "dynamodb:UpdateItem")
        tabellen["feed"].grant(wijnen, "dynamodb:PutItem")

        # Eén integratie per functie; elke route vraagt een token, zoals de standaard van de API.
        integratie_lijsten = HttpLambdaIntegration("BeheerLijstenIntegratie", lijsten)
        integratie_wijnen = HttpLambdaIntegration("BeheerWijnenIntegratie", wijnen)
        for pad, methode, integratie in (
            ("/api/beheer/lijsten", apigwv2.HttpMethod.GET, integratie_lijsten),
            ("/api/beheer/lijsten", apigwv2.HttpMethod.POST, integratie_lijsten),
            ("/api/beheer/lijsten/{lijstId}", apigwv2.HttpMethod.GET, integratie_lijsten),
            ("/api/beheer/lijsten/{lijstId}", apigwv2.HttpMethod.PUT, integratie_lijsten),
            ("/api/beheer/lijsten/{lijstId}/feed", apigwv2.HttpMethod.POST, integratie_lijsten),
            ("/api/beheer/wijnen", apigwv2.HttpMethod.POST, integratie_wijnen),
            ("/api/beheer/wijnen/{wijnId}", apigwv2.HttpMethod.PUT, integratie_wijnen),
            ("/api/beheer/wijnen/{wijnId}/op-tafel", apigwv2.HttpMethod.POST, integratie_wijnen),
        ):
            self.api.add_routes(path=pad, methods=[methode], integration=integratie)

    @staticmethod
    def _mag_taken_zetten(functie: lambda_.Function, schemas: str, rol: iam.Role) -> None:
        """Taken aanmaken en bijwerken, alleen in de eigen groep, en alleen de eigen rol doorgeven aan Scheduler.
        Verwijderen mag niet: een taak waarvan de voorwaarde niet klopt, doet niets."""
        functie.add_to_role_policy(
            iam.PolicyStatement(actions=["scheduler:CreateSchedule", "scheduler:UpdateSchedule"], resources=[schemas])
        )
        functie.add_to_role_policy(
            iam.PolicyStatement(
                actions=["iam:PassRole"],
                resources=[rol.role_arn],
                conditions={"StringEquals": {"iam:PassedToService": "scheduler.amazonaws.com"}},
            )
        )

    def _bestellen(self, omgeving: Omgeving, tabellen: Mapping[str, dynamodb.Table], stage: apigwv2.HttpStage) -> None:
        """Bestellen en betalen, de melding van Mollie en de taak voor verlopen. Zie het bouwplan voor de avond, deel 2.

        Alleen de vier functies die Mollie aanroepen, mogen het geheim lezen; alleen de twee die een betaling starten
        (bestellen en betalen) ook de SSM-parameter met het adres van de site. Beide op naam.
        Elke functie krijgt alleen de acties die hij uitvoert, op alleen zijn eigen tabellen.
        """
        geheim = secretsmanager.Secret.from_secret_name_v2(self, "MollieGeheim", omgeving.mollie_geheim)
        parameter = "arn:{}:ssm:{}:{}:parameter{}".format(self.partition, self.region, self.account, omgeving.site_adres_parameter)

        def naam(*tabelnamen: str) -> Dict[str, str]:
            return {"TABEL_{}".format(t.upper()): tabellen[t].table_name for t in tabelnamen}

        def met_mollie(functie: lambda_.Function, *, start: bool = False) -> None:
            geheim.grant_read(functie)
            if start:
                functie.add_to_role_policy(iam.PolicyStatement(actions=["ssm:GetParameter"], resources=[parameter]))

        mollie_variabelen = {"MOLLIE_GEHEIM": omgeving.mollie_geheim, "OMGEVING": omgeving.naam}
        # Wie een betaling start, kent ook het adres van de site (redirectUrl) en van de API (webhookUrl).
        start_variabelen = {
            **mollie_variabelen,
            "SITE_ADRES_PARAMETER": omgeving.site_adres_parameter,
            "API_DOMEIN": self.domein,
        }
        betaal_tabellen = ("lijsten", "wijnen", "bestellingen", "betalingen", "feed", "tijdlijn")

        bestellen = self._functie(
            "Bestellen", "wijnclub.handlers.bestellen.handler", {**naam("leden", *betaal_tabellen), **start_variabelen}
        )
        tabellen["leden"].grant(bestellen, "dynamodb:GetItem", "dynamodb:UpdateItem")
        tabellen["lijsten"].grant(bestellen, "dynamodb:Query", "dynamodb:ConditionCheckItem")
        tabellen["wijnen"].grant(bestellen, "dynamodb:GetItem", "dynamodb:UpdateItem")
        tabellen["bestellingen"].grant(bestellen, "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem")
        tabellen["betalingen"].grant(bestellen, "dynamodb:PutItem")
        tabellen["feed"].grant(bestellen, "dynamodb:PutItem")
        tabellen["tijdlijn"].grant(bestellen, "dynamodb:PutItem")
        met_mollie(bestellen, start=True)

        betalen = self._functie(
            "Betalen", "wijnclub.handlers.betalen.handler", {**naam("bestellingen", "betalingen", "tijdlijn"), **start_variabelen}
        )
        tabellen["bestellingen"].grant(betalen, "dynamodb:GetItem", "dynamodb:UpdateItem")
        tabellen["betalingen"].grant(betalen, "dynamodb:PutItem")
        tabellen["tijdlijn"].grant(betalen, "dynamodb:PutItem")
        met_mollie(betalen, start=True)

        # De melding: haalt de status op bij Mollie en zet de bestelling op betaald, met de feed.
        melding = self._functie(
            "MollieMelding", "wijnclub.handlers.mollie_melding.handler",
            {**naam("wijnen", "bestellingen", "betalingen", "feed", "tijdlijn"), **mollie_variabelen},
        )
        tabellen["wijnen"].grant(melding, "dynamodb:GetItem")
        tabellen["bestellingen"].grant(melding, "dynamodb:GetItem", "dynamodb:UpdateItem")
        tabellen["betalingen"].grant(melding, "dynamodb:GetItem")
        tabellen["feed"].grant(melding, "dynamodb:PutItem")
        tabellen["tijdlijn"].grant(melding, "dynamodb:PutItem")
        met_mollie(melding)

        # De taak voor verlopen: elke minuut, met tijd voor een paar aanroepen naar Mollie per bon.
        verlopen = self._functie(
            "Verlopen", "wijnclub.handlers.verlopen.handler",
            {**naam("lijsten", "wijnen", "bestellingen", "feed", "tijdlijn"), **mollie_variabelen},
            tijdslimiet=Duration.seconds(60),
        )
        tabellen["lijsten"].grant(verlopen, "dynamodb:GetItem")
        tabellen["wijnen"].grant(verlopen, "dynamodb:GetItem", "dynamodb:UpdateItem")
        tabellen["bestellingen"].grant(verlopen, "dynamodb:GetItem", "dynamodb:Query", "dynamodb:UpdateItem")
        tabellen["feed"].grant(verlopen, "dynamodb:PutItem")
        tabellen["tijdlijn"].grant(verlopen, "dynamodb:PutItem")
        met_mollie(verlopen)

        # Je bestellingen: alleen lezen, en terug-van-betalen in de tijdlijn. Geen Mollie.
        bestellingen = self._functie(
            "Bestellingen", "wijnclub.handlers.bestellingen.handler", naam("lijsten", "bestellingen", "tijdlijn")
        )
        tabellen["lijsten"].grant(bestellingen, "dynamodb:Query")
        tabellen["bestellingen"].grant(bestellingen, "dynamodb:GetItem", "dynamodb:Query")
        tabellen["tijdlijn"].grant(bestellingen, "dynamodb:Query", "dynamodb:PutItem")

        # De vaste taak voor verlopen, in de schemagroep van de omgeving, met een eigen rol die alleen deze functie
        # mag aanroepen.
        rol = iam.Role(
            self,
            "VerlopenRol",
            assumed_by=iam.ServicePrincipal(
                "scheduler.amazonaws.com", conditions={"StringEquals": {"aws:SourceAccount": self.account}}
            ),
            description="De vaste taak roept elke minuut de functie Verlopen aan",
        )
        rol.add_to_policy(iam.PolicyStatement(actions=["lambda:InvokeFunction"], resources=[verlopen.function_arn]))
        taak = scheduler.CfnSchedule(
            self,
            "VerlopenTaak",
            name="verlopen",
            group_name="wijnclub-{}".format(omgeving.naam),
            schedule_expression="rate(1 minute)",
            flexible_time_window=scheduler.CfnSchedule.FlexibleTimeWindowProperty(mode="OFF"),
            target=scheduler.CfnSchedule.TargetProperty(
                arn=verlopen.function_arn,
                role_arn=rol.role_arn,
                retry_policy=scheduler.CfnSchedule.RetryPolicyProperty(maximum_retry_attempts=0),
            ),
        )
        taak.node.add_dependency(self.node.find_child("Taken"))

        for pad, methode, functie in (
            ("/api/bestellingen", apigwv2.HttpMethod.POST, bestellen),
            ("/api/mijn/betalingen", apigwv2.HttpMethod.POST, betalen),
        ):
            integratie = HttpLambdaIntegration("{}Integratie".format(functie.node.id), functie)
            self.api.add_routes(path=pad, methods=[methode], integration=integratie)
        integratie = HttpLambdaIntegration("BestellingenIntegratie", bestellingen)
        for pad, methode in (
            ("/api/bestellingen/{id}", apigwv2.HttpMethod.GET),
            ("/api/bestellingen/{id}/terug", apigwv2.HttpMethod.POST),
            ("/api/mijn/bestellingen", apigwv2.HttpMethod.GET),
        ):
            self.api.add_routes(path=pad, methods=[methode], integration=integratie)

        # De melding van Mollie: de enige route zonder token (punt C2). Mollie ondertekent hem niet; de functie
        # vertrouwt de inhoud niet en haalt de status zelf op. Een eigen, lage grens op de route.
        melding_routes = self.api.add_routes(
            path=MELDING_PAD,
            methods=[apigwv2.HttpMethod.POST],
            integration=HttpLambdaIntegration("MollieMeldingIntegratie", melding),
            authorizer=apigwv2.HttpNoneAuthorizer(),
        )
        # De RouteSettings hieronder noemen de route bij naam. Zonder deze afhankelijkheid werkt CloudFormation de
        # stage soms bij voordat de route bestaat, en dan faalt de uitrol (en het terugdraaien) van de API-stack.
        for route in melding_routes:
            stage.node.add_dependency(route)
        cfn_stage = stage.node.default_child
        assert isinstance(cfn_stage, apigwv2.CfnStage)
        cfn_stage.add_property_override(
            "RouteSettings",
            {"POST " + MELDING_PAD: {"ThrottlingRateLimit": MELDING_GRENS, "ThrottlingBurstLimit": MELDING_PIEK}},
        )

    def _modelrechten(self, omgeving: Omgeving, taalmodel: str) -> List[iam.PolicyStatement]:
        """Alleen bedrock:InvokeModel, in twee delen zoals Bedrock dat voor een profiel per gebied vraagt:
        het profiel zelf, en het model erachter in elke regio van het profiel, maar alleen via dat profiel.
        """
        profiel = "arn:{}:bedrock:{}:{}:inference-profile/{}".format(
            self.partition, self.region, self.account, taalmodel
        )
        return [
            iam.PolicyStatement(actions=["bedrock:InvokeModel"], resources=[profiel]),
            iam.PolicyStatement(
                actions=["bedrock:InvokeModel"],
                resources=[
                    "arn:{}:bedrock:{}::foundation-model/{}".format(self.partition, regio, basis(taalmodel))
                    for regio in omgeving.taalmodel_regios
                ],
                conditions={"StringEquals": {"bedrock:InferenceProfileArn": profiel}},
            ),
        ]

    def _functie(
        self,
        naam: str,
        handler: str,
        omgevingsvariabelen: Dict[str, str],
        *,
        tijdslimiet: Optional[Duration] = None,
        geheugen: int = 256,
    ) -> lambda_.Function:
        return lambda_.Function(
            self,
            naam,
            runtime=lambda_.Runtime.PYTHON_3_15,
            architecture=lambda_.Architecture.ARM_64,
            handler=handler,
            code=self._code,
            memory_size=geheugen,
            timeout=tijdslimiet or Duration.seconds(10),
            environment=omgevingsvariabelen,
            log_group=logs.LogGroup(
                self,
                "{}Logboek".format(naam),
                retention=logs.RetentionDays.ONE_MONTH,
                removal_policy=RemovalPolicy.DESTROY,
            ),
        )
