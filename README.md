# Travel Wrapped

A **9:16 vertical satellite-map travel recap reel studio** inspired by Spotify Wrapped. Log your multi-leg journeys across **Flight**, **Car**, **Bus**, and **Train**, watch animated top-down vehicles trace glowing persistent trails over Esri Satellite Terrain with live HUD cards and an odometer, and finish with a cinematic zoom-out year-in-review finale.

---

## Features

- **9:16 Vertical & 16:9 Landscape Studio Stage:** Aspect-locked preview frame (`1080×1920` / `1920×1080` scaled cleanly to your viewport) with `preserveDrawingBuffer: true` ready for client-side video export.
- **Satellite Terrain Base Map:** Esri World Imagery raster tiles with clean reference boundaries and dark vignette contrast overlay (plus `Dark`, `Light`, and `Positron` vector themes).
- **Multi-Modal Dual-Layer Neon Trails:**
  - **Flight (`#FBBF24` Gold):** Curved great-circle / Bezier flight arcs
  - **Car (`#84CC16` Lime Green):** Real driving geometry via OSRM public API (cached + curved fallback)
  - **Bus (`#EC4899` Pink/Magenta):** Real driving geometry via OSRM public API (cached + curved fallback)
  - **Train (`#38BDF8` Cyan):** Smooth curved rail splines
- **Animated Top-Down Vehicles & City Pills:** Custom top-down SVG icons (`plane.svg`, `car.svg`, `bus.svg`, `train.svg`) rotated smoothly along Turf bearings, with popping white-dot + dark rounded city pill markers.
- **In-Frame Reel HUD & Finale Sequence:** Top dark glass journey card, continuous live odometer (`TRAVELLED (approx)`), and an automatic zoom-out `{year} Recap` finale with a 3-column **States / Regions · Places · Journeys** summary bar.

---

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

---

## CSV Import Format

```csv
journey_number,journey_title,origin,origin_state,origin_lat,origin_lng,destination,dest_state,dest_lat,dest_lng,mode,is_return,date,label
1,ARUNACHALAM,Hyderabad,Telangana,17.385,78.4867,Arunachalam,Tamil Nadu,12.2253,79.0747,car,false,2026-01-18,Dawn road trip
1,ARUNACHALAM,Arunachalam,Tamil Nadu,12.2253,79.0747,Hyderabad,Telangana,17.385,78.4867,car,true,2026-01-21,Drive home
```

Supported modes: `flight` (or `plane`), `car`, `bus`, `train`.

---

## Roadmap

See [ROADMAP.md](./ROADMAP.md) for the full 5-phase tracker.
