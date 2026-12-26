import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { getShortCityName, TRANSPORT_MODES } from '../trips/tripStore.js';

const THEME_STORAGE_KEY = 'travel-wrapped:map-theme:v2';

const COMPLETED_SOURCE_ID = 'tw-completed-routes';
const COMPLETED_GLOW_OUTER_ID = 'tw-completed-glow-outer';
const COMPLETED_GLOW_INNER_ID = 'tw-completed-glow-inner';
const COMPLETED_CORE_ID = 'tw-completed-core';

const ACTIVE_SOURCE_ID = 'tw-active-route';
const ACTIVE_GLOW_OUTER_ID = 'tw-active-glow-outer';
const ACTIVE_GLOW_INNER_ID = 'tw-active-glow-inner';
const ACTIVE_CORE_ID = 'tw-active-core';

/**
 * Esri World Imagery satellite terrain style with subtle dark grading and crisp reference boundaries.
 */
function buildSatelliteTerrainStyle() {
  return {
    version: 8,
    name: 'Satellite Terrain',
    sources: {
      'esri-world-imagery': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
        attribution: 'Tiles &copy; Esri &mdash; Esri, Maxar, Earthstar Geographics',
      },
      'esri-boundaries': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
      },
    },
    layers: [
      {
        id: 'bg-deep-space',
        type: 'background',
        paint: {
          'background-color': '#060a12',
        },
      },
      {
        id: 'esri-imagery-layer',
        type: 'raster',
        source: 'esri-world-imagery',
        paint: {
          'raster-brightness-min': 0.0,
          'raster-brightness-max': 0.78,
          'raster-contrast': 0.14,
          'raster-saturation': -0.06,
        },
      },
      {
        id: 'esri-boundaries-layer',
        type: 'raster',
        source: 'esri-boundaries',
        paint: {
          'raster-opacity': 0.36,
        },
      },
    ],
  };
}

export const MAP_THEMES = {
  satellite: {
    id: 'satellite',
    label: 'Satellite',
    inlineStyle: buildSatelliteTerrainStyle,
  },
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

const EMPTY_FC = { type: 'FeatureCollection', features: [] };

async function resolveStyleDefinition(themeKey) {
  const theme = MAP_THEMES[themeKey] || MAP_THEMES.satellite;
  if (typeof theme.inlineStyle === 'function') {
    return theme.inlineStyle();
  }
  try {
    const res = await fetch(theme.url, { method: 'GET' });
    if (res.ok) return theme.url;
  } catch {
    // Fall back cleanly
  }
  return theme.fallbackUrl;
}

function makeCityKey(city) {
  return `${Number(city.lat).toFixed(2)},${Number(city.lng).toFixed(2)}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Manages MapLibre GL canvas, Satellite/Vector themes, dual-layer neon routes,
 * animated top-down SVG vehicle marker, city pill markers, and smooth camera movement.
 */
export class MapManager {
  constructor(containerId) {
    this.containerId = containerId;
    this.map = null;
    this.styleReady = false;
    this.currentTheme = this.#getSavedTheme();

    this.completedGeoJson = EMPTY_FC;
    this.activeGeoJson = EMPTY_FC;

    this.cityMarkers = new Map();
    this.vehicleMarker = null;
    this.vehicleEl = null;
    this.vehicleImg = null;
    this.vehicleMode = null;
    this.vehicleState = {
      visible: false,
      lng: 78.4867,
      lat: 17.385,
      bearingDeg: 0,
      mode: 'flight',
    };

    this.resizeObserver = null;
  }

  #getSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved && MAP_THEMES[saved]) return saved;
    } catch {
      // Ignore
    }
    return 'satellite';
  }

  async init() {
    const styleDef = await resolveStyleDefinition(this.currentTheme);

    this.map = new maplibregl.Map({
      container: this.containerId,
      style: styleDef,
      center: [78.4867, 17.385],
      zoom: 4.5,
      antialias: true,
      // CRITICAL: Required for Phase 5 client-side canvas video recording
      preserveDrawingBuffer: true,
      attributionControl: false,
      // Ensure cross-origin tiles request cleanly without credentials so canvas stays untainted
      transformRequest: (url, resourceType) => {
        if (resourceType === 'Tile' || resourceType === 'Image') {
          return { url, credentials: 'omit' };
        }
        return { url };
      },
    });

    this.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

    this.map.on('style.load', () => {
      this.styleReady = true;
      this.#ensureNeonRouteLayers();
      this.#flushRouteSources();
    });

    // Keep MapLibre synced whenever the 9:16 / 16:9 reel frame resizes
    const container = document.getElementById(this.containerId);
    if (container && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.map) this.map.resize();
      });
      this.resizeObserver.observe(container);
    }

    this.#createVehicleMarker();

    return this.map;
  }

  getMap() {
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
      // Ignore
    }

    this.styleReady = false;
    const styleDef = await resolveStyleDefinition(themeKey);
    this.map.setStyle(styleDef);
    return this.currentTheme;
  }

  resize() {
    if (this.map) this.map.resize();
  }

  #ensureNeonRouteLayers() {
    if (!this.map) return;

    // 1. Persistent completed trails source + dual-layer neon glow
    if (!this.map.getSource(COMPLETED_SOURCE_ID)) {
      this.map.addSource(COMPLETED_SOURCE_ID, {
        type: 'geojson',
        data: this.completedGeoJson,
      });
    }

    if (!this.map.getLayer(COMPLETED_GLOW_OUTER_ID)) {
      this.map.addLayer({
        id: COMPLETED_GLOW_OUTER_ID,
        type: 'line',
        source: COMPLETED_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 13,
          'line-opacity': 0.24,
          'line-blur': 7,
        },
      });
    }

    if (!this.map.getLayer(COMPLETED_GLOW_INNER_ID)) {
      this.map.addLayer({
        id: COMPLETED_GLOW_INNER_ID,
        type: 'line',
        source: COMPLETED_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 5.5,
          'line-opacity': 0.45,
          'line-blur': 1.8,
        },
      });
    }

    if (!this.map.getLayer(COMPLETED_CORE_ID)) {
      this.map.addLayer({
        id: COMPLETED_CORE_ID,
        type: 'line',
        source: COMPLETED_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 2.6,
          'line-opacity': 0.96,
        },
      });
    }

    // 2. Active animating leg source + brighter neon glow
    if (!this.map.getSource(ACTIVE_SOURCE_ID)) {
      this.map.addSource(ACTIVE_SOURCE_ID, {
        type: 'geojson',
        data: this.activeGeoJson,
      });
    }

    if (!this.map.getLayer(ACTIVE_GLOW_OUTER_ID)) {
      this.map.addLayer({
        id: ACTIVE_GLOW_OUTER_ID,
        type: 'line',
        source: ACTIVE_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 15,
          'line-opacity': 0.34,
          'line-blur': 8,
        },
      });
    }

    if (!this.map.getLayer(ACTIVE_GLOW_INNER_ID)) {
      this.map.addLayer({
        id: ACTIVE_GLOW_INNER_ID,
        type: 'line',
        source: ACTIVE_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 6.5,
          'line-opacity': 0.62,
          'line-blur': 2,
        },
      });
    }

    if (!this.map.getLayer(ACTIVE_CORE_ID)) {
      this.map.addLayer({
        id: ACTIVE_CORE_ID,
        type: 'line',
        source: ACTIVE_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 3.2,
          'line-opacity': 1.0,
        },
      });
    }
  }

  #flushRouteSources() {
    if (!this.map || !this.styleReady) return;
    const completedSrc = this.map.getSource(COMPLETED_SOURCE_ID);
    if (completedSrc) completedSrc.setData(this.completedGeoJson);
    const activeSrc = this.map.getSource(ACTIVE_SOURCE_ID);
    if (activeSrc) activeSrc.setData(this.activeGeoJson);
  }

  /**
   * Update persistent completed trails on the map.
   */
  setCompletedRoutes(features) {
    this.completedGeoJson = {
      type: 'FeatureCollection',
      features: Array.isArray(features) ? features : [],
    };
    this.#flushRouteSources();
  }

  /**
   * Update the currently animating partial route trail.
   */
  setActiveRoute(featureOrNull) {
    this.activeGeoJson = {
      type: 'FeatureCollection',
      features: featureOrNull ? [featureOrNull] : [],
    };
    this.#flushRouteSources();
  }

  #createVehicleMarker() {
    const wrapper = document.createElement('div');
    wrapper.className = 'vehicle-marker';
    wrapper.style.display = 'none';

    const rot = document.createElement('div');
    rot.className = 'vehicle-rotator';

    const img = document.createElement('img');
    img.className = 'vehicle-svg';
    img.alt = '';
    img.draggable = false;
    img.src = TRANSPORT_MODES.flight.iconUrl;

    rot.appendChild(img);
    wrapper.appendChild(rot);

    this.vehicleEl = wrapper;
    this.vehicleRotator = rot;
    this.vehicleImg = img;
    this.vehicleMode = 'flight';

    this.vehicleMarker = new maplibregl.Marker({
      element: wrapper,
      anchor: 'center',
    })
      .setLngLat([78.4867, 17.385])
      .addTo(this.map);
  }

  /**
   * Position and rotate the top-down SVG vehicle icon along the active leg.
   */
  setVehicleState({ visible, lng, lat, bearingDeg = 0, mode = 'flight' }) {
    this.vehicleState = {
      visible: Boolean(visible),
      lng: Number.isFinite(lng) ? lng : this.vehicleState.lng,
      lat: Number.isFinite(lat) ? lat : this.vehicleState.lat,
      bearingDeg: Number.isFinite(bearingDeg) ? bearingDeg : this.vehicleState.bearingDeg,
      mode: mode || this.vehicleState.mode,
    };

    if (!this.vehicleMarker || !this.vehicleEl) return;

    if (!visible) {
      this.vehicleEl.style.display = 'none';
      return;
    }

    const modeMeta = TRANSPORT_MODES[mode] || TRANSPORT_MODES.flight;
    if (this.vehicleMode !== modeMeta.id) {
      this.vehicleMode = modeMeta.id;
      this.vehicleImg.src = modeMeta.iconUrl;
      this.vehicleEl.style.setProperty('--vehicle-glow', modeMeta.color);
    }

    this.vehicleEl.style.display = 'flex';
    this.vehicleMarker.setLngLat([lng, lat]);
    this.vehicleRotator.style.transform = `rotate(${bearingDeg.toFixed(1)}deg)`;
  }

  /**
   * Return the current vehicle state for composite video recording.
   */
  getVehicleState() {
    return { ...this.vehicleState };
  }

  /**
   * Return all currently displayed city pills for composite video recording.
   */
  getVisibleCities() {
    const cities = [];
    for (const { city } of this.cityMarkers.values()) {
      cities.push({
        name: getShortCityName(city.name),
        lat: city.lat,
        lng: city.lng,
      });
    }
    return cities;
  }

  /**
   * Remove all city pill markers.
   */
  clearCityPills() {
    for (const entry of this.cityMarkers.values()) {
      entry.marker.remove();
    }
    this.cityMarkers.clear();
  }

  /**
   * Pop in a white dot + dark rounded pill label for a city (or pulse if already present).
   */
  showCityPill(city, { animate = true } = {}) {
    if (!this.map || !city) return;
    const key = makeCityKey(city);

    if (this.cityMarkers.has(key)) {
      if (animate) {
        const { el } = this.cityMarkers.get(key);
        el.classList.remove('is-pulsing');
        // Trigger CSS animation restart cleanly
        void el.offsetWidth;
        el.classList.add('is-pulsing');
      }
      return;
    }

    const shortName = getShortCityName(city.name);
    const el = document.createElement('div');
    el.className = `city-pill-marker ${animate ? 'is-popping' : ''}`;
    el.innerHTML = `
      <span class="city-pill-dot"></span>
      <span class="city-pill-label">${escapeHtml(shortName)}</span>
    `;

    const marker = new maplibregl.Marker({
      element: el,
      anchor: 'center',
    })
      .setLngLat([city.lng, city.lat])
      .addTo(this.map);

    this.cityMarkers.set(key, { marker, el, city });
  }

  /**
   * Show all unique city pills across a list of trips (used in overview and finale).
   */
  showAllCityPills(trips, { animate = false } = {}) {
    this.clearCityPills();
    for (const trip of trips || []) {
      this.showCityPill(trip.origin, { animate });
      this.showCityPill(trip.destination, { animate });
    }
  }

  /**
   * Direct camera update used by damped 60fps vehicle tracking.
   */
  setCamera({ lng, lat, zoom }) {
    if (!this.map) return;
    this.map.jumpTo({
      center: [lng, lat],
      zoom,
    });
  }

  getCamera() {
    if (!this.map) return { lng: 78.4867, lat: 17.385, zoom: 5 };
    const c = this.map.getCenter();
    return {
      lng: c.lng,
      lat: c.lat,
      zoom: this.map.getZoom(),
    };
  }

  /**
   * Smoothly fit bounds to all resolved routes or trips with generous HUD-safe padding.
   */
  fitToRoutes(routes, { duration = 1200, padding = null, maxZoom = 7.5 } = {}) {
    if (!this.map || !routes || routes.length === 0) return;

    const bounds = new maplibregl.LngLatBounds();
    for (const route of routes) {
      if (Array.isArray(route.coords)) {
        for (const pt of route.coords) {
          bounds.extend(pt);
        }
      } else if (route.origin && route.destination) {
        bounds.extend([route.origin.lng, route.origin.lat]);
        bounds.extend([route.destination.lng, route.destination.lat]);
      }
    }

    const effectivePadding = padding || {
      top: 155,
      bottom: 165,
      left: 52,
      right: 52,
    };

    this.map.fitBounds(bounds, {
      padding: effectivePadding,
      maxZoom,
      duration,
      essential: true,
    });
  }

  /**
   * Focus a single trip leg smoothly when clicked in the sidebar.
   */
  focusTrip(trip) {
    if (!this.map || !trip) return;
    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([trip.origin.lng, trip.origin.lat]);
    bounds.extend([trip.destination.lng, trip.destination.lat]);

    this.map.fitBounds(bounds, {
      padding: { top: 155, bottom: 165, left: 60, right: 60 },
      maxZoom: 8.5,
      duration: 850,
    });
  }
}
