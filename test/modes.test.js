import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equipFor, applyKill, timeoutWinner, rankPlayers } from '../server/modes.js';
import { ARMS_RACE_ORDER } from '../shared/weapons.js';
import { MODES } from '../shared/constants.js';

const LAST = ARMS_RACE_ORDER.length - 1;
const p = (id, o = {}) => ({ id, kills: 0, deaths: 0, level: 0, loadout: { primary: 'awp', secondary: 'deagle' }, ...o });

test('deathmatch equips the chosen loadout plus knife', () => {
  assert.deepEqual(equipFor('deathmatch', p(1)), { weapons: ['awp', 'deagle', 'knife'], active: 'awp' });
});

test('arms race equips the level weapon plus knife; knife level is knife only', () => {
  assert.deepEqual(equipFor('armsrace', p(1, { level: 1 })), { weapons: ['ak47', 'knife'], active: 'ak47' });
  assert.deepEqual(equipFor('armsrace', p(1, { level: LAST })), { weapons: ['knife'], active: 'knife' });
});

test('kill counts kills and deaths', () => {
  const k = p(1);
  const v = p(2);
  applyKill('deathmatch', k, v, 'awp');
  assert.equal(k.kills, 1);
  assert.equal(v.deaths, 1);
});

test('deathmatch reaches the frag limit', () => {
  const k = p(1, { kills: MODES.deathmatch.fragLimit - 1 });
  assert.equal(applyKill('deathmatch', k, p(2), 'awp').win, true);
  assert.equal(applyKill('deathmatch', p(3), p(2), 'awp').win, false);
});

test('arms race promotes the killer one level', () => {
  const k = p(1, { level: 3 });
  const r = applyKill('armsrace', k, p(2), ARMS_RACE_ORDER[3]);
  assert.equal(k.level, 4);
  assert.equal(r.promoted, true);
  assert.equal(r.win, false);
});

test('arms race knife kill demotes the victim, floored at level 1', () => {
  const v = p(2, { level: 5 });
  const r = applyKill('armsrace', p(1, { level: 2 }), v, 'knife');
  assert.equal(v.level, 4);
  assert.equal(r.demoted, true);
  const floor = p(3, { level: 0 });
  applyKill('armsrace', p(1, { level: 2 }), floor, 'knife');
  assert.equal(floor.level, 0);
});

test('arms race knife kill on the final level wins', () => {
  const k = p(1, { level: LAST });
  const r = applyKill('armsrace', k, p(2, { level: 4 }), 'knife');
  assert.equal(r.win, true);
  assert.equal(k.level, LAST);
});

test('timeout winner: deathmatch most kills, arms race highest level then kills', () => {
  assert.equal(timeoutWinner('deathmatch', [p(1, { kills: 3 }), p(2, { kills: 5 })]).id, 2);
  assert.equal(timeoutWinner('armsrace', [p(1, { level: 6, kills: 2 }), p(2, { level: 6, kills: 9 }), p(3, { level: 4, kills: 20 })]).id, 2);
});

test('timeout with nobody scoring has no winner', () => {
  assert.equal(timeoutWinner('deathmatch', [p(1), p(2)]), null);
  assert.equal(timeoutWinner('armsrace', []), null);
});

test('ranking is stable and mode-aware', () => {
  const ranked = rankPlayers('armsrace', [p(1, { level: 2 }), p(2, { level: 5 }), p(3, { level: 2, kills: 4 })]);
  assert.deepEqual(ranked.map((x) => x.id), [2, 3, 1]);
});
