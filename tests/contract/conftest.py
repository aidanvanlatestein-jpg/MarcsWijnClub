"""Het contract in contract/: de vorm van elke aanvraag en elk antwoord, als JSON Schema (draft 2020-12).

Dezelfde schema's toetst de web-app in app/src/contract.test.ts tegen de voorbeeldbron. Zo valt een
verschil tussen wat een handler geeft en wat de app verwacht op vóór de koppeling, en niet erna.

jsonschema vraagt Python 3.10 of hoger. Op een oudere Python worden deze tests overgeslagen, behalve
als WIJNCLUB_INTEGRATIE=verplicht staat, zoals in de pipeline: dan is een ontbrekend pakket een fout.
"""
import json
import os
from pathlib import Path

import pytest

if os.environ.get("WIJNCLUB_INTEGRATIE") != "verplicht":
    pytest.importorskip("jsonschema", reason="jsonschema ontbreekt; draait in de pipeline op Python 3.14")

from jsonschema import Draft202012Validator  # noqa: E402
from referencing import Registry, Resource  # noqa: E402

CONTRACT = Path(__file__).resolve().parents[2] / "contract"
BASIS = "https://contract.wijnclub.invalid/"


def _registry():
    bronnen = []
    for pad in sorted(CONTRACT.glob("*.schema.json")):
        schema = json.loads(pad.read_text(encoding="utf-8"))
        assert schema["$id"] == BASIS + pad.name, "$id van {} klopt niet".format(pad.name)
        bronnen.append((schema["$id"], Resource.from_contents(schema)))
    return Registry().with_resources(bronnen)


REGISTRY = _registry()


def schema(naam):
    """Het schema uit contract/, of een deel ervan: "aanbod.schema.json#/$defs/veiling"."""
    bestand, _, deel = naam.partition("#")
    if not deel:
        return REGISTRY.contents(BASIS + bestand)
    return {"$ref": BASIS + naam}


def fouten(naam, inhoud):
    """Wat er niet klopt, als tekst per fout: het pad naar het veld en de reden."""
    validator = Draft202012Validator(schema(naam), registry=REGISTRY)
    return [
        "{}: {}".format("/".join(str(stap) for stap in fout.absolute_path) or "(geheel)", fout.message)
        for fout in sorted(validator.iter_errors(inhoud), key=lambda f: list(map(str, f.absolute_path)))
    ]


def _past(naam, inhoud):
    """Faalt met het pad naar elk veld dat niet bij het schema past."""
    gevonden = fouten(naam, inhoud)
    assert not gevonden, "past niet bij {}:\n  {}".format(naam, "\n  ".join(gevonden))


@pytest.fixture
def past():
    """past(schema, inhoud): faalt met het pad naar elk veld dat niet klopt."""
    return _past


@pytest.fixture(name="fouten")
def _fouten():
    """fouten(schema, inhoud): wat er niet klopt, leeg als alles past."""
    return fouten
