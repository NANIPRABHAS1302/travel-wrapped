import './styles/main.css';
import { MapManager } from './map/mapManager.js';
import { TripStore } from './trips/tripStore.js';
import { SidebarController } from './ui/sidebar.js';

/**
 * Show a temporary toast notification in the map stage.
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
 * Wire up the floating Dark / Light / Positron map style switcher.
 */
function initThemeSwitcher(mapManager) {
  const buttons = Array.from(document.querySelectorAll('#map-theme-switcher .theme-btn'));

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
      showToast(`Switched map style to ${btn.textContent}`, 'info');
    });
  });
}

/**
 * Application bootstrap.
 */
async function bootstrap() {
  const store = new TripStore();
  const mapManager = new MapManager('map');

  await mapManager.init();
  initThemeSwitcher(mapManager);

  const sidebar = new SidebarController({
    store,
    onFocusTrip: (trip) => mapManager.focusTrip(trip),
    onFitBounds: () => mapManager.fitToTrips(),
    onToast: showToast,
  });

  // Subscribe UI & Map to TripStore updates
  store.subscribe(({ trips, stats, eventType }) => {
    sidebar.render({ trips, stats });
    const shouldFitBounds = eventType !== 'reorder';
    mapManager.syncTrips(trips, { fitBounds: shouldFitBounds });
  });
}

bootstrap().catch((err) => {
  console.error('[Travel Wrapped] Initialization failed:', err);
  showToast('Failed to initialize map. Check your network connection.', 'error');
});
