import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raycastVoxels, traceShot, hitboxes } from '../shared/raycast.js';
import { BLOCK } from '../shared/map.js';
import { PLAYER } from '../shared/constants.js';
import { flatMap } from './helpers.js';

test('voxel ray hits the expected block with the facing normal', () => {
  const m = flatMap();
  m.set(10, 2, 5, BLOCK.STONE);
  const r = raycastVoxels(m, 2.5, 2.5, 5.5, 1, 0, 0, 50);
  assert.equal(r.hit, true);
  assert.deepEqual(r.block, [10, 2, 5]);
  assert.deepEqual(r.normal, [-1, 0, 0]);
  assert.ok(Math.abs(r.dist - 7.5) < 1e-9);
});

test('voxel ray that misses returns maxDist', () => {
  const m = flatMap();
  const r = raycastVoxels(m, 2.5, 5, 5.5, 0, 1, 0, 3);
  assert.equal(r.hit, false);
  assert.equal(r.dist, 3);
});

test('ray down hits the floor from above', () => {
  const m = flatMap();
  const r = raycastVoxels(m, 3.5, 5, 3.5, 0, -1, 0, 20);
  assert.deepEqual(r.block, [3, 0, 3]);
  assert.deepEqual(r.normal, [0, 1, 0]);
});

const target = { id: 2, x: 10.5, y: 1, z: 5.5, crouch: false, alive: true };

test('shots classify head, body and legs', () => {
  const m = flatMap();
  const eye = (h) => [2.5, h, 5.5];
  const at = (h) => traceShot(m, [target], 1, eye(h), [1, 0, 0], 100);
  assert.equal(at(1 + PLAYER.height - 0.2).part, 'head');
  assert.equal(at(1 + 1.1).part, 'body');
  assert.equal(at(1 + 0.3).part, 'legs');
  assert.equal(at(1 + 0.3).playerId, 2);
});

test('walls block shots at players behind them', () => {
  const m = flatMap();
  for (let y = 1; y <= 3; y++) m.set(7, y, 5, BLOCK.STONE);
  const r = traceShot(m, [target], 1, [2.5, 2.2, 5.5], [1, 0, 0], 100);
  assert.equal(r.playerId, null);
  assert.ok(r.wall.hit);
});

test('dead players and the shooter are ignored', () => {
  const m = flatMap();
  const dead = { ...target, alive: false };
  assert.equal(traceShot(m, [dead], 1, [2.5, 2.2, 5.5], [1, 0, 0], 100).playerId, null);
  assert.equal(traceShot(m, [target], 2, [2.5, 2.2, 5.5], [1, 0, 0], 100).playerId, null);
});

test('crouching lowers the head hitbox', () => {
  const stand = hitboxes(target)[0].box;
  const crouch = hitboxes({ ...target, crouch: true })[0].box;
  assert.ok(crouch[4] < stand[4]);
  assert.ok(Math.abs(stand[4] - crouch[4] - (PLAYER.height - PLAYER.crouchHeight)) < 1e-9);
});
