import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateMove, newMoveBudget, MOVE_CAP } from '../server/movement.js';
import { BLOCK } from '../shared/map.js';
import { PLAYER } from '../shared/constants.js';
import { flatMap } from './helpers.js';

const m = flatMap();
const at = (x, y, z, crouch = false) => ({ x, y, z, crouch });

test('accepts normal walking', () => {
  const r = validateMove(m, at(5, 1, 5), at(5 + PLAYER.walkSpeed / 30, 1, 5), 1 / 30);
  assert.equal(r.ok, true);
});

test('accepts bunny-hop speed above walk speed', () => {
  const r = validateMove(m, at(5, 1, 5), at(5 + (PLAYER.walkSpeed * 1.4) / 30, 1.2, 5), 1 / 30);
  assert.equal(r.ok, true);
});

test('accepts stepping up one block', () => {
  const r = validateMove(m, at(5, 1, 5), at(5.2, 2, 5), 1 / 30);
  assert.equal(r.ok, true);
});

test('rejects a teleport', () => {
  const r = validateMove(m, at(5, 1, 5), at(14, 1, 14), 1 / 30);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'too_fast');
});

test('rejects flying straight up', () => {
  const r = validateMove(m, at(5, 1, 5), at(5, 6, 5), 1 / 30);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'too_fast');
});

test('rejects ending inside a solid block', () => {
  const walled = flatMap();
  walled.set(6, 1, 5, BLOCK.STONE);
  walled.set(6, 2, 5, BLOCK.STONE);
  const r = validateMove(walled, at(5.6, 1, 5.5), at(6.5, 1, 5.5), 1 / 30);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'solid');
});

test('rejects non-finite positions', () => {
  assert.equal(validateMove(m, at(5, 1, 5), at(NaN, 1, 5), 1 / 30).ok, false);
});

test('a long gap between packets allows proportionally more distance', () => {
  assert.equal(validateMove(m, at(2, 1, 2), at(2 + PLAYER.walkSpeed * 0.5, 1, 2), 0.5).ok, true);
});

test('rejects passing through a wall even when the landing spot is free', () => {
  const walled = flatMap();
  for (let y = 1; y <= 3; y++) for (let z = 3; z <= 8; z++) walled.set(6, y, z, BLOCK.STONE);
  const r = validateMove(walled, at(5.5, 1, 5.5), at(7.5, 1, 5.5), 0.25);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'solid');
});

test('the movement budget refills with time and is capped', () => {
  const b0 = newMoveBudget();
  const r1 = validateMove(m, at(2, 1, 2), at(4, 1, 2), 0.033, b0);
  assert.equal(r1.ok, true);
  // Spending it all leaves too little for another big jump right away.
  const r2 = validateMove(m, at(4, 1, 2), at(4 + r1.budget.h + 0.5, 1, 2), 0.001, r1.budget);
  assert.equal(r2.ok, false);
  // A long silence does not bank unlimited distance.
  const r3 = validateMove(m, at(1.5, 1, 2), at(14.5, 1, 2), 5, newMoveBudget());
  assert.equal(r3.ok, false);
});

test('a full second of top bunny-hop speed sent at 30 Hz is never rejected', () => {
  const m = flatMap(64, 10, 64);
  let budget = newMoveBudget();
  let prev = at(2, 1, 32);
  for (let i = 0; i < 30; i++) {
    const next = at(prev.x + PLAYER.maxAirSpeed / 30, 1, 32);
    const r = validateMove(m, prev, next, 1 / 30, budget);
    assert.ok(r.ok, `step ${i}: ${r.reason}`);
    budget = r.budget;
    prev = next;
  }
});

test('a Wi-Fi stall followed by a burst of queued moves at legal speed is accepted', () => {
  const m = flatMap(64, 10, 64);
  let budget = newMoveBudget();
  let prev = at(2, 1, 32);
  // Normal play, then 500 ms of silence, then 15 queued 33 ms moves arriving 1 ms apart.
  let r = validateMove(m, prev, at(2.4, 1, 32), 1 / 30, budget);
  budget = r.budget;
  prev = at(2.4, 1, 32);
  for (let i = 0; i < 15; i++) {
    const next = at(prev.x + PLAYER.maxAirSpeed / 30, 1, 32);
    r = validateMove(m, prev, next, i === 0 ? 0.5 : 0.001, budget);
    assert.ok(r.ok, `burst move ${i}: ${r.reason}`);
    budget = r.budget;
    prev = next;
  }
});

test('standing still banks extra horizontal distance for Wi-Fi stalls, but not extra climb or drop', () => {
  const m = flatMap(64, 30, 64);
  // Vertical banks stay small: an idle player cannot rise more than about one jump plus a step in one move.
  assert.ok(MOVE_CAP.up < PLAYER.jumpVelocity * 0.25 * 1.2 + PLAYER.stepHeight + 0.6, `up cap ${MOVE_CAP.up}`);
  assert.ok(MOVE_CAP.down < 11, `down cap ${MOVE_CAP.down}`);
  assert.ok(MOVE_CAP.h > 8, `horizontal cap ${MOVE_CAP.h}`);
  const r = validateMove(m, at(30, 1, 30), at(30, 6, 30), 5, newMoveBudget());
  assert.equal(r.ok, false);
});
