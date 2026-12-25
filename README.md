# Travel Wrapped

A **Spotify Wrapped–style** animated travel recap studio built on an interactive MapLibre GL map. Log your Car, Bus, Train, and Plane trips, import CSV/JSON travel logs, visualize your year on dark/light vector maps, and (in upcoming phases) play cinematic route animations and export shareable recap videos right from your browser.

---

## Tech Stack

- **Build Tool:** Vite (Vanilla JavaScript, ES Modules)
- **Map Engine:** `maplibre-gl` (with `preserveDrawingBuffer: true` for future client-side video capture)
- **Map Styles:** OpenFreeMap (`dark` with automatic Carto Dark Matter fallback, `liberty`, `positron`) — no API key required
- **Geospatial Math:** `@turf/turf` (great-circle geodesic distance & preview arcs)
- **CSV Parsing:** `papaparse`
- **City Geocoding:** Photon API (`photon.komoot.io`)

---

## Local Development

### Prerequisites
- Node.js 18+ and npm

### Run Locally
```bash
npm install
npm run dev
```

### Build for Production
```bash
npm run build
npm run preview
```

---

## CSV Import Format

When importing a `.csv` file, include the following columns:

```csv
origin,origin_lat,origin_lng,destination,dest_lat,dest_lng,mode,date,label
Hyderabad,17.385,78.4867,Bengaluru,12.9716,77.5946,bus,2026-01-18,Tech summit
Mumbai,19.076,72.8777,Tokyo,35.6762,139.6503,plane,2026-08-22,Summer escape
```

Supported modes: `car`, `bus`, `train`, `plane`.

---

## Phased Roadmap

See [ROADMAP.md](./ROADMAP.md) for the complete interactive checklist across all 5 phases:

1. **Phase 1 — Repo Scaffold, Interactive Map & Trip Builder** *(Completed)*
2. **Phase 2 — Mode-Aware Route Geometry** *(Great-circle flight arcs + road/rail geometry)*
3. **Phase 3 — Cinematic Playback Engine** *(Animated vehicle markers, dynamic camera tracking & playback controls)*
4. **Phase 4 — Spotify Wrapped Story Cards & Analytics** *(Year-in-review stats, top destinations, CO₂ & mode breakdown)*
5. **Phase 5 — Client-Side Video Export** *(Canvas/WebM/MP4 recording & vertical/landscape aspect ratios)*
