# Travel Wrapped — Project Roadmap

A phase-by-phase build tracker to keep future development sessions aligned.

---

## Phase 1 — Repo Scaffold, Interactive Map & Trip Builder ✅
- [x] Initialize Vite (Vanilla JS, ES Modules) project with `maplibre-gl`, `@turf/turf`, and `papaparse`
- [x] Full-screen MapLibre GL canvas with `preserveDrawingBuffer: true`
- [x] Floating map style switcher (`Dark`, `Light`, `Positron`) using OpenFreeMap (+ Carto Dark Matter fallback)
- [x] Obsidian/carbon dark-mode sidebar with crimson/amber/cyan accents
- [x] Add Trip form with debounced Photon API city autocomplete (`{ name, lat, lng }`), transport mode selector (`Car`, `Bus`, `Train`, `Plane`), date picker, and optional label/note
- [x] Ordered trip list with mode badges, `Origin → Destination`, Turf.js geodesic distance (`km`), reorder (up/down), and delete controls
- [x] Live mini-summary strip (Total Trips & Total Distance in `km`)
- [x] `localStorage` persistence + `public/sample-trips.json` (`Load Sample Year`)
- [x] CSV and JSON import + JSON export
- [x] Automatic origin/destination map markers, preview routes, and smart bounds fitting

---

## Phase 2 — Mode-Aware Route Geometry
- [ ] Great-circle geodesic flight arcs with altitude curvature for `plane` trips
- [ ] OSRM / OpenRouteService road routing with fallback curves for `car` and `bus` trips
- [ ] Rail-styled or smoothly curved multi-segment paths for `train` trips
- [ ] Route caching in `localStorage` / IndexedDB to minimize API calls
- [ ] Distinct line styling (glow, dashes, animated gradients) per transport mode

---

## Phase 3 — Cinematic Playback Engine
- [ ] Play / Pause / Restart / Scrub timeline controls
- [ ] Speed multiplier (`0.5×`, `1×`, `2×`, `4×`)
- [ ] Animated route drawing (`line-gradient` / progressive GeoJSON slicing) synced to frame delta
- [ ] Rotating custom vehicle markers (plane, train, car, bus) following route bearing
- [ ] Smooth cinematic camera choreography (`flyTo` / bearing / pitch transitions between legs)
- [ ] Live HUD ticker displaying current date, active leg, cumulative distance, and country/city counter

---

## Phase 4 — Spotify Wrapped Story Cards & Analytics
- [ ] Analytics engine: total distance, Earth circumferences, longest/shortest trip, top city, mode share, monthly heatmap
- [ ] Estimated carbon footprint breakdown by transport mode
- [ ] Full-screen Spotify Wrapped–style animated story card sequence (intro, highlights, mode personality, finale poster)
- [ ] Customizable recap themes & music/ambient beat sync hooks

---

## Phase 5 — Client-Side Video Export
- [ ] Aspect ratio presets (`9:16` Reels/Shorts/TikTok, `16:9` YouTube, `1:1` Square)
- [ ] Composite canvas pipeline combining WebGL map buffer (`preserveDrawingBuffer: true`) + HUD overlays + story cards
- [ ] `MediaRecorder` / WebCodecs export to `.webm` (and optional `.mp4` transcoding via FFmpeg.wasm)
- [ ] Export progress modal with one-click download & shareable static PNG summary card
