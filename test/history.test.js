import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PositionHistory } from '../server/history.js';

test('interpolates the position between two recorded samples', () => {
  const h = new PositionHistory();
  h.record(1000, { x: 0, y: 1, z: 0, crouch: false });
  h.record(1100, { x: 2, y: 1, z: 4, crouch: true });
  const p = h.at(1050);
  assert.deepEqual([p.x, p.y, p.z], [1, 1, 2]);
});

test('clamps to the oldest and newest samples', () => {
  const h = new PositionHistory();
  h.record(1000, { x: 0, y: 1, z: 0, crouch: false });
  h.record(1100, { x: 2, y: 1, z: 0, crouch: false });
  assert.equal(h.at(500).x, 0);
  assert.equal(h.at(5000).x, 2);
});

test('forgets samples older than the window and can be cleared on respawn', () => {
  const h = new PositionHistory(1000);
  for (let t = 0; t <= 3000; t += 100) h.record(t, { x: t, y: 1, z: 0, crouch: false });
  assert.ok(h.samples.length <= 12);
  assert.equal(h.at(0).x, 2000);
  h.clear();
  assert.equal(h.at(0), null);
});

test('after a gap longer than the window only the new sample remains, so a respawn can never rewind to the corpse', () => {
  const h = new PositionHistory(1000);
  h.record(0, { x: 15, y: 1, z: 20, crouch: false }); // died here
  h.record(2500, { x: 34, y: 1, z: 34, crouch: false }); // respawned 2.5 s later
  assert.equal(h.samples.length, 1);
  assert.equal(h.at(2200).x, 34);
});
