"""De levensloop van een bestelling. Zie docs/bouwspecificatie.md, hoofdstuk 3.

Eén regel bepaalt alles: een bestelling blijft open tot betaalVoor, en alleen
een geslaagde betaling of het verstrijken van die tijd verandert de status.

Elke bestelling wordt apart betaald, met iDEAL via Mollie. Van de lijst betaalt
het lid meteen bij het bestellen: Marc houdt de flessen 15 minuten vast. De
voorraad gaat bij het bestellen omlaag en komt terug als de bestelling verloopt.
Bijbestellen is een nieuwe bestelling, die ook apart betaald wordt. Wat Marc
namens een lid invoert, is te betalen tot 48 uur na het invoeren; een gewonnen
bieding tot 48 uur na het sluiten van de bieding.

Levering is brengen (Marc brengt aan huis) of halen (het lid haalt bij Marc).
Per lijst stelt Marc in welke van de twee hij aanbiedt, wanneer, en bij halen
waar. Brengen kan alleen als het lid een afleveradres heeft.
"""
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import TYPE_CHECKING, Any, Dict, List, Mapping, Optional, Sequence, Tuple

from . import dynamo, geld, tijd

if TYPE_CHECKING:
    # Alleen voor mypy; door `from __future__ import annotations` wordt dit nooit uitgevoerd.
    from typing_extensions import TypeGuard

OPEN = "open"
BETAALD = "betaald"
VERLOPEN = "verlopen"
TERUGBETAALD = "terugbetaald"

LIJST = "lijst"
NAMENS = "namens"
BIEDING = "bieding"

SOORTEN = (LIJST, NAMENS, BIEDING)

BRENGEN = "brengen"
HALEN = "halen"

LEVERINGEN = (BRENGEN, HALEN)

# Zo lang houdt Marc de flessen vast voor wie van de lijst bestelt.
HOUDTIJD = timedelta(minutes=15)
# Voor een bestelling namens een lid en een gewonnen bieding.
BETAALTERMIJN = timedelta(hours=48)

MAX_REGELS = 25
MAX_AANTAL = 24
MAX_WAAR = 200

# Statussen waarbij een betaling bij Mollie nog kan slagen.
MOLLIE_LOPEND = ("open", "pending", "authorized")

# De sleutel die de web-app per bestelpoging meestuurt, bijvoorbeeld een UUID.
SLEUTEL = re.compile(r"^[A-Za-z0-9-]{8,64}$")


class OngeldigeBestelling(ValueError):
    """De aanvraag klopt niet. `code` gaat naar de web-app, de tekst niet."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


# De preciezere codes van de regels gaan alleen naar het logboek; de web-app krijgt één code (hoofdstuk 5, gekozen
# op 30 november 2026). De codes van de levering gaan ongewijzigd naar de web-app.
REGELCODES = (
    "geen_regels", "te_veel_regels", "ongeldige_regel", "ongeldig_aantal", "dubbele_wijn", "ongeldige_sleutel",
    "onbekende_wijn",
)
LEVERCODES = ("geen_levering", "onbekende_levering", "levering_niet_aangeboden", "geen_adres")


def code_voor_web(code: str) -> str:
    """De code uit OngeldigeBestelling zoals de web-app hem krijgt: `ongeldige_regels`, een code van de levering,
    of `fout` voor iets wat een aanvraag nooit kan veroorzaken (zoals een onbekende soort)."""
    if code in REGELCODES:
        return "ongeldige_regels"
    if code in LEVERCODES:
        return code
    return "fout"


def bestelling_id_uit_sleutel(lid_id: str, sleutel: Any) -> str:
    """Het nummer van een bestelling van de lijst, afgeleid van het lid en de sleutel van de poging.

    Stuurt de web-app dezelfde poging nog eens, bijvoorbeeld na een time-out, dan
    komt er hetzelfde nummer uit en weigert `reserveer_transactie` de tweede keer.
    Zo ontstaat er nooit een dubbele bestelling. Het lid zit in het nummer, zodat
    een sleutel van een ander lid nooit hetzelfde nummer geeft.
    """
    if not isinstance(sleutel, str) or not SLEUTEL.match(sleutel):
        raise OngeldigeBestelling("ongeldige_sleutel")
    return "b-" + hashlib.sha256("{}:{}".format(lid_id, sleutel).encode("utf-8")).hexdigest()[:32]


def valideer_regels(regels: Any) -> List[Dict[str, Any]]:
    """Controleert wat een lid instuurt en geeft alleen wijnId en aantal terug."""
    if not isinstance(regels, list) or not regels:
        raise OngeldigeBestelling("geen_regels")
    if len(regels) > MAX_REGELS:
        raise OngeldigeBestelling("te_veel_regels")
    schoon: List[Dict[str, Any]] = []
    gezien = set()
    for regel in regels:
        if not isinstance(regel, dict):
            raise OngeldigeBestelling("ongeldige_regel")
        wijn_id = regel.get("wijnId")
        aantal = regel.get("aantal")
        if not isinstance(wijn_id, str) or not wijn_id:
            raise OngeldigeBestelling("ongeldige_regel")
        if not geld.is_bedrag(aantal) or not 1 <= aantal <= MAX_AANTAL:
            raise OngeldigeBestelling("ongeldig_aantal")
        if wijn_id in gezien:
            raise OngeldigeBestelling("dubbele_wijn")
        gezien.add(wijn_id)
        schoon.append({"wijnId": wijn_id, "aantal": aantal})
    return schoon


def betaal_voor(*, soort: str, aangemaakt: datetime) -> datetime:
    """Tot wanneer betaald kan worden, gerekend vanaf het ontstaan van de bestelling.

    Van de lijst: 15 minuten, zo lang houdt Marc de flessen vast. Namens een lid:
    48 uur, want het lid betaalt pas als het Marcs betaallink opent. Bij een
    bieding: 48 uur na het sluiten van de bieding, het moment waarop de
    bestelling ontstaat. Het sluiten van de lijst speelt geen rol.
    """
    if soort == LIJST:
        return aangemaakt + HOUDTIJD
    if soort in (NAMENS, BIEDING):
        return aangemaakt + BETAALTERMIJN
    raise OngeldigeBestelling("onbekende_soort")


def _is_tijd(waarde: Any) -> TypeGuard[str]:
    if not isinstance(waarde, str):
        return False
    try:
        tijd.lees(waarde)
    except ValueError:
        return False
    return True


def valideer_lijst_levering(levering: Any) -> Dict[str, Dict[str, str]]:
    """Controleert wat Marc per lijst instelt en geeft alleen de bekende velden terug.

    De vorm is `{"brengen": {"van", "tot"}, "halen": {"van", "tot", "waar"}}`.
    Wat Marc niet aanbiedt, ontbreekt; minstens één van de twee moet er zijn.
    `van` en `tot` zijn UTC-tekst, `waar` is waar het lid ophaalt.
    """
    if not isinstance(levering, dict):
        raise OngeldigeBestelling("geen_levering_aangeboden")
    schoon: Dict[str, Dict[str, str]] = {}
    for soort in LEVERINGEN:
        keuze = levering.get(soort)
        if keuze is None:
            continue
        if not isinstance(keuze, dict):
            raise OngeldigeBestelling("ongeldige_levering")
        van, tot = keuze.get("van"), keuze.get("tot")
        if not _is_tijd(van) or not _is_tijd(tot) or van >= tot:
            raise OngeldigeBestelling("ongeldig_moment")
        schoon[soort] = {"van": van, "tot": tot}
        if soort == HALEN:
            waar = keuze.get("waar")
            if not isinstance(waar, str) or not waar.strip() or len(waar) > MAX_WAAR:
                raise OngeldigeBestelling("geen_ophaalplek")
            schoon[soort]["waar"] = waar.strip()
    if not schoon:
        raise OngeldigeBestelling("geen_levering_aangeboden")
    return schoon


def openbare_levering(levering: Any) -> Dict[str, Dict[str, str]]:
    """Wat een lid van de levering van een lijst ziet: alleen brengen en halen, met hun velden."""
    if not isinstance(levering, dict):
        return {}
    velden = {BRENGEN: ("van", "tot"), HALEN: ("van", "tot", "waar")}
    zichtbaar: Dict[str, Dict[str, str]] = {}
    for soort in LEVERINGEN:
        keuze = levering.get(soort)
        if isinstance(keuze, dict):
            zichtbaar[soort] = {veld: keuze[veld] for veld in velden[soort] if veld in keuze}
    return zichtbaar


def aangeboden(levering: Any) -> Tuple[str, ...]:
    """Welke levering een lijst aanbiedt, in vaste volgorde: brengen, halen."""
    if not isinstance(levering, dict):
        return ()
    return tuple(soort for soort in LEVERINGEN if isinstance(levering.get(soort), dict))


def valideer_levering(
    *, soort: str, levering: Optional[str], aangeboden: Sequence[str], heeft_adres: bool
) -> None:
    """Levering is brengen of halen, en alleen wat de lijst aanbiedt.

    `aangeboden` komt uit de lijst (zie `aangeboden`), `heeft_adres` uit het lid;
    beide uit de opslag, nooit uit de aanvraag. Brengen kan alleen naar een
    afleveradres. Bij een bieding kiest de winnaar pas na het betalen; daar mag
    levering bij het aanmaken leeg zijn. Bewaren bij Marc is uit de pilot gehaald
    en staat op de roadmap.
    """
    if levering is None:
        if soort != BIEDING:
            raise OngeldigeBestelling("geen_levering")
        return
    if levering not in LEVERINGEN:
        raise OngeldigeBestelling("onbekende_levering")
    if levering not in aangeboden:
        raise OngeldigeBestelling("levering_niet_aangeboden")
    if levering == BRENGEN and not heeft_adres:
        raise OngeldigeBestelling("geen_adres")


def mag_levering_kiezen(bestelling: Mapping[str, Any]) -> bool:
    """De winnaar van een bieding kiest brengen of halen na het betalen, tot de fles er is."""
    return (
        bestelling.get("soort") == BIEDING
        and bestelling.get("status") == BETAALD
        and not bestelling.get("afgeleverdOp")
    )


def nieuwe_bestelling(
    *,
    bestelling_id: str,
    lid_id: str,
    soort: str,
    lijst_id: Optional[str],
    regels: Sequence[Mapping[str, Any]],
    wijnen: Mapping[str, Mapping[str, Any]],
    levering: Optional[str],
    ingevoerd_door: str,
    aangemaakt: datetime,
    aangeboden: Sequence[str] = (),
    heeft_adres: bool = False,
) -> Dict[str, Any]:
    """Bouwt de bestelling op. Naam en prijs komen uit de opslag, nooit uit de aanvraag.

    `aangeboden` is de levering die Marc voor de lijst heeft ingesteld en
    `heeft_adres` zegt of het lid een afleveradres heeft; beide komen uit de
    opslag. Het adres zelf komt niet op de bestelling.
    """
    if soort not in SOORTEN:
        raise OngeldigeBestelling("onbekende_soort")
    valideer_levering(soort=soort, levering=levering, aangeboden=aangeboden, heeft_adres=heeft_adres)
    termijn = betaal_voor(soort=soort, aangemaakt=aangemaakt)
    volledig = []
    for regel in regels:
        wijn = wijnen.get(regel["wijnId"])
        # Een wijn zonder prijs is een bieding: die is niet van de lijst te bestellen.
        if wijn is None or "prijs" not in wijn:
            raise OngeldigeBestelling("onbekende_wijn")
        volledig.append(
            {
                "wijnId": regel["wijnId"],
                "naam": wijn["naam"],
                "aantal": regel["aantal"],
                "prijs": int(wijn["prijs"]),
            }
        )
    return {
        "bestellingId": bestelling_id,
        "lidId": lid_id,
        "soort": soort,
        "lijstId": lijst_id,
        "regels": volledig,
        "totaal": geld.totaal(volledig),
        "status": OPEN,
        "voorraadGereserveerd": soort != BIEDING,
        "betaalVoor": tijd.iso(termijn),
        "levering": levering,
        "ingevoerdDoor": ingevoerd_door,
        "aangemaakt": tijd.iso(aangemaakt),
    }


def reserveer_transactie(
    *,
    tabellen: Mapping[str, str],
    bestelling: Mapping[str, Any],
    wijnen: Mapping[str, Mapping[str, Any]],
    nu: datetime,
) -> List[Dict[str, Any]]:
    """Alles of niets: lijst open, voorraad omlaag per wijn op tafel, bestelling geschreven.

    `wijnen` zijn de wijnen zoals de handler ze net las (sterk consistent). Gaat een wijn door deze regel naar 0, dan
    is de voorwaarde `voorraad = :aantal` en zet dezelfde transactie `opSinds` en "de … is op" in de feed; anders is
    de voorwaarde `voorraad > :aantal`. Elke wijn moet op tafel staan (`opTafelSinds`), bij deze lijst horen en van
    de soort `vast` zijn.

    De volgorde is vast: eerst de lijst, dan één stap per regel, dan de bestelling, en daarna de rijen in de feed.
    `bestaat_al` rekent daarop.

    Mislukt de transactie, kijk dan in deze volgorde:

    1. `dynamo.opnieuw_proberen`: een ander lid bestelde op hetzelfde moment dezelfde wijn. Er is niets op; probeer
       het na een korte pauze opnieuw.
    2. `bestaat_al`: dezelfde poging kwam al eerder binnen. Geef de bestaande bestelling terug.
    3. Anders faalde een voorwaarde: lees de lijst en de wijnen opnieuw en vraag `waarom_niet_bestellen` of het nog
       kan. Zo ja, probeer opnieuw (samen hoogstens drie keer); zo nee, dan de code die die functie geeft.
    """
    from . import avond

    moment = tijd.iso(nu)
    stappen: List[Dict[str, Any]] = [
        {
            "ConditionCheck": {
                "TableName": tabellen["lijsten"],
                "Key": {"lijstId": dynamo.waarde(bestelling["lijstId"])},
                "ConditionExpression": "#status = :open AND openTot > :nu",
                "ExpressionAttributeNames": {"#status": "status"},
                "ExpressionAttributeValues": {
                    ":open": dynamo.waarde("open"),
                    ":nu": dynamo.waarde(moment),
                },
            }
        }
    ]
    feed: List[Dict[str, Any]] = []
    for regel in bestelling["regels"]:
        wijn = wijnen.get(regel["wijnId"]) or {}
        laatste = _getal(wijn.get("voorraad")) == regel["aantal"]
        waarden = {
            ":aantal": dynamo.waarde(regel["aantal"]),
            ":lijst": dynamo.waarde(bestelling["lijstId"]),
            ":vast": dynamo.waarde("vast"),
        }
        zet = "SET voorraad = voorraad - :aantal"
        voorwaarde = "voorraad > :aantal"
        if laatste:
            zet += ", opSinds = :nu"
            voorwaarde = "voorraad = :aantal"
            waarden[":nu"] = dynamo.waarde(moment)
            feed.append(avond.feed_rij(bestelling["lijstId"], avond.FEED_GEBEURTENIS, nu, tekst=OP_TEKST.format(korte_naam(wijn))))
        stappen.append(
            {
                "Update": {
                    "TableName": tabellen["wijnen"],
                    "Key": {"wijnId": dynamo.waarde(regel["wijnId"])},
                    "UpdateExpression": zet,
                    "ConditionExpression": voorwaarde
                    + " AND attribute_exists(opTafelSinds) AND lijstId = :lijst AND soort = :vast",
                    "ExpressionAttributeValues": waarden,
                }
            }
        )
    stappen.append(
        {
            "Put": {
                "TableName": tabellen["bestellingen"],
                "Item": dynamo.item(dict(bestelling)),
                "ConditionExpression": "attribute_not_exists(bestellingId)",
            }
        }
    )
    stappen.extend(avond.feed_put(tabellen, rij) for rij in feed)
    return stappen


def _getal(waarde: Any) -> Optional[int]:
    """Een aantal uit de opslag (Decimal) als int, of None."""
    if waarde is None or isinstance(waarde, bool):
        return None
    try:
        return int(waarde)
    except (TypeError, ValueError):
        return None


def korte_naam(wijn: Mapping[str, Any]) -> str:
    """Hoe de feed een wijn noemt: de korte naam, anders de naam."""
    return str(wijn.get("korteNaam") or wijn.get("naam") or "wijn")


OP_TEKST = "de {} is op"
WEER_TEKST = "de {} is weer te bestellen"
GENOMEN_TEKST = "een lid nam {} × {}"

AVOND_DICHT = "avond_dicht"
NIET_OP_TAFEL = "niet_op_tafel"
UITVERKOCHT = "uitverkocht"


def waarom_niet_bestellen(
    lijst: Optional[Mapping[str, Any]],
    wijnen: Mapping[str, Mapping[str, Any]],
    regels: Sequence[Mapping[str, Any]],
    nu: datetime,
) -> Optional[Tuple[str, List[str]]]:
    """Waarom deze regels nu niet te bestellen zijn, of None als het kan.

    `lijst` is de avond die open is (of None), `wijnen` de wijnen per wijnId, beide net gelezen. De volgorde is vast:
    `avond_dicht` (geen open avond, of `openTot` voorbij), dan `niet_op_tafel` met de eerste wijn die nog klaarstaat,
    dan `uitverkocht` met elke wijn waarvan te weinig over is. Een wijn die niet bij deze avond hoort of geen wijn
    van de lijst is, is een fout in de aanvraag: OngeldigeBestelling met `onbekende_wijn`.
    """
    if lijst is None or lijst.get("status") != "open" or not str(lijst.get("openTot") or "") > tijd.iso(nu):
        return (AVOND_DICHT, [])
    for regel in regels:
        wijn = wijnen.get(regel["wijnId"])
        if wijn is None or wijn.get("soort") != "vast" or wijn.get("lijstId") != lijst.get("lijstId"):
            raise OngeldigeBestelling("onbekende_wijn")
    for regel in regels:
        if not wijnen[regel["wijnId"]].get("opTafelSinds"):
            return (NIET_OP_TAFEL, [regel["wijnId"]])
    op = [regel["wijnId"] for regel in regels if (_getal(wijnen[regel["wijnId"]].get("voorraad")) or 0) < regel["aantal"]]
    if op:
        return (UITVERKOCHT, op)
    return None


def bestaat_al(redenen: Sequence[Mapping[str, Any]], regels: Sequence[Mapping[str, Any]]) -> bool:
    """Of de bestelling er al stond: dezelfde poging is twee keer verstuurd.

    De bestelling is de laatste stap van `reserveer_transactie`. Bij een herhaling
    kan ook een wijn als op gemeld worden, omdat de eerste poging de voorraad al
    verlaagde; daarom gaat deze controle vóór `uitverkocht`.
    """
    positie = len(regels) + 1
    return positie < len(redenen) and redenen[positie].get("Code") == "ConditionalCheckFailed"


@dataclass(frozen=True)
class Besluit:
    """Wat er na een melding van Mollie met de bestelling moet gebeuren."""

    nieuwe_status: Optional[str] = None
    controle_nodig: bool = False


def besluit_na_melding(
    status: str,
    mollie_status: str,
    *,
    betaling_id: str,
    betaald_met: Optional[str],
    terugbetaald: bool = False,
) -> Besluit:
    """Wat een melding van Mollie voor één bestelling betekent.

    `betaling_id` is de betaling waar de melding over gaat. `betaald_met` is de
    betaling waarmee de bestelling eerder op betaald is gezet (`mollieBetalingId`
    op de bestelling), of None als dat nog niet gebeurd is.
    """
    if terugbetaald and status == BETAALD and betaling_id == betaald_met:
        # Of Mollie de status van een terugbetaalde betaling op `paid` laat, staat niet letterlijk in de documentatie;
        # daarom telt de terugbetaling hier ook bij een andere status.
        return Besluit(nieuwe_status=TERUGBETAALD)
    if mollie_status != "paid":
        return Besluit()
    if status == OPEN:
        return Besluit(nieuwe_status=BETAALD)
    if status == VERLOPEN:
        # Betaald nadat de voorraad is teruggegeven: Marc levert alsnog of betaalt terug.
        return Besluit(controle_nodig=True)
    if betaling_id != betaald_met:
        # Een tweede betaling voor een bestelling die al betaald is: het lid heeft
        # dubbel betaald en Marc betaalt die terug. Is dat gebeurd, dan is het klaar.
        return Besluit() if terugbetaald else Besluit(controle_nodig=True)
    # Dezelfde melding nog eens.
    return Besluit()


NIETS = "niets"
WACHT = "wacht"
VERWERK_BETALING = "verwerk_betaling"
VERLOOP = "verloop"


def besluit_op_termijn(status: str, mollie_statussen: Sequence[str]) -> str:
    """Wat de taak op betaalVoor moet doen.

    `mollie_statussen` zijn de statussen van alle betalingen die het lid voor deze
    bestelling startte, niet alleen de laatste: een eerdere betaling kan nog
    slagen nadat een latere is afgebroken.
    """
    if status != OPEN:
        return NIETS
    if "paid" in mollie_statussen:
        return VERWERK_BETALING
    if any(mollie_status in MOLLIE_LOPEND for mollie_status in mollie_statussen):
        return WACHT
    return VERLOOP


def betaald_wijziging(
    *, tabellen: Mapping[str, str], bestelling_id: str, betaling_id: str, nu: datetime
) -> Dict[str, Any]:
    """Zet de bestelling op betaald, alleen als hij nog open is, en onthoudt met welke betaling.

    Een betaling hoort bij precies één bestelling. Faalt de voorwaarde, dan was
    de bestelling al betaald of verlopen. Lees hem dan opnieuw en vraag aan
    `besluit_na_melding` of het dezelfde melding was of een tweede betaling.
    """
    return {
        "TableName": tabellen["bestellingen"],
        "Key": {"bestellingId": dynamo.waarde(bestelling_id)},
        "UpdateExpression": "SET #status = :betaald, betaaldOp = :nu, mollieBetalingId = :betaling",
        "ConditionExpression": "#status = :open",
        "ExpressionAttributeNames": {"#status": "status"},
        "ExpressionAttributeValues": {
            ":betaald": dynamo.waarde(BETAALD),
            ":open": dynamo.waarde(OPEN),
            ":nu": dynamo.waarde(tijd.iso(nu)),
            ":betaling": dynamo.waarde(betaling_id),
        },
    }


def mag_betalen(*, status: str, betaal_voor: str, nu: datetime) -> bool:
    """Een bestelling is te betalen zolang hij open is en de termijn niet voorbij.

    Elke bestelling wordt apart betaald, ook als de lijst nog open staat. Een
    betaling die vlak voor betaalVoor start, kan nog slagen: daarvoor wacht
    `besluit_op_termijn`.
    """
    return status == OPEN and tijd.iso(nu) < betaal_voor


def verloop_transactie(
    *,
    tabellen: Mapping[str, str],
    bestelling: Mapping[str, Any],
    nu: datetime,
    wijnen: Optional[Mapping[str, Mapping[str, Any]]] = None,
    lijst_open: bool = False,
) -> List[Dict[str, Any]]:
    """Zet de bestelling op verlopen en geeft de voorraad terug, alleen als hij nog open is.

    `wijnen` zijn de wijnen van de regels zoals de taak ze net las. Stond een wijn op 0, dan komt hij door deze bon
    weer boven 0: de voorwaarde is dan `voorraad = 0`, `opSinds` wordt gewist en, als de avond nog open is
    (`lijst_open`), komt "de … is weer te bestellen" in de feed. Stond hij boven 0, dan is de voorwaarde
    `voorraad > 0`. Veranderde dat intussen, dan faalt de transactie en probeert de volgende ronde het opnieuw.
    Zonder gelezen wijn geldt alleen dat de wijn bestaat.
    """
    from . import avond

    stappen: List[Dict[str, Any]] = [
        {
            "Update": {
                "TableName": tabellen["bestellingen"],
                "Key": {"bestellingId": dynamo.waarde(bestelling["bestellingId"])},
                "UpdateExpression": "SET #status = :verlopen, verlopenOp = :nu",
                "ConditionExpression": "#status = :open",
                "ExpressionAttributeNames": {"#status": "status"},
                "ExpressionAttributeValues": {
                    ":verlopen": dynamo.waarde(VERLOPEN),
                    ":open": dynamo.waarde(OPEN),
                    ":nu": dynamo.waarde(tijd.iso(nu)),
                },
            }
        }
    ]
    feed: List[Dict[str, Any]] = []
    if bestelling.get("voorraadGereserveerd"):
        for regel in bestelling["regels"]:
            wijn = (wijnen or {}).get(regel["wijnId"])
            stap: Dict[str, Any] = {
                "TableName": tabellen["wijnen"],
                "Key": {"wijnId": dynamo.waarde(regel["wijnId"])},
                "UpdateExpression": "SET voorraad = voorraad + :aantal",
                "ConditionExpression": "attribute_exists(wijnId)",
                "ExpressionAttributeValues": {":aantal": dynamo.waarde(int(regel["aantal"]))},
            }
            gelezen = None if wijn is None else _getal(wijn.get("voorraad"))
            if gelezen is not None:
                stap["ExpressionAttributeValues"][":nul"] = dynamo.waarde(0)
                if gelezen == 0:
                    stap["UpdateExpression"] += " REMOVE opSinds"
                    stap["ConditionExpression"] = "voorraad = :nul"
                    if lijst_open and bestelling.get("lijstId"):
                        tekst = WEER_TEKST.format(korte_naam(wijn or {}))
                        feed.append(avond.feed_rij(bestelling["lijstId"], avond.FEED_GEBEURTENIS, nu, tekst=tekst))
                else:
                    stap["ConditionExpression"] = "voorraad > :nul"
            stappen.append({"Update": stap})
    stappen.extend(avond.feed_put(tabellen, rij) for rij in feed)
    return stappen


def genomen_rijen(
    bestelling: Mapping[str, Any], wijnen: Mapping[str, Mapping[str, Any]], nu: datetime
) -> List[Dict[str, Any]]:
    """"Een lid nam 2 × Janasse" per regel, voor de feed, als een bestelling van een avond op betaald gaat.

    Zonder `lidId` en zonder naam: alleen het aantal en de korte naam van de wijn. Een bestelling zonder avond
    (de veiling) geeft niets.
    """
    from . import avond

    lijst_id = bestelling.get("lijstId")
    if not lijst_id:
        return []
    return [
        avond.feed_rij(
            lijst_id, avond.FEED_GEBEURTENIS, nu,
            tekst=GENOMEN_TEKST.format(int(regel["aantal"]), korte_naam(wijnen.get(regel["wijnId"]) or regel)),
        )
        for regel in bestelling.get("regels") or []
    ]


def betaald_transactie(
    *, tabellen: Mapping[str, str], bestelling: Mapping[str, Any], betaling_id: str, wijnen: Mapping[str, Mapping[str, Any]],
    nu: datetime,
) -> List[Dict[str, Any]]:
    """De bestelling op betaald (alleen als hij nog open is), met "een lid nam" in de feed in dezelfde transactie.

    Zo komt een bon die vervalt nooit in de feed.
    """
    from . import avond

    stappen: List[Dict[str, Any]] = [
        {"Update": betaald_wijziging(tabellen=tabellen, bestelling_id=bestelling["bestellingId"], betaling_id=betaling_id, nu=nu)}
    ]
    stappen.extend(avond.feed_put(tabellen, rij) for rij in genomen_rijen(bestelling, wijnen, nu))
    return stappen


def terugbetaald_wijziging(
    *, tabellen: Mapping[str, str], bestelling_id: str, betaling_id: str, nu: datetime
) -> Dict[str, Any]:
    """Van betaald naar terugbetaald, alleen als de bestelling betaald is met deze betaling."""
    return {
        "TableName": tabellen["bestellingen"],
        "Key": {"bestellingId": dynamo.waarde(bestelling_id)},
        "UpdateExpression": "SET #status = :terug, terugbetaaldOp = :nu",
        "ConditionExpression": "#status = :betaald AND mollieBetalingId = :betaling",
        "ExpressionAttributeNames": {"#status": "status"},
        "ExpressionAttributeValues": {
            ":terug": dynamo.waarde(TERUGBETAALD),
            ":betaald": dynamo.waarde(BETAALD),
            ":betaling": dynamo.waarde(betaling_id),
            ":nu": dynamo.waarde(tijd.iso(nu)),
        },
    }


def controle_wijziging(*, tabellen: Mapping[str, str], bestelling_id: str) -> Dict[str, Any]:
    """Zet `controleNodig` aan. Zonder voorwaarde op de status: de status blijft wat hij is."""
    return {
        "TableName": tabellen["bestellingen"],
        "Key": {"bestellingId": dynamo.waarde(bestelling_id)},
        "UpdateExpression": "SET controleNodig = :ja",
        "ConditionExpression": "attribute_exists(bestellingId)",
        "ExpressionAttributeValues": {":ja": dynamo.waarde(True)},
    }


# ---- Betalen bij Mollie ----

def omschrijving(bestelling_id: str) -> str:
    """De omschrijving bij Mollie, die op het bankafschrift staat: zonder naam van een lid.

    "Wijnclub, bon " met de eerste 8 tekens van het nummer na `b-`. Een label, geen tekst in Marcs stem.
    """
    nummer = bestelling_id[2:] if bestelling_id.startswith("b-") else bestelling_id
    return "Wijnclub, bon {}".format(nummer[:8])


def volgende_poging(bestelling: Mapping[str, Any]) -> int:
    """Het nummer van de volgende betaalpoging: 1 voor de eerste betaling, daarna één meer dan er al zijn."""
    return len(bestelling.get("betaalpogingen") or []) + 1


def idempotentie_sleutel(bestelling_id: str, poging: int) -> str:
    """De kop `Idempotency-Key` bij Mollie: dezelfde poging maakt zo geen tweede betaling."""
    return "{}#{}".format(bestelling_id, poging)


def betaling_stappen(
    *, tabellen: Mapping[str, str], bestelling: Mapping[str, Any], betaling_id: str, nu: datetime
) -> List[Dict[str, Any]]:
    """Een gestarte betaling vastleggen: de rij in `betalingen` en het nummer bij `betaalpogingen`. Alles of niets.

    De rij in `betalingen` koppelt de melding van Mollie aan de bestelling. Hij wordt alleen geschreven als hij er
    nog niet is: Mollie kan met dezelfde `Idempotency-Key` dezelfde betaling teruggeven. Het nummer komt alleen bij
    `betaalpogingen` als het er nog niet in staat.
    """
    return [
        {
            "Put": {
                "TableName": tabellen["betalingen"],
                "Item": dynamo.item({
                    "mollieBetalingId": betaling_id,
                    "bestellingId": bestelling["bestellingId"],
                    "lidId": bestelling["lidId"],
                    "bedrag": int(bestelling["totaal"]),
                    "aangemaakt": tijd.iso(nu),
                }),
                "ConditionExpression": "attribute_not_exists(mollieBetalingId)",
            }
        },
        {
            "Update": {
                "TableName": tabellen["bestellingen"],
                "Key": {"bestellingId": dynamo.waarde(bestelling["bestellingId"])},
                "UpdateExpression": "SET betaalpogingen = list_append(if_not_exists(betaalpogingen, :leeg), :nieuw)",
                "ConditionExpression": "attribute_exists(bestellingId)",
                "ExpressionAttributeValues": {
                    ":leeg": dynamo.waarde([]),
                    ":nieuw": dynamo.waarde([betaling_id]),
                },
            }
        },
    ]


# ---- Wat een lid en Marc zien ----

# Wat een lid van een eigen bestelling ziet (contract/bestelling.schema.json). Zonder lidId, betaalpogingen,
# mollieBetalingId, controleNodig en bestelduur.
LID_VELDEN = (
    "bestellingId", "soort", "lijstId", "regels", "totaal", "status", "betaalVoor", "levering", "ingevoerdDoor",
    "aangemaakt", "betaaldOp", "afgeleverdOp",
)
REGEL_VELDEN = ("wijnId", "naam", "aantal", "prijs")


def voor_lid(bestelling: Mapping[str, Any]) -> Dict[str, Any]:
    """Een bestelling zoals het lid hem ziet. `levering` staat er altijd, ook als `null` bij een gewonnen fles."""
    uit: Dict[str, Any] = {veld: bestelling[veld] for veld in LID_VELDEN if bestelling.get(veld) is not None}
    uit["regels"] = [
        {veld: regel[veld] for veld in REGEL_VELDEN if regel.get(veld) is not None} for regel in bestelling.get("regels") or []
    ]
    uit["levering"] = bestelling.get("levering")
    return uit


def mijn_bestellingen(bestellingen: Sequence[Mapping[str, Any]], lijst_id: Optional[str]) -> List[Dict[str, Any]]:
    """GET /api/mijn/bestellingen: de bestellingen van het lid op de laatste avond, ook afgeleverde en vervallen,
    plus gewonnen flessen die nog niet zijn afgeleverd. De nieuwste eerst."""
    gekozen = [
        bestelling
        for bestelling in bestellingen
        if (lijst_id is not None and bestelling.get("lijstId") == lijst_id)
        or (bestelling.get("soort") == BIEDING and not bestelling.get("afgeleverdOp"))
    ]
    gekozen.sort(key=lambda bestelling: str(bestelling.get("aangemaakt") or ""), reverse=True)
    return [voor_lid(bestelling) for bestelling in gekozen]


def tellers(bestellingen: Sequence[Mapping[str, Any]]) -> Dict[str, int]:
    """De tellers van een avond voor Marc: verkochte flessen, bonnen en het betaalde bedrag, alleen van betaalde bonnen."""
    betaald = [bestelling for bestelling in bestellingen if bestelling.get("status") == BETAALD]
    return {
        "flessen": sum(int(regel["aantal"]) for bestelling in betaald for regel in bestelling.get("regels") or []),
        "bonnen": len(betaald),
        "betaald": sum(int(bestelling.get("totaal") or 0) for bestelling in betaald),
    }


# ---- De tijdlijn (hoofdstuk 3, Tijdlijn en signalen) ----

TIJDLIJN_STAPPEN = (
    "gemaakt", "betaling-gestart", "betaling-niet-gestart", "terug-van-betalen", "melding-mollie", "betaald",
    "verlopen", "terugbetaald", "herinnerd", "betaallink-verstuurd", "afgeleverd", "niet-afgeleverd",
)
TIJDLIJN_BEWAREN = timedelta(days=180)
_MOLLIE_STATUS = re.compile(r"^[a-z_]{1,20}$")


def tijdlijn_rij(
    bestelling_id: str, stap: str, nu: datetime, *, poging: Optional[int] = None, mollie_status: Optional[str] = None,
    kenmerk: Optional[str] = None,
) -> Dict[str, Any]:
    """Eén stap in de tijdlijn van een bestelling. Nooit een lidId, naam, adres of bedrag.

    `poging` hoort alleen bij `betaling-gestart`, `mollie_status` alleen bij `melding-mollie`. `vervaltOp` is 180
    dagen na het tijdstip, in seconden sinds 1970, zodat DynamoDB de rij daarna opruimt.
    """
    from . import avond

    if stap not in TIJDLIJN_STAPPEN:
        raise ValueError("onbekende stap")
    if (poging is not None) != (stap == "betaling-gestart"):
        raise ValueError("poging hoort alleen bij betaling-gestart")
    if (mollie_status is not None) != (stap == "melding-mollie"):
        raise ValueError("mollieStatus hoort alleen bij melding-mollie")
    if poging is not None and (not geld.is_bedrag(poging) or poging < 1):
        raise ValueError("poging is 1 of meer")
    if mollie_status is not None and not _MOLLIE_STATUS.match(mollie_status):
        raise ValueError("onbekende status van Mollie")
    moment = tijd.iso(nu)
    rij: Dict[str, Any] = {
        "bestellingId": bestelling_id,
        "tijdstipId": "{}#{}".format(moment, kenmerk or avond.nieuw_kenmerk()),
        "tijdstip": moment,
        "stap": stap,
        "vervaltOp": int((nu + TIJDLIJN_BEWAREN).timestamp()),
    }
    if poging is not None:
        rij["poging"] = poging
    if mollie_status is not None:
        rij["mollieStatus"] = mollie_status
    return rij


def terug_al_gemeld(rijen: Sequence[Mapping[str, Any]]) -> bool:
    """Of `terug-van-betalen` al in de tijdlijn staat na de laatste `betaling-gestart`, of er nog geen betaling is.

    `rijen` zijn de rijen van één bestelling, op volgorde. Zo komt de stap hoogstens één keer per betaalpoging.
    """
    laatste = max((i for i, rij in enumerate(rijen) if rij.get("stap") == "betaling-gestart"), default=None)
    if laatste is None:
        return True
    return any(rij.get("stap") == "terug-van-betalen" for rij in rijen[laatste + 1:])
