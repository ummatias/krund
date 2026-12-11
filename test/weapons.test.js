import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WEAPONS, ARMS_RACE_ORDER, DM_PRIMARIES, DM_SECONDARIES, DEFAULT_LOADOUT,
  WEAPON_INDEX, WEAPON_BY_INDEX, falloffDamage,
} from '../shared/weapons.js';
import { PLAYER_COLORS, MAX_PLAYERS } from '../shared/constants.js';

const NUMERIC = ['damage', 'headMult', 'legMult', 'rpm', 'mag', 'reserve', 'reloadMs', 'drawMs', 'spread',
  'moveSpread', 'airSpread', 'recoil', 'falloffPer10', 'maxRange', 'speedMult', 'adsZoom', 'pellets'];

test('every referenced weapon id exists', () => {
  for (const id of [...ARMS_RACE_ORDER, ...DM_PRIMARIES, ...DM_SECONDARIES, DEFAULT_LOADOUT.primary, DEFAULT_LOADOUT.secondary]) {
    assert.ok(WEAPONS[id], `missing weapon ${id}`);
  }
});

test('arms race ladder has 18 levels and ends with the knife', () => {
  assert.equal(ARMS_RACE_ORDER.length, 18);
  assert.equal(ARMS_RACE_ORDER.at(-1), 'knife');
});

test('every weapon has finite numeric stats (JSON-safe)', () => {
  for (const w of Object.values(WEAPONS)) {
    for (const k of NUMERIC) {
      assert.equal(typeof w[k], 'number', `${w.id}.${k}`);
      assert.ok(Number.isFinite(w[k]), `${w.id}.${k} is not finite`);
    }
    assert.deepEqual(JSON.parse(JSON.stringify(w)), w, `${w.id} round-trips through JSON`);
  }
});

test('slots match the deathmatch lists', () => {
  for (const id of DM_PRIMARIES) assert.equal(WEAPONS[id].slot, 'primary', id);
  for (const id of DM_SECONDARIES) assert.equal(WEAPONS[id].slot, 'secondary', id);
});

test('weapon index round-trips', () => {
  for (const id of Object.keys(WEAPONS)) assert.equal(WEAPON_BY_INDEX[WEAPON_INDEX[id]], id);
});

test('falloff never increases damage with distance', () => {
  for (const w of Object.values(WEAPONS)) {
    assert.ok(falloffDamage(w, w.damage, 50) <= falloffDamage(w, w.damage, 10));
  }
});

test('player colours cover the max player count', () => {
  assert.equal(PLAYER_COLORS.length, MAX_PLAYERS);
  assert.equal(PLAYER_COLORS[0], '#ff7a5c');
});

test('AUG and SG 553 have low-power rifle scopes; SSG 08 and AWP have two-level sniper scopes', () => {
  for (const id of ['aug', 'sg553']) {
    assert.equal(WEAPONS[id].scopeType, 'rifle', id);
    assert.deepEqual(WEAPONS[id].zoomLevels, [2], id);
  }
  assert.deepEqual(WEAPONS.ssg08.zoomLevels, [4, 8]);
  assert.deepEqual(WEAPONS.awp.zoomLevels, [4.5, 10]);
  for (const id of ['ssg08', 'awp']) assert.equal(WEAPONS[id].scopeType, 'sniper', id);
  for (const w of Object.values(WEAPONS)) {
    if (!['aug', 'sg553', 'ssg08', 'awp'].includes(w.id)) assert.equal(w.scopeType, null, w.id);
  }
});
