import { isMelee } from '../../shared/weapons.js';

const CROUCH_SPREAD_MULT = 0.7;
// Negev-style weapons tighten while firing; never below this floor.
const MIN_SPREAD = 0.004;

/** Client-side prediction of one weapon. The server re-checks ammo and fire rate. */
export class WeaponState {
  constructor(weapon, ammo, now) {
    this.weapon = weapon;
    this.mag = ammo.mag;
    this.reserve = ammo.reserve;
    this.drawEndsAt = now + weapon.drawMs;
    this.reloadEndsAt = 0;
    this.reloadStartedAt = 0;
    this.lastShotAt = -Infinity;
    this.bloom = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.triggerWasDown = false;
  }

  get melee() {
    return isMelee(this.weapon);
  }

  get reloading() {
    return this.reloadEndsAt > 0;
  }

  reloadProgress(now) {
    if (!this.reloading) return 0;
    return Math.min(1, (now - this.reloadStartedAt) / this.weapon.reloadMs);
  }

  interval(heavy = false) {
    const rpm = heavy && this.weapon.heavyRpm ? this.weapon.heavyRpm : this.weapon.rpm;
    return 60000 / rpm;
  }

  canFire(now, heavy = false) {
    if (now < this.drawEndsAt || this.reloading) return false;
    if (!this.melee && this.mag <= 0) return false;
    return now - this.lastShotAt >= this.interval(heavy);
  }

  /** Edge-detects the trigger: semi-automatic weapons fire once per press. */
  wantsFire(down, now, heavy = false) {
    const fresh = down && !this.triggerWasDown;
    this.triggerWasDown = down;
    if (!down) return false;
    if (!this.weapon.auto && !fresh) return false;
    return this.canFire(now, heavy);
  }

  fire(now, rng = Math.random) {
    const w = this.weapon;
    this.lastShotAt = now;
    if (!this.melee) this.mag--;
    const floor = Math.min(0, MIN_SPREAD - w.spread);
    this.bloom = Math.max(floor, Math.min(w.bloomMax, this.bloom + w.bloomPerShot));
    this.recoilPitch += w.recoil;
    this.recoilYaw += (rng() - 0.5) * 2 * w.recoilHoriz;
  }

  startReload(now) {
    const w = this.weapon;
    if (this.melee || this.reloading || this.mag >= w.mag || this.reserve <= 0) return false;
    this.reloadStartedAt = now;
    this.reloadEndsAt = now + w.reloadMs;
    return true;
  }

  cancelReload() {
    this.reloadEndsAt = 0;
  }

  update(now, dt) {
    const w = this.weapon;
    if (this.reloading && now >= this.reloadEndsAt) {
      const take = Math.min(w.mag - this.mag, this.reserve);
      this.mag += take;
      this.reserve -= take;
      this.reloadEndsAt = 0;
    }
    const step = w.bloomRecover * dt;
    this.bloom = this.bloom > 0 ? Math.max(0, this.bloom - step) : Math.min(0, this.bloom + step);
    const decay = Math.exp(-w.recoilRecover * dt);
    this.recoilPitch *= decay;
    this.recoilYaw *= decay;
  }

  /** Cone half-angle in radians for the next shot. */
  spread({ moving = 0, airborne = false, crouch = false, ads = false, scopeReady = false } = {}) {
    const w = this.weapon;
    const scoped = w.scope && ads && scopeReady;
    let s = w.scope && !scoped ? Math.max(w.unscopedSpread, w.spread) : w.spread;
    s += this.bloom;
    // `moving` is the 0–1 movement factor from speed (see movementFactor).
    s += w.moveSpread * moving;
    if (airborne) s += w.airSpread;
    if (crouch) s *= CROUCH_SPREAD_MULT;
    if (ads && !w.scope) s *= w.adsSpreadMult;
    return Math.max(0, s);
  }

  /** One unit direction per pellet, uniformly inside a cone around `forward`. */
  pelletDirs(forward, spreadAngle, rng = Math.random) {
    const [fx, fy, fz] = forward;
    // Orthonormal basis around forward.
    const up = Math.abs(fy) > 0.99 ? [1, 0, 0] : [0, 1, 0];
    let rx = fy * up[2] - fz * up[1];
    let ry = fz * up[0] - fx * up[2];
    let rz = fx * up[1] - fy * up[0];
    const rl = Math.hypot(rx, ry, rz);
    rx /= rl; ry /= rl; rz /= rl;
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    const dirs = [];
    for (let i = 0; i < this.weapon.pellets; i++) {
      const theta = spreadAngle * Math.sqrt(rng());
      const phi = rng() * Math.PI * 2;
      const st = Math.sin(theta);
      const a = st * Math.cos(phi);
      const b = st * Math.sin(phi);
      const c = Math.cos(theta);
      const d = [fx * c + rx * a + ux * b, fy * c + ry * a + uy * b, fz * c + rz * a + uz * b];
      const l = Math.hypot(...d);
      dirs.push([d[0] / l, d[1] / l, d[2] / l]);
    }
    return dirs;
  }
}
