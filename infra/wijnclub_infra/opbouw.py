"""Zet de vier stacks van één omgeving in elkaar."""
from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional

import aws_cdk as cdk

from . import nag
from .api_stack import ApiStack
from .auth_stack import AuthStack
from .config import Omgeving
from .data_stack import DataStack
from .web_stack import WEB, WebStack


def bouw(app: cdk.App, omgeving: Omgeving, web_map: Optional[Path] = None) -> Dict[str, cdk.Stack]:
    env = cdk.Environment(region=omgeving.regio)
    # Beëindigingsbeveiliging (punt A7 in docs/beveiliging.md): in prod weigert CloudFormation de stack te
    # verwijderen tot iemand de beveiliging zelf uitzet. In test niet, die mag weg.
    beveiligd = omgeving.is_prod

    data = DataStack(app, omgeving.stacknaam("Data"), omgeving=omgeving, env=env, termination_protection=beveiligd)
    inloggen = AuthStack(app, omgeving.stacknaam("Inloggen"), omgeving=omgeving, env=env, termination_protection=beveiligd)
    api = ApiStack(
        app,
        omgeving.stacknaam("Api"),
        omgeving=omgeving,
        tabellen=data.tabellen,
        user_pool=inloggen.user_pool,
        user_pool_client=inloggen.client,
        env=env,
        termination_protection=beveiligd,
    )
    web = WebStack(
        app,
        omgeving.stacknaam("Web"),
        omgeving=omgeving,
        api_domein=api.domein,
        user_pool=inloggen.user_pool,
        user_pool_client=inloggen.client,
        web_map=web_map or WEB,
        env=env,
        termination_protection=beveiligd,
    )
    for stack in (data, inloggen, api, web):
        cdk.Tags.of(stack).add("project", "wijnclub")
        cdk.Tags.of(stack).add("omgeving", omgeving.naam)
    stacks: Dict[str, cdk.Stack] = {"data": data, "inloggen": inloggen, "api": api, "web": web}
    nag.uitzonderingen_omgeving(stacks)
    return stacks
