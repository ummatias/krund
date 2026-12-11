import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateShot, resolveShot, viewDir } from '../server/combat.js';
import { WEAPONS, fullAmmo } from '../shared/weapons.js';
import { PLAYER } from '../shared/constants.js';
import { BLOCK } from '../shared/map.js';
import { flatMap } from './helpers.js';

// Shooter at x=2.5 looking down +x (yaw = -PI/2 faces +x in our convention).
const YAW_PLUS_X = -Math.PI / 2;

function shooter(overrides = {}) {
  return {
    id: 1, alive: true, x: 2.5, y: 1, z: 5.5, crouch: false,
    weapons: ['ak47', 'usps', 'knife'], activeWeapon: 'ak47',
    ammo: fullAmmo(['ak47', 'usps', 'knife']),
    reloadEndsAt: 0, drawEndsAt: 0, lastShotAt: 0,
    ...overrides,
  };
}

function shot(overrides = {}) {
  const eye = [2.5, 1 + PLAYER.eyeHeight, 5.5];
  return { weapon: 'ak47', origin: eye, dirs: [viewDir(YAW_PLUS_X, 0)], yaw: YAW_PLUS_X, pitch: 0, heavy: false, ...overrides };
}

test('viewDir yaw -PI/2 points along +x', () => {
  const d = viewDir(YAW_PLUS_X, 0);
  assert.ok(Math.abs(d[0] - 1) < 1e-9 && Math.abs(d[2]) < 1e-9);
});

test('valid shot passes', () => {
  assert.deepEqual(validateShot(shooter(), shot(), 10_000), { ok: true });
});

test('rejects dead shooter, wrong weapon, unowned weapon', () => {
  assert.equal(validateShot(shooter({ alive: false }), shot(), 10_000).reason, 'dead');
  assert.equal(validateShot(shooter(), shot({ weapon: 'usps' }), 10_000).reason, 'not_active');
  assert.equal(validateShot(shooter({ activeWeapon: 'awp' }), shot({ weapon: 'awp' }), 10_000).reason, 'not_owned');
});

test('rejects firing faster than the weapon rpm', () => {
  const interval = 60000 / WEAPONS.ak47.rpm;
  const s = shooter({ lastShotAt: 10_000 });
  assert.equal(validateShot(s, shot(), 10_000 + interval * 0.5).reason, 'rate');
  assert.equal(validateShot(s, shot(), 10_000 + interval).ok, true);
});

test('rejects empty magazine and shooting while reloading or drawing', () => {
  const empty = shooter();
  empty.ammo.ak47.mag = 0;
  assert.equal(validateShot(empty, shot(), 10_000).reason, 'empty');
  assert.equal(validateShot(shooter({ reloadEndsAt: 20_000 }), shot(), 10_000).reason, 'busy');
  assert.equal(validateShot(shooter({ drawEndsAt: 20_000 }), shot(), 10_000).reason, 'busy');
});

test('knife never runs out of ammo', () => {
  const s = shooter({ activeWeapon: 'knife' });
  assert.equal(validateShot(s, shot({ weapon: 'knife' }), 10_000).ok, true);
});

test('rejects too many pellets, bad vectors, origin far from eye, off-view directions', () => {
  assert.equal(validateShot(shooter(), shot({ dirs: [viewDir(YAW_PLUS_X, 0), viewDir(YAW_PLUS_X, 0)] }), 10_000).reason, 'pellets');
  assert.equal(validateShot(shooter(), shot({ dirs: [[5, 0, 0]] }), 10_000).reason, 'bad_dir');
  assert.equal(validateShot(shooter(), shot({ origin: [9, 3, 5] }), 10_000).reason, 'origin');
  assert.equal(validateShot(shooter(), shot({ dirs: [viewDir(0, 0)] }), 10_000).reason, 'off_view');
});

test('shotgun allows its pellet count', () => {
  const s = shooter({ weapons: ['nova', 'knife'], activeWeapon: 'nova', ammo: fullAmmo(['nova', 'knife']) });
  const dirs = Array.from({ length: WEAPONS.nova.pellets }, () => viewDir(YAW_PLUS_X, 0));
  assert.equal(validateShot(s, shot({ weapon: 'nova', dirs }), 10_000).ok, true);
});

// --- resolveShot ---

const victim = (o = {}) => ({ id: 2, alive: true, x: 12.5, y: 1, z: 5.5, crouch: false, ...o });

test('headshot multiplies damage', () => {
  const m = flatMap(32);
  const origin = [2.5, 1 + PLAYER.height - 0.2, 5.5];
  const r = resolveShot(m, [victim()], 1, WEAPONS.ak47, origin, [[1, 0, 0]], false);
  const hit = r.hits.get(2);
  assert.equal(hit.headshot, true);
  const expected = Math.round(WEAPONS.ak47.damage * WEAPONS.ak47.headMult * Math.pow(WEAPONS.ak47.falloffPer10, (12.5 - 0.25 - 2.5) / 10));
  assert.equal(hit.damage, expected);
});

test('damage falls off with distance', () => {
  const m = flatMap(64);
  const origin = [2.5, 2.1, 5.5];
  const near = resolveShot(m, [victim({ x: 6.5 })], 1, WEAPONS.ump45, origin, [[1, 0, 0]], false).hits.get(2).damage;
  const far = resolveShot(m, [victim({ x: 50.5 })], 1, WEAPONS.ump45, origin, [[1, 0, 0]], false).hits.get(2).damage;
  assert.ok(far < near, `${far} >= ${near}`);
});

test('walls stop bullets and produce a wall impact', () => {
  const m = flatMap(32);
  for (let y = 1; y <= 3; y++) m.set(7, y, 5, BLOCK.STONE);
  const r = resolveShot(m, [victim()], 1, WEAPONS.ak47, [2.5, 2.1, 5.5], [[1, 0, 0]], false);
  assert.equal(r.hits.size, 0);
  assert.equal(r.impacts[0][3], 1);
  assert.equal(r.impacts[0][0], 7);
});

test('shotgun pellets on one victim are summed', () => {
  const m = flatMap(32);
  const dirs = Array.from({ length: 3 }, () => [1, 0, 0]);
  const r = resolveShot(m, [victim({ x: 5.5 })], 1, WEAPONS.nova, [2.5, 2.1, 5.5], dirs, false);
  const one = resolveShot(m, [victim({ x: 5.5 })], 1, WEAPONS.nova, [2.5, 2.1, 5.5], [[1, 0, 0]], false);
  assert.equal(r.hits.get(2).damage, one.hits.get(2).damage * 3);
});

test('knife only reaches melee range; heavy stab does more', () => {
  const m = flatMap(32);
  const far = resolveShot(m, [victim({ x: 6.5 })], 1, WEAPONS.knife, [2.5, 2.1, 5.5], [[1, 0, 0]], false);
  assert.equal(far.hits.size, 0);
  const light = resolveShot(m, [victim({ x: 4 })], 1, WEAPONS.knife, [2.5, 2.1, 5.5], [[1, 0, 0]], false);
  const heavy = resolveShot(m, [victim({ x: 4 })], 1, WEAPONS.knife, [2.5, 2.1, 5.5], [[1, 0, 0]], true);
  assert.equal(light.hits.get(2).damage, WEAPONS.knife.damage);
  assert.equal(heavy.hits.get(2).damage, WEAPONS.knife.heavyDamage);
});

test('rejects a shot whose origin is on the far side of a wall from the eye', () => {
  const s = shooter();
  const walled = flatMap();
  walled.set(3, 2, 5, BLOCK.STONE);
  // Origin 1 block ahead, inside the 1.5 offset tolerance, but behind the wall block at x=3.
  const r = validateShot(s, shot({ origin: [3.9, 1 + PLAYER.eyeHeight, 5.5] }), 10_000, walled);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'origin');
});
