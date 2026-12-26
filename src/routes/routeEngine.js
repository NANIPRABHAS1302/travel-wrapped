import { bearing, bezierSpline, distance, greatCircle, lineString, point } from '@turf/turf';
import { TRANSPORT_MODES } from '../trips/tripStore.js';

const OSRM_BASE = 'https://router.project-osrm.org/route/v1/driving';
const CACHE_STORAGE_KEY = 'travel-wrapped:osrm-cache:v1';
const MAX_CACHE_ENTRIES = 60;

// In-memory route cache keyed by mode + rounded coordinates + isReturn
const memoryCache = new Map();

function loadPersistedCache() {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePersistedCache(cacheObj) {
  try {
    const keys = Object.keys(cacheObj);
    if (keys.length > MAX_CACHE_ENTRIES) {
      const trimmed = {};
      for (const key of keys.slice(keys.length - MAX_CACHE_ENTRIES)) {
        trimmed[key] = cacheObj[key];
      }
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(trimmed));
    } else {
      localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cacheObj));
    }
  } catch {
    // Ignore quota errors
  }
}

function makeCacheKey(origin, destination, mode, isReturn) {
  return [
    mode,
    origin.lat.toFixed(4),
    origin.lng.toFixed(4),
    destination.lat.toFixed(4),
    destination.lng.toFixed(4),
    isReturn ? 'ret' : 'out',
  ].join('|');
}

/**
 * Downsample long OSRM coordinate arrays so animations and localStorage stay fast & lean.
 */
function simplifyCoordinates(coords, maxPoints = 220) {
  if (!Array.isArray(coords) || coords.length <= maxPoints) return coords;
  const step = (coords.length - 1) / (maxPoints - 1);
  const result = [];
  for (let i = 0; i < maxPoints - 1; i++) {
    result.push(coords[Math.round(i * step)]);
  }
  result.push(coords[coords.length - 1]);
  return result;
}

/**
 * Build a smooth curved Bezier arc between origin and destination.
 * curveFactor controls lateral bend; return legs curve in the opposite direction to avoid overlap.
 */
function buildCurvedPath(origin, destination, { curveFactor = 0.18, isReturn = false, resolution = 12000 } = {}) {
  const start = [origin.lng, origin.lat];
  const end = [destination.lng, destination.lat];

  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const len = Math.hypot(dx, dy);

  if (len < 0.0005) {
    return [start, end];
  }

  // Perpendicular unit normal
  const sign = isReturn ? -1 : 1;
  const nx = (-dy / len) * sign;
  const ny = (dx / len) * sign;
  const offset = len * curveFactor;

  const p1 = [
    start[0] + dx * 0.25 + nx * offset * 0.72,
    start[1] + dy * 0.25 + ny * offset * 0.72,
  ];
  const mid = [
    start[0] + dx * 0.5 + nx * offset,
    start[1] + dy * 0.5 + ny * offset,
  ];
  const p3 = [
    start[0] + dx * 0.75 + nx * offset * 0.72,
    start[1] + dy * 0.75 + ny * offset * 0.72,
  ];

  try {
    const spline = bezierSpline(lineString([start, p1, mid, p3, end]), {
      resolution,
      sharpness: 0.75,
    });
    const coords = spline?.geometry?.coordinates;
    if (Array.isArray(coords) && coords.length >= 2) {
      return simplifyCoordinates(coords, 140);
    }
  } catch {
    // Fallback below
  }

  return [start, mid, end];
}

/**
 * Build a smooth curved flight arc using Turf greatCircle (long haul) or bezier arc (regional).
 */
function buildFlightPath(origin, destination, isReturn) {
  const from = point([origin.lng, origin.lat]);
  const to = point([destination.lng, destination.lat]);
  const distKm = distance(from, to, { units: 'kilometers' });

  // For long flights (> 2200 km), combine greatCircle curvature with gentle return separation
  if (distKm > 2200) {
    try {
      const gc = greatCircle(from, to, { npoints: 96 });
      if (gc?.geometry?.type === 'LineString' && gc.geometry.coordinates.length >= 2) {
        if (!isReturn) return gc.geometry.coordinates;
        // Slightly offset return flight arc laterally so both legs stay visible
        const coords = gc.geometry.coordinates;
        const start = coords[0];
        const end = coords[coords.length - 1];
        const dx = end[0] - start[0];
        const dy = end[1] - start[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = dy / len;
        const ny = -dx / len;
        const shift = Math.min(len * 0.06, 2.2);
        return coords.map((c, i) => {
          const factor = Math.sin((i / (coords.length - 1)) * Math.PI);
          return [c[0] + nx * shift * factor, c[1] + ny * shift * factor];
        });
      }
    } catch {
      // Fallback to curved bezier arc
    }
  }

  return buildCurvedPath(origin, destination, {
    curveFactor: 0.16,
    isReturn,
  });
}

/**
 * Build a smooth curved rail path for train legs.
 */
function buildTrainPath(origin, destination, isReturn) {
  return buildCurvedPath(origin, destination, {
    curveFactor: 0.1,
    isReturn,
  });
}

/**
 * Fetch real road geometry from OSRM public API for car/bus, with curved fallback.
 */
async function fetchOsrmRoadPath(origin, destination, isReturn) {
  const persisted = loadPersistedCache();
  const osrmKey = `osrm|${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}|${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;

  if (persisted[osrmKey] && Array.isArray(persisted[osrmKey].coords)) {
    return persisted[osrmKey];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const url = `${OSRM_BASE}/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);

    const data = await res.json();
    const route = data?.routes?.[0];
    const coords = route?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) {
      throw new Error('OSRM returned empty geometry');
    }

    const simplified = simplifyCoordinates(coords, 220);
    const distanceKm = Number.isFinite(route.distance) ? Math.round((route.distance / 1000) * 10) / 10 : null;
    const entry = { coords: simplified, distanceKm, source: 'osrm' };

    persisted[osrmKey] = entry;
    savePersistedCache(persisted);
    return entry;
  } catch {
    // Graceful curved fallback when OSRM is unreachable or cannot route
    return {
      coords: buildCurvedPath(origin, destination, {
        curveFactor: 0.12,
        isReturn,
      }),
      distanceKm: null,
      source: 'fallback-curve',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pre-compute cumulative geodesic distances along a coordinate sequence for O(log n) 60fps sampling.
 */
function buildPreparedRoute(trip, coords, overrideDistanceKm = null, source = 'curve') {
  const safeCoords =
    Array.isArray(coords) && coords.length >= 2
      ? coords
      : [
          [trip.origin.lng, trip.origin.lat],
          [trip.destination.lng, trip.destination.lat],
        ];

  const cumDistances = [0];
  let total = 0;

  for (let i = 1; i < safeCoords.length; i++) {
    const segKm = distance(point(safeCoords[i - 1]), point(safeCoords[i]), {
      units: 'kilometers',
    });
    total += Number.isFinite(segKm) ? segKm : 0;
    cumDistances.push(total);
  }

  const computedTotalKm = total > 0 ? Math.round(total * 10) / 10 : trip.distanceKm || 0;
  const displayDistanceKm =
    Number.isFinite(overrideDistanceKm) && overrideDistanceKm > 0
      ? overrideDistanceKm
      : computedTotalKm;

  const modeMeta = TRANSPORT_MODES[trip.mode] || TRANSPORT_MODES.flight;

  /**
   * Sample position, Turf bearing, partial trail coordinates, and distance at normalized t in [0, 1].
   */
  function sampleAt(t) {
    const clamped = Math.max(0, Math.min(1, t));
    if (clamped <= 0) {
      const b = bearing(point(safeCoords[0]), point(safeCoords[Math.min(1, safeCoords.length - 1)]));
      return {
        coord: safeCoords[0],
        bearingDeg: Number.isFinite(b) ? b : 0,
        partialCoords: [safeCoords[0], safeCoords[0]],
        distanceKm: 0,
      };
    }

    if (clamped >= 1) {
      const prevIdx = Math.max(0, safeCoords.length - 2);
      const b = bearing(point(safeCoords[prevIdx]), point(safeCoords[safeCoords.length - 1]));
      return {
        coord: safeCoords[safeCoords.length - 1],
        bearingDeg: Number.isFinite(b) ? b : 0,
        partialCoords: safeCoords,
        distanceKm: displayDistanceKm,
      };
    }

    const targetDist = clamped * total;

    // Binary search for segment containing targetDist
    let low = 0;
    let high = cumDistances.length - 1;
    while (low < high - 1) {
      const mid = (low + high) >> 1;
      if (cumDistances[mid] <= targetDist) {
        low = mid;
      } else {
        high = mid;
      }
    }

    const segStartDist = cumDistances[low];
    const segEndDist = cumDistances[high];
    const segLen = segEndDist - segStartDist;
    const localT = segLen > 1e-7 ? (targetDist - segStartDist) / segLen : 0;

    const a = safeCoords[low];
    const bPt = safeCoords[high];
    const coord = [
      a[0] + (bPt[0] - a[0]) * localT,
      a[1] + (bPt[1] - a[1]) * localT,
    ];

    // Look slightly ahead along the path for smooth Turf bearing on curves
    const lookAheadIdx = Math.min(safeCoords.length - 1, high + 1);
    const lookTarget = safeCoords[lookAheadIdx];
    const bearingDeg = bearing(point(coord), point(lookTarget));

    const partialCoords = safeCoords.slice(0, low + 1);
    partialCoords.push(coord);

    return {
      coord,
      bearingDeg: Number.isFinite(bearingDeg) ? bearingDeg : 0,
      partialCoords,
      distanceKm: displayDistanceKm * clamped,
    };
  }

  return {
    tripId: trip.id,
    trip,
    mode: trip.mode,
    color: modeMeta.color,
    source,
    coords: safeCoords,
    totalDistanceKm: displayDistanceKm,
    feature: {
      type: 'Feature',
      properties: {
        id: trip.id,
        mode: trip.mode,
        color: modeMeta.color,
        isReturn: Boolean(trip.isReturn),
      },
      geometry: {
        type: 'LineString',
        coordinates: safeCoords,
      },
    },
    sampleAt,
  };
}

/**
 * Resolve route geometry for a single trip leg according to its mode.
 */
export async function resolveRouteForTrip(trip) {
  const cacheKey = makeCacheKey(trip.origin, trip.destination, trip.mode, trip.isReturn);
  if (memoryCache.has(cacheKey)) {
    const cached = memoryCache.get(cacheKey);
    return buildPreparedRoute(trip, cached.coords, cached.distanceKm, cached.source);
  }

  let resolved;

  if (trip.mode === 'car' || trip.mode === 'bus') {
    resolved = await fetchOsrmRoadPath(trip.origin, trip.destination, trip.isReturn);
  } else if (trip.mode === 'train') {
    resolved = {
      coords: buildTrainPath(trip.origin, trip.destination, trip.isReturn),
      distanceKm: null,
      source: 'rail-curve',
    };
  } else {
    resolved = {
      coords: buildFlightPath(trip.origin, trip.destination, trip.isReturn),
      distanceKm: null,
      source: 'flight-arc',
    };
  }

  memoryCache.set(cacheKey, resolved);
  return buildPreparedRoute(trip, resolved.coords, resolved.distanceKm, resolved.source);
}

/**
 * Resolve all trip routes in parallel (OSRM requests are cached after the first run).
 */
export async function resolveRoutesForTrips(trips) {
  if (!Array.isArray(trips) || trips.length === 0) return [];
  return Promise.all(trips.map((trip) => resolveRouteForTrip(trip)));
}
