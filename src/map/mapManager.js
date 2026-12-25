import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { greatCircle, point } from '@turf/turf';
import { TRANSPORT_MODES } from '../trips/tripStore.js';

const THEME_STORAGE_KEY = 'travel-wrapped:map-theme:v1';
const ROUTE_SOURCE_ID = 'trips-preview-routes';
const ROUTE_GLOW_LAYER_ID = 'trips-preview-routes-glow';
const ROUTE_LINE_LAYER_ID = 'trips-preview-routes-line';

export const MAP_THEMES = {
  dark: {
    id: 'dark',
    label: 'Dark',
    url: 'https://tiles.openfreemap.org/styles/dark',
    fallbackUrl: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  },
  light: {
    id: 'light',
    label: 'Light',
    url: 'https://tiles.openfreemap.org/styles/liberty',
    fallbackUrl: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
  },
  positron: {
    id: 'positron',
    label: 'Positron',
    url: 'https://tiles.openfreemap.org/styles/positron',
    fallbackUrl: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  },
};

/**
 * Verify whether a remote MapLibre style URL responds with HTTP 2xx; otherwise return fallbackUrl.
 */
async function resolveStyleUrl(themeKey) {
  const theme = MAP_THEMES[themeKey] || MAP_THEMES.dark;
  try {
    const res = await fetch(theme.url, { method: 'GET' });
    if (res.ok) return theme.url;
  } catch {
    // Fall through to fallback style
  }
  return theme.fallbackUrl;
}

/**
 * Build GeoJSON FeatureCollection of subtle great-circle preview lines for all trips.
 */
function buildPreviewRoutesGeoJson(trips) {
  const features = [];

  for (const trip of trips) {
    const from = point([trip.origin.lng, trip.origin.lat]);
    const to = point([trip.destination.lng, trip.destination.lat]);
    const modeInfo = TRANSPORT_MODES[trip.mode] || TRANSPORT_MODES.plane;

    // Guard identical coordinates
    const samePoint =
      Math.abs(trip.origin.lat - trip.destination.lat) < 0.0001 &&
      Math.abs(trip.origin.lng - trip.destination.lng) < 0.0001;
    if (samePoint) continue;

    try {
      const arc = greatCircle(from, to, {
        npoints: 48,
        properties: {
          id: trip.id,
          mode: trip.mode,
          color: modeInfo.color,
        },
      });
      features.push(arc);
    } catch {
      features.push({
        type: 'Feature',
        properties: {
          id: trip.id,
          mode: trip.mode,
          color: modeInfo.color,
        },
        geometry: {
          type: 'LineString',
          coordinates: [
            [trip.origin.lng, trip.origin.lat],
            [trip.destination.lng, trip.destination.lat],
          ],
        },
      });
    }
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

/**
 * Escape HTML for safe popup rendering.
 */
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Manages the MapLibre GL instance, theme switching, markers, preview arcs, and bounds fitting.
 */
export class MapManager {
  constructor(containerId) {
    this.containerId = containerId;
    this.map = null;
    this.markers = [];
    this.currentTrips = [];
    this.currentTheme = this.#getSavedTheme();
    this.styleReady = false;
  }

  #getSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved && MAP_THEMES[saved]) return saved;
    } catch {
      // Ignore storage errors
    }
    return 'dark';
  }

  async init() {
    const styleUrl = await resolveStyleUrl(this.currentTheme);

    this.map = new maplibregl.Map({
      container: this.containerId,
      style: styleUrl,
      center: [78.9629, 20.5937], // Default balanced view centered near India/Eurasia
      zoom: 3.5,
      antialias: true,
      // CRITICAL: Required for Phase 5 client-side canvas video recording
      preserveDrawingBuffer: true,
      attributionControl: true,
    });

    this.map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');

    this.map.on('style.load', () => {
      this.styleReady = true;
      this.#ensurePreviewRouteLayers();
      this.#updatePreviewRouteSource();
    });

    // If a primary style triggers a runtime tile/style failure, recover cleanly
    this.map.on('error', (evt) => {
      if (evt?.error?.status === 404 && this.currentTheme === 'dark') {
        const currentStyle = this.map?.getStyle?.();
        if (!currentStyle) {
          this.map.setStyle(MAP_THEMES.dark.fallbackUrl);
        }
      }
    });

    return this.map;
  }

  getTheme() {
    return this.currentTheme;
  }

  async setTheme(themeKey) {
    if (!MAP_THEMES[themeKey] || !this.map) return this.currentTheme;
    this.currentTheme = themeKey;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeKey);
    } catch {
      // Ignore storage errors
    }

    this.styleReady = false;
    const styleUrl = await resolveStyleUrl(themeKey);
    this.map.setStyle(styleUrl);
    return this.currentTheme;
  }

  #ensurePreviewRouteLayers() {
    if (!this.map) return;

    if (!this.map.getSource(ROUTE_SOURCE_ID)) {
      this.map.addSource(ROUTE_SOURCE_ID, {
        type: 'geojson',
        data: buildPreviewRoutesGeoJson(this.currentTrips),
      });
    }

    if (!this.map.getLayer(ROUTE_GLOW_LAYER_ID)) {
      this.map.addLayer({
        id: ROUTE_GLOW_LAYER_ID,
        type: 'line',
        source: ROUTE_SOURCE_ID,
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 6,
          'line-opacity': 0.16,
          'line-blur': 3,
        },
      });
    }

    if (!this.map.getLayer(ROUTE_LINE_LAYER_ID)) {
      this.map.addLayer({
        id: ROUTE_LINE_LAYER_ID,
        type: 'line',
        source: ROUTE_SOURCE_ID,
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 2.2,
          'line-opacity': 0.85,
          'line-dasharray': [2.5, 2],
        },
      });
    }
  }

  #updatePreviewRouteSource() {
    if (!this.map || !this.styleReady) return;
    const source = this.map.getSource(ROUTE_SOURCE_ID);
    if (source) {
      source.setData(buildPreviewRoutesGeoJson(this.currentTrips));
    }
  }

  #clearMarkers() {
    for (const marker of this.markers) {
      marker.remove();
    }
    this.markers = [];
  }

  /**
   * Sync markers and preview arcs whenever trips change, and optionally fit bounds.
   */
  syncTrips(trips, { fitBounds = true } = {}) {
    this.currentTrips = Array.isArray(trips) ? trips : [];
    if (!this.map) return;

    this.#clearMarkers();
    this.#updatePreviewRouteSource();

    // Aggregate unique cities by rounded coordinates so hub cities show one clean marker
    const cityMap = new Map();

    const registerStop = (city, role, trip) => {
      const key = `${city.lat.toFixed(3)},${city.lng.toFixed(3)}`;
      if (!cityMap.has(key)) {
        cityMap.set(key, {
          name: city.name,
          lat: city.lat,
          lng: city.lng,
          roles: new Set(),
          modes: new Set(),
          trips: [],
        });
      }
      const entry = cityMap.get(key);
      entry.roles.add(role);
      entry.modes.add(trip.mode);
      entry.trips.push({
        route: `${trip.origin.name.split(',')[0]} → ${trip.destination.name.split(',')[0]}`,
        mode: trip.mode,
        date: trip.date,
        distanceKm: trip.distanceKm,
      });
    };

    for (const trip of this.currentTrips) {
      registerStop(trip.origin, 'origin', trip);
      registerStop(trip.destination, 'destination', trip);
    }

    for (const stop of cityMap.values()) {
      const isHub = stop.roles.has('origin') && stop.roles.has('destination');
      const roleClass = isHub
        ? 'map-pin-hub'
        : stop.roles.has('origin')
          ? 'map-pin-origin'
          : 'map-pin-destination';

      const el = document.createElement('button');
      el.type = 'button';
      el.className = `map-pin ${roleClass}`;
      el.setAttribute('aria-label', stop.name);

      const primaryMode = [...stop.modes][0];
      const accentColor = TRANSPORT_MODES[primaryMode]?.color || '#38bdf8';
      el.style.setProperty('--pin-accent', accentColor);
      el.innerHTML = `<span class="map-pin-core"></span>`;

      const tripLines = stop.trips
        .slice(0, 4)
        .map((t) => {
          const modeMeta = TRANSPORT_MODES[t.mode] || TRANSPORT_MODES.plane;
          return `
            <div class="popup-trip-row">
              <span class="popup-mode-dot" style="background:${modeMeta.color}"></span>
              <span>${escapeHtml(t.route)}</span>
              <span class="popup-km">${t.distanceKm.toLocaleString()} km</span>
            </div>
          `;
        })
        .join('');

      const moreCount = stop.trips.length > 4 ? `<div class="popup-more">+${stop.trips.length - 4} more</div>` : '';
      const roleLabel = isHub ? 'Origin & Destination' : stop.roles.has('origin') ? 'Origin' : 'Destination';

      const popup = new maplibregl.Popup({
        offset: 16,
        closeButton: false,
        className: 'tw-map-popup',
      }).setHTML(`
        <div class="popup-content">
          <div class="popup-header">
            <strong>${escapeHtml(stop.name)}</strong>
            <span class="popup-role">${roleLabel}</span>
          </div>
          <div class="popup-trips">${tripLines}${moreCount}</div>
        </div>
      `);

      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([stop.lng, stop.lat])
        .setPopup(popup)
        .addTo(this.map);

      this.markers.push(marker);
    }

    if (fitBounds && this.currentTrips.length > 0) {
      this.fitToTrips(this.currentTrips);
    }
  }

  /**
   * Smoothly fit map bounds to encompass all trips.
   */
  fitToTrips(trips = this.currentTrips) {
    if (!this.map || !trips || trips.length === 0) return;

    const bounds = new maplibregl.LngLatBounds();
    for (const trip of trips) {
      bounds.extend([trip.origin.lng, trip.origin.lat]);
      bounds.extend([trip.destination.lng, trip.destination.lat]);
    }

    this.map.fitBounds(bounds, {
      padding: { top: 80, bottom: 80, left: 60, right: 60 },
      maxZoom: 8,
      duration: 900,
    });
  }

  /**
   * Focus the camera on a single trip's origin and destination.
   */
  focusTrip(trip) {
    if (!this.map || !trip) return;
    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([trip.origin.lng, trip.origin.lat]);
    bounds.extend([trip.destination.lng, trip.destination.lat]);

    this.map.fitBounds(bounds, {
      padding: { top: 100, bottom: 100, left: 90, right: 90 },
      maxZoom: 9,
      duration: 850,
    });
  }
}
