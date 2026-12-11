import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SnapshotBuffer, lerpAngle } from '../client/js/interp.js';

test('lerpAngle takes the short way around', () => {
  const a = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(a) - Math.PI) < 1e-9);
  assert.equal(lerpAngle(0, 1, 0.25), 0.25);
});

test('samples between the two surrounding snapshots', () => {
  const b = new SnapshotBuffer();
  b.push(1000, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  b.push(1050, { x: 1, y: 0, z: 0, yaw: 1, pitch: 0 });
  b.push(1100, { x: 2, y: 0, z: 0, yaw: 2, pitch: 0 });
  const s = b.sample(1075);
  assert.equal(s.x, 1.5);
  assert.equal(s.yaw, 1.5);
});

test('clamps to the newest snapshot when render time runs ahead, oldest when behind', () => {
  const b = new SnapshotBuffer();
  b.push(1000, { x: 1, y: 0, z: 0, yaw: 0, pitch: 0 });
  b.push(1050, { x: 2, y: 0, z: 0, yaw: 0, pitch: 0 });
  assert.equal(b.sample(5000).x, 2);
  assert.equal(b.sample(10).x, 1);
});

test('teleports (respawn) snap instead of sliding across the map', () => {
  const b = new SnapshotBuffer();
  b.push(1000, { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
  b.push(1050, { x: 40, y: 0, z: 40, yaw: 0, pitch: 0 });
  assert.equal(b.sample(1010).x, 40);
});

test('old entries are pruned', () => {
  const b = new SnapshotBuffer(4);
  for (let i = 0; i < 10; i++) b.push(i * 50, { x: i, y: 0, z: 0, yaw: 0, pitch: 0 });
  assert.equal(b.entries.length, 4);
  assert.equal(b.sample(-1).x, 6);
});
