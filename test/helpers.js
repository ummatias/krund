import { VoxelMap, BLOCK } from '../shared/map.js';

/** Small flat test arena: floor at y=0, players stand at y=1. */
export function flatMap(w = 16, h = 10, d = 16) {
  const m = new VoxelMap(w, h, d);
  for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) m.set(x, 0, z, BLOCK.STONE);
  return m;
}

export function makeBody(x, y, z, extra = {}) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, height: 1.8, onGround: false, ...extra };
}
