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

## Online (P2P)

- `src/net.ts`: PeerJS, Stern-Topologie. Der Host ist der Mittelpunkt, Gäste verbinden sich nur mit ihm. Signaling über den Gratis-Server `0.peerjs.com`, STUN von Google und Cloudflare, kein TURN (manche Netzpaare scheitern deshalb).
- `src/online.ts`: Lobby-Panel, andere Fahrer mit Namensschild und 120 ms Interpolationspuffer, Punkte auf der Karte.
- Beitreten per Code oder Link `?join=CODE`. Optional `?turn=user:pass@host:port` für einen eigenen TURN-Server.
- Test: `node /tmp/peersrv.cjs` (lokaler PeerJS-Server auf 127.0.0.1:9000, siehe Kopf von `scripts/online.mjs`), `npm run build && npx vite preview`, dann `node scripts/online.mjs`.
