"""De web-app op S3 achter CloudFront, met de API onder /api/* op hetzelfde adres, en de bucket voor uploads."""
from __future__ import annotations

from pathlib import Path

from aws_cdk import CfnOutput, Duration, RemovalPolicy, Stack
from aws_cdk import aws_cloudfront as cloudfront
from aws_cdk import aws_cloudfront_origins as origins
from aws_cdk import aws_cognito as cognito
from aws_cdk import aws_s3 as s3
from aws_cdk import aws_s3_deployment as s3deploy
from aws_cdk import aws_ssm as ssm
from constructs import Construct

from .config import Omgeving
from .config import uploads_adres as uploads_adres_van
from .headers import PERMISSIONS_POLICY, csp

# De gebouwde web-app: npm run build in app/ schrijft naar app/dist.
WEB = Path(__file__).resolve().parents[2] / "app" / "dist"


class WebStack(Stack):
    def __init__(
        self,
        scope: Construct,
        construct_id: str,
        *,
        omgeving: Omgeving,
        api_domein: str,
        user_pool: cognito.UserPool,
        user_pool_client: cognito.UserPoolClient,
        web_map: Path = WEB,
        **kwargs,
    ) -> None:
        super().__init__(scope, construct_id, **kwargs)

        if not (web_map / "index.html").is_file():
            raise FileNotFoundError(
                "De web-app is nog niet gebouwd: {} ontbreekt. Draai eerst: "
                "cd app && npm ci && npm run build".format(web_map / "index.html")
            )

        # De bucket is niet publiek: alleen CloudFront mag erbij.
        bucket = s3.Bucket(
            self,
            "Bestanden",
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            encryption=s3.BucketEncryption.S3_MANAGED,
            enforce_ssl=True,
            removal_policy=RemovalPolicy.RETAIN if omgeving.is_prod else RemovalPolicy.DESTROY,
            auto_delete_objects=not omgeving.is_prod,
        )

        # De foto's die Marc uploadt (punt C4 in docs/beveiliging.md). Een eigen bucket: de uitrol hieronder ruimt
        # in de bucket van de web-app alles op wat niet in de build staat. Niet publiek, alleen via HTTPS, en
        # serveert niets. De naam is vast (config.uploads_bucket), zodat de functies in de API-stack hem kennen.
        uploads_naam = omgeving.uploads_bucket(self.account)
        self.uploads = s3.Bucket(
            self,
            "Uploads",
            bucket_name=uploads_naam,
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            encryption=s3.BucketEncryption.S3_MANAGED,
            enforce_ssl=True,
            object_ownership=s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
            # Een upload verdwijnt na 7 dagen, tenzij een wijn hem eerder overneemt.
            lifecycle_rules=[s3.LifecycleRule(id="uploads-7-dagen", prefix="uploads/", expiration=Duration.days(7))],
            removal_policy=RemovalPolicy.RETAIN if omgeving.is_prod else RemovalPolicy.DESTROY,
            auto_delete_objects=not omgeving.is_prod,
        )
        uploads_adres = uploads_adres_van(uploads_naam, omgeving.regio)

        # B6: de beveiligingsheaders van SECURITY_HEADERS, plus een strenge CSP en een Permissions-Policy.
        # Op de web-app én op /api/*. De CSP staat in headers.py, zodat de browsertests dezelfde gebruiken.
        headers = cloudfront.ResponseHeadersPolicy(
            self,
            "Headers",
            response_headers_policy_name="wijnclub-{}-headers".format(omgeving.naam),
            comment="Wijnclub {}: beveiligingsheaders met CSP".format(omgeving.naam),
            security_headers_behavior=cloudfront.ResponseSecurityHeadersBehavior(
                content_security_policy=cloudfront.ResponseHeadersContentSecurityPolicy(
                    # De web-app stuurt een foto rechtstreeks naar de bucket voor uploads, met een ondertekende POST.
                    content_security_policy=csp(omgeving.regio, [uploads_adres]), override=True
                ),
                content_type_options=cloudfront.ResponseHeadersContentTypeOptions(override=True),
                frame_options=cloudfront.ResponseHeadersFrameOptions(
                    frame_option=cloudfront.HeadersFrameOption.DENY, override=True
                ),
                referrer_policy=cloudfront.ResponseHeadersReferrerPolicy(
                    referrer_policy=cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN, override=True
                ),
                strict_transport_security=cloudfront.ResponseHeadersStrictTransportSecurity(
                    access_control_max_age=Duration.days(365), override=True
                ),
                xss_protection=cloudfront.ResponseHeadersXSSProtection(protection=True, mode_block=True, override=True),
            ),
            custom_headers_behavior=cloudfront.ResponseCustomHeadersBehavior(
                custom_headers=[
                    cloudfront.ResponseCustomHeader(
                        header="Permissions-Policy", value=PERMISSIONS_POLICY, override=True
                    )
                ]
            ),
        )

        self.distributie = cloudfront.Distribution(
            self,
            "Distributie",
            comment="Wijnclub {}".format(omgeving.naam),
            default_root_object="index.html",
            default_behavior=cloudfront.BehaviorOptions(
                origin=origins.S3BucketOrigin.with_origin_access_control(bucket),
                viewer_protocol_policy=cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
                response_headers_policy=headers,
            ),
            additional_behaviors={
                # Geen eigen foutpagina's op deze distributie: die zouden ook
                # de foutantwoorden van de API vervangen.
                "/api/*": cloudfront.BehaviorOptions(
                    origin=origins.HttpOrigin(api_domein),
                    allowed_methods=cloudfront.AllowedMethods.ALLOW_ALL,
                    cache_policy=cloudfront.CachePolicy.CACHING_DISABLED,
                    origin_request_policy=cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
                    viewer_protocol_policy=cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
                    response_headers_policy=headers,
                )
            },
            minimum_protocol_version=cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
            http_version=cloudfront.HttpVersion.HTTP2_AND_3,
            price_class=cloudfront.PriceClass.PRICE_CLASS_100,
        )

        # CORS: alleen POST, alleen vanaf het adres van de site. Nooit "*". De browser stuurt bij een POST met
        # FormData geen eigen headers, dus er zijn geen toegestane headers nodig.
        self.uploads.add_cors_rule(
            allowed_methods=[s3.HttpMethods.POST],
            allowed_origins=["https://{}".format(self.distributie.distribution_domain_name)],
            max_age=3000,
        )

        s3deploy.BucketDeployment(
            self,
            "Uitrol",
            destination_bucket=bucket,
            sources=[
                s3deploy.Source.asset(str(web_map)),
                # Wat de web-app nodig heeft om in te loggen. Dit zijn geen geheimen.
                s3deploy.Source.json_data(
                    "config.json",
                    {
                        "regio": omgeving.regio,
                        "userPoolId": user_pool.user_pool_id,
                        "clientId": user_pool_client.user_pool_client_id,
                        "api": "/api",
                        # Standaard uit: dan blijft het prototype met voorbeeldgegevens. Zie config.Omgeving.api_aan.
                        "apiAan": omgeving.api_aan,
                    },
                ),
            ],
            distribution=self.distributie,
            distribution_paths=["/*"],
        )

        CfnOutput(self, "Adres", value="https://{}".format(self.distributie.distribution_domain_name))
        # Het adres van de site voor functies die het in een link zetten, zoals de uitnodiging van een lid. Geen geheim.
        ssm.StringParameter(
            self,
            "SiteAdres",
            parameter_name=omgeving.site_adres_parameter,
            string_value="https://{}".format(self.distributie.distribution_domain_name),
            description="Het adres van de web-app van de wijnclub",
        )
