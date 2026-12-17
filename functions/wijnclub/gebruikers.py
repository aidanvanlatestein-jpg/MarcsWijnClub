"""Gebruikers in Cognito en de uitnodiging via SES. Zie docs/bouwspecificatie.md, hoofdstuk 6.

Alleen de functie `leden` gebruikt deze module. Haar rol mag in Cognito alleen AdminCreateUser, AdminDeleteUser,
AdminUserGlobalSignOut en AdminListGroupsForUser, op deze ene gebruikerspool, en in SES alleen SendEmail vanaf het
afzenderadres (infra/wijnclub_infra/api_stack.py).

- **Aanmaken** zonder TemporaryPassword en met `MessageAction: SUPPRESS`: een gebruiker zonder wachtwoord, met de
  status CONFIRMED, die met een code inlogt (punt B1). Cognito stuurt zelf niets; de uitnodiging is een eigen mail.
- **De gebruikersnaam is de `sub`.** De pool heeft het e-mailadres als naam (usernameAttributes); de admin-aanroepen
  nemen dan het e-mailadres of de `sub` aan ("If username isn't an alias attribute in your user pool, this value
  must be the sub of a local user", API-referentie van Cognito). De app gebruikt de `sub`, die ook `lidId` is.

De pool en de afzender komen uit omgevingsvariabelen die de stack zet: USER_POOL_ID en AFZENDER_EMAIL. Het adres van de
site staat in de SSM-parameter uit SITE_ADRES_PARAMETER, die de webstack schrijft. In het logboek staat nooit een e-mailadres of naam.
"""
from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

import boto3
from botocore.exceptions import ClientError

_cognito: Any = None
_ses: Any = None
_ssm: Any = None
# Het adres van de site, één keer per opstart gelezen. None: nog niet gelezen of het lukte niet.
_site_adres: Optional[str] = None


class BestaatAl(Exception):
    """Er is al een gebruiker met dit e-mailadres."""


def cognito() -> Any:
    global _cognito
    if _cognito is None:
        _cognito = boto3.client("cognito-idp")
    return _cognito


def ses() -> Any:
    global _ses
    if _ses is None:
        _ses = boto3.client("sesv2")
    return _ses


def _pool() -> str:
    return os.environ["USER_POOL_ID"]


def _code(fout: ClientError) -> str:
    return str(fout.response.get("Error", {}).get("Code", ""))


def _sub(attributen: List[Dict[str, str]]) -> Optional[str]:
    for attribuut in attributen:
        if attribuut.get("Name") == "sub":
            return attribuut.get("Value")
    return None


def maak_gebruiker(email: str) -> str:
    """Maakt de gebruiker aan, zonder wachtwoord en zonder mail van Cognito. Geeft de `sub`."""
    try:
        antwoord = cognito().admin_create_user(
            UserPoolId=_pool(),
            Username=email,
            UserAttributes=[{"Name": "email", "Value": email}, {"Name": "email_verified", "Value": "true"}],
            MessageAction="SUPPRESS",
        )
    except ClientError as fout:
        if _code(fout) in ("UsernameExistsException", "AliasExistsException"):
            raise BestaatAl() from None
        raise
    sub = _sub(antwoord.get("User", {}).get("Attributes", []))
    if not sub:
        raise RuntimeError("Cognito gaf geen sub terug")
    return sub


def verwijder_gebruiker(lid_id: str) -> None:
    """Eerst de toegang weg (alle refresh-tokens ongeldig), dan de gebruiker. Een gebruiker die al weg is, telt als
    gelukt: zo kan verwijderen opnieuw draaien als het halverwege stopte."""
    for aanroep in (cognito().admin_user_global_sign_out, cognito().admin_delete_user):
        try:
            aanroep(UserPoolId=_pool(), Username=lid_id)
        except ClientError as fout:
            if _code(fout) != "UserNotFoundException":
                raise


def is_beheer(lid_id: str) -> bool:
    """Zit de gebruiker in de groep `beheer`? Een gebruiker die er niet meer is, niet."""
    try:
        antwoord = cognito().admin_list_groups_for_user(UserPoolId=_pool(), Username=lid_id)
    except ClientError as fout:
        if _code(fout) == "UserNotFoundException":
            return False
        raise
    return any(groep.get("GroupName") == "beheer" for groep in antwoord.get("Groups", []))


def ssm() -> Any:
    global _ssm
    if _ssm is None:
        _ssm = boto3.client("ssm")
    return _ssm


def site_adres() -> str:
    """Het adres van de app voor de link in de mail, uit SSM. Leeg als het (nog) niet te lezen is; dan de volgende
    keer opnieuw proberen. Alleen een adres met https:// telt."""
    global _site_adres
    if _site_adres is None:
        naam = os.environ.get("SITE_ADRES_PARAMETER", "")
        if not naam:
            return ""
        try:
            waarde = str(ssm().get_parameter(Name=naam)["Parameter"]["Value"]).strip().rstrip("/")
        except ClientError:
            return ""
        if not waarde.startswith("https://"):
            return ""
        _site_adres = waarde
    return _site_adres


def stuur_mail(naar: str, onderwerp: str, tekst: str) -> None:
    """Eén mail als gewone tekst, vanaf het afzenderadres. Een fout gaat als uitzondering terug."""
    ses().send_email(
        FromEmailAddress=os.environ["AFZENDER_EMAIL"],
        Destination={"ToAddresses": [naar]},
        Content={
            "Simple": {
                "Subject": {"Data": onderwerp, "Charset": "UTF-8"},
                "Body": {"Text": {"Data": tekst, "Charset": "UTF-8"}},
            }
        },
    )
