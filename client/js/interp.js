// Remote players are rendered slightly in the past so there are always two snapshots to blend.
const TELEPORT_DIST_SQ = 4 * 4;

export function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class SnapshotBuffer {
  constructor(max = 32) {
    this.max = max;
    this.entries = [];
  }

  push(time, state) {
    this.entries.push({ time, state });
    if (this.entries.length > this.max) this.entries.splice(0, this.entries.length - this.max);
  }

  latest() {
    return this.entries.at(-1)?.state ?? null;
  }

  sample(renderTime) {
    const e = this.entries;
    if (e.length === 0) return null;
    if (renderTime <= e[0].time) return e[0].state;
    for (let i = e.length - 1; i > 0; i--) {
      const a = e[i - 1];
      const b = e[i];
      if (renderTime >= a.time && renderTime <= b.time) {
        const dx = b.state.x - a.state.x;
        const dz = b.state.z - a.state.z;
        if (dx * dx + dz * dz > TELEPORT_DIST_SQ) return b.state;
        const t = b.time === a.time ? 1 : (renderTime - a.time) / (b.time - a.time);
        return {
          ...b.state,
          x: a.state.x + dx * t,
          y: a.state.y + (b.state.y - a.state.y) * t,
          z: a.state.z + dz * t,
          yaw: lerpAngle(a.state.yaw, b.state.yaw, t),
          pitch: a.state.pitch + (b.state.pitch - a.state.pitch) * t,
        };
      }
    }
    return e.at(-1).state;
  }
}
