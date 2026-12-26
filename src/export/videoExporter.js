import { TRANSPORT_MODES } from '../trips/tripStore.js';

const RECORD_FPS = 30;
const VIDEO_BITRATE = 8_000_000;
const AUDIO_BITRATE = 192_000;
const FINALE_HOLD_MS = 3000;

const preloadedIcons = new Map();

/**
 * Preload a top-down vehicle SVG icon with crossOrigin="anonymous" for untainted canvas drawing.
 */
function loadVehicleImage(url) {
  if (preloadedIcons.has(url)) {
    return Promise.resolve(preloadedIcons.get(url));
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      preloadedIcons.set(url, img);
      resolve(img);
    };
    img.onerror = (err) => reject(new Error(`Failed to load vehicle icon: ${url} (${err?.type || 'error'})`));
    img.src = url;
  });
}

async function preloadAllVehicleIcons() {
  const entries = Object.values(TRANSPORT_MODES);
  await Promise.all(entries.map((m) => loadVehicleImage(m.iconUrl).catch(() => null)));
}

/**
 * Select the best supported MediaRecorder MIME type (preferring MP4 H.264, falling back to WebM VP9/WebM).
 */
function pickSupportedMimeType(hasAudio) {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }

  const candidates = hasAudio
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ]
    : [
        'video/mp4;codecs=avc1.42E01E',
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];

  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Skip unsupported candidate
    }
  }
  return '';
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draw subtle cinematic edge vignette onto the composite canvas.
 */
function drawVignette(ctx, width, height) {
  ctx.save();

  // Top fade
  const topGrad = ctx.createLinearGradient(0, 0, 0, height * 0.25);
  topGrad.addColorStop(0, 'rgba(4, 7, 15, 0.72)');
  topGrad.addColorStop(1, 'rgba(4, 7, 15, 0)');
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, width, height * 0.25);

  // Bottom fade
  const botGrad = ctx.createLinearGradient(0, height * 0.7, 0, height);
  botGrad.addColorStop(0, 'rgba(4, 7, 15, 0)');
  botGrad.addColorStop(1, 'rgba(4, 7, 15, 0.84)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, height * 0.7, width, height * 0.3);

  // Subtle radial edge vignette
  const cx = width / 2;
  const cy = height / 2;
  const innerR = Math.min(width, height) * 0.36;
  const outerR = Math.hypot(cx, cy);
  const radGrad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
  radGrad.addColorStop(0, 'rgba(3, 6, 14, 0)');
  radGrad.addColorStop(1, 'rgba(3, 6, 14, 0.52)');
  ctx.fillStyle = radGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.restore();
}

/**
 * Draw all visible white-dot + dark rounded pill city markers onto the composite canvas.
 */
function drawCityPills(ctx, map, cities, width, height) {
  if (!cities || cities.length === 0) return;

  const container = map.getContainer();
  const cssW = container?.clientWidth || 1;
  const cssH = container?.clientHeight || 1;
  const scaleX = width / cssW;
  const scaleY = height / cssH;
  const scale = Math.min(width, height) / 1080;

  const fontSize = Math.round(23 * scale);
  const dotRadius = Math.round(9 * scale);
  const padX = Math.round(18 * scale);
  const pillH = Math.round(42 * scale);
  const gap = Math.round(14 * scale);

  ctx.save();
  ctx.font = `700 ${fontSize}px Inter, -apple-system, sans-serif`;
  ctx.textBaseline = 'middle';

  for (const city of cities) {
    const projected = map.project([city.lng, city.lat]);
    const px = projected.x * scaleX;
    const py = projected.y * scaleY;

    // Skip cities far outside the viewport
    if (px < -120 || px > width + 120 || py < -80 || py > height + 80) continue;

    // 1. White dot with halo
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, dotRadius + 4 * scale, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(px, py, dotRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(255, 255, 255, 0.8)';
    ctx.shadowBlur = 12 * scale;
    ctx.fill();

    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.stroke();
    ctx.restore();

    // 2. Dark rounded pill label (flip left if close to right border)
    const labelText = city.name;
    const textW = ctx.measureText(labelText).width;
    const pillW = textW + padX * 2;
    const placeLeft = px + gap + pillW > width - 24 * scale;
    const pillX = placeLeft ? px - gap - pillW : px + gap;
    const pillY = py - pillH / 2;

    ctx.save();
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 14 * scale;
    ctx.shadowOffsetY = 4 * scale;
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.2, 1.8 * scale);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.fillText(labelText, pillX + padX, py + 1 * scale);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draw the active top-down vehicle SVG icon projected & rotated along its current bearing.
 */
function drawVehicle(ctx, map, vehicle, width, height) {
  if (!vehicle || !vehicle.visible) return;

  const modeMeta = TRANSPORT_MODES[vehicle.mode] || TRANSPORT_MODES.flight;
  const img = preloadedIcons.get(modeMeta.iconUrl);
  if (!img) return;

  const container = map.getContainer();
  const cssW = container?.clientWidth || 1;
  const cssH = container?.clientHeight || 1;
  const scaleX = width / cssW;
  const scaleY = height / cssH;
  const scale = Math.min(width, height) / 1080;

  const projected = map.project([vehicle.lng, vehicle.lat]);
  const px = projected.x * scaleX;
  const py = projected.y * scaleY;
  const size = Math.round(78 * scale);

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(((vehicle.bearingDeg || 0) * Math.PI) / 180);
  ctx.shadowColor = modeMeta.color;
  ctx.shadowBlur = 22 * scale;
  ctx.drawImage(img, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Zero-backend composite video recorder for 9:16 (1080x1920) and 16:9 (1920x1080) reels.
 * Composites MapLibre WebGL + vignette + projected city pills + rotating vehicle + HudRenderer + optional AudioContext track.
 */
export class VideoExporter {
  constructor({ mapManager, hudRenderer, reelController }) {
    this.mapManager = mapManager;
    this.hudRenderer = hudRenderer;
    this.reelController = reelController;

    this.isExporting = false;
    this.isCancelled = false;
    this.rafId = null;
    this.recorder = null;
    this.videoStream = null;
    this.audioCtx = null;
    this.audioSource = null;
    this.audioGain = null;
  }

  /**
   * Record the complete Travel Wrapped reel from t=0 through the 3-second Finale hold and download it.
   * @param {{
   *   aspect: '9:16' | '16:9',
   *   audioFile?: File | null,
   *   onProgress?: (info: { percent: number, message: string }) => void
   * }} options
   */
  async exportReel({ aspect = '9:16', audioFile = null, onProgress } = {}) {
    if (this.isExporting) {
      throw new Error('An export is already in progress.');
    }

    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Your browser does not support MediaRecorder video export.');
    }

    const map = this.mapManager.getMap();
    if (!map) throw new Error('Map is not initialized yet.');

    const initialSnapshot = this.reelController.getExportStatus();
    if (initialSnapshot.totalLegs === 0) {
      throw new Error('Add or load at least one trip before exporting.');
    }

    this.isExporting = true;
    this.isCancelled = false;

    const width = aspect === '16:9' ? 1920 : 1080;
    const height = aspect === '16:9' ? 1080 : 1920;

    onProgress?.({ percent: 2, message: 'Preparing 30fps studio canvas…' });

    // 1. Preload CORS-safe SVG vehicle icons
    await preloadAllVehicleIcons();

    if (this.isCancelled) {
      this.#cleanup();
      return { cancelled: true };
    }

    // 2. Create offscreen composite canvas
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = width;
    compositeCanvas.height = height;
    const ctx = compositeCanvas.getContext('2d', { alpha: false });
    if (!ctx) {
      this.#cleanup();
      throw new Error('Could not initialize 2D composite canvas.');
    }

    // 3. Optional AudioContext music decoding & MediaStream mixing
    let hasAudio = false;
    let audioDest = null;
    let audioBuffer = null;

    if (audioFile) {
      onProgress?.({ percent: 4, message: `Loading audio: ${audioFile.name}…` });
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) throw new Error('Web Audio API is unavailable in this browser.');
        this.audioCtx = new AudioCtx();
        if (this.audioCtx.state === 'suspended') {
          await this.audioCtx.resume();
        }
        const arrayBuf = await audioFile.arrayBuffer();
        audioBuffer = await this.audioCtx.decodeAudioData(arrayBuf);
        audioDest = this.audioCtx.createMediaStreamDestination();
        hasAudio = true;
      } catch (err) {
        this.#cleanup();
        throw new Error(`Could not decode audio file "${audioFile.name}". Try a standard MP3 or WAV file.`);
      }
    }

    if (this.isCancelled) {
      this.#cleanup();
      return { cancelled: true };
    }

    // 4. Verify canvas is not tainted before starting MediaRecorder
    try {
      ctx.fillStyle = '#060a12';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(map.getCanvas(), 0, 0, width, height);
      // Lightweight taint check (reads 1 pixel)
      ctx.getImageData(0, 0, 1, 1);
    } catch (err) {
      this.#cleanup();
      if (err?.name === 'SecurityError') {
        throw new Error(
          'Map tiles blocked canvas capture (CORS SecurityError). Switch to Satellite or Dark style and retry.'
        );
      }
      throw err;
    }

    // 5. Capture 30fps stream + mix audio tracks if provided
    this.videoStream = compositeCanvas.captureStream(RECORD_FPS);
    const streamTracks = [...this.videoStream.getVideoTracks()];
    if (hasAudio && audioDest) {
      streamTracks.push(...audioDest.stream.getAudioTracks());
    }
    const combinedStream = new MediaStream(streamTracks);

    const mimeType = pickSupportedMimeType(hasAudio);
    const recorderOptions = {
      videoBitsPerSecond: VIDEO_BITRATE,
    };
    if (hasAudio) recorderOptions.audioBitsPerSecond = AUDIO_BITRATE;
    if (mimeType) recorderOptions.mimeType = mimeType;

    const chunks = [];
    this.recorder = new MediaRecorder(combinedStream, recorderOptions);
    this.recorder.ondataavailable = (evt) => {
      if (evt.data && evt.data.size > 0) chunks.push(evt.data);
    };

    const stopPromise = new Promise((resolve, reject) => {
      this.recorder.onstop = () => resolve();
      this.recorder.onerror = (evt) => reject(evt.error || new Error('MediaRecorder error'));
    });

    // 6. Start audio source right as recording begins
    if (hasAudio && audioBuffer && this.audioCtx && audioDest) {
      const source = this.audioCtx.createBufferSource();
      source.buffer = audioBuffer;
      source.loop = true;

      const gain = this.audioCtx.createGain();
      gain.gain.setValueAtTime(0.92, this.audioCtx.currentTime);

      source.connect(gain);
      gain.connect(audioDest);
      // Also route gently to speakers so user hears synced playback while recording
      gain.connect(this.audioCtx.destination);

      source.start(0);
      this.audioSource = source;
      this.audioGain = gain;
    }

    // 7. Reset reel to t = 0 and start MediaRecorder
    this.reelController.restart();
    this.recorder.start(250);

    let finaleEnteredAt = null;
    let audioFadeScheduled = false;

    const renderFrameLoop = () => {
      if (this.isCancelled) return;

      const exportStat = this.reelController.getExportStatus();
      const hudState = this.hudRenderer.getState();

      // Composite every visual layer in exact z-order
      ctx.fillStyle = '#060a12';
      ctx.fillRect(0, 0, width, height);

      // Layer 1: MapLibre WebGL canvas (Satellite / vector tiles + neon glow trails)
      ctx.drawImage(map.getCanvas(), 0, 0, width, height);

      // Layer 2: Subtle dark edge vignette
      drawVignette(ctx, width, height);

      // Layer 3: Visible city dots + dark rounded pill labels
      drawCityPills(ctx, map, this.mapManager.getVisibleCities(), width, height);

      // Layer 4: Active rotating top-down SVG vehicle icon
      drawVehicle(ctx, map, this.mapManager.getVehicleState(), width, height);

      // Layer 5: In-frame Reel HUD (Top Card + Live Odometer or Finale Recap + 3-Column Summary)
      this.hudRenderer.drawHudToCanvas(ctx, width, height, hudState, {
        includeVignette: false,
      });

      // Track playback phase -> 3-second Finale hold -> auto-finish
      if (exportStat.status === 'finale') {
        if (finaleEnteredAt === null) {
          finaleEnteredAt = performance.now();
        }
        const holdElapsed = performance.now() - finaleEnteredAt;
        const holdRatio = Math.min(1, holdElapsed / FINALE_HOLD_MS);

        // Smoothly fade out background music over the final 1.1 seconds
        if (!audioFadeScheduled && holdElapsed >= FINALE_HOLD_MS - 1100 && this.audioGain && this.audioCtx) {
          audioFadeScheduled = true;
          const now = this.audioCtx.currentTime;
          this.audioGain.gain.setValueAtTime(this.audioGain.gain.value, now);
          this.audioGain.gain.linearRampToValueAtTime(0.001, now + 1.05);
        }

        const percent = Math.round(85 + holdRatio * 14);
        onProgress?.({
          percent,
          message: 'Capturing Finale Recap…',
        });

        if (holdElapsed >= FINALE_HOLD_MS) {
          if (this.recorder && this.recorder.state !== 'inactive') {
            this.recorder.stop();
          }
          return;
        }
      } else {
        const legNum = Math.min(exportStat.totalLegs, exportStat.activeLegIndex + 1);
        const percent = Math.max(5, Math.round(5 + exportStat.progress * 80));
        onProgress?.({
          percent,
          message: `Exporting leg ${legNum} / ${exportStat.totalLegs}…`,
        });
      }

      this.rafId = requestAnimationFrame(renderFrameLoop);
    };

    this.rafId = requestAnimationFrame(renderFrameLoop);

    try {
      await stopPromise;
    } catch (err) {
      this.#cleanup();
      throw err;
    }

    if (this.isCancelled) {
      this.#cleanup();
      return { cancelled: true };
    }

    onProgress?.({ percent: 100, message: 'Finalizing download…' });

    const finalMime = this.recorder?.mimeType || mimeType || 'video/webm';
    const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
    const year = this.reelController.getExportStatus().year;
    const filename = `travel-wrapped-${year}.${ext}`;
    const blob = new Blob(chunks, { type: finalMime });

    triggerBlobDownload(blob, filename);
    this.#cleanup();

    return {
      cancelled: false,
      filename,
      mimeType: finalMime,
      sizeBytes: blob.size,
    };
  }

  /**
   * Immediately abort an in-progress recording without downloading.
   */
  cancel() {
    if (!this.isExporting) return;
    this.isCancelled = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // Ignore already stopped recorder
      }
    }
    this.reelController.pause();
    this.#cleanup();
  }

  #cleanup() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.audioSource) {
      try {
        this.audioSource.stop();
      } catch {
        // Already stopped
      }
      this.audioSource = null;
    }
    this.audioGain = null;

    if (this.audioCtx) {
      try {
        this.audioCtx.close();
      } catch {
        // Ignore
      }
      this.audioCtx = null;
    }

    if (this.videoStream) {
      this.videoStream.getTracks().forEach((t) => t.stop());
      this.videoStream = null;
    }

    this.recorder = null;
    this.isExporting = false;
  }
}
