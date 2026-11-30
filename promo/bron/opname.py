"""Neemt het promofilmpje op: de regiepagina met de echte web-app in een iframe.

Gebruik: python opname.py <uitmap> <regie-url> <app-url>
Schrijft beelden (jpg, 1080 × 1920) naar <uitmap>/beelden en de tijden naar <uitmap>/tijdlijn.json.
De opname loopt in echte tijd via Page.startScreencast van Chromium; monteer.swift maakt er 30 beelden per
seconde van. Alles in de app is voorbeeldinhoud: er wordt niets besteld of betaald.
"""
import base64
import json
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright

UIT, REGIE, APP = sys.argv[1], sys.argv[2], sys.argv[3].rstrip('/')
os.makedirs(f'{UIT}/beelden', exist_ok=True)

beelden = []  # {'t': tijd, 'f': bestand}
gebeurd = []  # {'t': tijd, 'soort': ...}


def noteer(soort):
    gebeurd.append({'t': time.time(), 'soort': soort})


with sync_playwright() as p:
    browser = p.chromium.launch(args=['--font-render-hinting=none'])
    pg = browser.new_page(viewport={'width': 1080, 'height': 1920}, device_scale_factor=1)
    pg.set_default_timeout(10000)
    pg.goto(REGIE)
    pg.evaluate(f"regie.appLaden('{APP}/#/')")
    app = pg.frame_locator('#app')
    fr = None
    for _ in range(40):
        fr = next((f for f in pg.frames if f.url.startswith(APP)), None)
        if fr:
            break
        pg.wait_for_timeout(250)
    if fr is None:
        sys.exit(f'De web-app laadt niet in de regiepagina. Draait de dev-server op {APP}?')
    fr.wait_for_load_state()
    app.locator('input[type=email]').wait_for()
    r = pg.evaluate

    # Klikken die niet in beeld zijn (achter het gesprek): een klikgebeurtenis zonder muis.
    def verborgen(locator):
        locator.dispatch_event('click')
        pg.wait_for_timeout(220)

    def balk():
        verborgen(app.get_by_text('Voorbeeld · er wordt niets besteld'))
        pg.wait_for_timeout(200)

    def proef(tekst):
        balk()
        verborgen(app.locator('button').filter(has_text=tekst).first)
        pg.wait_for_timeout(250)

    def sluit_blad():
        fr.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))")
        pg.wait_for_timeout(600)

    # Een tik in beeld: eerst de gouden cirkel, dan de echte klik.
    def tik(locator, na=450):
        locator.scroll_into_view_if_needed()
        box = locator.bounding_box()
        r(f"regie.tik({box['x'] + box['width'] / 2}, {box['y'] + box['height'] / 2})")
        pg.wait_for_timeout(140)
        locator.click()
        pg.wait_for_timeout(na)

    def scrol(y, ms=900):
        fr.evaluate(f"window.scrollTo({{top: {y}, behavior: 'smooth'}})")
        pg.wait_for_timeout(ms)

    # --- Voorbereiding, nog niet in beeld: een lopende avond, de veiling volgens het plan ---
    proef('Sla inloggen over')
    proef('Spring naar de lopende avond')
    balk()
    verborgen(app.locator('button').filter(has_text='De veiling loopt altijd'))
    sluit_blad()
    fr.evaluate("location.hash = '#/beheer/nieuw'")
    pg.wait_for_timeout(1200)

    # --- Opname starten ---
    cdp = pg.context.new_cdp_session(pg)
    teller = [0]

    def beeld(e):
        n = teller[0]
        teller[0] += 1
        pad = f'{UIT}/beelden/{n:05d}.jpg'
        with open(pad, 'wb') as f:
            f.write(base64.b64decode(e['data']))
        beelden.append({'t': e['metadata']['timestamp'], 'f': os.path.basename(pad)})
        try:
            cdp.send('Page.screencastFrameAck', {'sessionId': e['sessionId']})
        except Exception:
            pass

    cdp.on('Page.screencastFrame', beeld)
    cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 90, 'maxWidth': 1080, 'maxHeight': 1920, 'everyNthFrame': 1})
    noteer('begin')

    # 1. Openingskaart
    r("""regie.kaart({k: 'Marcs wijnclub · nieuw', foto: 'open.jpg',
        regels: [{t: 'Van de groep'}, {t: 'naar je glas.', g: true}],
        s: 'Zo bestel je straks wijn bij Marc.'})""")
    pg.wait_for_timeout(3400)

    # 2. Marc fotografeert de fles
    r("regie.kop('Stap 1 · Marc', 'Foto van<br>de fles')")
    r('regie.telefoon(true)')
    r('regie.toonApp()')
    r('regie.voortgang(0.1)')
    r('regie.kaartWeg()')
    pg.wait_for_timeout(1500)
    sluiter = app.locator('label.sluiter')
    box = sluiter.bounding_box()
    r(f"regie.tik({box['x'] + box['width'] / 2}, {box['y'] + box['height'] / 2})")
    noteer('sluiter')
    pg.wait_for_timeout(150)
    # De sluiter opent op een computer de bestandskiezer; de voorbeeldfoto doet hetzelfde als een foto.
    app.get_by_text('Gebruik de voorbeeldfoto').dispatch_event('click')
    pg.wait_for_timeout(1300)
    r("regie.kop('Stap 1 · Marc', 'De app leest<br>het etiket')")
    r("regie.onder('In de pilot leest een taalmodel het etiket. Hier is het een voorbeeld.')")
    pg.wait_for_timeout(1300)
    scrol(260, 1300)
    scrol(0, 500)
    tik(app.get_by_role('button', name='Klopt, verder'), 700)

    # 3. Lijst, prijs, klaar
    r("regie.kop('Stap 2 · Marc', 'Lijst, prijs,<br>klaar')")
    r("regie.onder('')")
    r('regie.voortgang(0.22)')
    pg.wait_for_timeout(1300)
    tik(app.get_by_role('button', name='Zet klaar voor'), 2300)

    # 4. Marc zet de link in de groep
    r("regie.kop('Stap 3 · Marc', 'De link in<br>de groep')")
    r('regie.voortgang(0.34)')
    r("regie.onder('Voorbeeldtekst. Marc kiest zelf zijn woorden. Leden zijn verzonnen.')")
    pg.evaluate('window.__klaar = false; regie.waMarc().then(() => { window.__klaar = true; window.__klaarT = Date.now() / 1000 })')
    # Ondertussen, achter het gesprek: Marc zet de wijnen op tafel en het lid is nog niet ingelogd.
    pg.wait_for_timeout(300)
    proef('Marc zet de Chianti')
    proef('Marc zet de Soave')
    proef('Log uit')
    fr.evaluate("location.hash = '#/'; window.scrollTo(0, 0)")
    pg.wait_for_function('window.__klaar', timeout=30000)
    # De wachttijd na het gesprek wordt er straks uitgeknipt.
    knip = (pg.evaluate('window.__klaarT') - 0.5, time.time())

    # 5. Het lid tikt op de link
    r("regie.kop('Stap 4 · Jij', 'Eén tik op<br>de link')")
    r('regie.voortgang(0.46)')
    r("regie.onder('Voorbeeldtekst. Leden zijn verzonnen.')")
    r('regie.waLid()')
    pg.wait_for_timeout(2700)
    plek = r('regie.linkPlek()')
    r(f"regie.tik({plek['x']}, {plek['y']})")
    pg.wait_for_timeout(250)
    r('regie.naarApp()')
    pg.wait_for_timeout(900)

    # 6. De eerste keer: e-mail en code
    r("regie.kop('De eerste keer', 'E-mail, code,<br>binnen')")
    r("regie.onder('Geen wachtwoord, geen app installeren.')")
    r('regie.voortgang(0.58)')
    veld = app.locator('input[type=email]')
    veld.fill('')
    tik(veld, 200)
    veld.press_sequentially('lid-1@voorbeeld.nl', delay=45)
    noteer('typen')
    pg.wait_for_timeout(300)
    tik(app.get_by_role('button', name='Stuur mij een code'), 900)
    tik(app.get_by_role('button', name='Open mail'), 1500)
    tik(app.locator('button').filter(has_text='Ja, kom binnen'), 900)

    # 7. Vanavond bij Marc: kies je flessen. De feed opent bij de nieuwste wijn, onderaan.
    r("regie.kop('Vanavond bij Marc', 'Kies je<br>flessen')")
    r("regie.onder('')")
    r('regie.voortgang(0.7)')
    pg.wait_for_timeout(900)
    hoogte = fr.evaluate('document.documentElement.scrollHeight - innerHeight')
    scrol(hoogte - 520, 1100)
    scrol(hoogte, 1200)
    plus = app.get_by_role('button', name='Eén fles meer van Cantina Voorbeeld Soave Classico 2023')
    tik(plus, 500)
    tik(plus, 900)

    # 8. Brengen of halen
    r("regie.kop('Jouw bon', 'Breng of<br>haal')")
    r('regie.voortgang(0.8)')
    tik(app.locator('button').filter(has_text=re.compile(r'^\s*Bestel\s*$', re.I)), 1300)
    tik(app.locator('[role=radio]').filter(has_text='Breng'), 1100)

    # 9. Betalen met iDEAL (het voorbeeld van de betaalpagina; er wordt niets betaald)
    r("regie.kop('Meteen betalen', 'Met iDEAL')")
    r("regie.onder('Voorbeeld: er wordt niets betaald.')")
    r('regie.voortgang(0.9)')
    tik(app.locator('button').filter(has_text='Betaal met iDEAL'), 1500)
    tik(app.locator('button').filter(has_text='Betaling lukt'), 600)
    noteer('betaald')
    r("regie.kop('Klaar', 'Betaald.<br>Marc brengt ze.')")
    r("regie.onder('')")
    r('regie.voortgang(1)')
    pg.wait_for_timeout(1000)
    scrol(300, 1500)
    pg.wait_for_timeout(800)

    # 10. Slotkaart
    r("""regie.kaart({k: 'Marcs wijnclub', foto: 'eind.jpg', midden: true,
        regels: [{t: 'Foto.'}, {t: 'Link.'}, {t: 'Besteld.', g: true}],
        s: 'Binnenkort in de pilot.',
        v: 'Prototype. Wijnen, teksten, prijzen en leden zijn voorbeelden. Er is niets besteld of betaald.'})""")
    pg.wait_for_timeout(4200)
    noteer('eind')

    cdp.send('Page.stopScreencast')
    pg.wait_for_timeout(300)
    gebeurd.extend(pg.evaluate('regie.gebeurd'))
    browser.close()

gebeurd.sort(key=lambda g: g['t'])
# Knip de wachttijd achter het gesprek eruit; alles daarna schuift naar voren.
a, b = knip
if b - a > 0.1:
    lengte = b - a
    houd = [x for x in beelden if x['t'] <= a or x['t'] >= b]
    voor_b = [x for x in beelden if x['t'] < b]
    if voor_b:
        houd.append({'t': b, 'f': voor_b[-1]['f']})
    beelden = sorted(({'t': x['t'] - lengte if x['t'] >= b else x['t'], 'f': x['f']} for x in houd), key=lambda x: x['t'])
    gebeurd = [{'t': g['t'] - lengte if g['t'] >= b else g['t'], 'soort': g['soort']} for g in gebeurd if not (a < g['t'] < b)]
    print('geknipt', round(lengte, 2), 's')
json.dump({'beelden': beelden, 'gebeurd': gebeurd}, open(f'{UIT}/tijdlijn.json', 'w'), indent=0)
print('beelden', len(beelden), 'duur', round(beelden[-1]['t'] - beelden[0]['t'], 2))
