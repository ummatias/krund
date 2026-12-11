import { PLAYER } from './constants.js';

/** Amanatides–Woo voxel traversal. dir must be normalized. */
export function raycastVoxels(map, ox, oy, oz, dx, dy, dz, maxDist) {
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - ox : ox - x) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - oy : oy - y) * tDeltaY : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - oz : oz - z) * tDeltaZ : Infinity;
  let t = 0;
  let normal = [0, 0, 0];

  if (map.isSolid(x, y, z)) return { hit: true, dist: 0, block: [x, y, z], normal };

  while (t <= maxDist) {
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
      normal = [-stepX, 0, 0];
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
      normal = [0, -stepY, 0];
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      normal = [0, 0, -stepZ];
    }
    if (t > maxDist) break;
    if (y >= map.h && dy > 0) break;
    if (map.isSolid(x, y, z)) return { hit: true, dist: t, block: [x, y, z], normal };
  }
  return { hit: false, dist: maxDist, block: null, normal: null };
}

/** Slab test. Returns entry distance or -1. */
export function rayBox(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ) {
  let tmin = -Infinity;
  let tmax = Infinity;
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const mn = [minX, minY, minZ];
  const mx = [maxX, maxY, maxZ];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < mn[i] || o[i] > mx[i]) return -1;
    } else {
      let t1 = (mn[i] - o[i]) / d[i];
      let t2 = (mx[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
  }
  if (tmax < 0) return -1;
  return Math.max(tmin, 0);
}

/** Forward vector for a camera with Euler order YXZ (yaw around Y, then pitch). Shared so the
 * server's aim-cone check and the client's shot directions can never disagree. */
export function viewDir(yaw, pitch) {
  const c = Math.cos(pitch);
  return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
}

export function playerHeight(crouch) {
  return crouch ? PLAYER.crouchHeight : PLAYER.height;
}

export function eyeHeight(crouch) {
  return crouch ? PLAYER.crouchEyeHeight : PLAYER.eyeHeight;
}

/** Hitboxes for a player standing at (x, y, z) with feet at y. */
export function hitboxes(p) {
  const h = playerHeight(p.crouch);
  const headBottom = p.y + h - 0.45;
  const legTop = p.y + h * 0.42;
  return [
    { part: 'head', box: [p.x - 0.25, headBottom, p.z - 0.25, p.x + 0.25, p.y + h + 0.05, p.z + 0.25] },
    { part: 'body', box: [p.x - 0.32, legTop, p.z - 0.32, p.x + 0.32, headBottom, p.z + 0.32] },
    { part: 'legs', box: [p.x - 0.28, p.y, p.z - 0.28, p.x + 0.28, legTop, p.z + 0.28] },
  ];
}

/**
 * Traces a bullet. players: iterable of { id, x, y, z, crouch, alive }.
 * Returns { dist, playerId, part, wall: voxel result }.
 */
export function traceShot(map, players, shooterId, origin, dir, maxDist) {
  const wall = raycastVoxels(map, origin[0], origin[1], origin[2], dir[0], dir[1], dir[2], maxDist);
  let best = { dist: wall.dist, playerId: null, part: null, wall };
  for (const p of players) {
    if (p.id === shooterId || !p.alive) continue;
    for (const hb of hitboxes(p)) {
      const b = hb.box;
      const t = rayBox(origin[0], origin[1], origin[2], dir[0], dir[1], dir[2], b[0], b[1], b[2], b[3], b[4], b[5]);
      if (t >= 0 && t < best.dist) best = { dist: t, playerId: p.id, part: hb.part, wall };
    }
  }
  return best;
}
