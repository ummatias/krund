import { PLAYER, CLIENT_SEND_HZ } from '../../shared/constants.js';
import { WEAPONS } from '../../shared/weapons.js';
import { moveBody, accelerate, applyFriction, canStand } from '../../shared/physics.js';
import { eyeHeight, viewDir } from '../../shared/raycast.js';
import { MSG, round3 } from '../../shared/protocol.js';
import { WeaponState } from './weapon-state.js';

const BASE_SENS = 0.0022; // radians per mouse count at sensitivity 1
const PITCH_LIMIT = Math.PI / 2 - 0.01;
const SCOPE_SETTLE_MS = 120;
const STEP_SMOOTH = 12; // camera catch-up rate after auto-step
const CROUCH_SPEED = 10; // eye height lerp rate
const FOOTSTEP_DIST = 2.2;
const SLOT_ORDER = ['primary', 'secondary', 'melee'];
const SEND_INTERVAL = 1000 / CLIENT_SEND_HZ;
// No movement inaccuracy when barely moving; full inaccuracy from walking speed up.
const STILL_SPEED = 1;

/** 0 when (nearly) still, rising linearly to 1 at full walking speed. */
export function movementFactor(speed) {
  return Math.min(1, Math.max(0, (speed - STILL_SPEED) / (PLAYER.walkSpeed - STILL_SPEED)));
}


export class LocalPlayer {
  /** viewTime(): server time of what this client currently draws, sent with shots for lag compensation. */
  constructor(map, send, viewTime = () => null) {
    this.map = map;
    this.send = send;
    this.viewTime = viewTime;
    this.body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, height: PLAYER.height, onGround: false };
    this.yaw = 0;
    this.pitch = 0;
    this.crouch = false;
    this.eye = PLAYER.eyeHeight;
    this.stepOffset = 0;
    this.alive = false;
    this.hp = 0;
    this.spawnSeq = 0;
    this.protectedUntil = 0;
    this.weapons = [];
    this.states = new Map();
    this.active = null;
    this.previous = null;
    this.level = 0;
    this.adsSince = 0;
    this.aimHeld = false;
    this.zoomIndex = 0;
    this.moveFactor = 0;
    this.lastSendAt = 0;
    this.stride = 0;
    this.spawnedAt = 0;
    this.firedSinceSpawn = false;
  }

  get weaponState() {
    return this.states.get(this.active) ?? null;
  }

  get weapon() {
    return this.active ? WEAPONS[this.active] : null;
  }

  /** 'rifle', 'sniper' or null for the active weapon. */
  get scopeKind() {
    return this.weapon?.scopeType ?? null;
  }

  /** Looking through a scope (after holding aim long enough to settle). */
  scoped(now) {
    return !!this.scopeKind && this.alive && this.adsSince > 0 && now - this.adsSince >= SCOPE_SETTLE_MS;
  }

  /** Sniper accuracy only applies once scoped in (rifle scopes use normal aim-down-sights spread). */
  scopeReady(now) {
    return !!this.weapon?.scope && this.scoped(now);
  }

  /** Camera magnification right now; `aiming` false gives the hip value. */
  zoom(now, aiming = this.adsSince > 0) {
    const w = this.weapon;
    if (!this.alive || !aiming || !w || this.weaponState?.melee) return 1;
    if (this.scopeKind) return this.scoped(now) ? w.zoomLevels[this.zoomIndex % w.zoomLevels.length] : 1;
    return w.adsZoom;
  }

  /** Mouse wheel while scoped: next zoom level. Returns true when the wheel was used for zooming. */
  cycleZoom() {
    const levels = this.weapon?.zoomLevels;
    // Gate on aim intent, not adsSince: the bolt cycle clears adsSince for a frame while aim is still held.
    if (!this.scopeKind || !this.aimHeld || !levels) return false;
    // Single-level scopes still swallow the wheel, so a scroll never swaps guns mid-aim.
    this.zoomIndex = (this.zoomIndex + 1) % levels.length;
    return true;
  }

  eyePosition() {
    return [this.body.x, this.body.y + this.eye - this.stepOffset, this.body.z];
  }

  viewPitch() {
    const ws = this.weaponState;
    return Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch + (ws ? ws.recoilPitch : 0)));
  }

  viewYaw() {
    const ws = this.weaponState;
    return this.yaw + (ws ? ws.recoilYaw : 0);
  }

  // ---------- server messages ----------

  applySpawn(msg, now) {
    const [x, y, z] = msg.pos;
    Object.assign(this.body, { x, y, z, vx: 0, vy: 0, vz: 0, height: PLAYER.height, onGround: true });
    this.yaw = msg.yaw;
    this.pitch = 0;
    this.crouch = false;
    this.eye = PLAYER.eyeHeight;
    this.stepOffset = 0;
    this.alive = true;
    this.hp = msg.hp;
    this.spawnSeq = msg.spawn_seq;
    this.protectedUntil = now + msg.protected_ms;
    this.spawnedAt = now;
    this.firedSinceSpawn = false;
    this.#setWeapons(msg, now);
  }

  applyEquip(msg, now) {
    this.#setWeapons(msg, now);
  }

  #setWeapons(msg, now) {
    this.level = msg.level ?? this.level;
    this.weapons = [...msg.weapons].sort((a, b) => SLOT_ORDER.indexOf(WEAPONS[a].slot) - SLOT_ORDER.indexOf(WEAPONS[b].slot));
    this.states = new Map(this.weapons.map((id) => [id, new WeaponState(WEAPONS[id], msg.ammo[id], now)]));
    this.active = msg.active_weapon;
    this.previous = this.weapons.find((w) => w !== this.active) ?? null;
    this.#clearScope();
  }

  applyCorrection(msg) {
    if (msg.spawn_seq !== this.spawnSeq) return;
    const [x, y, z] = msg.pos;
    Object.assign(this.body, { x, y, z, vx: 0, vy: 0, vz: 0 });
  }

  applyAmmo(msg, now) {
    const ws = this.states.get(msg.weapon);
    if (!ws) return;
    if (msg.reloading_ms > 0) {
      // The server is mid-reload (possibly a resync): match its remaining time.
      ws.reloadEndsAt = now + msg.reloading_ms;
      ws.reloadStartedAt = ws.reloadEndsAt - ws.weapon.reloadMs;
      return;
    }
    ws.mag = msg.mag;
    ws.reserve = msg.reserve;
    ws.reloadEndsAt = 0;
  }

  die() {
    this.alive = false;
    this.#clearScope();
    for (const ws of this.states.values()) ws.cancelReload();
  }

  // ---------- per-frame ----------

  look(dx, dy, sensitivity, zoom) {
    const k = (BASE_SENS * sensitivity) / zoom;
    this.yaw -= dx * k;
    this.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.pitch - dy * k));
  }

  switchTo(id, now) {
    if (!this.alive || !this.states.has(id) || id === this.active) return false;
    this.weaponState?.cancelReload();
    this.previous = this.active;
    this.active = id;
    this.states.get(id).drawEndsAt = now + WEAPONS[id].drawMs;
    this.#clearScope();
    this.send({ type: MSG.SWITCH_WEAPON, weapon: id });
    return true;
  }

  switchSlot(slot, now) {
    const id = this.weapons.find((w) => WEAPONS[w].slot === slot);
    return id ? this.switchTo(id, now) : false;
  }

  cycle(dir, now) {
    if (this.weapons.length < 2) return false;
    const i = this.weapons.indexOf(this.active);
    return this.switchTo(this.weapons[(i + dir + this.weapons.length) % this.weapons.length], now);
  }

  switchLast(now) {
    return this.previous ? this.switchTo(this.previous, now) : false;
  }

  reload(now) {
    const ws = this.weaponState;
    if (!this.alive || !ws || !ws.startReload(now)) return false;
    this.#clearScope();
    this.send({ type: MSG.RELOAD });
    return true;
  }

  /**
   * controls: { forward, back, left, right, jump, crouch, fire, aim } booleans (all false while menus are open).
   * Returns events for audio/visuals: { shots: [...], footstep, landed, jumped, dry }.
   */
  update(dt, now, controls) {
    const events = { shots: [], footstep: false, landed: false, jumped: false, dry: false };
    if (!this.alive) return events;
    const ws = this.weaponState;
    const weapon = this.weapon;
    const b = this.body;

    // Crouch (can only stand up if there is headroom)
    if (controls.crouch) this.crouch = true;
    else if (this.crouch && canStand(this.map, b)) this.crouch = false;
    b.height = this.crouch ? PLAYER.crouchHeight : PLAYER.height;
    const targetEye = eyeHeight(this.crouch);
    this.eye += (targetEye - this.eye) * Math.min(1, CROUCH_SPEED * dt);

    // Aim
    const aimHeld = !!(controls.aim && weapon && !ws.melee && !ws.reloading);
    if (aimHeld && this.adsSince === 0) this.adsSince = now;
    if (!aimHeld) this.#clearScope();
    this.aimHeld = aimHeld;
    const ads = this.adsSince > 0;

    // Movement
    let wx = 0;
    let wz = 0;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    if (controls.forward) { wx += fx; wz += fz; }
    if (controls.back) { wx -= fx; wz -= fz; }
    if (controls.right) { wx -= fz; wz += fx; }
    if (controls.left) { wx += fz; wz -= fx; }
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }
    let speed = PLAYER.walkSpeed * (weapon ? weapon.speedMult : 1);
    if (this.crouch) speed *= PLAYER.crouchSpeedMult;
    if (ads) speed *= PLAYER.adsSpeedMult;

    const wasGrounded = b.onGround;
    if (b.onGround) {
      if (controls.jump) {
        b.vy = PLAYER.jumpVelocity;
        b.onGround = false;
        events.jumped = true;
        // Keep momentum on the jump frame so bunny-hopping preserves speed.
        accelerate(b, wx, wz, wl > 0 ? speed : 0, PLAYER.airAccel, dt);
      } else {
        applyFriction(b, dt);
        if (wl > 0) accelerate(b, wx, wz, speed, PLAYER.groundAccel, dt);
      }
    } else if (wl > 0) {
      accelerate(b, wx, wz, speed, PLAYER.airAccel, dt);
    }
    const flat = Math.hypot(b.vx, b.vz);
    if (flat > PLAYER.maxAirSpeed) {
      b.vx *= PLAYER.maxAirSpeed / flat;
      b.vz *= PLAYER.maxAirSpeed / flat;
    }
    b.vy -= PLAYER.gravity * dt;
    const stepped = moveBody(this.map, b, dt);
    if (stepped > 0) this.stepOffset += stepped;
    this.stepOffset = Math.max(0, this.stepOffset - this.stepOffset * Math.min(1, STEP_SMOOTH * dt) - 0.001);
    if (!wasGrounded && b.onGround) events.landed = true;

    const hSpeed = Math.hypot(b.vx, b.vz);
    this.moveFactor = movementFactor(hSpeed);
    if (b.onGround && hSpeed > 1) {
      this.stride += hSpeed * dt;
      if (this.stride >= FOOTSTEP_DIST && !this.crouch) {
        this.stride = 0;
        events.footstep = true;
      }
    }

    // Weapon
    if (ws) {
      ws.update(now, dt);
      const heavy = ws.melee && controls.aim && !controls.fire;
      const trigger = ws.melee ? controls.fire || controls.aim : controls.fire;
      const freshPress = trigger && !ws.triggerWasDown;
      if (ws.wantsFire(trigger, now, heavy)) {
        events.shots.push(this.#fire(now, heavy, { moving: this.moveFactor, airborne: !b.onGround, ads, scopeReady: this.scopeReady(now) }));
        if (!ws.melee && ws.mag === 0) this.reload(now);
      } else if (trigger && !ws.melee && ws.mag === 0 && !ws.reloading) {
        if (ws.reserve > 0) this.reload(now);
        else if (freshPress) events.dry = true;
      }
    }

    if (now - this.lastSendAt >= SEND_INTERVAL) {
      this.lastSendAt = now;
      this.send({
        type: MSG.STATE, spawn_seq: this.spawnSeq,
        pos: [round3(b.x), round3(b.y), round3(b.z)], yaw: round3(this.yaw), pitch: round3(this.pitch),
        crouch: this.crouch, on_ground: b.onGround, ads,
      });
    }
    return events;
  }

  #clearScope() {
    this.adsSince = 0;
    this.aimHeld = false;
    this.zoomIndex = 0;
  }

  #fire(now, heavy, conditions) {
    const ws = this.weaponState;
    const yaw = this.viewYaw();
    const pitch = this.viewPitch();
    const forward = viewDir(yaw, pitch);
    const dirs = ws.pelletDirs(forward, ws.spread({ ...conditions, crouch: this.crouch }));
    const origin = this.eyePosition().map(round3);
    ws.fire(now);
    this.firedSinceSpawn = true;
    if (this.weapon.scope) this.adsSince = 0; // bolt-action: unscope after the shot, like the classics
    this.protectedUntil = 0;
    const msg = { type: MSG.SHOOT, weapon: this.active, origin, dirs, yaw, pitch, heavy };
    const viewTime = this.viewTime();
    if (Number.isFinite(viewTime)) msg.view_time = Math.round(viewTime);
    this.send(msg);
    return { weapon: this.active, origin, dirs, heavy };
  }
}
