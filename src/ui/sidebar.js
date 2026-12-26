import { createDebouncedGeocoder } from '../trips/geocoder.js';
import { exportTripsToJson, importTripsFile } from '../trips/importer.js';
import { getShortCityName, TRANSPORT_MODES } from '../trips/tripStore.js';

const MODE_ICONS_SVG = {
  flight: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z"/></svg>`,
  car: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 11 7 6h10l2 5M3 17v-5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v5"/><path d="M3 17h18M5 17v2m14-2v2M7.5 14h.01M16.5 14h.01"/></svg>`,
  bus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="3" width="16" height="15" rx="2.5"/><path d="M4 11h16M8 18v3m8-3v3M8 14.5h.01M16.5 14.5h.01M4 7h16"/></svg>`,
  train: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M12 3v8M8 21l2-4m6 4-2-4M9 14h.01M15 14h.01"/></svg>`,
};

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDistance(km) {
  if (!Number.isFinite(km)) return '0';
  return km >= 100
    ? Math.round(km).toLocaleString()
    : km.toLocaleString(undefined, { maximumFractionDigits: 1 });
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Attach live debounced Photon city autocomplete to an input + listbox pair.
 */
function setupCityAutocomplete({ inputEl, dropdownEl, badgeEl, onSelect }) {
  const geocoder = createDebouncedGeocoder(260);
  let suggestions = [];
  let activeIndex = -1;
  let selectedCity = null;

  const setPinnedState = (city) => {
    selectedCity = city;
    badgeEl.hidden = !city;
    onSelect(city);
  };

  const closeDropdown = () => {
    dropdownEl.hidden = true;
    dropdownEl.innerHTML = '';
    suggestions = [];
    activeIndex = -1;
  };

  const renderMessage = (message, isError = false) => {
    dropdownEl.hidden = false;
    dropdownEl.innerHTML = `<li class="autocomplete-status ${isError ? 'is-error' : ''}">${escapeHtml(message)}</li>`;
  };

  const selectSuggestion = (item) => {
    if (!item) return;
    inputEl.value = item.displayName || item.name;
    setPinnedState({
      name: item.name,
      state: item.state || '',
      country: item.country || '',
      lat: item.lat,
      lng: item.lng,
    });
    closeDropdown();
  };

  const renderSuggestions = (items) => {
    suggestions = items;
    activeIndex = items.length > 0 ? 0 : -1;

    if (items.length === 0) {
      renderMessage('No matching cities found');
      return;
    }

    dropdownEl.hidden = false;
    dropdownEl.innerHTML = items
      .map(
        (item, idx) => `
          <li
            class="autocomplete-item ${idx === activeIndex ? 'is-highlighted' : ''}"
            role="option"
            aria-selected="${idx === activeIndex}"
            data-index="${idx}"
          >
            <span class="autocomplete-primary">${escapeHtml(item.primary)}</span>
            <span class="autocomplete-meta">
              ${item.subtitle ? escapeHtml(item.subtitle) : `${item.lat.toFixed(2)}, ${item.lng.toFixed(2)}`}
            </span>
          </li>
        `
      )
      .join('');
  };

  const updateHighlight = () => {
    const nodes = dropdownEl.querySelectorAll('.autocomplete-item');
    nodes.forEach((node, idx) => {
      const active = idx === activeIndex;
      node.classList.toggle('is-highlighted', active);
      node.setAttribute('aria-selected', String(active));
    });
  };

  inputEl.addEventListener('input', () => {
    if (selectedCity && inputEl.value.trim() !== selectedCity.name) {
      setPinnedState(null);
    }

    const query = inputEl.value.trim();
    if (query.length < 2) {
      geocoder.cancel();
      closeDropdown();
      return;
    }

    geocoder.search(query, {
      onStart: () => renderMessage('Searching cities…'),
      onResults: (results) => renderSuggestions(results),
      onError: () => renderMessage('City search unavailable. Try again.', true),
    });
  });

  inputEl.addEventListener('keydown', (evt) => {
    if (dropdownEl.hidden || suggestions.length === 0) return;

    if (evt.key === 'ArrowDown') {
      evt.preventDefault();
      activeIndex = (activeIndex + 1) % suggestions.length;
      updateHighlight();
    } else if (evt.key === 'ArrowUp') {
      evt.preventDefault();
      activeIndex = (activeIndex - 1 + suggestions.length) % suggestions.length;
      updateHighlight();
    } else if (evt.key === 'Enter') {
      if (activeIndex >= 0 && suggestions[activeIndex]) {
        evt.preventDefault();
        selectSuggestion(suggestions[activeIndex]);
      }
    } else if (evt.key === 'Escape') {
      closeDropdown();
    }
  });

  dropdownEl.addEventListener('mousedown', (evt) => {
    const itemEl = evt.target.closest('.autocomplete-item');
    if (!itemEl) return;
    evt.preventDefault();
    const index = Number(itemEl.dataset.index);
    selectSuggestion(suggestions[index]);
  });

  inputEl.addEventListener('blur', () => {
    setTimeout(closeDropdown, 120);
  });

  return {
    getSelected: () => selectedCity,
    setCity: (city) => {
      geocoder.cancel();
      closeDropdown();
      if (city) {
        inputEl.value = city.name;
        setPinnedState({
          name: city.name,
          state: city.state || '',
          country: city.country || '',
          lat: city.lat,
          lng: city.lng,
        });
      } else {
        inputEl.value = '';
        setPinnedState(null);
      }
    },
    clear: () => {
      geocoder.cancel();
      closeDropdown();
      inputEl.value = '';
      setPinnedState(null);
    },
  };
}

/**
 * Controls the left sidebar: Add Trip form (with journey metadata & return flag),
 * ordered trip list with live playback highlighting, stats, and import/export.
 */
export class SidebarController {
  constructor({ store, onFocusTrip, onFitBounds, onToast, onAudioChange }) {
    this.store = store;
    this.onFocusTrip = onFocusTrip;
    this.onFitBounds = onFitBounds;
    this.onToast = onToast;
    this.onAudioChange = onAudioChange;

    this.selectedMode = 'flight';
    this.selectedOrigin = null;
    this.selectedDestination = null;
    this.selectedAudioFile = null;
    this.activeLegIndex = -1;

    this.#cacheElements();
    this.#initForm();
    this.#initActions();
    this.#initMobileDrawer();
  }

  #cacheElements() {
    this.sidebarEl = document.getElementById('sidebar');
    this.statTripsEl = document.getElementById('stat-total-trips');
    this.statDistanceEl = document.getElementById('stat-total-distance');

    this.formEl = document.getElementById('trip-form');
    this.journeyNumberInput = document.getElementById('input-journey-number');
    this.journeyTitleInput = document.getElementById('input-journey-title');
    this.isReturnCheckbox = document.getElementById('input-is-return');

    this.originInput = document.getElementById('input-origin');
    this.originDropdown = document.getElementById('origin-dropdown');
    this.originBadge = document.getElementById('origin-coord-badge');

    this.destInput = document.getElementById('input-destination');
    this.destDropdown = document.getElementById('destination-dropdown');
    this.destBadge = document.getElementById('destination-coord-badge');

    this.dateInput = document.getElementById('input-date');
    this.labelInput = document.getElementById('input-label');
    this.feedbackEl = document.getElementById('form-feedback');

    this.modeButtons = Array.from(document.querySelectorAll('#mode-selector .mode-btn'));
    this.swapBtn = document.getElementById('btn-swap-cities');

    this.tripListEl = document.getElementById('trip-list');
    this.emptyStateEl = document.getElementById('trip-list-empty');

    this.loadSampleBtn = document.getElementById('btn-load-sample');
    this.importBtn = document.getElementById('btn-import');
    this.fileInput = document.getElementById('file-import-input');
    this.exportBtn = document.getElementById('btn-export');
    this.addMusicBtn = document.getElementById('btn-add-music');
    this.musicBtnLabel = document.getElementById('music-btn-label');
    this.musicFileInput = document.getElementById('file-music-input');
    this.clearMusicBtn = document.getElementById('btn-clear-music');
    this.fitBoundsBtn = document.getElementById('btn-fit-bounds');
    this.clearTripsBtn = document.getElementById('btn-clear-trips');

    this.mobileCloseBtn = document.getElementById('sidebar-toggle-mobile');
    this.mobileOpenBtn = document.getElementById('sidebar-open-mobile');
  }

  #setFeedback(message = '') {
    if (!message) {
      this.feedbackEl.hidden = true;
      this.feedbackEl.textContent = '';
      return;
    }
    this.feedbackEl.hidden = false;
    this.feedbackEl.textContent = message;
  }

  #initForm() {
    this.dateInput.value = new Date().toISOString().slice(0, 10);
    this.journeyNumberInput.value = String(this.store.getNextJourneyNumber());

    this.originAutocomplete = setupCityAutocomplete({
      inputEl: this.originInput,
      dropdownEl: this.originDropdown,
      badgeEl: this.originBadge,
      onSelect: (city) => {
        this.selectedOrigin = city;
        if (city) this.#setFeedback('');
      },
    });

    this.destAutocomplete = setupCityAutocomplete({
      inputEl: this.destInput,
      dropdownEl: this.destDropdown,
      badgeEl: this.destBadge,
      onSelect: (city) => {
        this.selectedDestination = city;
        if (city) {
          this.#setFeedback('');
          if (!this.journeyTitleInput.value.trim()) {
            this.journeyTitleInput.value = getShortCityName(city.name).toUpperCase();
          }
        }
      },
    });

    this.modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMode = btn.dataset.mode;
        this.modeButtons.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-checked', String(active));
        });
      });
    });

    this.swapBtn.addEventListener('click', () => {
      const prevOrigin = this.selectedOrigin;
      const prevDest = this.selectedDestination;
      const prevOriginText = this.originInput.value;
      const prevDestText = this.destInput.value;

      if (prevDest) {
        this.originAutocomplete.setCity(prevDest);
      } else {
        this.originAutocomplete.clear();
        this.originInput.value = prevDestText;
      }

      if (prevOrigin) {
        this.destAutocomplete.setCity(prevOrigin);
      } else {
        this.destAutocomplete.clear();
        this.destInput.value = prevOriginText;
      }
    });

    this.formEl.addEventListener('submit', (evt) => {
      evt.preventDefault();
      this.#setFeedback('');

      if (!this.selectedOrigin) {
        this.#setFeedback('Please choose an Origin city from the search suggestions.');
        this.originInput.focus();
        return;
      }

      if (!this.selectedDestination) {
        this.#setFeedback('Please choose a Destination city from the search suggestions.');
        this.destInput.focus();
        return;
      }

      const sameCoords =
        Math.abs(this.selectedOrigin.lat - this.selectedDestination.lat) < 0.0005 &&
        Math.abs(this.selectedOrigin.lng - this.selectedDestination.lng) < 0.0005;
      if (sameCoords) {
        this.#setFeedback('Origin and Destination must be different locations.');
        return;
      }

      const journeyNumber = Math.max(1, Number(this.journeyNumberInput.value) || 1);
      const journeyTitle =
        this.journeyTitleInput.value.trim().toUpperCase() ||
        getShortCityName(this.selectedDestination.name).toUpperCase();
      const isReturn = Boolean(this.isReturnCheckbox.checked);
      const tripDate = this.dateInput.value || new Date().toISOString().slice(0, 10);
      const tripLabel = this.labelInput.value.trim();

      try {
        const added = this.store.addTrip({
          journeyNumber,
          journeyTitle,
          origin: this.selectedOrigin,
          destination: this.selectedDestination,
          mode: this.selectedMode,
          isReturn,
          date: tripDate,
          label: tripLabel,
        });

        // Smart form chaining:
        // If outbound leg was added, prepare return leg with same journey # & swapped cities.
        // If return leg was added, advance to next journey # & clear title.
        const nextOrigin = this.selectedDestination;
        this.originAutocomplete.setCity(nextOrigin);
        this.destAutocomplete.clear();
        this.labelInput.value = '';

        if (isReturn) {
          this.journeyNumberInput.value = String(this.store.getNextJourneyNumber());
          this.journeyTitleInput.value = '';
          this.isReturnCheckbox.checked = false;
        } else {
          this.journeyNumberInput.value = String(journeyNumber);
          this.journeyTitleInput.value = journeyTitle;
        }

        this.destInput.focus();

        this.onToast?.(
          `Added J${added.journeyNumber} · ${getShortCityName(added.origin.name)} → ${getShortCityName(added.destination.name)}`,
          'success'
        );
      } catch (err) {
        this.#setFeedback(err.message || 'Could not add trip leg.');
      }
    });
  }

  #initActions() {
    this.loadSampleBtn.addEventListener('click', async () => {
      this.loadSampleBtn.disabled = true;
      try {
        const loaded = await this.store.loadSampleTrips();
        this.journeyNumberInput.value = String(this.store.getNextJourneyNumber());
        this.onToast?.(`Loaded ${loaded.length} sample legs (4 journeys)! Hit Play Reel.`, 'success');
      } catch (err) {
        this.onToast?.(err.message || 'Failed to load sample trips.', 'error');
      } finally {
        this.loadSampleBtn.disabled = false;
      }
    });

    this.importBtn.addEventListener('click', () => this.fileInput.click());
    this.fileInput.addEventListener('change', async () => {
      const file = this.fileInput.files?.[0];
      if (!file) return;

      try {
        const { trips, skippedCount } = await importTripsFile(file);
        if (trips.length === 0) {
          this.onToast?.(
            'No valid trips found. Required columns: origin, origin_lat, origin_lng, destination, dest_lat, dest_lng, mode, date.',
            'error'
          );
        } else {
          this.store.appendTrips(trips);
          this.journeyNumberInput.value = String(this.store.getNextJourneyNumber());
          const skippedNote =
            skippedCount > 0 ? ` (${skippedCount} invalid row${skippedCount === 1 ? '' : 's'} skipped)` : '';
          this.onToast?.(
            `Imported ${trips.length} trip${trips.length === 1 ? '' : 's'}${skippedNote}.`,
            'success'
          );
        }
      } catch (err) {
        this.onToast?.(err.message || 'Failed to import file.', 'error');
      } finally {
        this.fileInput.value = '';
      }
    });

    this.exportBtn.addEventListener('click', () => {
      const trips = this.store.getTrips();
      if (trips.length === 0) {
        this.onToast?.('Add or load trips before exporting.', 'info');
        return;
      }
      exportTripsToJson(trips);
      this.onToast?.(`Exported ${trips.length} legs to JSON.`, 'success');
    });

    // Optional Background Audio Track (MP3/WAV)
    this.addMusicBtn?.addEventListener('click', () => this.musicFileInput?.click());
    this.musicFileInput?.addEventListener('change', () => {
      const file = this.musicFileInput.files?.[0];
      if (!file) return;
      this.selectedAudioFile = file;
      this.musicBtnLabel.textContent = file.name;
      this.addMusicBtn.classList.add('has-audio');
      this.clearMusicBtn.hidden = false;
      this.onAudioChange?.(file);
      this.onToast?.(`Attached music: ${file.name}`, 'success');
    });

    this.clearMusicBtn?.addEventListener('click', () => {
      this.selectedAudioFile = null;
      if (this.musicFileInput) this.musicFileInput.value = '';
      this.musicBtnLabel.textContent = 'Add Music (MP3 / WAV)';
      this.addMusicBtn.classList.remove('has-audio');
      this.clearMusicBtn.hidden = true;
      this.onAudioChange?.(null);
      this.onToast?.('Removed background audio.', 'info');
    });

    this.fitBoundsBtn.addEventListener('click', () => this.onFitBounds?.());

    this.clearTripsBtn.addEventListener('click', () => {
      this.store.clearTrips();
      this.journeyNumberInput.value = '1';
      this.journeyTitleInput.value = '';
      this.onToast?.('Cleared all trips.', 'info');
    });

    this.tripListEl.addEventListener('click', (evt) => {
      const actionBtn = evt.target.closest('button[data-action]');
      const cardEl = evt.target.closest('.trip-card');
      if (!cardEl) return;

      const tripId = cardEl.dataset.id;

      if (actionBtn) {
        evt.stopPropagation();
        const action = actionBtn.dataset.action;
        if (action === 'delete') {
          this.store.deleteTrip(tripId);
        } else if (action === 'up') {
          this.store.moveTrip(tripId, -1);
        } else if (action === 'down') {
          this.store.moveTrip(tripId, 1);
        }
        return;
      }

      const trip = this.store.getTrips().find((t) => t.id === tripId);
      if (trip) {
        this.onFocusTrip?.(trip);
      }
    });
  }

  #initMobileDrawer() {
    const closeDrawer = () => {
      this.sidebarEl.classList.add('is-collapsed');
      this.mobileCloseBtn?.setAttribute('aria-expanded', 'false');
    };
    const openDrawer = () => {
      this.sidebarEl.classList.remove('is-collapsed');
      this.mobileCloseBtn?.setAttribute('aria-expanded', 'true');
    };

    this.mobileCloseBtn?.addEventListener('click', closeDrawer);
    this.mobileOpenBtn?.addEventListener('click', openDrawer);
  }

  getAudioFile() {
    return this.selectedAudioFile;
  }

  setLocked(locked) {
    this.sidebarEl.classList.toggle('is-locked', Boolean(locked));
  }

  setActiveLegIndex(idx) {
    if (this.activeLegIndex === idx) return;
    this.activeLegIndex = idx;
    const cards = this.tripListEl.querySelectorAll('.trip-card');
    cards.forEach((card, i) => {
      card.classList.toggle('is-playing-leg', i === idx);
    });
  }

  render({ trips, stats }) {
    this.statTripsEl.innerHTML = `${stats.totalJourneys} <span>/ ${stats.totalTrips} legs</span>`;
    this.statDistanceEl.innerHTML = `${formatDistance(stats.totalDistanceKm)} <span>km</span>`;

    const hasTrips = trips.length > 0;
    this.emptyStateEl.hidden = hasTrips;
    this.clearTripsBtn.hidden = !hasTrips;
    this.fitBoundsBtn.disabled = !hasTrips;

    if (!hasTrips) {
      this.tripListEl.innerHTML = '';
      return;
    }

    this.tripListEl.innerHTML = trips
      .map((trip, index) => {
        const modeMeta = TRANSPORT_MODES[trip.mode] || TRANSPORT_MODES.flight;
        const isFirst = index === 0;
        const isLast = index === trips.length - 1;
        const isActive = index === this.activeLegIndex;

        return `
          <li class="trip-card ${isActive ? 'is-playing-leg' : ''}" data-id="${escapeHtml(trip.id)}" tabindex="0">
            <div class="trip-card-eyebrow">
              <span class="journey-tag">J${trip.journeyNumber} · ${escapeHtml(trip.journeyTitle)}</span>
              ${trip.isReturn ? `<span class="return-tag" style="color:${modeMeta.color}">RETURN &gt;&gt;&gt;</span>` : ''}
            </div>

            <div class="trip-card-top">
              <span
                class="mode-badge"
                style="--badge-color:${modeMeta.color}; --badge-bg:${modeMeta.bg}"
              >
                ${MODE_ICONS_SVG[trip.mode] || MODE_ICONS_SVG.flight}
                <span>${modeMeta.label}</span>
              </span>

              <span class="trip-distance">${formatDistance(trip.distanceKm)} km</span>
            </div>

            <div class="trip-route">
              <span class="trip-city">${escapeHtml(getShortCityName(trip.origin.name))}</span>
              <span class="trip-arrow" style="color:${modeMeta.color}" aria-hidden="true">→</span>
              <span class="trip-city">${escapeHtml(getShortCityName(trip.destination.name))}</span>
            </div>

            <div class="trip-meta-row">
              <div class="trip-meta-text">
                <span class="trip-date">${escapeHtml(formatDate(trip.date))}</span>
                ${trip.label ? `<span class="trip-note" title="${escapeHtml(trip.label)}">· ${escapeHtml(trip.label)}</span>` : ''}
              </div>

              <div class="trip-controls" aria-label="Trip actions">
                <button
                  type="button"
                  class="mini-btn"
                  data-action="up"
                  title="Move up"
                  aria-label="Move trip up"
                  ${isFirst ? 'disabled' : ''}
                >
                  ↑
                </button>
                <button
                  type="button"
                  class="mini-btn"
                  data-action="down"
                  title="Move down"
                  aria-label="Move trip down"
                  ${isLast ? 'disabled' : ''}
                >
                  ↓
                </button>
                <button
                  type="button"
                  class="mini-btn mini-btn-danger"
                  data-action="delete"
                  title="Delete trip"
                  aria-label="Delete trip"
                >
                  ✕
                </button>
              </div>
            </div>
          </li>
        `;
      })
      .join('');
  }
}
