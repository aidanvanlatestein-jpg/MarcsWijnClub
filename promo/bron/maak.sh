#!/usr/bin/env bash
# Maakt het promofilmpje "Van de groep naar je glas" opnieuw: opname, geluid en montage.
# Gebruik (vanuit de repository): promo/bron/maak.sh [uit.mp4]
# Nodig: macOS met Xcode-gereedschap (swiftc), Node, de .venv met Playwright en Chromium, en `npm ci` in app/.
# Er wordt niets besteld of betaald: de web-app draait als prototype met voorbeeldinhoud.
set -euo pipefail

BRON="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$BRON/../.." && pwd)"
UIT="${1:-$REPO/promo/marcs-wijnclub-whatsapp.mp4}"
APP_URL="http://localhost:5173"
REGIE_POORT=5180
WERK="$(mktemp -d)"
PIDS=()

opruimen() {
  for pid in "${PIDS[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done
  rm -rf "$WERK"
}
trap opruimen EXIT

# De regiepagina met lettertypen en foto's in een tijdelijke map
mkdir -p "$WERK/regie/f" "$WERK/regie/img"
cp "$BRON/regie.html" "$WERK/regie/index.html"
for w in 400 500 600 700 800; do
  cp "$REPO/app/node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-$w-normal.woff2" "$WERK/regie/f/"
done
cp "$REPO/photos/PHOTO-2026-08-13-21-14-24.jpg" "$WERK/regie/img/open.jpg"   # Querciabella, opening
cp "$REPO/photos/PHOTO-2026-08-19-19-35-16.jpg" "$WERK/regie/img/kist.jpg"   # houten kist, groepsicoon
cp "$REPO/photos/PHOTO-2026-11-05-19-38-31.jpg" "$WERK/regie/img/eind.jpg"   # twee flessen, slotkaart
cp "$REPO/app/public/marc/sfeer.jpg" "$WERK/regie/img/sfeer.jpg"             # voorbeeldkaart van de link

python3 -m http.server "$REGIE_POORT" --bind 127.0.0.1 --directory "$WERK/regie" >/dev/null 2>&1 &
PIDS+=($!)

# De web-app: gebruik een draaiende dev-server, of start er zelf een
if ! curl -sf -o /dev/null "$APP_URL/"; then
  npm --prefix "$REPO/app" run dev -- --port 5173 --strictPort >/dev/null 2>&1 &
  PIDS+=($!)
fi
for _ in $(seq 1 60); do
  curl -sf -o /dev/null "$APP_URL/" && curl -sf -o /dev/null "http://localhost:$REGIE_POORT/index.html" && break
  sleep 0.5
done

echo "Opname…"
"$REPO/.venv/bin/python" "$BRON/opname.py" "$WERK/opname" "http://localhost:$REGIE_POORT/index.html" "$APP_URL"
echo "Geluid…"
node "$BRON/geluid.js" "$WERK/opname/tijdlijn.json" "$WERK/geluid.wav"
echo "Montage…"
swiftc -O "$BRON/monteer.swift" -o "$WERK/monteer"
# De eerste 0,25 seconde is nog zwart; die valt weg.
"$WERK/monteer" "$WERK/opname" "$WERK/geluid.wav" "$UIT" 0.25
echo "Klaar: $UIT"
