# Bron van het promofilmpje

Hiermee is `promo/marcs-wijnclub-whatsapp.mp4` gemaakt. Het filmpje toont het gemak van de wijnclub, van WhatsApp tot een betaalde bestelling. Het duurt ongeveer 53 seconden en is staand: 1080 × 1920 pixels, 30 beelden per seconde.

1. Marc fotografeert een fles in Beheer en de app leest het etiket. Hij kiest Lijst en zet de wijn klaar.
2. Marc zet de link in de groep.
3. Een lid tikt op de link, logt in met e-mail en code en kiest twee flessen.
4. Het lid kiest brengen en betaalt met iDEAL.

## Opnieuw maken

```bash
promo/bron/maak.sh
```

Nodig: macOS met `swiftc`, Node, de `.venv` met Playwright en Chromium, en `npm ci` in `app/`. Het script start zelf een dev-server als er geen draait op poort 5173. Het filmpje komt in `promo/marcs-wijnclub-whatsapp.mp4`; geef een ander pad mee om dat bestand niet te overschrijven.

## Hoe het werkt

| Bestand | Wat |
| --- | --- |
| `regie.html` | Het beeld: titelkaarten, een telefoon met de echte web-app in een iframe en een nagebouwd groepsgesprek |
| `opname.py` | Bedient de app met Playwright en legt elk beeld vast via de screencast van Chromium. De wachttijd achter het gesprek, waarin de app wordt voorbereid, knipt het eruit |
| `geluid.js` | Een eigen beat van 90 BPM en geluidjes op de tikken, zonder samples van anderen |
| `monteer.swift` | Maakt van de beelden en het geluid een H.264-mp4 met AVFoundation. Op deze machine is er geen ffmpeg met H.264 |

## Afspraken

- Alles in de app is voorbeeldinhoud. Er wordt niets besteld of betaald, en de gouden voorbeeldbalk blijft in beeld.
- Het groepsgesprek is nagebouwd en is geen WhatsApp. De groepsnaam is die van Marcs echte groep. De leden zijn verzonnen; namen, nummers en foto's uit de echte groep komen er nooit in.
- Marcs bericht in de groep is een voorbeeldtekst en staat in beeld als voorbeeld. Marc moet die tekst goedkeuren voordat het filmpje openbaar wordt.
- De link `wijnclub.voorbeeld.nl` is een voorbeeld; de club heeft nog geen eigen domein.
