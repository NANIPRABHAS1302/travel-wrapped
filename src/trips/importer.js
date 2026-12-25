import Papa from 'papaparse';
import { normalizeTrip, VALID_MODES } from './tripStore.js';

const MODE_ALIASES = {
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
  plane: 'plane',
  flight: 'plane',
  air: 'plane',
  airplane: 'plane',
};

function resolveMode(rawMode) {
  const key = String(rawMode || 'plane').trim().toLowerCase();
  if (MODE_ALIASES[key]) return MODE_ALIASES[key];
  return VALID_MODES.includes(key) ? key : 'plane';
}

/**
 * Normalize CSV row keys (lowercase, underscore-separated) for resilient column matching.
 */
function normalizeRowKeys(row) {
  const normalized = {};
  for (const [key, value] of Object.entries(row || {})) {
    const cleanKey = String(key)
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    normalized[cleanKey] = typeof value === 'string' ? value.trim() : value;
  }
  return normalized;
}

/**
 * Convert either a flat CSV/JSON record or canonical nested trip object into a normalized trip.
 */
function coerceRecordToTrip(record) {
  if (!record || typeof record !== 'object') return null;

  // Already nested canonical format: { origin: { name, lat, lng }, destination: { name, lat, lng } }
  if (record.origin && typeof record.origin === 'object' && record.destination && typeof record.destination === 'object') {
    return normalizeTrip({
      ...record,
      mode: resolveMode(record.mode),
      label: record.label ?? record.note ?? '',
    });
  }

  // Flat format: origin, origin_lat, origin_lng, destination, dest_lat, dest_lng, mode, date, label
  const r = normalizeRowKeys(record);
  const originName = r.origin || r.origin_name || r.origin_city || r.from || '';
  const originLat = r.origin_lat ?? r.from_lat ?? r.start_lat;
  const originLng = r.origin_lng ?? r.origin_lon ?? r.from_lng ?? r.from_lon ?? r.start_lng;

  const destName = r.destination || r.dest || r.dest_name || r.destination_city || r.to || '';
  const destLat = r.dest_lat ?? r.destination_lat ?? r.to_lat ?? r.end_lat;
  const destLng = r.dest_lng ?? r.dest_lon ?? r.destination_lng ?? r.destination_lon ?? r.to_lng ?? r.to_lon ?? r.end_lng;

  return normalizeTrip({
    id: r.id,
    origin: {
      name: originName,
      lat: Number(originLat),
      lng: Number(originLng),
    },
    destination: {
      name: destName,
      lat: Number(destLat),
      lng: Number(destLng),
    },
    mode: resolveMode(r.mode || r.transport || r.transport_mode),
    date: r.date || r.trip_date || new Date().toISOString().slice(0, 10),
    label: r.label || r.note || r.notes || '',
  });
}

/**
 * Parse a CSV text string into validated Travel Wrapped trips.
 */
export function parseTripsCsv(csvText) {
  const result = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: 'greedy',
    dynamicTyping: false,
  });

  const trips = [];
  let skippedCount = 0;

  for (const row of result.data || []) {
    const trip = coerceRecordToTrip(row);
    if (trip) {
      trips.push(trip);
    } else {
      skippedCount += 1;
    }
  }

  return {
    trips,
    skippedCount,
    parseErrors: result.errors || [],
  };
}

/**
 * Parse a JSON text string (array of trips or { trips: [...] }) into validated Travel Wrapped trips.
 */
export function parseTripsJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.trips)
      ? parsed.trips
      : null;

  if (!list) {
    throw new Error('JSON file must contain an array of trips or an object with a "trips" array.');
  }

  const trips = [];
  let skippedCount = 0;

  for (const item of list) {
    const trip = coerceRecordToTrip(item);
    if (trip) {
      trips.push(trip);
    } else {
      skippedCount += 1;
    }
  }

  return { trips, skippedCount, parseErrors: [] };
}

/**
 * Read and parse a user-selected File (.csv or .json).
 */
export async function importTripsFile(file) {
  if (!file) throw new Error('No file selected.');
  const text = await file.text();
  const fileName = file.name.toLowerCase();

  if (fileName.endsWith('.json') || text.trim().startsWith('[') || text.trim().startsWith('{')) {
    return parseTripsJson(text);
  }

  if (fileName.endsWith('.csv')) {
    return parseTripsCsv(text);
  }

  // Fallback: attempt JSON first, then CSV
  try {
    return parseTripsJson(text);
  } catch {
    return parseTripsCsv(text);
  }
}

/**
 * Trigger a browser download of the current trip list as formatted JSON.
 */
export function exportTripsToJson(trips) {
  const payload = trips.map(({ id, origin, destination, mode, date, label, distanceKm }) => ({
    id,
    origin,
    destination,
    mode,
    date,
    label,
    distanceKm,
  }));

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `travel-wrapped-${stamp}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
