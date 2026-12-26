# Travel Wrapped — Project Roadmap

A phase-by-phase build tracker to keep development sessions aligned.

---

## Phase 1 — Repo Scaffold, Interactive Map & Trip Builder ✅
- [x] Initialize Vite (Vanilla JS, ES Modules) project with `maplibre-gl`, `@turf/turf`, and `papaparse`
- [x] MapLibre GL canvas with `preserveDrawingBuffer: true`
- [x] Map style switcher (`Satellite`, `Dark`, `Light`, `Positron`)
- [x] Trip builder sidebar with Photon API city autocomplete, mode selector, date picker, and journey metadata (`journeyNumber`, `journeyTitle`, `isReturn`)
- [x] `localStorage` persistence, `public/sample-trips.json`, CSV/JSON import, and JSON export

---

## Phase 2 — 9:16 Satellite Stage & Multi-Modal Glowing Route Engine ✅
- [x] 9:16 Vertical Stage preview (`1080×1920` scaled to viewport) with `16:9` toggle
- [x] Satellite Terrain default base map via Esri World Imagery + reference boundaries + dark vignette
- [x] Dual-layer neon glow persistent trails with exact mode colors:
  - `flight`: `#FBBF24` (Gold) — Turf great-circle / curved arc
  - `car`: `#84CC16` (Lime Green) — OSRM road routing with cached curved fallback
  - `bus`: `#EC4899` (Pink/Magenta) — OSRM road routing with cached curved fallback
  - `train`: `#38BDF8` (Cyan) — smooth curved rail path
- [x] Persistent trail network accumulation across all completed legs

---

## Phase 3 — Animated Vehicles, Reel HUD & Zoom-Out Finale ✅
- [x] Rotating top-down SVG vehicle icons (`plane.svg`, `car.svg`, `bus.svg`, `train.svg`) driven by Turf bearings
- [x] White-dot + dark rounded city pill pop-ins on departure and arrival
- [x] Eased damped camera tracking following the active vehicle
- [x] In-frame Top Dark Glass Card (`JOURNEY X / Y · TITLE`, mode + `RETURN >>>`, `Origin to Destination`)
- [x] In-frame Bottom Live Odometer (`{distance} km` / `TRAVELLED (approx)`)
- [x] Finale Zoom-Out Recap Sequence (`fitBounds`, `{year} Recap` + gold total distance + 3-column States/Places/Journeys bar)
- [x] Playback bar outside the frame (Play/Pause, Restart, Scrubber, `0.75×`–`2×` speed, Finale jump)
- [x] Canvas 2D HUD mirror (`HudRenderer.drawHudToCanvas`) ready for video compositing

---

## Phase 4 — Spotify Wrapped Story Cards & Deep Analytics *(Optional Future Polish)*
- [ ] Extended analytics engine: Earth circumferences, longest/shortest leg, top city, monthly travel chart, estimated CO₂ breakdown
- [ ] Multi-slide Spotify Wrapped–style intro & highlight story cards before/after map reel

---

## Phase 5 — Client-Side 9:16 Video Export & Audio Track ✅
- [x] Offscreen composite `<canvas>` recorder (`src/export/videoExporter.js`) matching `1080×1920` (9:16) or `1920×1080` (16:9)
- [x] Frame-accurate compositing of MapLibre WebGL canvas + dark vignette + projected city pills + rotating top-down SVG vehicle + `HudRenderer.drawHudToCanvas()`
- [x] CORS-safe tile requests (`credentials: 'omit'`) and preloaded `crossOrigin = 'anonymous'` SVG vehicle icons
- [x] High-bitrate (`8 Mbps`) `30fps` `MediaRecorder` export preferring `video/mp4;codecs=avc1` with `video/webm;codecs=vp9` / `video/webm` fallback
- [x] Optional **Add Music (MP3 / WAV)** upload mixed via `AudioContext` + `MediaStreamAudioDestinationNode` with smooth finale fade-out
- [x] **Export Video** button, live **Recording Progress Bar** (`Exporting leg X / Y…`), automatic 3-second Finale hold, **Cancel Export**, and automatic `.mp4`/`.webm` download
