"""Controleert wat de stacks opleveren, zonder iets uit te rollen."""
import json
from pathlib import Path

import aws_cdk as cdk
import pytest
from aws_cdk.assertions import Annotations, Match, Template

from wijnclub_infra import config, nag, opbouw

VLAGGEN = {
    sleutel: waarde
    for sleutel, waarde in json.loads((Path(__file__).resolve().parents[2] / "infra" / "cdk.json").read_text())["context"].items()
    if sleutel.startswith("@")
}


def stacks(naam, web_map, met_nag=False):
    # Dezelfde instellingen als een echte synthese, zodat de test hetzelfde bouwt.
    app = cdk.App(context=VLAGGEN)
    if met_nag:
        nag.controleer(app)
    omgeving = config.Omgeving(naam=naam, regio="eu-west-1", afzender_email="noreply@voorbeeld.nl")
    return opbouw.bouw(app, omgeving, web_map)


def sjablonen(naam, web_map):
    return {deel: Template.from_stack(stack) for deel, stack in stacks(naam, web_map).items()}


@pytest.fixture(scope="module")
def web_map(tmp_path_factory):
    # Een nep-build, zodat de tests niet afhangen van npm run build.
    map_ = tmp_path_factory.mktemp("dist")
    (map_ / "index.html").write_text("<!doctype html>")
    return map_


@pytest.fixture(scope="module")
def test(web_map):
    return sjablonen("test", web_map)


@pytest.fixture(scope="module")
def prod(web_map):
    return sjablonen("prod", web_map)


def test_negen_tabellen_met_betalen_naar_gebruik_en_herstel(test):
    tabellen = test["data"].find_resources("AWS::DynamoDB::Table")
    assert len(tabellen) == 9
    for tabel in tabellen.values():
        eigenschappen = tabel["Properties"]
        assert eigenschappen["BillingMode"] == "PAY_PER_REQUEST"
        assert eigenschappen["PointInTimeRecoverySpecification"]["PointInTimeRecoveryEnabled"] is True


def test_indexen_uit_de_bouwspecificatie(test):
    namen = sorted(
        index["IndexName"]
        for tabel in test["data"].find_resources("AWS::DynamoDB::Table").values()
        for index in tabel["Properties"].get("GlobalSecondaryIndexes", [])
    )
    assert namen == [
        "betaal-index", "bieding-index", "lid-index", "lid-index", "lijst-index", "lijst-index", "status-index",
    ]


def _sleutels(schema):
    return [veld["AttributeName"] for veld in sorted(schema, key=lambda v: v["KeyType"] != "HASH")]


# Een andere sleutel betekent een nieuwe, lege tabel. In prod blijft de oude met de gegevens als wees
# staan; in test is hij weg. Tabellen worden alleen uitgebreid. Zie "Tabellen en sleutels" in de bouwspecificatie.
SLEUTELS = {
    ("leden",): ["lidId"],
    ("lijsten",): ["lijstId"],
    ("lijsten", "status-index"): ["status", "openTot"],
    ("wijnen",): ["wijnId"],
    ("wijnen", "lijst-index"): ["lijstId", "volgorde"],
    ("wijnen", "bieding-index"): ["biedingStatus", "eindtijd"],
    ("biedingen",): ["wijnId", "tijdstipLid"],
    ("biedingen", "lid-index"): ["lidId", "tijdstip"],
    ("bestellingen",): ["bestellingId"],
    ("bestellingen", "lid-index"): ["lidId", "aangemaakt"],
    ("bestellingen", "lijst-index"): ["lijstId", "aangemaakt"],
    ("bestellingen", "betaal-index"): ["status", "betaalVoor"],
    ("betalingen",): ["mollieBetalingId"],
    ("tellers",): ["tellerId"],
    ("feed",): ["lijstId", "tijdstipId"],
    ("tijdlijn",): ["bestellingId", "tijdstipId"],
}


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_sleutels_van_elke_tabel_en_index_veranderen_niet(naam, test, prod):
    gevonden = {}
    for logisch_id, tabel in {"test": test, "prod": prod}[naam]["data"].find_resources("AWS::DynamoDB::Table").items():
        eigenschappen = tabel["Properties"]
        # De logische id begint met de naam van de tabel: Leden..., Wijnen...
        tabelnaam = next(t for (t, *_) in sorted(SLEUTELS, key=lambda s: -len(s[0])) if logisch_id.lower().startswith(t))
        gevonden[(tabelnaam,)] = _sleutels(eigenschappen["KeySchema"])
        for index in eigenschappen.get("GlobalSecondaryIndexes", []):
            gevonden[(tabelnaam, index["IndexName"])] = _sleutels(index["KeySchema"])
            assert index["Projection"] == {"ProjectionType": "ALL"}
    assert gevonden == SLEUTELS


def test_open_bestellingen_zijn_te_vinden_op_betaalvoor(test):
    # De taak voor verlopen zoekt open bestellingen waarvan betaalVoor voorbij is.
    test["data"].has_resource_properties(
        "AWS::DynamoDB::Table",
        {
            "KeySchema": [{"AttributeName": "bestellingId", "KeyType": "HASH"}],
            "GlobalSecondaryIndexes": Match.array_with([
                Match.object_like({
                    "IndexName": "betaal-index",
                    "KeySchema": [
                        {"AttributeName": "status", "KeyType": "HASH"},
                        {"AttributeName": "betaalVoor", "KeyType": "RANGE"},
                    ],
                })
            ]),
        },
    )


def test_tabellen_blijven_staan_in_prod_en_verdwijnen_in_test(test, prod):
    for tabel in prod["data"].find_resources("AWS::DynamoDB::Table").values():
        assert tabel["DeletionPolicy"] == "Retain"
        assert tabel["Properties"]["DeletionProtectionEnabled"] is True
    for tabel in test["data"].find_resources("AWS::DynamoDB::Table").values():
        assert tabel["DeletionPolicy"] == "Delete"


def test_inloggen_alleen_op_uitnodiging_met_code_per_email(test):
    test["inloggen"].has_resource_properties(
        "AWS::Cognito::UserPool",
        {
            "AdminCreateUserConfig": {"AllowAdminCreateUserOnly": True},
            "UserPoolTier": "ESSENTIALS",
            "Policies": {"SignInPolicy": {"AllowedFirstAuthFactors": Match.array_with(["EMAIL_OTP"])}},
            "EmailConfiguration": {"EmailSendingAccount": "DEVELOPER", "From": Match.string_like_regexp("noreply@voorbeeld.nl")},
        },
    )
    test["inloggen"].has_resource_properties(
        "AWS::Cognito::UserPoolClient",
        {"ExplicitAuthFlows": Match.array_with(["ALLOW_USER_AUTH"]), "GenerateSecret": False},
    )
    test["inloggen"].has_resource_properties("AWS::Cognito::UserPoolGroup", {"GroupName": "beheer"})


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_client_kent_alleen_user_auth_zonder_oauth(naam, test, prod):
    """B2: geen OAuth-stromen. Alleen USER_AUTH; met rotatie valt REFRESH_TOKEN_AUTH weg."""
    clients = (test if naam == "test" else prod)["inloggen"].find_resources("AWS::Cognito::UserPoolClient")
    assert len(clients) == 1
    client = next(iter(clients.values()))["Properties"]
    assert client["ExplicitAuthFlows"] == ["ALLOW_USER_AUTH"]
    assert client["AllowedOAuthFlowsUserPoolClient"] is False
    for veld in ("AllowedOAuthFlows", "AllowedOAuthScopes", "CallbackURLs", "LogoutURLs"):
        assert veld not in client, veld
    # Alleen de pool zelf; geen inloggen via een andere partij.
    assert client.get("SupportedIdentityProviders", ["COGNITO"]) == ["COGNITO"]
    assert client["PreventUserExistenceErrors"] == "ENABLED"
    assert client["EnableTokenRevocation"] is True
    assert client["GenerateSecret"] is False
    assert client["RefreshTokenRotation"] == {"Feature": "ENABLED", "RetryGracePeriodSeconds": 30}
    # Een uur voor het access- en id-token, een jaar voor het refresh-token.
    assert client["AccessTokenValidity"] == 60
    assert client["IdTokenValidity"] == 60
    assert client["RefreshTokenValidity"] == 365 * 24 * 60
    assert client["TokenValidityUnits"] == {"AccessToken": "minutes", "IdToken": "minutes", "RefreshToken": "minutes"}


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_eerste_factoren_en_wachtwoordbeleid(naam, test, prod):
    """B1: Cognito laat een pool zonder PASSWORD niet toe. Dus: alleen PASSWORD en EMAIL_OTP, zelf aanmelden uit,
    en een wachtwoordbeleid dat niemand per ongeluk haalt. Leden krijgen geen wachtwoord."""
    pools = (test if naam == "test" else prod)["inloggen"].find_resources("AWS::Cognito::UserPool")
    pool = next(iter(pools.values()))["Properties"]
    assert pool["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"] is True
    assert sorted(pool["Policies"]["SignInPolicy"]["AllowedFirstAuthFactors"]) == ["EMAIL_OTP", "PASSWORD"]
    wachtwoord = pool["Policies"]["PasswordPolicy"]
    assert wachtwoord["MinimumLength"] == 32
    assert all(wachtwoord[v] is True for v in ("RequireLowercase", "RequireUppercase", "RequireNumbers", "RequireSymbols"))
    assert wachtwoord["TemporaryPasswordValidityDays"] == 1
    assert pool["MfaConfiguration"] == "OFF"


def test_een_pool_zonder_wachtwoord_als_eerste_factor_kan_niet():
    """Legt vast waarom B1 een wachtwoord laat staan. Verandert dit, dan kan PASSWORD uit de lijst."""
    from aws_cdk import aws_cognito as cognito

    stack = cdk.Stack(cdk.App())
    with pytest.raises(Exception, match="password authentication cannot be disabled"):
        cognito.UserPool(
            stack,
            "Pool",
            feature_plan=cognito.FeaturePlan.ESSENTIALS,
            sign_in_policy=cognito.SignInPolicy(
                allowed_first_auth_factors=cognito.AllowedFirstAuthFactors(password=False, email_otp=True)
            ),
        )


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_csp_op_de_web_app_en_op_de_api(naam, test, prod):
    """B6: één eigen headerbeleid, op het standaardgedrag én op /api/*, met een CSP zonder unsafe-."""
    web = (test if naam == "test" else prod)["web"]
    beleid = web.find_resources("AWS::CloudFront::ResponseHeadersPolicy")
    assert len(beleid) == 1
    sleutel, inhoud = next(iter(beleid.items()))
    config = inhoud["Properties"]["ResponseHeadersPolicyConfig"]
    # De CSP noemt de bucket voor uploads, met het accountnummer als verwijzing: in het sjabloon een Fn::Join.
    csp = _arn(config["SecurityHeadersConfig"]["ContentSecurityPolicy"]["ContentSecurityPolicy"])
    assert "unsafe-" not in csp
    regels = dict(regel.split(" ", 1) for regel in csp.split("; "))
    assert regels["default-src"] == "'self'"
    assert regels["script-src"] == "'self'"
    assert regels["style-src"] == "'self'"
    assert regels["img-src"] == "'self' blob: data:"
    assert regels["connect-src"] == (
        "'self' https://cognito-idp.eu-west-1.amazonaws.com "
        "https://wijnclub-{}-uploads-<AWS::AccountId>-eu-west-1.s3.eu-west-1.amazonaws.com".format(naam)
    )
    assert regels["frame-ancestors"] == "'none'"
    assert regels["base-uri"] == "'self'"
    assert regels["form-action"] == "'self'"
    headers = {h["Header"]: h["Value"] for h in config["CustomHeadersConfig"]["Items"]}
    assert "camera=(self)" in headers["Permissions-Policy"]
    assert "microphone=(self)" in headers["Permissions-Policy"]
    assert "geolocation=()" in headers["Permissions-Policy"]
    distributie = next(iter(web.find_resources("AWS::CloudFront::Distribution").values()))["Properties"]["DistributionConfig"]
    gedragingen = [distributie["DefaultCacheBehavior"], *distributie["CacheBehaviors"]]
    assert len(gedragingen) == 2
    for gedrag in gedragingen:
        assert gedrag["ResponseHeadersPolicyId"] == {"Ref": sleutel}


def test_de_vlag_api_aan_staat_standaard_uit():
    def vlag(context):
        app = cdk.App(context={"afzender_email": "noreply@voorbeeld.nl", **context})
        return config.laad(app).api_aan

    assert vlag({}) is False
    assert vlag({"api_aan": "false"}) is False
    assert vlag({"api_aan": "true"}) is True


def test_aanbod_vraagt_een_token(test):
    test["api"].has_resource_properties(
        "AWS::ApiGatewayV2::Route", {"RouteKey": "GET /api/aanbod", "AuthorizationType": "JWT"}
    )
    test["api"].has_resource_properties("AWS::ApiGatewayV2::Authorizer", {"AuthorizerType": "JWT"})


def test_api_is_begrensd(test):
    test["api"].has_resource_properties(
        "AWS::ApiGatewayV2::Stage",
        {"DefaultRouteSettings": {"ThrottlingRateLimit": 50, "ThrottlingBurstLimit": 100}},
    )


def test_functie_draait_op_python_3_15_met_logboek_van_een_maand(test):
    test["api"].has_resource_properties(
        "AWS::Lambda::Function",
        {"Runtime": "python3.15", "Handler": "wijnclub.handlers.aanbod.handler", "Architectures": ["arm64"]},
    )
    test["api"].has_resource_properties("AWS::Logs::LogGroup", {"RetentionInDays": 30})


def test_aanbod_mag_alleen_lezen(test):
    beleid = {
        naam: document for naam, document in test["api"].find_resources("AWS::IAM::Policy").items()
        if naam.startswith("Aanbod")
    }
    acties = {
        actie
        for document in beleid.values()
        for regel in document["Properties"]["PolicyDocument"]["Statement"]
        for actie in ([regel["Action"]] if isinstance(regel["Action"], str) else regel["Action"])
    }
    assert acties, "geen rechten gevonden"
    assert not any(actie.startswith(("dynamodb:Put", "dynamodb:Update", "dynamodb:Delete", "dynamodb:BatchWrite")) for actie in acties)


def test_bucket_is_niet_publiek(test):
    test["web"].has_resource_properties(
        "AWS::S3::Bucket",
        {
            "PublicAccessBlockConfiguration": {
                "BlockPublicAcls": True,
                "BlockPublicPolicy": True,
                "IgnorePublicAcls": True,
                "RestrictPublicBuckets": True,
            }
        },
    )


def test_cloudfront_stuurt_api_door_zonder_cache(test):
    test["web"].has_resource_properties(
        "AWS::CloudFront::Distribution",
        {
            "DistributionConfig": {
                "DefaultRootObject": "index.html",
                "CacheBehaviors": [Match.object_like({"PathPattern": "/api/*", "ViewerProtocolPolicy": "https-only"})],
            }
        },
    )


def test_zonder_afzender_stopt_de_opbouw_met_uitleg():
    app = cdk.App(context={"omgeving": "test", "afzender_email": ""})
    with pytest.raises(ValueError, match="afzender_email ontbreekt"):
        config.laad(app)


def test_zonder_gebouwde_web_app_stopt_de_opbouw_met_uitleg(tmp_path):
    app = cdk.App(context=VLAGGEN)
    omgeving = config.Omgeving(naam="test", regio="eu-west-1", afzender_email="noreply@voorbeeld.nl")
    with pytest.raises(FileNotFoundError, match="npm run build"):
        opbouw.bouw(app, omgeving, tmp_path)


def test_onbekende_omgeving_wordt_geweigerd():
    app = cdk.App(context={"omgeving": "acceptatie", "afzender_email": "a@b.nl"})
    with pytest.raises(ValueError, match="test of prod"):
        config.laad(app)


# ---- Het taalmodel: herkennen en teksten ----

MODELFUNCTIES = ("wijnclub.handlers.herken.handler", "wijnclub.handlers.teksten.handler")
# Het etiket gebruikt ook het model (Haiku), maar mag daarnaast foto's lezen; zie de tests onderaan.
ETIKET = "wijnclub.handlers.etiket.handler"
UPLOADS = "wijnclub.handlers.uploads.handler"


def _beleid_van(sjabloon, handler):
    """De regels in het beleid van de rol van één functie."""
    functies = sjabloon.find_resources("AWS::Lambda::Function", {"Properties": {"Handler": handler}})
    assert len(functies) == 1
    rol = next(iter(functies.values()))["Properties"]["Role"]["Fn::GetAtt"][0]
    regels = [
        regel
        for document in sjabloon.find_resources("AWS::IAM::Policy").values()
        if {"Ref": rol} in document["Properties"]["Roles"]
        for regel in document["Properties"]["PolicyDocument"]["Statement"]
    ]
    assert regels, "geen rechten gevonden voor {}".format(handler)
    return regels


def _acties(regel):
    return [regel["Action"]] if isinstance(regel["Action"], str) else regel["Action"]


PROFIEL = "eu.anthropic.claude-haiku-5-5"
PROFIEL_TEKSTEN = "eu.anthropic.claude-sonnet-5-5"
# Herkennen gebruikt Haiku, teksten Sonnet; elke functie mag alleen bij zijn eigen model.
PROFIEL_VAN = {
    "wijnclub.handlers.herken.handler": PROFIEL,
    "wijnclub.handlers.teksten.handler": PROFIEL_TEKSTEN,
}


def _bedrock(regels):
    return [regel for regel in regels if any(a.startswith("bedrock") for a in _acties(regel))]


def _arn(waarde):
    """Een ARN uit het sjabloon als tekst; de delen met Ref of Fn worden hun naam."""
    if isinstance(waarde, str):
        return waarde
    if "Fn::Join" in waarde:
        return "".join(_arn(deel) for deel in waarde["Fn::Join"][1])
    if "Ref" in waarde:
        return "<{}>".format(waarde["Ref"])
    raise AssertionError("onbekende vorm: {}".format(waarde))


def _bronnen(regel):
    bron = regel["Resource"]
    return [_arn(b) for b in (bron if isinstance(bron, list) else [bron])]


@pytest.mark.parametrize("naam", ["test", "prod"])
@pytest.mark.parametrize("handler", MODELFUNCTIES)
def test_modelfunctie_mag_alleen_het_eu_profiel_en_schrijft_alleen_in_tellers(naam, handler, test, prod):
    sjabloon = {"test": test, "prod": prod}[naam]["api"]
    regels = _beleid_van(sjabloon, handler)

    bedrock = _bedrock(regels)
    assert len(bedrock) == 2
    for regel in bedrock:
        assert _acties(regel) == ["bedrock:InvokeModel"]
        assert regel["Effect"] == "Allow"
        assert all("*" not in bron for bron in _bronnen(regel))

    profiel, modellen = sorted(bedrock, key=lambda regel: "Condition" in regel)
    eigen = PROFIEL_VAN[handler]
    assert _bronnen(profiel) == [
        "arn:aws:bedrock:eu-west-1:<AWS::AccountId>:inference-profile/" + eigen
    ]
    assert _bronnen(modellen) == [
        "arn:aws:bedrock:{}::foundation-model/{}".format(regio, config.basis(eigen))
        for regio in config.TAALMODEL_REGIOS
    ]
    voorwaarde = modellen["Condition"]["StringEquals"]["bedrock:InferenceProfileArn"]
    assert _arn(voorwaarde) == _bronnen(profiel)[0]

    schrijven = [regel for regel in regels if any(a.startswith("dynamodb:") for a in _acties(regel))]
    assert [_acties(regel) for regel in schrijven] == [["dynamodb:UpdateItem"]]
    assert "Tellers" in json.dumps(schrijven[0]["Resource"])

    alle = {actie for regel in regels for actie in _acties(regel)}
    assert alle == {"bedrock:InvokeModel", "dynamodb:UpdateItem"}


def test_alleen_de_modelfuncties_mogen_bij_bedrock(test):
    rollen = set()
    for handler in (*MODELFUNCTIES, ETIKET, OVER):
        functie = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": handler}}).values()))
        rollen.add(functie["Properties"]["Role"]["Fn::GetAtt"][0])
    for document in test["api"].find_resources("AWS::IAM::Policy").values():
        if not {rol["Ref"] for rol in document["Properties"]["Roles"]} & rollen:
            assert not _bedrock(document["Properties"]["PolicyDocument"]["Statement"])


BESTELLEN_HANDLER = "wijnclub.handlers.bestellen.handler"
BETALEN_HANDLER = "wijnclub.handlers.betalen.handler"
MOLLIEFUNCTIES = (
    "wijnclub.handlers.bestellen.handler",
    "wijnclub.handlers.betalen.handler",
    "wijnclub.handlers.mollie_melding.handler",
    "wijnclub.handlers.verlopen.handler",
)


def _rol(sjabloon, handler):
    return _functie(sjabloon, handler)["Properties"]["Role"]["Fn::GetAtt"][0]


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_alleen_de_functies_voor_mollie_lezen_het_geheim_en_er_is_geen_laag(naam, test, prod):
    sjabloon = {"test": test, "prod": prod}[naam]["api"]
    mollie_rollen = {_rol(sjabloon, handler) for handler in MOLLIEFUNCTIES}
    # Het adres van de site lezen Leden (de uitnodiging) en de twee functies die een betaling starten.
    site_rollen = {_rol(sjabloon, handler) for handler in (LEDEN, BESTELLEN_HANDLER, BETALEN_HANDLER)}
    geheim, site = set(), set()
    for document in sjabloon.find_resources("AWS::IAM::Policy").values():
        rollen = {rol["Ref"] for rol in document["Properties"]["Roles"]}
        for regel in document["Properties"]["PolicyDocument"]["Statement"]:
            if any(actie.startswith("secretsmanager:") for actie in _acties(regel)):
                geheim |= rollen
                assert set(_acties(regel)) == {"secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"}
                assert _bronnen(regel) == [
                    "arn:aws:secretsmanager:eu-west-1:<AWS::AccountId>:secret:wijnclub/{}/mollie-api-sleutel-??????".format(naam)
                ]
            elif any(actie.startswith("ssm:") for actie in _acties(regel)):
                site |= rollen
                assert _acties(regel) == ["ssm:GetParameter"]
                assert "parameter/wijnclub/{}/site-adres".format(naam) in json.dumps(regel["Resource"])
    assert geheim == mollie_rollen
    assert site == site_rollen
    assert sjabloon.find_resources("AWS::Lambda::LayerVersion") == {}
    # Het geheim zelf maakt de stack niet: Aidan zet de sleutel er met de hand in.
    assert "AWS::SecretsManager::Secret" not in json.dumps(sjabloon.to_json())


@pytest.mark.parametrize("route", ["POST /api/beheer/herken", "POST /api/beheer/teksten"])
def test_modelroutes_vragen_een_token(test, route):
    test["api"].has_resource_properties("AWS::ApiGatewayV2::Route", {"RouteKey": route, "AuthorizationType": "JWT"})


@pytest.mark.parametrize("handler", MODELFUNCTIES)
def test_modelfunctie_heeft_30_seconden_en_het_profiel_uit_het_recht(test, handler):
    functie = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": handler}}).values()))
    eigenschappen = functie["Properties"]
    assert eigenschappen["Timeout"] == 30
    assert "Layers" not in eigenschappen
    variabelen = eigenschappen["Environment"]["Variables"]
    assert set(variabelen) == {"TAALMODEL", "TABEL_TELLERS"}
    assert variabelen["TAALMODEL"] == PROFIEL_VAN[handler]
    assert variabelen["TAALMODEL"].startswith("eu.")
    profiel = sorted(_bedrock(_beleid_van(test["api"], handler)), key=lambda regel: "Condition" in regel)[0]
    assert _bronnen(profiel)[0].endswith(":inference-profile/" + variabelen["TAALMODEL"])


def test_andere_functies_houden_10_seconden_en_geen_laag(test):
    test["api"].has_resource_properties(
        "AWS::Lambda::Function",
        {"Handler": "wijnclub.handlers.aanbod.handler", "Timeout": 10, "Layers": Match.absent()},
    )


def test_tellers_vervallen_vanzelf(test, prod):
    for sjabloon in (test, prod):
        sjabloon["data"].has_resource_properties(
            "AWS::DynamoDB::Table",
            {
                "KeySchema": [{"AttributeName": "tellerId", "KeyType": "HASH"}],
                "TimeToLiveSpecification": {"AttributeName": "vervaltOp", "Enabled": True},
            },
        )


def test_taalmodel_komt_uit_de_context():
    app = cdk.App(
        context={
            "afzender_email": "a@b.nl",
            "taalmodel": "eu.anthropic.claude-sonnet-5-5",
            "taalmodel_teksten": "eu.anthropic.claude-opus-5-5",
        }
    )
    omgeving = config.laad(app)
    assert omgeving.taalmodel == "eu.anthropic.claude-sonnet-5-5"
    assert omgeving.taalmodel_teksten == "eu.anthropic.claude-opus-5-5"
    assert config.basis(omgeving.taalmodel) == "anthropic.claude-sonnet-5-5"
    standaard = config.laad(cdk.App(context={"afzender_email": "a@b.nl"}))
    assert (standaard.taalmodel, standaard.taalmodel_teksten) == (PROFIEL, PROFIEL_TEKSTEN)


def test_herkennen_mag_niet_bij_het_model_van_teksten(test):
    """Het recht van Herken noemt alleen Haiku, dat van Teksten alleen Sonnet."""
    herken = json.dumps(_bedrock(_beleid_van(test["api"], "wijnclub.handlers.herken.handler")))
    teksten = json.dumps(_bedrock(_beleid_van(test["api"], "wijnclub.handlers.teksten.handler")))
    assert "sonnet" not in herken and "haiku" in herken
    assert "haiku" not in teksten and "sonnet" in teksten


@pytest.mark.parametrize("sleutel", ["taalmodel", "taalmodel_teksten"])
@pytest.mark.parametrize("taalmodel", ["anthropic.claude-haiku-5-5", "us.anthropic.claude-haiku-5-5", "global.anthropic.claude-haiku-5-5"])
def test_een_profiel_buiten_de_eu_wordt_geweigerd(sleutel, taalmodel):
    app = cdk.App(context={"afzender_email": "a@b.nl", sleutel: taalmodel})
    with pytest.raises(ValueError, match="EU"):
        config.laad(app)


# ---- Uploads en het etiket ----

def _uploads_bucket(sjabloon):
    buckets = sjabloon["web"].find_resources("AWS::S3::Bucket", {"Properties": {"BucketName": Match.any_value()}})
    assert len(buckets) == 1
    return next(iter(buckets.values()))


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_de_bucket_voor_uploads_is_niet_publiek_eist_https_en_ruimt_op(naam, test, prod):
    sjabloon = {"test": test, "prod": prod}[naam]
    bucket = _uploads_bucket(sjabloon)["Properties"]
    assert _arn(bucket["BucketName"]) == "wijnclub-{}-uploads-<AWS::AccountId>-eu-west-1".format(naam)
    assert bucket["PublicAccessBlockConfiguration"] == {
        "BlockPublicAcls": True, "BlockPublicPolicy": True, "IgnorePublicAcls": True, "RestrictPublicBuckets": True,
    }
    assert bucket["BucketEncryption"]["ServerSideEncryptionConfiguration"][0]["ServerSideEncryptionByDefault"] == {
        "SSEAlgorithm": "AES256"
    }
    assert bucket["LifecycleConfiguration"]["Rules"] == [
        {"Id": "uploads-7-dagen", "Prefix": "uploads/", "ExpirationInDays": 7, "Status": "Enabled"}
    ]
    # Geen website: de bucket serveert niets.
    assert "WebsiteConfiguration" not in bucket
    beleid = [
        document["Properties"]["PolicyDocument"]["Statement"]
        for document in sjabloon["web"].find_resources("AWS::S3::BucketPolicy").values()
        if "Uploads" in json.dumps(document["Properties"]["Bucket"])
    ]
    assert len(beleid) == 1
    assert any(
        regel["Effect"] == "Deny" and regel["Condition"] == {"Bool": {"aws:SecureTransport": "false"}} for regel in beleid[0]
    )
    assert not any(regel["Effect"] == "Allow" and regel.get("Principal") == {"AWS": "*"} for regel in beleid[0])


def test_de_bucket_voor_uploads_blijft_staan_in_prod(test, prod):
    assert _uploads_bucket(prod)["DeletionPolicy"] == "Retain"
    assert _uploads_bucket(test)["DeletionPolicy"] == "Delete"


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_cors_staat_alleen_post_toe_vanaf_de_site(naam, test, prod):
    regels = _uploads_bucket({"test": test, "prod": prod}[naam])["Properties"]["CorsConfiguration"]["CorsRules"]
    assert len(regels) == 1
    regel = regels[0]
    assert regel["AllowedMethods"] == ["POST"]
    assert len(regel["AllowedOrigins"]) == 1
    herkomst = json.dumps(regel["AllowedOrigins"][0])
    assert "*" not in herkomst
    assert "Distributie" in herkomst and "DomainName" in herkomst
    assert "AllowedHeaders" not in regel


def _s3_regels(sjabloon, handler):
    return [regel for regel in _beleid_van(sjabloon, handler) if any(a.startswith("s3:") for a in _acties(regel))]


def test_uploads_kan_alleen_schrijven_in_uploads(test):
    regels = _s3_regels(test["api"], UPLOADS)
    assert [_acties(regel) for regel in regels] == [["s3:PutObject"]]
    assert _bronnen(regels[0]) == ["arn:aws:s3:::wijnclub-test-uploads-<AWS::AccountId>-eu-west-1/uploads/*"]
    alle = {actie for regel in _beleid_van(test["api"], UPLOADS) for actie in _acties(regel)}
    assert alle == {"s3:PutObject"}


def test_etiket_kan_alleen_lezen_in_uploads_en_het_model_vragen(test, prod):
    for sjabloon in (test, prod):
        regels = _s3_regels(sjabloon["api"], ETIKET)
        assert [_acties(regel) for regel in regels] == [["s3:GetObject"]]
        assert _bronnen(regels[0])[0].endswith("-uploads-<AWS::AccountId>-eu-west-1/uploads/*")
        alle = {actie for regel in _beleid_van(sjabloon["api"], ETIKET) for actie in _acties(regel)}
        assert alle == {"s3:GetObject", "bedrock:InvokeModel", "dynamodb:UpdateItem"}
        bedrock = _bedrock(_beleid_van(sjabloon["api"], ETIKET))
        assert len(bedrock) == 2
        assert "haiku" in json.dumps(bedrock) and "sonnet" not in json.dumps(bedrock)


def test_geen_functie_komt_buiten_de_map_uploads(test):
    for document in test["api"].find_resources("AWS::IAM::Policy").values():
        for regel in document["Properties"]["PolicyDocument"]["Statement"]:
            if any(a.startswith("s3:") for a in _acties(regel)):
                assert all(bron.endswith("/uploads/*") for bron in _bronnen(regel))


def test_etiket_heeft_30_seconden_512_mb_en_alleen_zijn_eigen_variabelen(test):
    functie = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": ETIKET}}).values()))
    eigenschappen = functie["Properties"]
    assert eigenschappen["Timeout"] == 30
    assert eigenschappen["MemorySize"] == 512
    variabelen = eigenschappen["Environment"]["Variables"]
    assert set(variabelen) == {"BUCKET_UPLOADS", "TABEL_TELLERS", "TAALMODEL"}
    assert variabelen["TAALMODEL"] == PROFIEL
    assert _arn(variabelen["BUCKET_UPLOADS"]) == "wijnclub-test-uploads-<AWS::AccountId>-eu-west-1"
    uploads = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": UPLOADS}}).values()))
    assert uploads["Properties"]["Timeout"] == 10
    assert uploads["Properties"]["Environment"]["Variables"] == {"BUCKET_UPLOADS": variabelen["BUCKET_UPLOADS"]}


# ---- Over deze wijn: zoeken op het web en schrijven ----

OVER = "wijnclub.handlers.over.handler"


def test_over_mag_alleen_zoeken_het_model_van_teksten_vragen_en_tellen(test, prod):
    for sjabloon in (test, prod):
        regels = _beleid_van(sjabloon["api"], OVER)
        alle = {actie for regel in regels for actie in _acties(regel)}
        assert alle == {"bedrock-agentcore:InvokeWebSearch", "bedrock:InvokeModel", "dynamodb:UpdateItem"}

        zoeken = [regel for regel in regels if "bedrock-agentcore:InvokeWebSearch" in _acties(regel)]
        assert len(zoeken) == 1 and zoeken[0]["Effect"] == "Allow"
        # Alleen het ene beheerde gereedschap, in de eigen regio.
        assert _bronnen(zoeken[0]) == ["arn:aws:bedrock-agentcore:eu-west-1:aws:tool/web-search.v1"]

        model = [regel for regel in regels if "bedrock:InvokeModel" in _acties(regel)]
        assert len(model) == 2
        assert "sonnet" in json.dumps(model) and "haiku" not in json.dumps(model)
        assert all("*" not in bron for regel in model for bron in _bronnen(regel))

        schrijven = [regel for regel in regels if any(a.startswith("dynamodb:") for a in _acties(regel))]
        assert [_acties(regel) for regel in schrijven] == [["dynamodb:UpdateItem"]]
        assert "Tellers" in json.dumps(schrijven[0]["Resource"])


def test_over_heeft_30_seconden_en_alleen_zijn_eigen_variabelen(test):
    functie = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": OVER}}).values()))
    eigenschappen = functie["Properties"]
    assert eigenschappen["Timeout"] == 30
    assert set(eigenschappen["Environment"]["Variables"]) == {"TABEL_TELLERS", "TAALMODEL"}
    assert eigenschappen["Environment"]["Variables"]["TAALMODEL"] == PROFIEL_TEKSTEN


def test_geen_andere_functie_mag_op_het_web_zoeken(test):
    functies = test["api"].find_resources("AWS::Lambda::Function")
    for functie in functies.values():
        handler = functie["Properties"].get("Handler", "")
        if not handler.startswith("wijnclub.") or handler == OVER:
            continue
        acties = {actie for regel in _beleid_van(test["api"], handler) for actie in _acties(regel)}
        assert not any(actie.startswith("bedrock-agentcore:") for actie in acties), handler


@pytest.mark.parametrize("route", ["POST /api/beheer/uploads", "POST /api/beheer/etiket", "POST /api/beheer/over"])
def test_uploads_en_etiket_vragen_een_token(test, route):
    test["api"].has_resource_properties("AWS::ApiGatewayV2::Route", {"RouteKey": route, "AuthorizationType": "JWT"})


def test_de_naam_van_de_bucket_is_overal_dezelfde():
    assert config.uploads_bucket("test", "123456789012", "eu-west-1") == "wijnclub-test-uploads-123456789012-eu-west-1"
    assert config.uploads_adres("b", "eu-west-1") == "https://b.s3.eu-west-1.amazonaws.com"
    # S3 staat hoogstens 63 tekens toe.
    assert len(config.uploads_bucket("prod", "123456789012", "eu-central-2")) <= 63


# Punt A7 in docs/beveiliging.md: de stacks van prod zijn beschermd tegen verwijderen, die van test niet.
@pytest.mark.parametrize("naam, beveiligd", [("prod", True), ("test", False)])
def test_beeindigingsbeveiliging_alleen_in_prod(web_map, naam, beveiligd):
    for stack in stacks(naam, web_map).values():
        assert stack.termination_protection is beveiligd, stack.stack_name


# Punt D3 in docs/beveiliging.md: cdk-nag (AwsSolutions) vindt geen fout en geen waarschuwing die niet als
# uitzondering met reden in wijnclub_infra/nag.py staat.
@pytest.mark.parametrize("naam", ["test", "prod"])
def test_cdk_nag_zonder_bevindingen(web_map, naam):
    alle = stacks(naam, web_map, met_nag=True)
    # cdk-nag 3 is een validatie: een bevinding zonder uitzondering laat de synthese falen, met het rapport erbij.
    next(iter(alle.values())).node.root.synth()
    for stack in alle.values():
        meldingen = Annotations.from_stack(stack)
        fouten = meldingen.find_error("*", Match.string_like_regexp("AwsSolutions-.*"))
        waarschuwingen = meldingen.find_warning("*", Match.string_like_regexp("AwsSolutions-.*"))
        assert fouten == [] and waarschuwingen == [], (stack.stack_name, fouten + waarschuwingen)


# ---- Leden en het profiel ----

LEDEN = "wijnclub.handlers.leden.handler"
PROFIEL_FUNCTIE = "wijnclub.handlers.profiel.handler"
COGNITO_ACTIES = {
    "cognito-idp:AdminCreateUser", "cognito-idp:AdminDeleteUser",
    "cognito-idp:AdminUserGlobalSignOut", "cognito-idp:AdminListGroupsForUser",
}
LEDEN_ROUTES = [
    "GET /api/beheer/leden", "POST /api/beheer/leden", "DELETE /api/beheer/leden/{lidId}",
    "PUT /api/beheer/leden/{lidId}/adres", "POST /api/beheer/leden/{lidId}/uitnodiging",
]


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_profiel_mag_alleen_leden_lezen_en_bijwerken(naam, test, prod):
    regels = _beleid_van({"test": test, "prod": prod}[naam]["api"], PROFIEL_FUNCTIE)
    alle = {actie for regel in regels for actie in _acties(regel)}
    assert alle == {"dynamodb:GetItem", "dynamodb:UpdateItem"}
    assert all("Leden" in json.dumps(regel["Resource"]) for regel in regels)


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_leden_mag_vier_admin_acties_op_de_eigen_pool_en_ses_alleen_vanaf_de_afzender(naam, test, prod):
    regels = _beleid_van({"test": test, "prod": prod}[naam]["api"], LEDEN)
    cognito = [regel for regel in regels if any(a.startswith("cognito-idp:") for a in _acties(regel))]
    assert len(cognito) == 1
    assert set(_acties(cognito[0])) == COGNITO_ACTIES
    # Alleen de gebruikerspool uit de stack Inloggen, nooit een ster.
    bron = json.dumps(cognito[0]["Resource"])
    assert "Wijnclub-{}-Inloggen".format(naam) in bron and "*" not in bron

    ses = [regel for regel in regels if any(a.startswith("ses:") for a in _acties(regel))]
    assert len(ses) == 1
    assert _acties(ses[0]) == ["ses:SendEmail"]
    assert ses[0]["Condition"] == {"StringEquals": {"ses:FromAddress": "noreply@voorbeeld.nl"}}
    assert _bronnen(ses[0]) == ["arn:aws:ses:eu-west-1:<AWS::AccountId>:identity/*"]

    dynamo = {actie for regel in regels for actie in _acties(regel) if actie.startswith("dynamodb:")}
    assert dynamo == {"dynamodb:GetItem", "dynamodb:Scan", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"}
    alle = {actie for regel in regels for actie in _acties(regel)}
    assert alle == dynamo | COGNITO_ACTIES | {"ses:SendEmail", "ssm:GetParameter"}


def test_alleen_leden_mag_bij_cognito_en_ses(test):
    functie = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": LEDEN}}).values()))
    rol = functie["Properties"]["Role"]["Fn::GetAtt"][0]
    for document in test["api"].find_resources("AWS::IAM::Policy").values():
        if {"Ref": rol} in document["Properties"]["Roles"]:
            continue
        for regel in document["Properties"]["PolicyDocument"]["Statement"]:
            assert not any(a.startswith(("cognito-idp:", "ses:")) for a in _acties(regel))


def test_leden_krijgt_pool_afzender_en_site(test):
    sjabloon = test["api"]
    functie = next(iter(sjabloon.find_resources("AWS::Lambda::Function", {"Properties": {"Handler": LEDEN}}).values()))
    variabelen = functie["Properties"]["Environment"]["Variables"]
    assert set(variabelen) == {"TABEL_LEDEN", "USER_POOL_ID", "AFZENDER_EMAIL", "SITE_ADRES_PARAMETER"}
    assert variabelen["AFZENDER_EMAIL"] == "noreply@voorbeeld.nl"
    assert variabelen["SITE_ADRES_PARAMETER"] == "/wijnclub/test/site-adres"
    profiel = next(iter(sjabloon.find_resources("AWS::Lambda::Function", {"Properties": {"Handler": PROFIEL_FUNCTIE}}).values()))
    assert set(profiel["Properties"]["Environment"]["Variables"]) == {"TABEL_LEDEN"}


@pytest.mark.parametrize("route", [*LEDEN_ROUTES, "GET /api/mijn/profiel", "PUT /api/mijn/profiel"])
def test_leden_en_profiel_vragen_een_token(test, route):
    test["api"].has_resource_properties("AWS::ApiGatewayV2::Route", {"RouteKey": route, "AuthorizationType": "JWT"})


def test_de_webstack_schrijft_het_adres_van_de_site_in_ssm(test, prod):
    """Het adres van CloudFront als SSM-parameter per omgeving. Leden leest hem; de functies voor betalen staan in
    test_alleen_de_functies_voor_mollie_lezen_het_geheim_en_er_is_geen_laag."""
    for sjabloon, naam in ((test, "test"), (prod, "prod")):
        parameters = sjabloon["web"].find_resources("AWS::SSM::Parameter")
        assert len(parameters) == 1
        eigenschappen = next(iter(parameters.values()))["Properties"]
        assert eigenschappen["Name"] == "/wijnclub/{}/site-adres".format(naam)
        assert eigenschappen["Type"] == "String"
        assert "DomainName" in json.dumps(eigenschappen["Value"])
    functie = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": LEDEN}}).values()))
    rol = functie["Properties"]["Role"]["Fn::GetAtt"][0]
    gevonden = []
    for document in test["api"].find_resources("AWS::IAM::Policy").values():
        for regel in document["Properties"]["PolicyDocument"]["Statement"]:
            if any(a.startswith("ssm:") for a in _acties(regel)) and {"Ref": rol} in document["Properties"]["Roles"]:
                gevonden.append(regel)
    assert len(gevonden) == 1
    assert _acties(gevonden[0]) == ["ssm:GetParameter"]
    assert "parameter/wijnclub/test/site-adres" in json.dumps(gevonden[0]["Resource"])


# ---- De avond: beheer, de feed en de taken in EventBridge Scheduler ----

BEHEER_LIJSTEN = "wijnclub.handlers.beheer_lijsten.handler"
BEHEER_WIJNEN = "wijnclub.handlers.beheer_wijnen.handler"
TAAK = "wijnclub.handlers.taak.handler"
AVONDROUTES = [
    "GET /api/beheer/lijsten",
    "POST /api/beheer/lijsten",
    "GET /api/beheer/lijsten/{lijstId}",
    "PUT /api/beheer/lijsten/{lijstId}",
    "POST /api/beheer/lijsten/{lijstId}/feed",
    "POST /api/beheer/wijnen",
    "PUT /api/beheer/wijnen/{wijnId}",
    "POST /api/beheer/wijnen/{wijnId}/op-tafel",
]


def _routes(sjabloon):
    return {route["Properties"]["RouteKey"]: route["Properties"] for route in sjabloon.find_resources("AWS::ApiGatewayV2::Route").values()}


@pytest.mark.parametrize("route", AVONDROUTES)
def test_de_routes_van_de_avond_vragen_een_token(test, route):
    assert _routes(test["api"])[route]["AuthorizationType"] == "JWT"


def test_elke_route_vraagt_een_token_behalve_de_melding_van_mollie(test, prod):
    for sjabloon in (test, prod):
        zonder = [route for route, eigenschappen in _routes(sjabloon["api"]).items() if eigenschappen.get("AuthorizationType") != "JWT"]
        assert zonder == ["POST /api/webhooks/mollie"]
        assert _routes(sjabloon["api"])["POST /api/webhooks/mollie"]["AuthorizationType"] == "NONE"


def _functie(sjabloon, handler):
    return next(iter(sjabloon.find_resources("AWS::Lambda::Function", {"Properties": {"Handler": handler}}).values()))


def _dynamo(regels):
    """Per tabel (Lijsten, Wijnen, Feed, ...) de acties die de functie mag. CDK voegt regels met dezelfde acties samen."""
    per_tabel = {}
    for regel in regels:
        acties = [a for a in _acties(regel) if a.startswith("dynamodb:")]
        if not acties:
            continue
        bronnen = regel["Resource"] if isinstance(regel["Resource"], list) else [regel["Resource"]]
        for bron in bronnen:
            tabellen = [naam for naam in TABELNAMEN if '"PublishOutputFnGetAtt{}'.format(naam) in json.dumps(bron)]
            assert len(tabellen) == 1, bron
            per_tabel.setdefault(tabellen[0], set()).update(acties)
    return per_tabel


TABELNAMEN = ("Lijsten", "Wijnen", "Feed", "Tellers", "Bestellingen", "Leden", "Biedingen", "Betalingen", "Tijdlijn")
LEZEN = {
    "dynamodb:BatchGetItem", "dynamodb:ConditionCheckItem", "dynamodb:DescribeTable", "dynamodb:GetItem",
    "dynamodb:GetRecords", "dynamodb:GetShardIterator", "dynamodb:Query", "dynamodb:Scan",
}


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_de_taak_mag_alleen_de_avond_bijwerken_en_een_wijn_op_tafel_zetten(naam, test, prod):
    """Openen en sluiten (UpdateItem op lijsten), en bij een avond die vanzelf loopt de transactie van Op tafel:
    de avond en de wijn lezen, de avond controleren, de wijn bijwerken en een rij in de feed. Niets anders."""
    regels = _beleid_van({"test": test, "prod": prod}[naam]["api"], TAAK)
    assert _dynamo(regels) == {
        "Lijsten": {"dynamodb:UpdateItem", "dynamodb:GetItem", "dynamodb:ConditionCheckItem"},
        "Wijnen": {"dynamodb:GetItem", "dynamodb:UpdateItem"},
        "Feed": {"dynamodb:PutItem"},
    }
    assert {a for regel in regels for a in _acties(regel)} == {
        "dynamodb:UpdateItem", "dynamodb:GetItem", "dynamodb:ConditionCheckItem", "dynamodb:PutItem",
    }
    assert set(_functie({"test": test, "prod": prod}[naam]["api"], TAAK)["Properties"]["Environment"]["Variables"]) == {
        "TABEL_LIJSTEN", "TABEL_WIJNEN", "TABEL_FEED",
    }


def test_beheer_lijsten_mag_alleen_wat_hij_doet(test):
    regels = _beleid_van(test["api"], BEHEER_LIJSTEN)
    assert _dynamo(regels) == {
        "Lijsten": LEZEN | {"dynamodb:PutItem", "dynamodb:UpdateItem"},
        # UpdateItem: "Ik doe het zelf" wist opTafelGepland van de wijnen.
        "Wijnen": LEZEN | {"dynamodb:UpdateItem"},
        "Feed": {"dynamodb:PutItem"},
        "Bestellingen": {"dynamodb:Query"},
    }
    alle = {a for regel in regels for a in _acties(regel)}
    assert not any(a.startswith(("dynamodb:Delete", "dynamodb:BatchWrite", "scheduler:Delete", "lambda:")) for a in alle)


def test_beheer_wijnen_mag_alleen_wat_hij_doet(test):
    regels = _beleid_van(test["api"], BEHEER_WIJNEN)
    assert _dynamo(regels) == {
        "Lijsten": {"dynamodb:GetItem", "dynamodb:ConditionCheckItem"},
        "Wijnen": LEZEN | {"dynamodb:PutItem", "dynamodb:UpdateItem"},
        "Feed": {"dynamodb:PutItem"},
    }
    # Taken zetten voor een avond die vanzelf loopt, zoals BeheerLijsten; geen verwijderen.
    assert {a for regel in regels for a in _acties(regel)} <= LEZEN | {
        "dynamodb:PutItem", "dynamodb:UpdateItem", "scheduler:CreateSchedule", "scheduler:UpdateSchedule", "iam:PassRole",
    }


def test_het_aanbod_leest_ook_de_feed(test):
    assert _dynamo(_beleid_van(test["api"], "wijnclub.handlers.aanbod.handler")) == {"Lijsten": LEZEN, "Wijnen": LEZEN, "Feed": LEZEN}


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_een_schemagroep_per_omgeving(naam, test, prod):
    groepen = {"test": test, "prod": prod}[naam]["api"].find_resources("AWS::Scheduler::ScheduleGroup")
    assert [groep["Properties"]["Name"] for groep in groepen.values()] == ["wijnclub-{}".format(naam)]


@pytest.mark.parametrize("functie", [BEHEER_LIJSTEN, BEHEER_WIJNEN])
@pytest.mark.parametrize("naam", ["test", "prod"])
def test_taken_zetten_alleen_in_de_eigen_groep_met_de_eigen_rol(naam, functie, test, prod):
    sjabloon = {"test": test, "prod": prod}[naam]["api"]
    regels = _beleid_van(sjabloon, functie)
    scheduler = [regel for regel in regels if any(a.startswith("scheduler:") for a in _acties(regel))]
    assert len(scheduler) == 1
    assert sorted(_acties(scheduler[0])) == ["scheduler:CreateSchedule", "scheduler:UpdateSchedule"]
    assert _bronnen(scheduler[0]) == ["arn:aws:scheduler:eu-west-1:<AWS::AccountId>:schedule/wijnclub-{}/l-*".format(naam)]

    doorgeven = [regel for regel in regels if "iam:PassRole" in _acties(regel)]
    assert len(doorgeven) == 1
    rol = next(iter(sjabloon.find_resources("AWS::IAM::Role", {"Properties": {"Description": Match.string_like_regexp("Scheduler")}})))
    assert doorgeven[0]["Resource"] == {"Fn::GetAtt": [rol, "Arn"]}
    assert doorgeven[0]["Condition"] == {"StringEquals": {"iam:PassedToService": "scheduler.amazonaws.com"}}

    variabelen = _functie(sjabloon, functie)["Properties"]["Environment"]["Variables"]
    assert variabelen["TAKEN_GROEP"] == "wijnclub-{}".format(naam)
    assert variabelen["TAKEN_ROL"] == {"Fn::GetAtt": [rol, "Arn"]}


def test_de_rol_van_de_taken_mag_alleen_de_functie_taak_aanroepen(test):
    sjabloon = test["api"]
    rollen = sjabloon.find_resources("AWS::IAM::Role", {"Properties": {"Description": Match.string_like_regexp("Scheduler")}})
    assert len(rollen) == 1
    naam, rol = next(iter(rollen.items()))
    vertrouwen = rol["Properties"]["AssumeRolePolicyDocument"]["Statement"]
    assert vertrouwen == [{
        "Action": "sts:AssumeRole", "Effect": "Allow", "Principal": {"Service": "scheduler.amazonaws.com"},
        "Condition": {"StringEquals": {"aws:SourceAccount": {"Ref": "AWS::AccountId"}}},
    }]
    taak = next(iter(sjabloon.find_resources("AWS::Lambda::Function", {"Properties": {"Handler": TAAK}})))
    regels = [
        regel
        for document in sjabloon.find_resources("AWS::IAM::Policy").values()
        if {"Ref": naam} in document["Properties"]["Roles"]
        for regel in document["Properties"]["PolicyDocument"]["Statement"]
    ]
    assert regels == [{"Action": "lambda:InvokeFunction", "Effect": "Allow", "Resource": {"Fn::GetAtt": [taak, "Arn"]}}]
    assert rol["Properties"].get("ManagedPolicyArns") is None


def test_de_taak_heeft_geen_route(test):
    taak = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": TAAK}})))
    for integratie in test["api"].find_resources("AWS::ApiGatewayV2::Integration").values():
        assert taak not in json.dumps(integratie)


# ---- Bestellen en betalen (deel 2 van het bouwplan voor de avond) ----

BESTELLEN = "wijnclub.handlers.bestellen.handler"
BETALEN = "wijnclub.handlers.betalen.handler"
MELDING = "wijnclub.handlers.mollie_melding.handler"
VERLOPEN = "wijnclub.handlers.verlopen.handler"
BESTELLINGEN = "wijnclub.handlers.bestellingen.handler"
BESTELROUTES = {
    "POST /api/bestellingen": BESTELLEN,
    "GET /api/bestellingen/{id}": BESTELLINGEN,
    "POST /api/bestellingen/{id}/terug": BESTELLINGEN,
    "POST /api/mijn/betalingen": BETALEN,
    "GET /api/mijn/bestellingen": BESTELLINGEN,
}


@pytest.mark.parametrize("route", sorted(BESTELROUTES))
def test_de_routes_van_bestellen_vragen_een_token(test, route):
    assert _routes(test["api"])[route]["AuthorizationType"] == "JWT"


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_de_melding_van_mollie_heeft_een_eigen_lage_grens(naam, test, prod):
    stages = {"test": test, "prod": prod}[naam]["api"].find_resources("AWS::ApiGatewayV2::Stage")
    (stage,) = stages.values()
    assert stage["Properties"]["RouteSettings"] == {
        "POST /api/webhooks/mollie": {"ThrottlingRateLimit": 5, "ThrottlingBurstLimit": 10}
    }
    # De gezamenlijke grens blijft staan.
    assert stage["Properties"]["DefaultRouteSettings"] == {"ThrottlingRateLimit": 50, "ThrottlingBurstLimit": 100}


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_de_stage_wacht_op_de_route_die_hij_bij_naam_noemt(naam, test, prod):
    """RouteSettings noemt de route van de melding; zonder DependsOn faalde de uitrol naar test (17 december 2026)."""
    api = {"test": test, "prod": prod}[naam]["api"]
    routes = api.find_resources("AWS::ApiGatewayV2::Route", {"Properties": {"RouteKey": "POST /api/webhooks/mollie"}})
    (route_id,) = routes
    (stage,) = api.find_resources("AWS::ApiGatewayV2::Stage").values()
    assert route_id in stage.get("DependsOn", [])


def test_elke_route_gaat_naar_de_juiste_functie(test):
    integraties = test["api"].find_resources("AWS::ApiGatewayV2::Integration")
    for route, handler in {**BESTELROUTES, "POST /api/webhooks/mollie": MELDING}.items():
        doel = _routes(test["api"])[route]["Target"]["Fn::Join"][1][1]["Ref"]
        functie = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": handler}})))
        assert functie in json.dumps(integraties[doel]), route


def test_bestellen_mag_alleen_wat_hij_doet(test):
    assert _dynamo(_beleid_van(test["api"], BESTELLEN)) == {
        "Leden": {"dynamodb:GetItem", "dynamodb:UpdateItem"},
        "Lijsten": {"dynamodb:Query", "dynamodb:ConditionCheckItem"},
        "Wijnen": {"dynamodb:GetItem", "dynamodb:UpdateItem"},
        "Bestellingen": {"dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"},
        "Betalingen": {"dynamodb:PutItem"},
        "Feed": {"dynamodb:PutItem"},
        "Tijdlijn": {"dynamodb:PutItem"},
    }


def test_betalen_en_de_melding_mogen_alleen_wat_ze_doen(test):
    assert _dynamo(_beleid_van(test["api"], BETALEN)) == {
        "Bestellingen": {"dynamodb:GetItem", "dynamodb:UpdateItem"},
        "Betalingen": {"dynamodb:PutItem"},
        "Tijdlijn": {"dynamodb:PutItem"},
    }
    assert _dynamo(_beleid_van(test["api"], MELDING)) == {
        "Wijnen": {"dynamodb:GetItem"},
        "Bestellingen": {"dynamodb:GetItem", "dynamodb:UpdateItem"},
        "Betalingen": {"dynamodb:GetItem"},
        "Feed": {"dynamodb:PutItem"},
        "Tijdlijn": {"dynamodb:PutItem"},
    }


def test_verlopen_en_je_bestellingen_mogen_alleen_wat_ze_doen(test):
    assert _dynamo(_beleid_van(test["api"], VERLOPEN)) == {
        "Lijsten": {"dynamodb:GetItem"},
        "Wijnen": {"dynamodb:GetItem", "dynamodb:UpdateItem"},
        "Bestellingen": {"dynamodb:GetItem", "dynamodb:Query", "dynamodb:UpdateItem"},
        "Feed": {"dynamodb:PutItem"},
        "Tijdlijn": {"dynamodb:PutItem"},
    }
    regels = _beleid_van(test["api"], BESTELLINGEN)
    assert _dynamo(regels) == {
        "Lijsten": {"dynamodb:Query"},
        "Bestellingen": {"dynamodb:GetItem", "dynamodb:Query"},
        "Tijdlijn": {"dynamodb:Query", "dynamodb:PutItem"},
    }
    # Je bestellingen praat niet met Mollie.
    assert not any(a.startswith(("secretsmanager:", "ssm:")) for regel in regels for a in _acties(regel))


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_de_functies_voor_mollie_kennen_het_geheim_de_parameter_en_het_adres_van_de_api(naam, test, prod):
    sjabloon = {"test": test, "prod": prod}[naam]["api"]
    for handler in MOLLIEFUNCTIES:
        variabelen = _functie(sjabloon, handler)["Properties"]["Environment"]["Variables"]
        assert variabelen["MOLLIE_GEHEIM"] == "wijnclub/{}/mollie-api-sleutel".format(naam)
        assert variabelen["OMGEVING"] == naam
        if handler in (BESTELLEN_HANDLER, BETALEN_HANDLER):
            assert variabelen["SITE_ADRES_PARAMETER"] == "/wijnclub/{}/site-adres".format(naam)
            assert "Ref" in json.dumps(variabelen["API_DOMEIN"])
        else:
            assert "SITE_ADRES_PARAMETER" not in variabelen and "API_DOMEIN" not in variabelen
        # Geen sleutel in een omgevingsvariabele.
        assert not any("test_" in str(waarde) or "live_" in str(waarde) for waarde in variabelen.values())


def test_verlopen_draait_elke_minuut_met_een_eigen_rol(test):
    sjabloon = test["api"]
    (taak,) = sjabloon.find_resources("AWS::Scheduler::Schedule").values()
    eigenschappen = taak["Properties"]
    assert eigenschappen["ScheduleExpression"] == "rate(1 minute)"
    assert eigenschappen["GroupName"] == "wijnclub-test"
    assert eigenschappen["FlexibleTimeWindow"] == {"Mode": "OFF"}
    verlopen = next(iter(sjabloon.find_resources("AWS::Lambda::Function", {"Properties": {"Handler": VERLOPEN}})))
    assert eigenschappen["Target"]["Arn"] == {"Fn::GetAtt": [verlopen, "Arn"]}
    rol = eigenschappen["Target"]["RoleArn"]["Fn::GetAtt"][0]
    regels = [
        regel
        for document in sjabloon.find_resources("AWS::IAM::Policy").values()
        if {"Ref": rol} in document["Properties"]["Roles"]
        for regel in document["Properties"]["PolicyDocument"]["Statement"]
    ]
    assert regels == [{"Action": "lambda:InvokeFunction", "Effect": "Allow", "Resource": {"Fn::GetAtt": [verlopen, "Arn"]}}]
    assert _functie(sjabloon, VERLOPEN)["Properties"]["Timeout"] == 60


def test_de_tijdlijn_vervalt_vanzelf(test):
    test["data"].has_resource_properties(
        "AWS::DynamoDB::Table",
        {
            "KeySchema": [{"AttributeName": "bestellingId", "KeyType": "HASH"}, {"AttributeName": "tijdstipId", "KeyType": "RANGE"}],
            "TimeToLiveSpecification": {"AttributeName": "vervaltOp", "Enabled": True},
        },
    )
