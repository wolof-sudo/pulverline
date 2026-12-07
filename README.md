# Pulverline

Browser-Ski-Rennspiel (Prototyp). Three.js + TypeScript + Vite.

```bash
npm install
npm run dev        # lokal spielen: http://localhost:5173
npm run build      # Produktions-Build nach dist/
npm run sim        # Headless-Test des Fahrmodells (Bot fährt die Strecke)
SINGLEFILE=1 npx vite build   # alles in eine index.html (für die Vorschau)
```

## Steuerung
←/→ carven (Luft: drehen) · ↑ Hocke (Luft: Frontflip) · ↓ bremsen (Luft: Backflip)
Space halten = laden, loslassen = springen · Shift Boost (Luft: Grab) · R letztes Tor · Enter Neustart · Q Grafik · M Ton

## Aufbau
- `src/world.ts` – Gelände als Höhenfunktion, Strecke, Kicker, Tore, Bäume (ohne Rendering, auch im Test benutzt)
- `src/skier.ts` – eigenes Fahrmodell: Hang zieht, Kante hält seitlich und lenkt Tempo um, Sprung/Landung, Stürze
- `src/tricks.ts` – Trick-Wertung, Abzug für Wiederholungen
- `src/scenery.ts` – Look: Himmel, Licht, Schnee-Shader mit Glitzer, Low-Poly-Bäume (Instanced), Berge, Tore
- `src/rider.ts` – Low-Poly-Fahrer mit Posen
- `src/fx.ts` – Schneespray, Schneefall, Skispuren, Speed-Lines, synthetischer Ton
- `src/main.ts` – Spielschleife (feste 120-Hz-Physik), Kamera, Rennen, Geist, HUD
- `scripts/` – Headless-Sim und Browser-Screenshot-Tests (puppeteer-core)

## Stand / bewusst noch nicht drin
Rapier (Kollisionen sind im Moment einfache Kreise um Bäume), grosser Berg mit LOD/Streaming, Multiplayer (WebRTC P2P), Touch-Steuerung, Fortschritt.
