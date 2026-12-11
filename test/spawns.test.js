import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSpawn } from '../server/spawns.js';

const spawns = [[1, 3, 1], [50, 3, 50], [25, 3, 25]];

test('picks the spawn farthest from living enemies', () => {
  const enemies = [{ x: 2, y: 3, z: 2, alive: true }];
  assert.deepEqual(pickSpawn(spawns, enemies, () => 0), [50, 3, 50]);
});

test('ignores dead enemies', () => {
  const enemies = [{ x: 49, y: 3, z: 49, alive: false }, { x: 2, y: 3, z: 2, alive: true }];
  assert.deepEqual(pickSpawn(spawns, enemies, () => 0), [50, 3, 50]);
});

test('with no enemies it picks randomly via rng', () => {
  assert.deepEqual(pickSpawn(spawns, [], () => 0), [1, 3, 1]);
  assert.deepEqual(pickSpawn(spawns, [], () => 0.99), [25, 3, 25]);
});

test('returns a copy so callers cannot mutate the spawn table', () => {
  const s = pickSpawn(spawns, [], () => 0);
  s[0] = 999;
  assert.equal(spawns[0][0], 1);
});
