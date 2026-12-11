import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeSnapshotPlayer, decodeSnapshotPlayer, FLAGS, MSG } from '../shared/protocol.js';

test('snapshot player encodes and decodes losslessly (to 3 decimals)', () => {
  const p = {
    id: 7, x: 12.34567, y: 3, z: -0.0004, yaw: 1.23456, pitch: -0.5,
    crouch: true, alive: true, onGround: false, protected: true, ads: false, weapon: 'awp',
  };
  const out = decodeSnapshotPlayer(encodeSnapshotPlayer(p));
  assert.equal(out.id, 7);
  assert.equal(out.x, 12.346);
  assert.equal(out.z, 0);
  assert.equal(out.yaw, 1.235);
  assert.equal(out.weapon, 'awp');
  assert.deepEqual(
    [out.crouch, out.alive, out.onGround, out.protected, out.ads],
    [true, true, false, true, false],
  );
});

test('flags are distinct bits', () => {
  const values = Object.values(FLAGS);
  assert.equal(new Set(values).size, values.length);
  for (const v of values) assert.equal(v & (v - 1), 0);
});

test('message names use snake_case and are unique', () => {
  const names = Object.values(MSG);
  assert.equal(new Set(names).size, names.length);
  for (const n of names) assert.match(n, /^[a-z]+(_[a-z]+)*$/);
});
