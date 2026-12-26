const PHOTON_ENDPOINT = 'https://photon.komoot.io/api/';

/**
 * Format a Photon GeoJSON feature into a clean city object { name, state, country, lat, lng, subtitle }.
 */
function formatPhotonFeature(feature) {
  const props = feature?.properties || {};
  const coords = feature?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;

  const [lng, lat] = coords;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const primary = props.name || props.city || props.town || props.village || props.state;
  if (!primary) return null;

  const state = props.state || props.county || '';
  const country = props.country || '';

  const detailParts = [];
  if (props.city && props.city !== primary) detailParts.push(props.city);
  if (state && state !== primary && state !== props.city) {
    detailParts.push(state);
  }
  if (country && country !== primary) {
    detailParts.push(country);
  }

  const subtitle = detailParts.join(', ');
  const displayName = country && country !== primary ? `${primary}, ${country}` : primary;

  return {
    name: primary,
    displayName,
    primary,
    subtitle,
    state,
    country,
    lat: Math.round(lat * 10000) / 10000,
    lng: Math.round(lng * 10000) / 10000,
  };
}

/**
 * Query Photon API for city suggestions.
 * @param {string} query
 * @param {{ limit?: number, signal?: AbortSignal }} [options]
 */
export async function searchCities(query, { limit = 5, signal } = {}) {
  const trimmed = String(query || '').trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    q: trimmed,
    limit: String(limit),
    lang: 'en',
  });

  const response = await fetch(`${PHOTON_ENDPOINT}?${params.toString()}`, {
    signal,
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Geocoding service error (HTTP ${response.status})`);
  }

  const data = await response.json();
  const features = Array.isArray(data?.features) ? data.features : [];

  const seen = new Set();
  const results = [];

  for (const feature of features) {
    const item = formatPhotonFeature(feature);
    if (!item) continue;
    const key = `${item.primary.toLowerCase()}|${item.subtitle.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(item);
  }

  return results;
}

/**
 * Create a debounced, abort-safe geocoder instance for a single input field.
 */
export function createDebouncedGeocoder(delayMs = 260) {
  let timerId = null;
  let controller = null;

  return {
    search(query, { onStart, onResults, onError }) {
      if (timerId) clearTimeout(timerId);
      if (controller) {
        controller.abort();
        controller = null;
      }

      const trimmed = String(query || '').trim();
      if (trimmed.length < 2) {
        onResults?.([]);
        return;
      }

      timerId = setTimeout(async () => {
        controller = new AbortController();
        onStart?.();
        try {
          const results = await searchCities(trimmed, {
            limit: 5,
            signal: controller.signal,
          });
          onResults?.(results);
        } catch (err) {
          if (err?.name === 'AbortError') return;
          onError?.(err);
        }
      }, delayMs);
    },

    cancel() {
      if (timerId) clearTimeout(timerId);
      if (controller) controller.abort();
      timerId = null;
      controller = null;
    },
  };
}
