import { PLAYER, MOVE_TOLERANCE } from '../shared/constants.js';
import { bodyCollides } from '../shared/physics.js';
import { playerHeight } from '../shared/raycast.js';

// Positions arrive as floats rounded by the client; shrink the box slightly so a
// player resting flush against a wall is not flagged as "inside" it.
const SOLID_CHECK_RADIUS = PLAYER.radius * 0.9;
// Swept check: a thin column at the feet, sampled along the move, so a move cannot hop through a wall.
const SWEEP_STEP = 0.25;
const SWEEP_RADIUS = 0.1;
const SWEEP_HEIGHT = 0.5;
// The most movement that can be banked by staying silent. Wi-Fi stalls of ~0.5 s are common and are
// followed by a burst of queued moves, so horizontal movement banks enough to cover them (an idle player
// can then dash ~10 m at most). Vertical movement during a stall is small, so it banks much less.
const MAX_BANKED_SEC = { h: 0.6, up: 0.25, down: 0.25 };

const RATE = {
  h: PLAYER.maxAirSpeed * MOVE_TOLERANCE.speedMult + MOVE_TOLERANCE.slackPerSec,
  up: PLAYER.jumpVelocity * MOVE_TOLERANCE.speedMult,
  down: MOVE_TOLERANCE.maxFallSpeed,
};
const BASE = {
  h: MOVE_TOLERANCE.flatSlack,
  up: PLAYER.stepHeight + MOVE_TOLERANCE.flatSlack,
  down: MOVE_TOLERANCE.flatSlack,
};
const CAP = {
  h: BASE.h + RATE.h * MAX_BANKED_SEC.h,
  up: BASE.up + RATE.up * MAX_BANKED_SEC.up,
  down: BASE.down + RATE.down * MAX_BANKED_SEC.down,
};
export const MOVE_RATE = Object.freeze({ ...RATE });
export const MOVE_CAP = Object.freeze({ ...CAP });

/**
 * Distance the player may still cover, per axis. It refills with elapsed time and is spent by
 * each accepted move, so the allowance is per second — not per message — and spamming packets gains nothing.
 */
export function newMoveBudget() {
  return { ...CAP };
}

function refill(budget, dt) {
  return {
    h: Math.min(CAP.h, budget.h + RATE.h * dt),
    up: Math.min(CAP.up, budget.up + RATE.up * dt),
    down: Math.min(CAP.down, budget.down + RATE.down * dt),
  };
}

function sweptHitsWall(map, prev, next) {
  const dx = next.x - prev.x;
  const dz = next.z - prev.z;
  const steps = Math.ceil(Math.hypot(dx, dz) / SWEEP_STEP);
  // Sample at the higher of the two heights so legitimate step-ups do not clip the step's edge.
  const y = Math.max(prev.y, next.y) + 0.01;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (bodyCollides(map, prev.x + dx * t, y, prev.z + dz * t, SWEEP_RADIUS, SWEEP_HEIGHT)) return true;
  }
  return false;
}

/**
 * Checks one client-reported move. `budget` defaults to the bare per-message slack, which keeps the
 * function usable on its own; the game passes each player's running budget.
 * Returns { ok, reason?, budget } where budget is what remains after an accepted move.
 */
export function validateMove(map, prev, next, dtSec, budget = BASE) {
  if (![next.x, next.y, next.z].every(Number.isFinite)) return { ok: false, reason: 'invalid', budget };
  const b = refill(budget, Math.max(dtSec, 0));

  const horizontal = Math.hypot(next.x - prev.x, next.z - prev.z);
  const dy = next.y - prev.y;
  if (horizontal > b.h || dy > b.up || -dy > b.down) return { ok: false, reason: 'too_fast', budget: b };

  if (bodyCollides(map, next.x, next.y + 0.01, next.z, SOLID_CHECK_RADIUS, playerHeight(next.crouch) - 0.02)
    || sweptHitsWall(map, prev, next)) {
    return { ok: false, reason: 'solid', budget: b };
  }
  return {
    ok: true,
    budget: { h: b.h - horizontal, up: b.up - Math.max(0, dy), down: b.down - Math.max(0, -dy) },
  };
}
