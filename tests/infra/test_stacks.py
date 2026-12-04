"""Controleert wat de stacks opleveren, zonder iets uit te rollen."""
import json
from pathlib import Path

import aws_cdk as cdk
import pytest
from aws_cdk.assertions import Match, Template

from wijnclub_infra import config, opbouw

VLAGGEN = {
    sleutel: waarde
    for sleutel, waarde in json.loads((Path(__file__).resolve().parents[2] / "infra" / "cdk.json").read_text())["context"].items()
    if sleutel.startswith("@")
}


def sjablonen(naam, web_map):
    # Dezelfde instellingen als een echte synthese, zodat de test hetzelfde bouwt.
    app = cdk.App(context=VLAGGEN)
    omgeving = config.Omgeving(naam=naam, regio="eu-west-1", afzender_email="noreply@voorbeeld.nl")
    return {deel: Template.from_stack(stack) for deel, stack in opbouw.bouw(app, omgeving, web_map).items()}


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


def test_zeven_tabellen_met_betalen_naar_gebruik_en_herstel(test):
    tabellen = test["data"].find_resources("AWS::DynamoDB::Table")
    assert len(tabellen) == 7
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
}


@pytest.mark.parametrize("naam", ["test", "prod"])
def test_sleutels_van_elke_tabel_en_index_veranderen_niet(naam, test, prod):
    gevonden = {}
    for logisch_id, tabel in {"test": test, "prod": prod}[naam]["data"].find_resources("AWS::DynamoDB::Table").items():
        eigenschappen = tabel["Properties"]
        # De logische id begint met de naam van de tabel: Leden..., Wijnen...
        tabelnaam = next(t for (t, *_) in SLEUTELS if logisch_id.lower().startswith(t))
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
    csp = config["SecurityHeadersConfig"]["ContentSecurityPolicy"]["ContentSecurityPolicy"]
    assert "unsafe-" not in csp
    regels = dict(regel.split(" ", 1) for regel in csp.split("; "))
    assert regels["default-src"] == "'self'"
    assert regels["script-src"] == "'self'"
    assert regels["style-src"] == "'self'"
    assert regels["img-src"] == "'self' blob: data:"
    assert regels["connect-src"] == "'self' https://cognito-idp.eu-west-1.amazonaws.com"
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
        {"DefaultRouteSettings": {"ThrottlingRateLimit": 20, "ThrottlingBurstLimit": 40}},
    )


def test_functie_draait_op_python_3_14_met_logboek_van_een_maand(test):
    test["api"].has_resource_properties(
        "AWS::Lambda::Function",
        {"Runtime": "python3.14", "Handler": "wijnclub.handlers.aanbod.handler", "Architectures": ["arm64"]},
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
    for handler in MODELFUNCTIES:
        functie = next(iter(test["api"].find_resources("AWS::Lambda::Function", {"Properties": {"Handler": handler}}).values()))
        rollen.add(functie["Properties"]["Role"]["Fn::GetAtt"][0])
    for document in test["api"].find_resources("AWS::IAM::Policy").values():
        if not {rol["Ref"] for rol in document["Properties"]["Roles"]} & rollen:
            assert not _bedrock(document["Properties"]["PolicyDocument"]["Statement"])


def test_geen_functie_leest_een_geheim_en_er_is_geen_laag(test, prod):
    for sjabloon in (test, prod):
        for document in sjabloon["api"].find_resources("AWS::IAM::Policy").values():
            for regel in document["Properties"]["PolicyDocument"]["Statement"]:
                assert not any(actie.startswith("secretsmanager:") for actie in _acties(regel))
        assert sjabloon["api"].find_resources("AWS::Lambda::LayerVersion") == {}
        assert "AWS::SecretsManager::Secret" not in json.dumps(sjabloon["api"].to_json())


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
