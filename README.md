# Travel Wrapped

A **zero-backend, 9:16 vertical satellite-map travel recap studio** inspired by Spotify Wrapped. Log multi-leg journeys across **Flight**, **Car**, **Bus**, and **Train**, watch animated top-down vehicles trace persistent glowing trails over Esri Satellite Terrain with live HUD cards and an odometer, add an optional background soundtrack, and export a crisp `1080×1920` (9:16) or `1920×1080` (16:9) recap video right from your browser.

---

## Features

- **9:16 Vertical & 16:9 Landscape Studio Stage:** Aspect-locked preview frame (`1080×1920` / `1920×1080`) with `preserveDrawingBuffer: true`.
- **Satellite Terrain Base Map:** Esri World Imagery raster tiles with subtle reference boundaries and a dark vignette overlay (plus `Dark`, `Light`, and `Positron` vector styles).
- **Multi-Modal Dual-Layer Neon Trails:**
  - **Flight (`#FBBF24` Gold):** Curved great-circle / Bezier flight arcs
  - **Car (`#84CC16` Lime Green):** Real driving geometry via OSRM public API (cached + curved fallback)
  - **Bus (`#EC4899` Pink/Magenta):** Real driving geometry via OSRM public API (cached + curved fallback)
  - **Train (`#38BDF8` Cyan):** Smooth curved rail splines
- **Animated Top-Down Vehicles & City Pills:** Rotating top-down SVG icons (`plane.svg`, `car.svg`, `bus.svg`, `train.svg`) following Turf bearings, with popping white-dot + dark rounded city pills.
- **In-Frame Reel HUD & Zoom-Out Finale:** Top dark glass journey card, continuous live odometer (`TRAVELLED (approx)`), and an automatic zoom-out `{year} Recap` finale with a 3-column **States / Regions · Places · Journeys** summary bar.
- **Client-Side Video Export & Music Mixing:** Zero-backend `30fps` `8 Mbps` composite `<canvas>` recorder (`MediaRecorder` preferring MP4/H.264 with WebM VP9 fallback) + optional MP3/WAV background music mixed via Web Audio API (`AudioContext` + `MediaStreamAudioDestinationNode`) with smooth finale fade-out.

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

## Exporting Your Reel Video

1. Build your journey list in the sidebar (or click **Load Sample Year** / **Import CSV / JSON**).
2. Choose **9:16 Reel** (`1080×1920`) or **16:9 Wide** (`1920×1080`) and your preferred map style (**Satellite** recommended).
3. *(Optional)* Click **Add Music (MP3 / WAV)** in the sidebar to attach a background soundtrack.
4. Click **Export Video** in the top studio bar:
   - The reel automatically restarts from `t = 0`, plays through every leg, and holds on the **Finale Zoom-Out Recap** for 3 seconds (with smooth audio fade-out).
   - Every frame composites the MapLibre WebGL canvas, vignette, projected city pills, rotating top-down vehicle, and HUD cards at `30fps` (`8 Mbps`).
   - When complete, `travel-wrapped-{year}.mp4` (or `.webm`, depending on browser codec support) downloads automatically.
   - Click **Cancel Export** at any time to abort cleanly.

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

See [ROADMAP.md](./ROADMAP.md) for the complete milestone checklist.
