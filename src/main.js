import './styles/main.css';
import { MapManager } from './map/mapManager.js';
import { TripStore } from './trips/tripStore.js';
import { SidebarController } from './ui/sidebar.js';
import { HudRenderer } from './reel/hudRenderer.js';
import { ReelController } from './reel/reelController.js';
import { VideoExporter } from './export/videoExporter.js';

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
  }, 3600);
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

  return {
    getAspect: () => currentAspect,
  };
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
function initPlaybackControls(reelController, isExportingFn) {
  const playPauseBtn = document.getElementById('btn-play-pause');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');
  const labelPlayPause = document.getElementById('label-play-pause');
  const replayBtn = document.getElementById('btn-replay');
  const scrubber = document.getElementById('reel-scrubber');
  const statusText = document.getElementById('playback-status-text');
  const finaleBtn = document.getElementById('btn-finale');
  const speedBtns = Array.from(document.querySelectorAll('#speed-switcher .seg-btn'));
  const exportVideoBtn = document.getElementById('btn-export-video');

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

  // Spacebar toggles play/pause when not typing or exporting
  window.addEventListener('keydown', (evt) => {
    if (evt.code !== 'Space' || isExportingFn()) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
    evt.preventDefault();
    reelController.togglePlayPause();
  });

  return function updatePlaybackUi(state) {
    const locked = isExportingFn();
    const disabled = locked || !state.hasTrips || state.isResolving;
    playPauseBtn.disabled = disabled;
    replayBtn.disabled = disabled;
    scrubber.disabled = disabled;
    finaleBtn.disabled = disabled;
    exportVideoBtn.disabled = disabled;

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
 * Wire up the Export Video button, Recording Progress Banner, Cancel button, and UI locking.
 */
function initVideoExportWorkflow({ videoExporter, aspectSwitcher, sidebar, reelController }) {
  const exportBtn = document.getElementById('btn-export-video');
  const progressBar = document.getElementById('export-progress-bar');
  const progressText = document.getElementById('export-progress-text');
  const progressPercent = document.getElementById('export-progress-percent');
  const progressFill = document.getElementById('export-progress-fill');
  const cancelBtn = document.getElementById('btn-cancel-export');

  const playbackBar = document.getElementById('playback-bar');
  const aspectSwitcherEl = document.getElementById('aspect-switcher');
  const themeSwitcherEl = document.getElementById('map-theme-switcher');

  const setExportLock = (locked) => {
    sidebar.setLocked(locked);
    playbackBar.classList.toggle('is-control-locked', locked);
    aspectSwitcherEl.classList.toggle('is-control-locked', locked);
    themeSwitcherEl.classList.toggle('is-control-locked', locked);
    exportBtn.disabled = locked;
    progressBar.hidden = !locked;
  };

  cancelBtn.addEventListener('click', () => {
    videoExporter.cancel();
    setExportLock(false);
    reelController.showOverview({ fitBounds: true });
    showToast('Video export cancelled.', 'info');
  });

  exportBtn.addEventListener('click', async () => {
    if (videoExporter.isExporting) return;

    const aspect = aspectSwitcher.getAspect();
    const audioFile = sidebar.getAudioFile();

    progressText.textContent = 'Preparing export…';
    progressPercent.textContent = '0%';
    progressFill.style.width = '0%';
    setExportLock(true);

    try {
      const result = await videoExporter.exportReel({
        aspect,
        audioFile,
        onProgress: ({ percent, message }) => {
          const pct = Math.max(0, Math.min(100, Math.round(percent)));
          progressText.textContent = message;
          progressPercent.textContent = `${pct}%`;
          progressFill.style.width = `${pct}%`;
        },
      });

      if (!result.cancelled) {
        const sizeMb = (result.sizeBytes / (1024 * 1024)).toFixed(1);
        showToast(`Downloaded ${result.filename} (${sizeMb} MB)`, 'success');
      }
    } catch (err) {
      console.error('[VideoExporter] Export failed:', err);
      showToast(err.message || 'Video export failed.', 'error');
    } finally {
      setExportLock(false);
    }
  });
}

/**
 * Application bootstrap.
 */
async function bootstrap() {
  const store = new TripStore();
  const mapManager = new MapManager('map');
  const hudRenderer = new HudRenderer();

  await mapManager.init();
  const aspectSwitcher = initAspectSwitcher(mapManager);
  initThemeSwitcher(mapManager);

  let sidebar = null;
  let updatePlaybackUi = () => {};
  let videoExporter = null;

  const reelController = new ReelController({
    mapManager,
    hudRenderer,
    onPlaybackChange: (state) => {
      updatePlaybackUi(state);
      sidebar?.setActiveLegIndex(state.activeLegIndex);
    },
  });

  videoExporter = new VideoExporter({
    mapManager,
    hudRenderer,
    reelController,
  });

  updatePlaybackUi = initPlaybackControls(reelController, () => Boolean(videoExporter?.isExporting));

  sidebar = new SidebarController({
    store,
    onFocusTrip: (trip) => {
      reelController.pause();
      mapManager.focusTrip(trip);
    },
    onFitBounds: () => reelController.showOverview({ fitBounds: true }),
    onToast: showToast,
  });

  initVideoExportWorkflow({
    videoExporter,
    aspectSwitcher,
    sidebar,
    reelController,
  });

  window.__TRAVEL_WRAPPED__ = {
    mapManager,
    hudRenderer,
    reelController,
    videoExporter,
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

  // Auto-load sample year on first visit if store is empty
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
