import { PLAYER, BOT, BOT_DIFFICULTY } from '../shared/constants.js';
import { WEAPONS, isMelee, maxSpread } from '../shared/weapons.js';
import { moveBody, accelerate, applyFriction } from '../shared/physics.js';
import { raycastVoxels, eyeHeight, viewDir } from '../shared/raycast.js';
import { MSG } from '../shared/protocol.js';
import { GROUND_Y } from '../shared/map.js';

const DEG = Math.PI / 180;
const MAX_THINK_DT = 0.1;
const FIRST_THINK_DT = 1 / 30;
// Bot pellets spread over this fraction of the weapon's base spread (always inside the server's aim cone).
const SPREAD_USE = 1 / 1.5;
// If the server's position for the bot differs from the brain's body by more than this, the server moved it
// (a correction or teleport): continue from the server's position instead of sending rejected moves forever.
const RESYNC_DIST = 0.75;
const CHEST_Y = { stand: 1.25, crouch: 0.9 };
const MELEE_MARGIN = 0.3;
// Bots keep fighting at range; past this they also walk toward the enemy while shooting.
const CLOSE_IN_DIST = 25;

const round3 = (v) => Math.round(v * 1000) / 1000;

/**
 * Decides what one bot does each server tick. It owns a physics body like a client does and returns the same
 * messages a client would send (state, shoot, reload, switch_weapon), so the server validates bots exactly like
 * humans: no bot can move faster, see through walls or fire faster than a person could.
 */
export class BotBrain {
  constructor({ map, rng }) {
    this.map = map;
    this.rng = rng;
    this.body = null;
    this.spawnSeq = -1;
    this.target = null;
    this.lastThinkAt = null;
    this.enemyId = null;
    this.seenSince = 0;
    this.trackSince = 0;
    this.strafeDir = 1;
    this.strafeUntil = 0;
    this.progressAt = 0;
    this.progressPos = null;
    this.aimOffset = [0, 0];
    this.descent = null;
  }

  #syncBody(self) {
    Object.assign(this.body, { x: self.x, y: self.y, z: self.z, vx: 0, vy: 0, vz: 0 });
    this.progressPos = null;
  }

  resetBody(self) {
    this.body = { x: self.x, y: self.y, z: self.z, vx: 0, vy: 0, vz: 0, height: PLAYER.height, onGround: true };
    this.spawnSeq = self.spawnSeq;
    this.enemyId = null;
    this.target = null;
    this.progressPos = null;
  }

  /**
   * self/others are server player objects (read only). Returns { state, shoot, reload, switchTo }:
   * `state` is always a state message; the others are messages or null.
   */
  think(self, others, now, difficulty) {
    if (!this.body || self.spawnSeq !== this.spawnSeq) this.resetBody(self);
    else if (Math.hypot(self.x - this.body.x, self.y - this.body.y, self.z - this.body.z) > RESYNC_DIST) this.#syncBody(self);
    const dt = this.lastThinkAt === null ? FIRST_THINK_DT : Math.min(MAX_THINK_DT, Math.max(0, (now - this.lastThinkAt) / 1000));
    this.lastThinkAt = now;
    const skill = BOT_DIFFICULTY[difficulty] ?? BOT_DIFFICULTY[BOT.defaultDifficulty];
    const b = this.body;
    const out = { state: null, shoot: null, reload: null, switchTo: null };

    const enemy = this.#perceive(self, others, now);
    const weapon = WEAPONS[self.activeWeapon];
    let yaw = self.yaw;
    let pitch = 0;
    let wish = [0, 0];

    if (enemy) {
      const aim = this.#aimAt(enemy.point);
      const err = skill.aimErrorDeg * DEG * (1 + (BOT.initialAimErrorMult - 1) * Math.exp(-(now - this.trackSince) / BOT.trackSettleMs));
      yaw = aim.yaw + this.aimOffset[0] * err;
      pitch = aim.pitch + this.aimOffset[1] * err;
      wish = this.#combatMove(enemy, weapon, skill, now, aim.yaw);
      Object.assign(out, this.#weaponAction(self, weapon, enemy, now, skill, yaw, pitch));
    } else {
      wish = this.#wander(now);
      if (wish[0] || wish[1]) yaw = Math.atan2(-wish[0], -wish[1]);
      if (!isMelee(weapon) && self.ammo[self.activeWeapon]?.mag < weapon.mag / 3) out.reload = this.#reloadMsg(self, weapon, now);
    }

    const jump = b.onGround && !!enemy && skill.jump && this.rng() < BOT.jumpChancePerSec * dt;
    this.#move(wish, weapon, jump, dt);
    out.state = {
      type: MSG.STATE, spawn_seq: self.spawnSeq,
      pos: [round3(b.x), round3(b.y), round3(b.z)], yaw, pitch, crouch: false, on_ground: b.onGround, ads: false,
      weapon: self.activeWeapon,
    };
    return out;
  }

  // ---------- perception ----------

  #perceive(self, others, now) {
    const b = this.body;
    const eye = [b.x, b.y + eyeHeight(false), b.z];
    const recentAttacker = now - (self.lastDamagedAt ?? -Infinity) <= BOT.attackerMemoryMs ? self.lastAttackerId : null;
    const facing = [-Math.sin(self.yaw), -Math.cos(self.yaw)];
    let best = null;
    for (const q of others) {
      if (!q.alive || q.id === self.id || now < q.protectedUntil) continue;
      const point = [q.x, q.y + (q.crouch ? CHEST_Y.crouch : CHEST_Y.stand), q.z];
      const d = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]];
      const dist = Math.hypot(...d);
      if (dist < 1e-3 || dist > BOT.viewRange) continue;
      const known = q.id === this.enemyId || q.id === recentAttacker;
      if (!known) {
        const flat = Math.hypot(d[0], d[2]) || 1;
        const cos = (facing[0] * d[0] + facing[1] * d[2]) / flat;
        if (Math.acos(Math.max(-1, Math.min(1, cos))) > (BOT.fovDeg / 2) * DEG) continue;
      }
      if (raycastVoxels(this.map, ...eye, d[0] / dist, d[1] / dist, d[2] / dist, dist).hit) continue;
      if (!best || dist < best.dist) best = { id: q.id, point, dist, eye };
    }
    if (!best) {
      this.enemyId = null;
      return null;
    }
    if (best.id !== this.enemyId) {
      this.enemyId = best.id;
      this.seenSince = now;
      this.trackSince = now;
      this.#rollAim();
    }
    return best;
  }

  #aimAt(point) {
    const b = this.body;
    const dx = point[0] - b.x;
    const dy = point[1] - (b.y + eyeHeight(false));
    const dz = point[2] - b.z;
    return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  }

  // A fresh random aim offset inside the unit disc; scaled by the current error each tick.
  #rollAim() {
    const r = Math.sqrt(this.rng());
    const a = this.rng() * Math.PI * 2;
    this.aimOffset = [r * Math.cos(a), r * Math.sin(a)];
  }

  // ---------- weapons ----------

  #weaponAction(self, weapon, enemy, now, skill, yaw, pitch) {
    const none = { shoot: null, reload: null, switchTo: null };
    const ammo = self.ammo[self.activeWeapon];
    if (!isMelee(weapon) && ammo.mag <= 0) {
      if (ammo.reserve > 0) return { ...none, reload: this.#reloadMsg(self, weapon, now) };
      const other = self.weapons.find((w) => w !== self.activeWeapon && (isMelee(WEAPONS[w]) || self.ammo[w]?.mag > 0));
      return other ? { ...none, switchTo: { type: MSG.SWITCH_WEAPON, weapon: other } } : none;
    }
    if (now - this.seenSince < skill.reactionMs) return none;
    if (self.reloadEndsAt > now || self.drawEndsAt > now) return none;
    if (now - self.lastShotAt < 60000 / weapon.rpm) return none;
    if (isMelee(weapon) && enemy.dist > weapon.maxRange - MELEE_MARGIN) return none;

    const s = Math.min(weapon.spread, maxSpread(weapon)) * SPREAD_USE;
    const dirs = [];
    for (let i = 0; i < weapon.pellets; i++) {
      dirs.push(viewDir(yaw + (this.rng() - 0.5) * 2 * s, pitch + (this.rng() - 0.5) * 2 * s));
    }
    this.#rollAim();
    return {
      ...none,
      shoot: { type: MSG.SHOOT, weapon: self.activeWeapon, origin: enemy.eye.map(round3), dirs, yaw, pitch },
    };
  }

  #reloadMsg(self, weapon, now) {
    const ammo = self.ammo[self.activeWeapon];
    if (isMelee(weapon) || self.reloadEndsAt > now || ammo.reserve <= 0 || ammo.mag >= weapon.mag) return null;
    return { type: MSG.RELOAD };
  }

  // ---------- movement ----------

  #combatMove(enemy, weapon, skill, now, aimYaw) {
    const toward = [-Math.sin(aimYaw), -Math.cos(aimYaw)];
    if (isMelee(weapon)) return toward;
    let wish = [0, 0];
    if (skill.strafe) {
      if (now >= this.strafeUntil) {
        this.strafeDir = this.rng() < 0.5 ? -1 : 1;
        const [lo, hi] = BOT.strafeSwitchMs;
        this.strafeUntil = now + lo + this.rng() * (hi - lo);
      }
      wish = [-toward[1] * this.strafeDir, toward[0] * this.strafeDir];
    }
    if (enemy.dist > CLOSE_IN_DIST) wish = [wish[0] + toward[0], wish[1] + toward[1]];
    const l = Math.hypot(...wish);
    return l > 0 ? [wish[0] / l, wish[1] / l] : wish;
  }

  #wander(now) {
    const b = this.body;
    const down = this.#descentStep();
    if (down) return down;
    const spawns = this.map.spawns ?? [];
    if (!spawns.length) return [0, 0];
    if (!this.target || Math.hypot(this.target[0] - b.x, this.target[2] - b.z) < BOT.arriveDist) this.#pickTarget(spawns, now);
    if (!this.progressPos) this.#markProgress(now);
    if (now - this.progressAt >= BOT.stuckMs) {
      if (Math.hypot(b.x - this.progressPos[0], b.z - this.progressPos[1]) < BOT.stuckDist) this.#pickTarget(spawns, now);
      this.#markProgress(now);
    }
    const dx = this.target[0] - b.x;
    const dz = this.target[2] - b.z;
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }

  /**
   * Upstairs, follow the map's way down (roof → upper floor → ground floor) instead of heading straight for a
   * ground spawn: a straight line from an upper floor walks into walls and never finds the stairs.
   */
  #descentStep() {
    const b = this.body;
    const routes = this.map.descents;
    if (!routes || b.y < GROUND_Y + 0.5) {
      this.descent = null;
      return null;
    }
    const inBuilding = (r) => b.x >= r.x[0] && b.x <= r.x[1] && b.z >= r.z[0] && b.z <= r.z[1];
    // Finish the route already started: half-way down a staircase the bot is below that route's level, and
    // switching to the lower floor's route there would send it straight back up the steps.
    const current = this.descent?.route;
    const keep = current && inBuilding(current) && this.descent.i < current.path.length;
    if (!keep) {
      const route = routes.find((r) => b.y >= r.minY - 0.5 && inBuilding(r));
      if (!route) {
        this.descent = null;
        return null;
      }
      this.descent = { route, i: 0 };
    }
    const { route } = this.descent;
    const { path } = route;
    while (this.descent.i < path.length && Math.hypot(path[this.descent.i][0] - b.x, path[this.descent.i][1] - b.z) < BOT.waypointDist) this.descent.i++;
    if (this.descent.i >= path.length) return null;
    const [tx, tz] = path[this.descent.i];
    const l = Math.hypot(tx - b.x, tz - b.z) || 1;
    return [(tx - b.x) / l, (tz - b.z) / l];
  }

  #pickTarget(spawns, now) {
    const options = spawns.filter((s) => s !== this.target);
    const pool = options.length ? options : spawns;
    this.target = pool[Math.floor(this.rng() * pool.length) % pool.length];
    this.#markProgress(now);
  }

  #markProgress(now) {
    this.progressAt = now;
    this.progressPos = [this.body.x, this.body.z];
  }

  #move(wish, weapon, jump, dt) {
    const b = this.body;
    const moving = wish[0] || wish[1];
    const speed = PLAYER.walkSpeed * (weapon ? weapon.speedMult : 1);
    if (b.onGround) {
      if (jump) {
        b.vy = PLAYER.jumpVelocity;
        b.onGround = false;
        accelerate(b, wish[0], wish[1], moving ? speed : 0, PLAYER.airAccel, dt);
      } else {
        applyFriction(b, dt);
        if (moving) accelerate(b, wish[0], wish[1], speed, PLAYER.groundAccel, dt);
      }
    } else if (moving) {
      accelerate(b, wish[0], wish[1], speed, PLAYER.airAccel, dt);
    }
    b.vy -= PLAYER.gravity * dt;
    moveBody(this.map, b, dt);
  }
}
