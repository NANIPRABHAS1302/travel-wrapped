import './styles/main.css';
import { MapManager } from './map/mapManager.js';
import { TripStore } from './trips/tripStore.js';
import { SidebarController } from './ui/sidebar.js';
import { HudRenderer } from './reel/hudRenderer.js';
import { ReelController } from './reel/reelController.js';

const ASPECT_STORAGE_KEY = 'travel-wrapped:aspect:v1';

/**
 * Show a temporary toast notification in the studio stage.
 */
function showToast(message, variant = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${variant}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 3400);
}

/**
 * Wire up the 9:16 Vertical / 16:9 Wide studio aspect ratio switcher.
 */
function initAspectSwitcher(mapManager) {
  const frameEl = document.getElementById('reel-frame');
  const badgeEl = document.getElementById('frame-resolution-badge');
  const buttons = Array.from(document.querySelectorAll('#aspect-switcher .seg-btn'));

  let currentAspect = '9:16';
  try {
    const saved = localStorage.getItem(ASPECT_STORAGE_KEY);
    if (saved === '9:16' || saved === '16:9') currentAspect = saved;
  } catch {
    // Ignore
  }

  const applyAspect = (aspect) => {
    currentAspect = aspect;
    frameEl.dataset.aspect = aspect;
    badgeEl.textContent = aspect === '9:16' ? '1080 × 1920' : '1920 × 1080';

    buttons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.aspect === aspect);
    });

    try {
      localStorage.setItem(ASPECT_STORAGE_KEY, aspect);
    } catch {
      // Ignore
    }

    // Resize MapLibre after the frame transition starts and settles
    requestAnimationFrame(() => mapManager.resize());
    setTimeout(() => mapManager.resize(), 280);
  };

  applyAspect(currentAspect);

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.aspect;
      if (!target || target === currentAspect) return;
      applyAspect(target);
      showToast(`Switched stage to ${target} (${target === '9:16' ? '1080×1920' : '1920×1080'})`, 'info');
    });
  });
}

/**
 * Wire up the Satellite / Dark / Light / Positron map style switcher.
 */
function initThemeSwitcher(mapManager) {
  const buttons = Array.from(document.querySelectorAll('#map-theme-switcher .seg-btn'));

  const syncActiveButton = (activeTheme) => {
    buttons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.theme === activeTheme);
    });
  };

  syncActiveButton(mapManager.getTheme());

  buttons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetTheme = btn.dataset.theme;
      if (!targetTheme || targetTheme === mapManager.getTheme()) return;

      syncActiveButton(targetTheme);
      await mapManager.setTheme(targetTheme);
      showToast(`Map style: ${btn.textContent}`, 'info');
    });
  });
}

/**
 * Wire up bottom Playback Controls (Play/Pause, Restart, Scrubber, Speed, Finale).
 */
function initPlaybackControls(reelController) {
  const playPauseBtn = document.getElementById('btn-play-pause');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');
  const labelPlayPause = document.getElementById('label-play-pause');
  const replayBtn = document.getElementById('btn-replay');
  const scrubber = document.getElementById('reel-scrubber');
  const statusText = document.getElementById('playback-status-text');
  const finaleBtn = document.getElementById('btn-finale');
  const speedBtns = Array.from(document.querySelectorAll('#speed-switcher .seg-btn'));

  playPauseBtn.addEventListener('click', () => reelController.togglePlayPause());
  replayBtn.addEventListener('click', () => reelController.restart());
  finaleBtn.addEventListener('click', () => reelController.triggerFinale());

  scrubber.addEventListener('input', () => {
    const normalized = Number(scrubber.value) / 1000;
    reelController.seekToNormalized(normalized);
  });

  speedBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const speed = Number(btn.dataset.speed);
      reelController.setSpeed(speed);
      speedBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  });

  // Spacebar toggles play/pause when not typing in an input
  window.addEventListener('keydown', (evt) => {
    if (evt.code !== 'Space') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    evt.preventDefault();
    reelController.togglePlayPause();
  });

  return function updatePlaybackUi(state) {
    const disabled = !state.hasTrips || state.isResolving;
    playPauseBtn.disabled = disabled;
    replayBtn.disabled = disabled;
    scrubber.disabled = disabled;
    finaleBtn.disabled = disabled;

    const isPlaying = state.status === 'playing';
    iconPlay.hidden = isPlaying;
    iconPause.hidden = !isPlaying;

    if (state.isResolving) {
      labelPlayPause.textContent = 'Routing…';
      statusText.textContent = 'Fetching routes…';
      return;
    }

    if (!state.hasTrips) {
      labelPlayPause.textContent = 'Play Reel';
      statusText.textContent = 'Load trips to play';
      scrubber.value = '0';
      return;
    }

    if (isPlaying) {
      labelPlayPause.textContent = 'Pause';
    } else if (state.status === 'finale') {
      labelPlayPause.textContent = 'Replay Reel';
    } else if (state.status === 'paused') {
      labelPlayPause.textContent = 'Resume';
    } else {
      labelPlayPause.textContent = 'Play Reel';
    }

    scrubber.value = String(Math.round(state.progress * 1000));

    if (state.status === 'finale') {
      statusText.textContent = 'Finale Recap';
    } else if (state.status === 'playing' || state.status === 'paused') {
      statusText.textContent = `Leg ${state.activeLegIndex + 1} / ${state.totalLegs}`;
    } else {
      statusText.textContent = `Ready · ${state.totalLegs} leg${state.totalLegs === 1 ? '' : 's'}`;
    }
  };
}

/**
 * Application bootstrap.
 */
async function bootstrap() {
  const store = new TripStore();
  const mapManager = new MapManager('map');
  const hudRenderer = new HudRenderer();

  await mapManager.init();
  initAspectSwitcher(mapManager);
  initThemeSwitcher(mapManager);

  let sidebar = null;
  let updatePlaybackUi = () => {};

  const reelController = new ReelController({
    mapManager,
    hudRenderer,
    onPlaybackChange: (state) => {
      updatePlaybackUi(state);
      sidebar?.setActiveLegIndex(state.activeLegIndex);
    },
  });

  updatePlaybackUi = initPlaybackControls(reelController);

  sidebar = new SidebarController({
    store,
    onFocusTrip: (trip) => {
      reelController.pause();
      mapManager.focusTrip(trip);
    },
    onFitBounds: () => reelController.showOverview({ fitBounds: true }),
    onToast: showToast,
  });

  // Expose HUD canvas compositor hook cleanly for Phase 5 video export
  window.__TRAVEL_WRAPPED__ = {
    mapManager,
    hudRenderer,
    reelController,
    store,
  };

  store.subscribe(({ trips, stats, eventType }) => {
    sidebar.render({ trips, stats });
    const shouldAutoFit = eventType !== 'reorder';
    reelController.setTrips(trips, { autoFit: shouldAutoFit }).catch((err) => {
      console.error('[ReelController] Route resolution failed:', err);
      showToast('Some road routes fell back to smooth curves.', 'info');
    });
  });

  // Auto-load sample year on first visit if store is empty so the 9:16 studio is immediately alive
  if (store.getTrips().length === 0) {
    try {
      await store.loadSampleTrips();
    } catch {
      // User can still load manually
    }
  }
}

bootstrap().catch((err) => {
  console.error('[Travel Wrapped] Initialization failed:', err);
  showToast('Failed to initialize map. Check your network connection.', 'error');
});
