import { PLAYER } from './constants.js';

const EPS = 1e-4;
const MAX_SUBSTEP_DIST = 0.4;

export function bodyCollides(map, x, y, z, r, h) {
  const x0 = Math.floor(x - r);
  const x1 = Math.floor(x + r - 1e-6);
  const y0 = Math.floor(y);
  const y1 = Math.floor(y + h - 1e-6);
  const z0 = Math.floor(z - r);
  const z1 = Math.floor(z + r - 1e-6);
  for (let by = y0; by <= y1; by++)
    for (let bz = z0; bz <= z1; bz++)
      for (let bx = x0; bx <= x1; bx++) if (map.isSolid(bx, by, bz)) return true;
  return false;
}

// Returns the extreme solid block coordinate along `axis` among blocks overlapping the body.
// pick = 'min' → smallest coordinate, 'max' → largest.
function extremeBlock(map, x, y, z, r, h, axis, pick) {
  const x0 = Math.floor(x - r);
  const x1 = Math.floor(x + r - 1e-6);
  const y0 = Math.floor(y);
  const y1 = Math.floor(y + h - 1e-6);
  const z0 = Math.floor(z - r);
  const z1 = Math.floor(z + r - 1e-6);
  let best = pick === 'min' ? Infinity : -Infinity;
  for (let by = y0; by <= y1; by++)
    for (let bz = z0; bz <= z1; bz++)
      for (let bx = x0; bx <= x1; bx++) {
        if (!map.isSolid(bx, by, bz)) continue;
        const v = axis === 0 ? bx : axis === 1 ? by : bz;
        best = pick === 'min' ? Math.min(best, v) : Math.max(best, v);
      }
  return best;
}

/**
 * Moves an axis-aligned body through the voxel map, resolving collisions per axis.
 * body: { x, y, z, vx, vy, vz, height, onGround }
 * Returns the height climbed by auto-step this frame (used to smooth the camera).
 */
export function moveBody(map, body, dt, r = PLAYER.radius) {
  const dist = Math.max(Math.abs(body.vx), Math.abs(body.vy), Math.abs(body.vz)) * dt;
  const steps = Math.max(1, Math.ceil(dist / MAX_SUBSTEP_DIST));
  const sdt = dt / steps;
  let stepped = 0;
  for (let i = 0; i < steps; i++) stepped += moveStep(map, body, sdt, r);
  return stepped;
}

function moveStep(map, b, dt, r) {
  const h = b.height;
  let stepped = 0;

  // Vertical
  const ny = b.y + b.vy * dt;
  b.onGround = false;
  if (bodyCollides(map, b.x, ny, b.z, r, h)) {
    if (b.vy <= 0) {
      b.y = extremeBlock(map, b.x, ny, b.z, r, h, 1, 'max') + 1;
      b.onGround = true;
    } else {
      b.y = extremeBlock(map, b.x, ny, b.z, r, h, 1, 'min') - h - EPS;
    }
    b.vy = 0;
  } else {
    b.y = ny;
  }

  // Horizontal, one axis at a time, with auto-step up one block when grounded
  for (const axis of [0, 2]) {
    const v = axis === 0 ? b.vx : b.vz;
    if (v === 0) continue;
    const nx = axis === 0 ? b.x + v * dt : b.x;
    const nz = axis === 2 ? b.z + v * dt : b.z;
    if (!bodyCollides(map, nx, b.y, nz, r, h)) {
      b.x = nx;
      b.z = nz;
      continue;
    }
    if (b.onGround) {
      const top = extremeBlock(map, nx, b.y, nz, r, h, 1, 'max') + 1;
      const lift = top - b.y;
      if (lift > 0 && lift <= PLAYER.stepHeight + 1e-3 && !bodyCollides(map, b.x, top, b.z, r, h) &&
          !bodyCollides(map, nx, top, nz, r, h)) {
        b.x = nx;
        b.z = nz;
        b.y = top;
        stepped += lift;
        continue;
      }
    }
    if (axis === 0) {
      b.x = v > 0
        ? extremeBlock(map, nx, b.y, nz, r, h, 0, 'min') - r - EPS
        : extremeBlock(map, nx, b.y, nz, r, h, 0, 'max') + 1 + r + EPS;
      b.vx = 0;
    } else {
      b.z = v > 0
        ? extremeBlock(map, nx, b.y, nz, r, h, 2, 'min') - r - EPS
        : extremeBlock(map, nx, b.y, nz, r, h, 2, 'max') + 1 + r + EPS;
      b.vz = 0;
    }
  }
  return stepped;
}

export function canStand(map, body, r = PLAYER.radius) {
  return !bodyCollides(map, body.x, body.y, body.z, r, PLAYER.height);
}

/** Quake-style acceleration toward a wish direction. */
export function accelerate(body, wishX, wishZ, wishSpeed, accel, dt) {
  const current = body.vx * wishX + body.vz * wishZ;
  const add = wishSpeed - current;
  if (add <= 0) return;
  const amount = Math.min(accel * dt * wishSpeed, add);
  body.vx += amount * wishX;
  body.vz += amount * wishZ;
}

export function applyFriction(body, dt) {
  const speed = Math.hypot(body.vx, body.vz);
  if (speed < 1e-3) {
    body.vx = 0;
    body.vz = 0;
    return;
  }
  const drop = Math.max(speed, PLAYER.stopSpeed) * PLAYER.friction * dt;
  const scale = Math.max(0, speed - drop) / speed;
  body.vx *= scale;
  body.vz *= scale;
}
