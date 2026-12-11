import { WEAPONS, isMelee, maxSpread, falloffDamage } from '../shared/weapons.js';
import {
  FIRE_RATE_TOLERANCE, AIM_CONE_SLACK, MAX_SHOT_ORIGIN_OFFSET, TIMING_SLACK_MS,
} from '../shared/constants.js';
import { traceShot, eyeHeight, viewDir, raycastVoxels } from '../shared/raycast.js';
import { IMPACT, round3 } from '../shared/protocol.js';

const DIR_LENGTH_TOLERANCE = 0.01;

export { viewDir };

const isVec3 = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);

export function validateShot(shooter, msg, now, map = null) {
  if (!shooter.alive) return { ok: false, reason: 'dead' };
  const weapon = WEAPONS[msg.weapon];
  if (!weapon || !shooter.weapons.includes(msg.weapon)) return { ok: false, reason: 'not_owned' };
  if (shooter.activeWeapon !== msg.weapon) return { ok: false, reason: 'not_active' };
  if (shooter.reloadEndsAt - TIMING_SLACK_MS > now || shooter.drawEndsAt - TIMING_SLACK_MS > now) {
    return { ok: false, reason: 'busy' };
  }

  const rpm = msg.heavy && weapon.heavyRpm ? weapon.heavyRpm : weapon.rpm;
  if (now - shooter.lastShotAt < (60000 / rpm) * FIRE_RATE_TOLERANCE) return { ok: false, reason: 'rate' };
  if (!isMelee(weapon) && shooter.ammo[msg.weapon].mag <= 0) return { ok: false, reason: 'empty' };

  if (!Array.isArray(msg.dirs) || msg.dirs.length < 1 || msg.dirs.length > weapon.pellets) {
    return { ok: false, reason: 'pellets' };
  }
  if (!msg.dirs.every((d) => isVec3(d) && Math.abs(Math.hypot(...d) - 1) < DIR_LENGTH_TOLERANCE)) {
    return { ok: false, reason: 'bad_dir' };
  }
  if (!isVec3(msg.origin) || !Number.isFinite(msg.yaw) || !Number.isFinite(msg.pitch)) {
    return { ok: false, reason: 'bad_dir' };
  }

  const eye = [shooter.x, shooter.y + eyeHeight(shooter.crouch), shooter.z];
  if (Math.hypot(msg.origin[0] - eye[0], msg.origin[1] - eye[1], msg.origin[2] - eye[2]) > MAX_SHOT_ORIGIN_OFFSET) {
    return { ok: false, reason: 'origin' };
  }
  // The origin may sit up to MAX_SHOT_ORIGIN_OFFSET away from the eye; never let that offset cross a wall.
  if (map) {
    const off = [msg.origin[0] - eye[0], msg.origin[1] - eye[1], msg.origin[2] - eye[2]];
    const len = Math.hypot(...off);
    if (len > 1e-6 && raycastVoxels(map, ...eye, off[0] / len, off[1] / len, off[2] / len, len).hit) {
      return { ok: false, reason: 'origin' };
    }
  }

  const view = viewDir(msg.yaw, msg.pitch);
  const maxAngle = maxSpread(weapon) + AIM_CONE_SLACK;
  for (const d of msg.dirs) {
    const cos = Math.min(1, d[0] * view[0] + d[1] * view[1] + d[2] * view[2]);
    if (Math.acos(cos) > maxAngle) return { ok: false, reason: 'off_view' };
  }
  return { ok: true };
}

const PART_MULT = { head: 'headMult', body: null, legs: 'legMult' };

/**
 * Resolves every pellet. Returns per-victim summed damage and impact points for effects.
 * hits: Map<victimId, { damage, headshot }>, impacts: [[x, y, z, kind], ...]
 */
export function resolveShot(map, players, shooterId, weapon, origin, dirs, heavy) {
  const base = heavy && weapon.heavyDamage ? weapon.heavyDamage : weapon.damage;
  const hits = new Map();
  const impacts = [];
  for (const dir of dirs) {
    const t = traceShot(map, players, shooterId, origin, dir, weapon.maxRange);
    const point = [round3(origin[0] + dir[0] * t.dist), round3(origin[1] + dir[1] * t.dist), round3(origin[2] + dir[2] * t.dist)];
    if (t.playerId !== null) {
      const multKey = PART_MULT[t.part];
      const mult = multKey ? weapon[multKey] : 1;
      const dmg = Math.max(1, Math.round(falloffDamage(weapon, base * mult, t.dist)));
      const prev = hits.get(t.playerId) ?? { damage: 0, headshot: false };
      hits.set(t.playerId, { damage: prev.damage + dmg, headshot: prev.headshot || t.part === 'head' });
      impacts.push([...point, IMPACT.PLAYER]);
    } else {
      impacts.push([...point, t.wall.hit ? IMPACT.WALL : IMPACT.NONE]);
    }
  }
  return { hits, impacts };
}
