// Recent positions of one player, so a shot can be checked against where its target was
// on the shooter's screen rather than where the target is now (lag compensation).
const DEFAULT_WINDOW_MS = 1000;

export class PositionHistory {
  constructor(windowMs = DEFAULT_WINDOW_MS) {
    this.windowMs = windowMs;
    this.samples = [];
  }

  record(t, { x, y, z, crouch }) {
    this.samples.push({ t, x, y, z, crouch });
    const cutoff = t - this.windowMs;
    let drop = 0;
    while (drop < this.samples.length - 1 && this.samples[drop].t < cutoff) drop++;
    if (drop) this.samples.splice(0, drop);
  }

  clear() {
    this.samples.length = 0;
  }

  /** Interpolated position at time t, clamped to the recorded range; null when empty. */
  at(t) {
    const s = this.samples;
    if (s.length === 0) return null;
    if (t <= s[0].t) return { ...s[0] };
    for (let i = s.length - 1; i > 0; i--) {
      const a = s[i - 1];
      const b = s[i];
      if (t >= a.t) {
        const k = b.t === a.t ? 1 : Math.min(1, (t - a.t) / (b.t - a.t));
        return { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, crouch: k < 0.5 ? a.crouch : b.crouch };
      }
    }
    return { ...s.at(-1) };
  }
}
