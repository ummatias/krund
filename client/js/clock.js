// Maps local time to server time and decides how far in the past to draw other players.
// Interpolating by *server* timestamps (not arrival time) removes the stutter that Wi-Fi jitter causes.
const OFFSET_WINDOW = 90; // ~3 s of snapshots
const JITTER_WINDOW = 90;
const SNAPSHOT_GAP_MS = 1000 / 30;
const DELAY_EASE = 0.05;
// The best-sample estimate shifts a little as samples age out of the window; glide to it instead of
// jumping, which would make remote players skip. Large changes (sleep/resume) snap.
const OFFSET_SLEW_MS = 2;
const OFFSET_SNAP_MS = 250;

export class ServerClock {
  static MIN_DELAY = 50;
  static MAX_DELAY = 200;

  constructor() {
    this.offsetSamples = []; // serverT - localT; larger = less network delay
    this.lagSamples = []; // how late each snapshot arrived vs. the best case
    this.offset = 0;
    this.delay = ServerClock.MIN_DELAY + SNAPSHOT_GAP_MS;
    this.ready = false;
  }

  onSnapshot(serverT, localT) {
    const sample = serverT - localT;
    this.offsetSamples.push(sample);
    if (this.offsetSamples.length > OFFSET_WINDOW) this.offsetSamples.shift();
    // The least-delayed sample in the window is the best offset estimate. Using a sliding window
    // (not an all-time max) lets it follow clock jumps after sleep/resume.
    const best = Math.max(...this.offsetSamples);
    const diff = best - this.offset;
    if (!this.ready || Math.abs(diff) > OFFSET_SNAP_MS) this.offset = best;
    else this.offset += Math.max(-OFFSET_SLEW_MS, Math.min(OFFSET_SLEW_MS, diff));
    this.ready = true;

    this.lagSamples.push(this.offset - sample);
    if (this.lagSamples.length > JITTER_WINDOW) this.lagSamples.shift();
    const sorted = [...this.lagSamples].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    // One snapshot gap so two snapshots are always buffered, plus headroom for 95% of late arrivals.
    const target = Math.min(ServerClock.MAX_DELAY, Math.max(ServerClock.MIN_DELAY, SNAPSHOT_GAP_MS * 1.5 + p95));
    // Grow at once (avoids running out of snapshots), shrink slowly (avoids visible jumps backwards).
    this.delay = target > this.delay ? target : this.delay + (target - this.delay) * DELAY_EASE;
  }

  serverNow(localT) {
    return localT + this.offset;
  }

  /** Server time to render other players at. */
  renderTime(localT) {
    return this.serverNow(localT) - this.delay;
  }
}
