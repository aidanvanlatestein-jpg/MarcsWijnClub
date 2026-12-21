"""Het voorstel: de app stelt een avond voor uit de voorraad (onderwerp 30 op de roadmap, stap B).

Zie docs/bouwspecificatie.md, hoofdstuk 3, "Het voorstel". Marc kijkt het voorstel na: hij wisselt wat hij wil en
kondigt aan zoals altijd. De app kondigt niets zelf aan.

Puur rekenwerk, zonder AWS en zonder taalmodel. Geen willekeur: dezelfde invoer geeft hetzelfde voorstel. Dezelfde
regels staan in app/src/voorstel.ts, met de gevallen in tests/gedeeld/regels.json onder `stelVoor`.

De stappen, in deze volgorde:

1. Wat mag: een kaart met `kleur`, `prijs`, `foto`, `tekst` en minstens `minFlessen` flessen, en niet als het jaar
   van `nu` buiten "drinken van en tot" valt, voor zover Marc dat invulde.
2. Wat voorgaat: eerst `voorkeur`, dan een restant (op de vorige avond en daar uitverkocht), dan wat het langst ligt
   (`aangemaakt`), en achteraan wat op de vorige avond stond en niet uitverkocht raakte. Bij gelijke stand beslist
   `aangemaakt`, daarna `kaartId`.
3. De mix: per kleur het aantal uit `mix`, in die volgorde. Hoogstens één wijn per producent, tenzij een kleur
   anders niet vol komt. Een kaart zonder producent telt als een eigen producent.
4. De prijzen: ligt alles aan één kant van `prijsgrens` (onder is goedkoper dan de grens, boven is de grens of
   duurder), dan wisselt de laatst gekozen wijn voor de eerstvolgende van dezelfde kleur aan de andere kant. Is die
   er niet, of is de laatst gekozen wijn er een met voorkeur, dan blijft het voorstel staan.
5. De volgorde: bubbels, wit, rosé, rood, zoet; binnen een kleur van licht naar vol als elke wijn van die kleur een
   `volheid` heeft, anders van goedkoop naar duur.
6. Prijs en aantal: de prijs van de kaart, en alles wat er ligt.
7. Te weinig: minder dan `aantalWijnen` geeft een korter voorstel met `tekort`; minder dan `minimumWijnen` geeft
   geen wijnen, alleen `tekort`.

De redenen zijn vaste codes (REDENEN). De zin voor Marc staat in de web-app.
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from . import geld

KLEUREN = ("bubbels", "wit", "rosé", "rood", "zoet")
VOLHEID = ("licht", "midden", "vol")

VOORKEUR = "voorkeur"
RESTANT = "restant"
LIGT_HET_LANGST = "ligt_het_langst"
VULT_DE_MIX = "vult_de_mix"
REDENEN = (VOORKEUR, RESTANT, LIGT_HET_LANGST, VULT_DE_MIX)

# De volgorde van stap 2, met de reden die erbij hoort.
_GROEPEN = ((VOORKEUR, 0), (RESTANT, 1), (LIGT_HET_LANGST, 2), (VULT_DE_MIX, 3))

_JAAR = re.compile(r"\b(19\d\d|2[01]\d\d)\b")
_VANAF = re.compile(r"(?:vanaf|na)\s+(?:ongeveer\s+|circa\s+)?$", re.IGNORECASE)


def drinkvenster(drinken: object) -> Tuple[Optional[int], Optional[int]]:
    """Van welk jaar tot welk jaar de wijn te drinken is, uit Marcs tekst bij "drinken". (None, None) als er niets staat.

    Twee jaartallen of meer: het eerste is van, het laatste tot. Eén jaartal is tot, behalve na "vanaf" of "na".
    "Nu tot 2028" geeft (None, 2028); "Vanaf 2027" geeft (2027, None); "2025-2030" geeft (2025, 2030).
    """
    if not isinstance(drinken, str):
        return None, None
    jaren = list(_JAAR.finditer(drinken))
    if not jaren:
        return None, None
    if len(jaren) >= 2:
        return int(jaren[0].group(1)), int(jaren[-1].group(1))
    jaar = jaren[0]
    if _VANAF.search(drinken[: jaar.start()]):
        return int(jaar.group(1)), None
    return None, int(jaar.group(1))


def _tekst(waarde: object) -> bool:
    return isinstance(waarde, str) and bool(waarde.strip())


def mag_mee(kaart: Mapping[str, Any], huisregels: Mapping[str, Any], nu: datetime) -> bool:
    """Stap 1: kan deze kaart in een voorstel?"""
    flessen = kaart.get("flessen")
    prijs = kaart.get("prijs")
    if kaart.get("kleur") not in KLEUREN:
        return False
    if not (geld.is_bedrag(prijs) and prijs > 0):
        return False
    if not (geld.is_bedrag(flessen) and flessen >= huisregels["minFlessen"]):
        return False
    if not (_tekst(kaart.get("foto")) and _tekst(kaart.get("tekst"))):
        return False
    van, tot = drinkvenster(kaart.get("drinken"))
    if van is not None and nu.year < van:
        return False
    if tot is not None and nu.year > tot:
        return False
    return True


def _reden(kaart: Mapping[str, Any], vorige: Mapping[str, int]) -> str:
    """Stap 2: waarom de kaart in de rij staat waar hij staat."""
    if kaart.get("voorkeur") is True:
        return VOORKEUR
    if kaart["kaartId"] in vorige:
        return RESTANT if vorige[kaart["kaartId"]] <= 0 else VULT_DE_MIX
    return LIGT_HET_LANGST


def _producent(kaart: Mapping[str, Any]) -> Optional[str]:
    p = kaart.get("producent")
    return p.strip().casefold() if isinstance(p, str) and p.strip() else None


def _onder(kaart: Mapping[str, Any], grens: int) -> bool:
    return bool(kaart["prijs"] < grens)


def stel_voor(
    kaarten: Sequence[Mapping[str, Any]],
    huisregels: Mapping[str, Any],
    vorige_avond: Optional[Mapping[str, Any]],
    nu: datetime,
) -> Dict[str, Any]:
    """Het voorstel: `wijnen` (kaartId, prijs, aantal, volgorde, reden) en `tekort` (None als er genoeg is).

    `huisregels` is gecontroleerd met domein/huisregels.py. `vorige_avond` heeft `wijnen` met `kaartId` en `voorraad`
    (wat er na de avond over was), of is None.
    """
    vorige: Dict[str, int] = {}
    for w in (vorige_avond or {}).get("wijnen") or []:
        if isinstance(w.get("kaartId"), str):
            vorige[w["kaartId"]] = w.get("voorraad") or 0
    rang = dict(_GROEPEN)

    # Stap 1 en 2.
    rij: List[Tuple[Mapping[str, Any], str]] = []
    for k in kaarten:
        if mag_mee(k, huisregels, nu):
            rij.append((k, _reden(k, vorige)))
    rij.sort(key=lambda kr: (rang[kr[1]], str(kr[0].get("aangemaakt") or ""), kr[0]["kaartId"]))

    # Stap 3: de mix.
    gekozen: List[Tuple[Mapping[str, Any], str]] = []
    producenten: set = set()
    mix = huisregels["mix"]
    for kleur in KLEUREN:
        nodig = mix.get(kleur, 0)
        van_kleur = [kr for kr in rij if kr[0]["kleur"] == kleur]
        overgeslagen = []
        genomen = 0
        for k, reden in van_kleur:
            if genomen >= nodig:
                break
            p = _producent(k)
            if p is not None and p in producenten:
                overgeslagen.append(k)
                continue
            gekozen.append((k, reden))
            genomen += 1
            if p is not None:
                producenten.add(p)
        for k in overgeslagen:
            if genomen >= nodig:
                break
            gekozen.append((k, VULT_DE_MIX))
            genomen += 1

    # Stap 4: de prijzen.
    grens = huisregels["prijsgrens"]
    if gekozen:
        onder = [_onder(k, grens) for k, _ in gekozen]
        # Een wijn met voorkeur blijft staan: Marc wilde hem erop.
        if (all(onder) or not any(onder)) and gekozen[-1][1] != VOORKEUR:
            laatste, _ = gekozen[-1]
            ander = {k["kaartId"] for k, _ in gekozen}
            bezet = {_producent(k) for k, _ in gekozen[:-1]} - {None}
            for k, _ in rij:
                if k["kleur"] != laatste["kleur"] or k["kaartId"] in ander:
                    continue
                if _onder(k, grens) == _onder(laatste, grens):
                    continue
                p = _producent(k)
                if p is not None and p in bezet:
                    continue
                gekozen[-1] = (k, VULT_DE_MIX)
                break

    # Stap 5: de volgorde.
    op_volheid = {
        kleur for kleur in KLEUREN
        if all(k.get("volheid") in VOLHEID for k, _ in gekozen if k["kleur"] == kleur)
    }

    def volgorde_sleutel(kr: Tuple[Mapping[str, Any], str]) -> tuple:
        k = kr[0]
        vol = VOLHEID.index(k["volheid"]) if k["kleur"] in op_volheid else 0
        return (KLEUREN.index(k["kleur"]), vol, k["prijs"], str(k.get("aangemaakt") or ""), k["kaartId"])

    gekozen.sort(key=volgorde_sleutel)

    # Stap 6 en 7.
    wijnen = [
        {"kaartId": k["kaartId"], "prijs": k["prijs"], "aantal": k["flessen"], "volgorde": i + 1, "reden": reden}
        for i, (k, reden) in enumerate(gekozen)
    ]
    tekort = None
    if len(wijnen) < huisregels["aantalWijnen"]:
        per_kleur = {}
        for kleur in KLEUREN:
            mist = mix.get(kleur, 0) - sum(1 for k, _ in gekozen if k["kleur"] == kleur)
            if mist > 0:
                per_kleur[kleur] = mist
        tekort = {"nodig": huisregels["aantalWijnen"], "gevonden": len(wijnen), "kleuren": per_kleur}
        if len(wijnen) < huisregels["minimumWijnen"]:
            wijnen = []
    return {"wijnen": wijnen, "tekort": tekort}
