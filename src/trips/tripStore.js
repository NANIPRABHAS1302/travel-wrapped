import { distance, point } from '@turf/turf';

const STORAGE_KEY = 'travel-wrapped:trips:v1';

/**
 * Supported transport modes with display metadata and visual accents.
 */
export const TRANSPORT_MODES = {
  plane: {
    id: 'plane',
    label: 'Plane',
    color: '#38bdf8', // Cyan
    bg: 'rgba(56, 189, 248, 0.14)',
  },
  train: {
    id: 'train',
    label: 'Train',
    color: '#f59e0b', // Amber
    bg: 'rgba(245, 158, 11, 0.14)',
  },
  car: {
    id: 'car',
    label: 'Car',
    color: '#f43f5e', // Crimson
    bg: 'rgba(244, 63, 94, 0.14)',
  },
  bus: {
    id: 'bus',
    label: 'Bus',
    color: '#34d399', // Emerald
    bg: 'rgba(52, 211, 153, 0.14)',
  },
};

export const VALID_MODES = Object.keys(TRANSPORT_MODES);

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

/**
 * Generate a unique identifier for a trip.
 */
function generateTripId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `trip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Normalize and validate raw trip input into canonical Travel Wrapped shape.
 */
export function normalizeTrip(raw) {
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

  const rawMode = String(raw.mode || 'plane').trim().toLowerCase();
  const mode = VALID_MODES.includes(rawMode) ? rawMode : 'plane';

  const date =
    typeof raw.date === 'string' && raw.date.trim()
      ? raw.date.trim()
      : new Date().toISOString().slice(0, 10);

  const label = typeof raw.label === 'string' ? raw.label.trim() : '';

  const origin = { name: originName, lat: originLat, lng: originLng };
  const destination = { name: destName, lat: destLat, lng: destLng };

  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateTripId(),
    origin,
    destination,
    mode,
    date,
    label,
    distanceKm: calculateTripDistanceKm(origin, destination),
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
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(normalizeTrip).filter(Boolean);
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
    // Immediately deliver initial state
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
    const byMode = { plane: 0, train: 0, car: 0, bus: 0 };
    let totalDistanceKm = 0;

    for (const trip of this.trips) {
      totalDistanceKm += trip.distanceKm || 0;
      if (byMode[trip.mode] !== undefined) {
        byMode[trip.mode] += 1;
      }
    }

    return {
      totalTrips: this.trips.length,
      totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
      byMode,
    };
  }

  addTrip(rawTrip) {
    const normalized = normalizeTrip(rawTrip);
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
    const normalized = (rawTrips || []).map(normalizeTrip).filter(Boolean);
    this.trips = normalized;
    this.#persist();
    this.#notify('replace');
    return normalized;
  }

  appendTrips(rawTrips) {
    const normalized = (rawTrips || [])
      .map((item) => normalizeTrip({ ...item, id: generateTripId() }))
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
    const loaded = this.replaceTrips(data);
    return loaded;
  }
}
