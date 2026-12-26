import { getShortCityName, TRANSPORT_MODES } from '../trips/tripStore.js';

function formatKmInt(km) {
  return Math.round(Number(km) || 0).toLocaleString();
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Manages the in-frame 9:16 / 16:9 Reel HUD overlays and exposes a clean Canvas 2D renderer
 * for Phase 5 client-side video export compositing.
 */
export class HudRenderer {
  constructor() {
    this.topCardEl = document.getElementById('hud-top-card');
    this.topActiveEl = document.getElementById('hud-top-active');
    this.topFinaleEl = document.getElementById('hud-top-finale');

    this.journeyEyebrowEl = document.getElementById('hud-journey-eyebrow');
    this.modeLineEl = document.getElementById('hud-mode-line');
    this.routeHeadlineEl = document.getElementById('hud-route-headline');

    this.finaleTitleEl = document.getElementById('hud-finale-title');
    this.finaleDistanceEl = document.getElementById('hud-finale-distance');

    this.odometerEl = document.getElementById('hud-odometer');
    this.odometerValueEl = document.getElementById('hud-odometer-value');

    this.finaleSummaryEl = document.getElementById('hud-finale-summary');
    this.summaryStatesEl = document.getElementById('hud-summary-states');
    this.summaryPlacesEl = document.getElementById('hud-summary-places');
    this.summaryJourneysEl = document.getElementById('hud-summary-journeys');

    this.lastState = null;
  }

  /**
   * Render HUD state inside the reel viewport.
   * @param {{
   *   phase: 'empty' | 'idle' | 'leg' | 'finale',
   *   trip?: object,
   *   journeyCurrent?: number,
   *   journeyTotal?: number,
   *   cumulativeDistanceKm: number,
   *   stats: { year: string, totalDistanceKm: number, totalStates: number, totalPlaces: number, totalJourneys: number }
   * }} state
   */
  render(state) {
    this.lastState = state;
    const { phase, trip, journeyCurrent, journeyTotal, cumulativeDistanceKm, stats } = state;

    if (phase === 'empty') {
      this.topCardEl.classList.add('is-hidden');
      this.odometerEl.classList.add('is-hidden');
      this.finaleSummaryEl.classList.remove('is-visible');
      return;
    }

    this.topCardEl.classList.remove('is-hidden');

    if (phase === 'leg' && trip) {
      const modeMeta = TRANSPORT_MODES[trip.mode] || TRANSPORT_MODES.flight;
      const originShort = getShortCityName(trip.origin.name);
      const destShort = getShortCityName(trip.destination.name);
      const title = (trip.journeyTitle || destShort).toUpperCase();

      this.topCardEl.classList.remove('is-finale');
      this.topActiveEl.hidden = false;
      this.topFinaleEl.hidden = true;

      this.journeyEyebrowEl.textContent = `JOURNEY ${journeyCurrent} / ${journeyTotal} · ${title}`;
      this.modeLineEl.style.color = modeMeta.color;
      this.modeLineEl.textContent = trip.isReturn
        ? `${modeMeta.upperLabel} · RETURN >>>`
        : modeMeta.upperLabel;
      this.routeHeadlineEl.textContent = `${originShort} to ${destShort}`;

      this.odometerEl.classList.remove('is-hidden');
      this.odometerValueEl.textContent = `${formatKmInt(cumulativeDistanceKm)} km`;
      this.finaleSummaryEl.classList.remove('is-visible');
      return;
    }

    // 'finale' or 'idle' (overview)
    this.topCardEl.classList.add('is-finale');
    this.topActiveEl.hidden = true;
    this.topFinaleEl.hidden = false;

    this.finaleTitleEl.textContent = `${stats.year} Recap`;
    this.finaleDistanceEl.textContent = `${formatKmInt(stats.totalDistanceKm)} km`;

    this.odometerEl.classList.add('is-hidden');

    this.summaryStatesEl.textContent = String(stats.totalStates);
    this.summaryPlacesEl.textContent = String(stats.totalPlaces);
    this.summaryJourneysEl.textContent = String(stats.totalJourneys);

    this.finaleSummaryEl.classList.add('is-visible');
  }

  getState() {
    return this.lastState;
  }

  /**
   * Composite the active HUD directly onto a 2D Canvas (e.g. 1080x1920) for Phase 5 video export.
   */
  drawHudToCanvas(ctx, width, height, state = this.lastState, { includeVignette = true } = {}) {
    if (!ctx || !state || state.phase === 'empty') return;

    const scale = Math.min(width, height) / 1080;
    const padX = Math.round(52 * scale);

    ctx.save();

    if (includeVignette) {
      // Subtle top & bottom cinematic vignette matching the DOM overlay
      const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.24);
      topGrad.addColorStop(0, 'rgba(5, 8, 16, 0.72)');
      topGrad.addColorStop(1, 'rgba(5, 8, 16, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, width, height * 0.24);

      const botGrad = ctx.createLinearGradient(0, height * 0.72, 0, height);
      botGrad.addColorStop(0, 'rgba(5, 8, 16, 0)');
      botGrad.addColorStop(1, 'rgba(5, 8, 16, 0.82)');
      ctx.fillStyle = botGrad;
      ctx.fillRect(0, height * 0.72, width, height * 0.28);
    }

    // Top Dark Glass Card
    const cardW = Math.min(width - padX * 2, Math.round(920 * scale));
    const cardH = Math.round((state.phase === 'leg' ? 210 : 185) * scale);
    const cardX = (width - cardW) / 2;
    const cardY = Math.round(64 * scale);

    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, Math.round(28 * scale));
    ctx.fillStyle = 'rgba(10, 15, 28, 0.84)';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, 2 * scale);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (state.phase === 'leg' && state.trip) {
      const modeMeta = TRANSPORT_MODES[state.trip.mode] || TRANSPORT_MODES.flight;
      const originShort = getShortCityName(state.trip.origin.name);
      const destShort = getShortCityName(state.trip.destination.name);
      const title = (state.trip.journeyTitle || destShort).toUpperCase();

      ctx.fillStyle = '#94A3B8';
      ctx.font = `700 ${Math.round(24 * scale)}px Inter, sans-serif`;
      ctx.fillText(
        `JOURNEY ${state.journeyCurrent} / ${state.journeyTotal} · ${title}`,
        width / 2,
        cardY + Math.round(48 * scale)
      );

      ctx.fillStyle = modeMeta.color;
      ctx.font = `800 ${Math.round(28 * scale)}px "Space Grotesk", Inter, sans-serif`;
      ctx.fillText(
        state.trip.isReturn ? `${modeMeta.upperLabel} · RETURN >>>` : modeMeta.upperLabel,
        width / 2,
        cardY + Math.round(98 * scale)
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(42 * scale)}px "Space Grotesk", Inter, sans-serif`;
      ctx.fillText(`${originShort} to ${destShort}`, width / 2, cardY + Math.round(156 * scale));

      // Bottom Live Odometer
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(84 * scale)}px "Space Grotesk", Inter, sans-serif`;
      ctx.fillText(`${formatKmInt(state.cumulativeDistanceKm)} km`, width / 2, height - Math.round(150 * scale));

      ctx.fillStyle = '#CBD5E1';
      ctx.font = `600 ${Math.round(24 * scale)}px Inter, sans-serif`;
      ctx.fillText('TRAVELLED (approx)', width / 2, height - Math.round(88 * scale));
    } else {
      // Finale Recap Top Card
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(46 * scale)}px "Space Grotesk", Inter, sans-serif`;
      ctx.fillText(`${state.stats.year} Recap`, width / 2, cardY + Math.round(64 * scale));

      ctx.fillStyle = '#FBBF24';
      ctx.font = `800 ${Math.round(58 * scale)}px "Space Grotesk", Inter, sans-serif`;
      ctx.fillText(`${formatKmInt(state.stats.totalDistanceKm)} km`, width / 2, cardY + Math.round(132 * scale));

      // Bottom 3-column Summary Bar
      const sumW = Math.min(width - padX * 2, Math.round(920 * scale));
      const sumH = Math.round(156 * scale);
      const sumX = (width - sumW) / 2;
      const sumY = height - sumH - Math.round(72 * scale);

      drawRoundedRect(ctx, sumX, sumY, sumW, sumH, Math.round(26 * scale));
      ctx.fillStyle = 'rgba(10, 15, 28, 0.86)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.stroke();

      const cols = [
        { value: String(state.stats.totalStates), label: 'STATES / REGIONS' },
        { value: String(state.stats.totalPlaces), label: 'PLACES' },
        { value: String(state.stats.totalJourneys), label: 'JOURNEYS' },
      ];

      cols.forEach((col, i) => {
        const cx = sumX + (sumW / 3) * (i + 0.5);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(52 * scale)}px "Space Grotesk", Inter, sans-serif`;
        ctx.fillText(col.value, cx, sumY + Math.round(62 * scale));

        ctx.fillStyle = '#94A3B8';
        ctx.font = `600 ${Math.round(20 * scale)}px Inter, sans-serif`;
        ctx.fillText(col.label, cx, sumY + Math.round(114 * scale));
      });
    }

    ctx.restore();
  }
}
