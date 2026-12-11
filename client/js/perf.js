// Keeps the frame rate up on weaker laptops by lowering render resolution, and restores it when there is headroom.
const CHECK_EVERY_MS = 1000;
const SLOW_MS = 1000 / 45;
const STEP = 0.15;
const MAX_RATIO = 1.5;
const SMOOTHING = 0.1;
// Frames can never be faster than the display refresh (vsync), so "fast enough to raise resolution" is
// measured against the best sustained frame time seen, not a fixed number a 60 Hz screen can't reach.
const RECOVER_MARGIN = 1.15;
const MIN_FRAME_MS = 4;
// The best frame time creeps up slowly so a refresh-rate change or one lucky sample can't block recovery forever.
const BEST_DECAY_MS_PER_CHECK = 0.05;
// Hysteresis: after a resolution proved too slow, don't try it again for a while, and back off further each
// time a retry fails. Without this a GPU-bound laptop pumps between two resolutions every second.
const RETRY_BASE_MS = 15_000;
const RETRY_MAX_MS = 120_000;
const STABLE_RESET_MS = 300_000;

export class ResolutionScaler {
  static MIN_RATIO = 0.6;

  constructor(devicePixelRatio) {
    this.maxRatio = Math.min(devicePixelRatio, MAX_RATIO);
    this.ratio = this.maxRatio;
    this.avgMs = 1000 / 60;
    this.bestMs = Infinity;
    this.sinceCheck = 0;
    this.clock = 0;
    this.failedRatio = Infinity; // the lowest resolution known to be too slow, while blockedUntil lasts
    this.blockedUntil = 0;
    this.retryMs = RETRY_BASE_MS;
    this.lastRaiseAt = -Infinity;
    this.lastDropAt = -Infinity;
  }

  get fps() {
    return 1000 / this.avgMs;
  }

  /** Feed one frame's duration; returns the new pixel ratio when it changes, else null. */
  sample(frameMs) {
    // Clamp so a tab switch or GC pause doesn't dominate the average.
    this.avgMs += (Math.min(frameMs, 100) - this.avgMs) * SMOOTHING;
    this.clock += frameMs;
    this.sinceCheck += frameMs;
    if (this.sinceCheck < CHECK_EVERY_MS) return null;
    this.sinceCheck = 0;
    this.bestMs = Math.max(MIN_FRAME_MS, Math.min(this.bestMs + BEST_DECAY_MS_PER_CHECK, this.avgMs));
    if (this.clock - this.lastDropAt > STABLE_RESET_MS) this.retryMs = RETRY_BASE_MS;

    let next = this.ratio;
    if (this.avgMs > SLOW_MS) {
      next = Math.max(ResolutionScaler.MIN_RATIO, round2(this.ratio - STEP));
      if (next !== this.ratio) this.#markTooSlow();
    } else if (this.avgMs < this.bestMs * RECOVER_MARGIN) {
      const up = Math.min(this.maxRatio, round2(this.ratio + STEP));
      const blocked = up >= this.failedRatio - 1e-9 && this.clock < this.blockedUntil;
      if (!blocked) next = up;
    }
    if (Math.abs(next - this.ratio) < 1e-9) return null;
    if (next > this.ratio) this.lastRaiseAt = this.clock;
    this.ratio = next;
    return next;
  }

  #markTooSlow() {
    // A drop right after a raise means the retry failed: wait longer before the next one.
    const retryFailed = this.clock - this.lastRaiseAt <= CHECK_EVERY_MS * 3;
    this.retryMs = retryFailed ? Math.min(RETRY_MAX_MS, this.retryMs * 2) : this.retryMs;
    this.failedRatio = this.ratio;
    this.blockedUntil = this.clock + this.retryMs;
    this.lastDropAt = this.clock;
  }
}

const round2 = (v) => Math.round(v * 100) / 100;
