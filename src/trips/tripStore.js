import { distance, point } from '@turf/turf';

const STORAGE_KEY = 'travel-wrapped:trips:v2';
const LEGACY_STORAGE_KEY = 'travel-wrapped:trips:v1';

/**
 * Supported transport modes with exact neon trail palette and top-down vehicle icons.
 */
export const TRANSPORT_MODES = {
  flight: {
    id: 'flight',
    label: 'Flight',
    upperLabel: 'FLIGHT',
    color: '#FBBF24', // Gold
    bg: 'rgba(251, 191, 36, 0.16)',
    iconUrl: '/icons/plane.svg',
  },
  car: {
    id: 'car',
    label: 'Car',
    upperLabel: 'CAR',
    color: '#84CC16', // Lime Green
    bg: 'rgba(132, 204, 22, 0.16)',
    iconUrl: '/icons/car.svg',
  },
  bus: {
    id: 'bus',
    label: 'Bus',
    upperLabel: 'BUS',
    color: '#EC4899', // Pink / Magenta
    bg: 'rgba(236, 72, 153, 0.16)',
    iconUrl: '/icons/bus.svg',
  },
  train: {
    id: 'train',
    label: 'Train',
    upperLabel: 'TRAIN',
    color: '#38BDF8', // Cyan
    bg: 'rgba(56, 189, 248, 0.16)',
    iconUrl: '/icons/train.svg',
  },
};

export const VALID_MODES = Object.keys(TRANSPORT_MODES);

const MODE_ALIASES = {
  plane: 'flight',
  flight: 'flight',
  air: 'flight',
  airplane: 'flight',
  car: 'car',
  drive: 'car',
  driving: 'car',
  auto: 'car',
  bus: 'bus',
  coach: 'bus',
  train: 'train',
  rail: 'train',
  subway: 'train',
  metro: 'train',
};

export function normalizeMode(rawMode) {
  const key = String(rawMode || 'flight').trim().toLowerCase();
  if (MODE_ALIASES[key]) return MODE_ALIASES[key];
  return VALID_MODES.includes(key) ? key : 'flight';
}

export function getShortCityName(name) {
  return String(name || '').split(',')[0].trim() || String(name || '');
}

/**
 * Extract a state/region identifier from a city object for recap analytics.
 */
export function extractRegionName(city) {
  if (!city) return '';
  if (city.state && String(city.state).trim()) return String(city.state).trim();
  if (city.region && String(city.region).trim()) return String(city.region).trim();

  const parts = String(city.name || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 3) return parts[1];
  if (parts.length === 2) return parts[1];
  if (city.country && String(city.country).trim()) return String(city.country).trim();
  return parts[0] || '';
}

/**
 * Compute geodesic distance in kilometers between two { lat, lng } coordinates via Turf.js.
 */
export function calculateTripDistanceKm(origin, destination) {
  if (
    !origin ||
    !destination ||
    !Number.isFinite(Number(origin.lat)) ||
    !Number.isFinite(Number(origin.lng)) ||
    !Number.isFinite(Number(destination.lat)) ||
    !Number.isFinite(Number(destination.lng))
  ) {
    return 0;
  }

  const from = point([Number(origin.lng), Number(origin.lat)]);
  const to = point([Number(destination.lng), Number(destination.lat)]);
  const km = distance(from, to, { units: 'kilometers' });
  return Math.round(km * 10) / 10;
}

function generateTripId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `trip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function coerceBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const clean = value.trim().toLowerCase();
    return clean === 'true' || clean === '1' || clean === 'yes' || clean === 'y' || clean === 'return';
  }
  return false;
}

/**
 * Normalize and validate raw trip leg input into canonical Travel Wrapped shape.
 */
export function normalizeTrip(raw, fallbackIndex = 0) {
  if (!raw || typeof raw !== 'object') return null;

  const originLat = Number(raw.origin?.lat);
  const originLng = Number(raw.origin?.lng);
  const destLat = Number(raw.destination?.lat);
  const destLng = Number(raw.destination?.lng);

  if (
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLng) ||
    !Number.isFinite(destLat) ||
    !Number.isFinite(destLng) ||
    originLat < -90 ||
    originLat > 90 ||
    destLat < -90 ||
    destLat > 90 ||
    originLng < -180 ||
    originLng > 180 ||
    destLng < -180 ||
    destLng > 180
  ) {
    return null;
  }

  const originName = String(raw.origin?.name || '').trim();
  const destName = String(raw.destination?.name || '').trim();
  if (!originName || !destName) return null;

  const mode = normalizeMode(raw.mode);
  const date =
    typeof raw.date === 'string' && raw.date.trim()
      ? raw.date.trim()
      : new Date().toISOString().slice(0, 10);

  const label = typeof raw.label === 'string' ? raw.label.trim() : '';
  const isReturn = coerceBoolean(raw.isReturn);

  const parsedJourneyNum = Number(raw.journeyNumber);
  const journeyNumber =
    Number.isFinite(parsedJourneyNum) && parsedJourneyNum >= 1
      ? Math.round(parsedJourneyNum)
      : fallbackIndex + 1;

  const rawTitle = String(raw.journeyTitle || '').trim();
  const journeyTitle = (rawTitle || getShortCityName(destName)).toUpperCase();

  const origin = {
    name: originName,
    state: String(raw.origin?.state || raw.origin?.region || '').trim(),
    country: String(raw.origin?.country || '').trim(),
    lat: originLat,
    lng: originLng,
  };

  const destination = {
    name: destName,
    state: String(raw.destination?.state || raw.destination?.region || '').trim(),
    country: String(raw.destination?.country || '').trim(),
    lat: destLat,
    lng: destLng,
  };

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateTripId(),
    journeyNumber,
    journeyTitle,
    origin,
    destination,
    mode,
    isReturn,
    date,
    label,
    distanceKm: calculateTripDistanceKm(origin, destination),
  };
}

/**
 * Compute full recap statistics (journeys, places, states/regions, total distance, year).
 * Optionally accepts a map of resolved route distances keyed by trip.id.
 */
export function computeRecapStats(trips, routeDistanceById = null) {
  const byMode = { flight: 0, car: 0, bus: 0, train: 0 };
  const uniqueJourneys = new Set();
  const uniquePlaces = new Set();
  const uniqueRegions = new Set();
  const yearCounts = new Map();
  let totalDistanceKm = 0;

  for (const trip of trips || []) {
    const dist =
      routeDistanceById && Number.isFinite(routeDistanceById.get(trip.id))
        ? routeDistanceById.get(trip.id)
        : trip.distanceKm || 0;
    totalDistanceKm += dist;

    if (byMode[trip.mode] !== undefined) {
      byMode[trip.mode] += 1;
    }

    uniqueJourneys.add(trip.journeyNumber || trip.id);

    const oKey = `${trip.origin.lat.toFixed(2)},${trip.origin.lng.toFixed(2)}`;
    const dKey = `${trip.destination.lat.toFixed(2)},${trip.destination.lng.toFixed(2)}`;
    uniquePlaces.add(oKey);
    uniquePlaces.add(dKey);

    const oRegion = extractRegionName(trip.origin);
    const dRegion = extractRegionName(trip.destination);
    if (oRegion) uniqueRegions.add(oRegion.toLowerCase());
    if (dRegion) uniqueRegions.add(dRegion.toLowerCase());

    const yearMatch = String(trip.date || '').match(/^(\d{4})/);
    if (yearMatch) {
      const yr = yearMatch[1];
      yearCounts.set(yr, (yearCounts.get(yr) || 0) + 1);
    }
  }

  let primaryYear = String(new Date().getFullYear());
  let maxCount = 0;
  for (const [yr, count] of yearCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      primaryYear = yr;
    }
  }

  return {
    totalTrips: (trips || []).length,
    totalJourneys: uniqueJourneys.size,
    totalPlaces: uniquePlaces.size,
    totalStates: uniqueRegions.size,
    totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
    year: primaryYear,
    byMode,
  };
}

/**
 * Reactive Trip Store backed by localStorage.
 */
export class TripStore {
  constructor() {
    this.trips = this.#loadFromStorage();
    this.listeners = new Set();
  }

  #loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item, idx) => normalizeTrip(item, idx)).filter(Boolean);
    } catch (err) {
      console.warn('[TripStore] Failed to load persisted trips:', err);
      return [];
    }
  }

  #persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.trips));
    } catch (err) {
      console.warn('[TripStore] Failed to persist trips:', err);
    }
  }

  #notify(eventType = 'change') {
    const snapshot = this.getTrips();
    const stats = this.getStats();
    this.listeners.forEach((listener) => listener({ trips: snapshot, stats, eventType }));
  }

  subscribe(listener) {
    this.listeners.add(listener);
    listener({ trips: this.getTrips(), stats: this.getStats(), eventType: 'init' });
    return () => this.listeners.delete(listener);
  }

  getTrips() {
    return this.trips.map((trip) => ({
      ...trip,
      origin: { ...trip.origin },
      destination: { ...trip.destination },
    }));
  }

  getStats() {
    return computeRecapStats(this.trips);
  }

  getNextJourneyNumber() {
    if (this.trips.length === 0) return 1;
    const maxNum = this.trips.reduce((max, t) => Math.max(max, t.journeyNumber || 1), 0);
    return maxNum + 1;
  }

  addTrip(rawTrip) {
    const normalized = normalizeTrip(rawTrip, this.trips.length);
    if (!normalized) {
      throw new Error('Invalid trip data. Please select valid origin and destination cities.');
    }
    this.trips = [...this.trips, normalized];
    this.#persist();
    this.#notify('add');
    return normalized;
  }

  deleteTrip(id) {
    const next = this.trips.filter((trip) => trip.id !== id);
    if (next.length === this.trips.length) return false;
    this.trips = next;
    this.#persist();
    this.#notify('delete');
    return true;
  }

  moveTrip(id, direction) {
    const index = this.trips.findIndex((trip) => trip.id === id);
    if (index === -1) return false;

    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= this.trips.length) return false;

    const next = [...this.trips];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);

    this.trips = next;
    this.#persist();
    this.#notify('reorder');
    return true;
  }

  replaceTrips(rawTrips) {
    const normalized = (rawTrips || [])
      .map((item, idx) => normalizeTrip(item, idx))
      .filter(Boolean);
    this.trips = normalized;
    this.#persist();
    this.#notify('replace');
    return normalized;
  }

  appendTrips(rawTrips) {
    const offset = this.trips.length;
    const normalized = (rawTrips || [])
      .map((item, idx) => normalizeTrip({ ...item, id: generateTripId() }, offset + idx))
      .filter(Boolean);

    if (normalized.length === 0) return [];
    this.trips = [...this.trips, ...normalized];
    this.#persist();
    this.#notify('import');
    return normalized;
  }

  clearTrips() {
    this.trips = [];
    this.#persist();
    this.#notify('clear');
  }

  async loadSampleTrips() {
    const response = await fetch('/sample-trips.json');
    if (!response.ok) {
      throw new Error(`Could not load sample trips (HTTP ${response.status})`);
    }
    const data = await response.json();
    return this.replaceTrips(data);
  }
}
