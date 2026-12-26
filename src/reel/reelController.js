import { computeRecapStats } from '../trips/tripStore.js';
import { resolveRoutesForTrips } from '../routes/routeEngine.js';

const ARRIVAL_DWELL_MS = 560;

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Shortest-angle interpolation between two bearings in degrees.
 */
function lerpAngleDeg(fromDeg, toDeg, alpha) {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  return fromDeg + diff * alpha;
}

/**
 * Compute ideal leg animation duration (ms) proportional to distance so every leg feels paced well.
 */
function computeLegDurationMs(distanceKm) {
  const safe = Math.max(10, Number(distanceKm) || 100);
  return clamp(2300 + Math.sqrt(safe) * 62, 2600, 5400);
}

/**
 * Compute ideal camera zoom level while following a vehicle on a leg of given distance.
 */
function computeTargetZoom(distanceKm, mode) {
  const d = Number(distanceKm) || 300;
  if (mode === 'flight') {
    if (d > 4000) return 3.6;
    if (d > 1800) return 4.6;
    if (d > 800) return 5.4;
    return 6.0;
  }
  if (d < 120) return 8.2;
  if (d < 350) return 7.1;
  if (d < 800) return 6.3;
  return 5.6;
}

/**
 * Controls 60fps playback of multi-modal glowing routes, rotating vehicles,
 * city pill pop-ins, damped camera following, live odometer, and the finale zoom-out.
 */
export class ReelController {
  constructor({ mapManager, hudRenderer, onPlaybackChange }) {
    this.mapManager = mapManager;
    this.hudRenderer = hudRenderer;
    this.onPlaybackChange = onPlaybackChange;

    this.trips = [];
    this.routes = [];
    this.journeyIndexMap = new Map();
    this.totalJourneys = 0;
    this.recapStats = computeRecapStats([]);

    this.status = 'idle'; // 'idle' | 'playing' | 'paused' | 'finale'
    this.speed = 1;
    this.isResolving = false;

    this.legTimeline = []; // [{ startMs, moveEndMs, endMs, durationMs, priorDistanceKm }]
    this.totalTimelineMs = 0;
    this.elapsedMs = 0;

    this.rafId = null;
    this.lastFrameTime = 0;

    // Smoothly interpolated vehicle bearing & camera state
    this.smoothedBearing = 0;
    this.hasBearingInit = false;
    this.camLng = 78.4867;
    this.camLat = 17.385;
    this.camZoom = 5.5;
    this.hasCameraInit = false;
    this.lastRenderedLegIdx = -1;
    this.revealedDestinations = new Set();
  }

  /**
   * Load new trips, resolve all OSRM / Turf routes, and show the full glowing network preview.
   */
  async setTrips(trips, { autoFit = true } = {}) {
    this.pause();
    this.trips = Array.isArray(trips) ? trips : [];

    if (this.trips.length === 0) {
      this.routes = [];
      this.legTimeline = [];
      this.totalTimelineMs = 0;
      this.elapsedMs = 0;
      this.status = 'idle';
      this.recapStats = computeRecapStats([]);

      this.mapManager.setCompletedRoutes([]);
      this.mapManager.setActiveRoute(null);
      this.mapManager.setVehicleState({ visible: false });
      this.mapManager.clearCityPills();
      this.hudRenderer.render({
        phase: 'empty',
        cumulativeDistanceKm: 0,
        stats: this.recapStats,
      });
      this.#emitState();
      return;
    }

    this.isResolving = true;
    this.#emitState();

    // Assign sequential 1-based journey counters in order of appearance
    this.journeyIndexMap.clear();
    let jCount = 0;
    for (const trip of this.trips) {
      const key = trip.journeyNumber ?? trip.id;
      if (!this.journeyIndexMap.has(key)) {
        jCount += 1;
        this.journeyIndexMap.set(key, jCount);
      }
    }
    this.totalJourneys = jCount;

    const resolvedRoutes = await resolveRoutesForTrips(this.trips);
    this.routes = resolvedRoutes;

    const routeDistanceById = new Map();
    for (const r of this.routes) {
      routeDistanceById.set(r.tripId, r.totalDistanceKm);
    }
    this.recapStats = computeRecapStats(this.trips, routeDistanceById);

    // Build timeline schedule
    this.legTimeline = [];
    let cursorMs = 0;
    let priorDistanceKm = 0;
    for (const r of this.routes) {
      const moveDurationMs = computeLegDurationMs(r.totalDistanceKm);
      this.legTimeline.push({
        startMs: cursorMs,
        moveEndMs: cursorMs + moveDurationMs,
        endMs: cursorMs + moveDurationMs + ARRIVAL_DWELL_MS,
        moveDurationMs,
        priorDistanceKm,
      });
      cursorMs += moveDurationMs + ARRIVAL_DWELL_MS;
      priorDistanceKm += r.totalDistanceKm;
    }
    this.totalTimelineMs = cursorMs;
    this.elapsedMs = 0;
    this.isResolving = false;

    this.showOverview({ fitBounds: autoFit });
  }

  /**
   * Show the complete glowing route network and all city pills in idle overview state.
   */
  showOverview({ fitBounds = true } = {}) {
    this.pause();
    this.status = 'idle';
    this.elapsedMs = 0;
    this.hasCameraInit = false;
    this.hasBearingInit = false;
    this.lastRenderedLegIdx = -1;
    this.revealedDestinations.clear();

    if (this.routes.length === 0) {
      this.#emitState();
      return;
    }

    this.mapManager.setCompletedRoutes(this.routes.map((r) => r.feature));
    this.mapManager.setActiveRoute(null);
    this.mapManager.setVehicleState({ visible: false });
    this.mapManager.showAllCityPills(this.trips, { animate: false });

    if (fitBounds) {
      this.mapManager.fitToRoutes(this.routes, { duration: 950 });
    }

    this.hudRenderer.render({
      phase: 'idle',
      cumulativeDistanceKm: this.recapStats.totalDistanceKm,
      stats: this.recapStats,
    });
    this.#emitState();
  }

  /**
   * Start or resume the animated reel playback.
   */
  play() {
    if (this.routes.length === 0 || this.isResolving) return;

    if (this.status === 'idle' || this.status === 'finale' || this.elapsedMs >= this.totalTimelineMs) {
      this.#resetForPlaybackStart();
    }

    this.status = 'playing';
    this.lastFrameTime = performance.now();
    this.#emitState();
    this.#scheduleFrame();
  }

  pause() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.status === 'playing') {
      this.status = 'paused';
      this.#emitState();
    }
  }

  togglePlayPause() {
    if (this.status === 'playing') {
      this.pause();
    } else {
      this.play();
    }
  }

  restart() {
    if (this.routes.length === 0 || this.isResolving) return;
    this.pause();
    this.#resetForPlaybackStart();
    this.status = 'playing';
    this.lastFrameTime = performance.now();
    this.#emitState();
    this.#scheduleFrame();
  }

  setSpeed(multiplier) {
    const val = Number(multiplier);
    if (Number.isFinite(val) && val > 0) {
      this.speed = val;
      this.#emitState();
    }
  }

  /**
   * Scrub playback cleanly to a normalized position u in [0, 1].
   */
  seekToNormalized(u) {
    if (this.routes.length === 0 || this.totalTimelineMs <= 0) return;
    const clamped = clamp(Number(u) || 0, 0, 1);

    if (clamped >= 0.999) {
      this.pause();
      this.elapsedMs = this.totalTimelineMs;
      this.triggerFinale();
      return;
    }

    const wasPlaying = this.status === 'playing';
    this.pause();

    this.elapsedMs = clamped * this.totalTimelineMs;
    this.hasCameraInit = false;
    this.hasBearingInit = false;
    this.lastRenderedLegIdx = -1;
    this.revealedDestinations.clear();

    this.#syncStateAtElapsed(this.elapsedMs, 0.016, true);

    if (wasPlaying) {
      this.status = 'playing';
      this.lastFrameTime = performance.now();
      this.#scheduleFrame();
    } else {
      this.status = 'paused';
    }
    this.#emitState();
  }

  /**
   * Run the Finale Zoom-Out Recap Sequence.
   */
  triggerFinale() {
    if (this.routes.length === 0) return;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.status = 'finale';
    this.elapsedMs = this.totalTimelineMs;

    // Ensure every trail and visited city pill is visible on the map
    this.mapManager.setCompletedRoutes(this.routes.map((r) => r.feature));
    this.mapManager.setActiveRoute(null);
    this.mapManager.setVehicleState({ visible: false });
    this.mapManager.showAllCityPills(this.trips, { animate: false });

    // Smooth cinematic zoom-out showing the full travel network
    this.mapManager.fitToRoutes(this.routes, {
      duration: 1500,
      padding: { top: 175, bottom: 185, left: 56, right: 56 },
      maxZoom: 7.2,
    });

    this.hudRenderer.render({
      phase: 'finale',
      cumulativeDistanceKm: this.recapStats.totalDistanceKm,
      stats: this.recapStats,
    });

    this.#emitState();
  }

  #resetForPlaybackStart() {
    this.elapsedMs = 0;
    this.lastRenderedLegIdx = -1;
    this.revealedDestinations.clear();
    this.hasBearingInit = false;
    this.hasCameraInit = false;

    this.mapManager.setCompletedRoutes([]);
    this.mapManager.setActiveRoute(null);
    this.mapManager.clearCityPills();

    const firstRoute = this.routes[0];
    if (firstRoute) {
      const startZoom = computeTargetZoom(firstRoute.totalDistanceKm, firstRoute.mode);
      this.camLng = firstRoute.trip.origin.lng;
      this.camLat = firstRoute.trip.origin.lat;
      this.camZoom = startZoom;
      this.hasCameraInit = true;
      this.mapManager.setCamera({
        lng: this.camLng,
        lat: this.camLat,
        zoom: this.camZoom,
      });
      this.mapManager.showCityPill(firstRoute.trip.origin, { animate: true });
    }
  }

  #scheduleFrame() {
    this.rafId = requestAnimationFrame((now) => this.#tick(now));
  }

  #tick(now) {
    if (this.status !== 'playing') return;

    const rawDtMs = Math.min(now - this.lastFrameTime, 80);
    this.lastFrameTime = now;

    this.elapsedMs += rawDtMs * this.speed;

    if (this.elapsedMs >= this.totalTimelineMs) {
      this.triggerFinale();
      return;
    }

    this.#syncStateAtElapsed(this.elapsedMs, rawDtMs / 1000, false);
    this.#emitState();
    this.#scheduleFrame();
  }

  /**
   * Synchronize trails, vehicle, city pills, camera, and HUD for a given elapsed timestamp.
   */
  #syncStateAtElapsed(elapsedMs, dtSec, isScrub) {
    // Find active leg index
    let legIdx = this.legTimeline.findIndex(
      (slot) => elapsedMs >= slot.startMs && elapsedMs < slot.endMs
    );
    if (legIdx === -1) {
      legIdx = this.routes.length - 1;
    }

    const slot = this.legTimeline[legIdx];
    const activeRoute = this.routes[legIdx];
    const trip = activeRoute.trip;

    const legElapsedMs = Math.max(0, elapsedMs - slot.startMs);
    const linearT = clamp(legElapsedMs / slot.moveDurationMs, 0, 1);
    const easedT = easeInOutSine(linearT);
    const isArrived = linearT >= 1;

    // On scrub or leg change, ensure completed trails & prior city pills match exactly
    if (isScrub || legIdx !== this.lastRenderedLegIdx) {
      const completedFeatures = this.routes.slice(0, legIdx).map((r) => r.feature);
      this.mapManager.setCompletedRoutes(completedFeatures);

      if (isScrub) {
        this.mapManager.clearCityPills();
        for (let i = 0; i < legIdx; i++) {
          this.mapManager.showCityPill(this.routes[i].trip.origin, { animate: false });
          this.mapManager.showCityPill(this.routes[i].trip.destination, { animate: false });
          this.revealedDestinations.add(i);
        }
        this.mapManager.showCityPill(trip.origin, { animate: false });
      } else {
        this.mapManager.showCityPill(trip.origin, { animate: true });
      }

      this.hasBearingInit = false;
      this.lastRenderedLegIdx = legIdx;
    }

    const sample = activeRoute.sampleAt(easedT);

    // Smooth bearing rotation so curves never snap abruptly
    if (!this.hasBearingInit || isScrub) {
      this.smoothedBearing = sample.bearingDeg;
      this.hasBearingInit = true;
    } else {
      const bearingAlpha = 1 - Math.exp(-12 * Math.max(dtSec, 0.008));
      this.smoothedBearing = lerpAngleDeg(this.smoothedBearing, sample.bearingDeg, bearingAlpha);
    }

    // Update active glowing trail
    if (isArrived) {
      // Promote arrived leg into completed trails cleanly
      const completedWithCurrent = this.routes.slice(0, legIdx + 1).map((r) => r.feature);
      this.mapManager.setCompletedRoutes(completedWithCurrent);
      this.mapManager.setActiveRoute(null);

      if (!this.revealedDestinations.has(legIdx)) {
        this.revealedDestinations.add(legIdx);
        this.mapManager.showCityPill(trip.destination, { animate: true });
      }
    } else {
      this.mapManager.setActiveRoute({
        type: 'Feature',
        properties: {
          id: trip.id,
          mode: trip.mode,
          color: activeRoute.color,
        },
        geometry: {
          type: 'LineString',
          coordinates: sample.partialCoords,
        },
      });
    }

    // Position & rotate top-down vehicle SVG
    this.mapManager.setVehicleState({
      visible: true,
      lng: sample.coord[0],
      lat: sample.coord[1],
      bearingDeg: this.smoothedBearing,
      mode: trip.mode,
    });

    // Smooth damped camera tracking following the active vehicle
    const targetZoom = computeTargetZoom(activeRoute.totalDistanceKm, trip.mode);
    if (!this.hasCameraInit || isScrub) {
      this.camLng = sample.coord[0];
      this.camLat = sample.coord[1];
      this.camZoom = targetZoom;
      this.hasCameraInit = true;
    } else {
      const camAlpha = 1 - Math.exp(-5.2 * Math.max(dtSec, 0.008));
      const zoomAlpha = 1 - Math.exp(-2.8 * Math.max(dtSec, 0.008));
      this.camLng += (sample.coord[0] - this.camLng) * camAlpha;
      this.camLat += (sample.coord[1] - this.camLat) * camAlpha;
      this.camZoom += (targetZoom - this.camZoom) * zoomAlpha;
    }

    this.mapManager.setCamera({
      lng: this.camLng,
      lat: this.camLat,
      zoom: this.camZoom,
    });

    // Update Reel HUD overlays (Top Glass Card + Bottom Live Odometer)
    const journeyKey = trip.journeyNumber ?? trip.id;
    const journeyCurrent = this.journeyIndexMap.get(journeyKey) || legIdx + 1;
    const cumulativeDistanceKm = slot.priorDistanceKm + sample.distanceKm;

    this.hudRenderer.render({
      phase: 'leg',
      trip,
      journeyCurrent,
      journeyTotal: this.totalJourneys || this.routes.length,
      cumulativeDistanceKm,
      stats: this.recapStats,
    });
  }

  /**
   * Snapshot of playback progress used by VideoExporter during recording.
   */
  getExportStatus() {
    const progress =
      this.totalTimelineMs > 0 ? clamp(this.elapsedMs / this.totalTimelineMs, 0, 1) : 0;
    return {
      status: this.status,
      progress,
      activeLegIndex: Math.max(0, this.lastRenderedLegIdx),
      totalLegs: this.routes.length,
      year: this.recapStats?.year || String(new Date().getFullYear()),
    };
  }

  #emitState() {
    const progress =
      this.totalTimelineMs > 0 ? clamp(this.elapsedMs / this.totalTimelineMs, 0, 1) : 0;

    let activeLegIndex = -1;
    if (this.status === 'playing' || this.status === 'paused') {
      activeLegIndex = Math.max(0, this.lastRenderedLegIdx);
    }

    this.onPlaybackChange?.({
      status: this.status,
      isResolving: this.isResolving,
      speed: this.speed,
      progress,
      activeLegIndex,
      totalLegs: this.routes.length,
      hasTrips: this.routes.length > 0,
    });
  }
}
