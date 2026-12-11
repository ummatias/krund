import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WeaponState } from '../client/js/weapon-state.js';
import { WEAPONS } from '../shared/weapons.js';

const make = (id, over = {}) => new WeaponState(WEAPONS[id], { mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve, ...over }, 0);

test('semi-auto needs a fresh press; auto keeps firing while held', () => {
  const pistol = make('usps');
  assert.equal(pistol.wantsFire(true, 1000), true);
  pistol.fire(1000);
  assert.equal(pistol.wantsFire(true, 2000), false, 'held trigger on semi');
  assert.equal(pistol.wantsFire(false, 2100), false);
  assert.equal(pistol.wantsFire(true, 2200), true);

  const rifle = make('ak47');
  assert.equal(rifle.wantsFire(true, 1000), true);
  rifle.fire(1000);
  assert.equal(rifle.wantsFire(true, 1000 + 60000 / WEAPONS.ak47.rpm), true);
});

test('fire rate is respected and firing uses ammo', () => {
  const w = make('ak47');
  w.fire(1000);
  assert.equal(w.mag, 29);
  assert.equal(w.canFire(1001), false);
});

test('cannot fire while drawing, reloading or empty; knife never empties', () => {
  const w = new WeaponState(WEAPONS.ak47, { mag: 30, reserve: 90 }, 1000);
  assert.equal(w.canFire(1100), false, 'still drawing');
  const empty = make('ak47', { mag: 0 });
  assert.equal(empty.canFire(5000), false);
  const knife = make('knife');
  knife.fire(1000);
  assert.equal(knife.mag, -1);
  assert.equal(knife.canFire(2000), true);
});

test('reload refills from reserve after reloadMs and cannot start when full', () => {
  const w = make('ak47', { mag: 5 });
  assert.equal(w.startReload(1000), true);
  assert.equal(w.canFire(1500), false);
  w.update(1000 + WEAPONS.ak47.reloadMs, 0.016);
  assert.equal(w.mag, 30);
  assert.equal(w.reserve, 65);
  assert.equal(make('ak47').startReload(1000), false);
  assert.equal(make('ak47', { mag: 3, reserve: 0 }).startReload(1000), false);
});

test('reload takes what is left in reserve', () => {
  const w = make('ak47', { mag: 10, reserve: 5 });
  w.startReload(0);
  w.update(WEAPONS.ak47.reloadMs, 0.016);
  assert.equal(w.mag, 15);
  assert.equal(w.reserve, 0);
});

test('spread grows when moving and airborne, shrinks when crouched or aiming', () => {
  const w = make('ak47');
  const still = w.spread({});
  assert.ok(w.spread({ moving: 1 }) > still);
  assert.ok(w.spread({ airborne: true }) > w.spread({ moving: 1 }));
  assert.ok(w.spread({ crouch: true }) < still);
  assert.ok(w.spread({ ads: true }) < still);
});

test('bloom builds up when firing and recovers over time', () => {
  const w = make('ak47');
  const base = w.spread({});
  for (let i = 0; i < 5; i++) w.fire(1000 + i * 100);
  assert.ok(w.spread({}) > base);
  for (let i = 0; i < 120; i++) w.update(2000 + i * 16, 1 / 60);
  assert.ok(Math.abs(w.spread({}) - base) < 1e-3);
});

test('recoil kicks pitch upward and recovers', () => {
  const w = make('ak47');
  w.fire(1000);
  assert.ok(w.recoilPitch > 0);
  for (let i = 0; i < 120; i++) w.update(1100 + i * 16, 1 / 60);
  assert.ok(w.recoilPitch < 1e-3);
});

test('scoped rifles are inaccurate unscoped and precise once the scope settles', () => {
  const awp = make('awp');
  const hip = awp.spread({});
  const scoped = awp.spread({ ads: true, scopeReady: true });
  assert.ok(scoped < hip / 5, `${scoped} vs ${hip}`);
});

test('spread directions stay within the cone and are unit length', () => {
  const w = make('nova');
  const dirs = w.pelletDirs([0, 0, -1], 0.1, () => 0.999);
  assert.equal(dirs.length, WEAPONS.nova.pellets);
  for (const d of dirs) {
    assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-9);
    assert.ok(Math.acos(-d[2]) <= 0.1 + 1e-9);
  }
});

test('movement inaccuracy grows smoothly with speed instead of switching on at a threshold', () => {
  const w = make('ak47');
  const at = (f) => w.spread({ moving: f });
  assert.equal(at(0), w.spread({}));
  assert.equal(at(1), w.spread({ moving: 1 }));
  assert.ok(at(0.25) > at(0) && at(0.5) > at(0.25) && at(1) > at(0.5));
  assert.ok(Math.abs(at(0.5) - (at(0) + at(1)) / 2) < 1e-12, 'linear in the movement factor');
});
