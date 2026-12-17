---
name: verify
description: Laat zien dat een wijziging aan de web-app werkt zoals een lid hem gebruikt. Gebruik dit voordat je een wijziging aan schermen, bestellen, betalen of bieden commit, of als iemand vraagt om het te controleren of te laten zien.
---

# Een wijziging nalopen als een lid

Het doel: bewijzen dat wat een lid ziet en doet, werkt. Groene unit-tests zijn daar geen bewijs voor.

1. Draai eerst de snelle controles: `pytest` en `cd app && npm run lint && npm test`. Faalt er iets, herstel dat eerst.
2. Start de web-app met `preview_start` en de naam `web-app` uit `.claude/launch.json`. Daarachter zit de voorbeeldserver; er gaat niets naar AWS of Mollie.
3. Open het scherm dat de wijziging raakt, op telefoonformaat (`resize_window` met `mobile`), want de meeste leden bestellen op hun telefoon.
4. Doorloop de stroom zoals een lid: bijvoorbeeld een wijn kiezen, brengen of halen, betalen; of een bod plaatsen. Gebruik alleen verzonnen leden zoals `lid-1`.
5. Probeer ook één geval dat moet mislukken, zoals een bod onder het hoogste bod of een bestelling na sluiting, en kijk of de foutmelding algemeen en in de je-vorm is.
6. Kijk in `read_console_messages` of er fouten zijn.
7. Laat het resultaat zien: een schermafbeelding van de gewijzigde stap en wat je hebt doorlopen. Wat je niet kon nalopen, noem je.

Zet de viewport daarna terug met `resize_window` en `desktop`.
