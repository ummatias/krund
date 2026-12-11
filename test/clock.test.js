import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ServerClock } from '../client/js/clock.js';

const SNAP_MS = 1000 / 30;

test('estimates the server clock offset from the least-delayed samples', () => {
  const c = new ServerClock();
  const offset = 50_000;
  // One-way delays between 2 and 40 ms; the estimate should land near the 2 ms sample.
  const delays = [10, 40, 2, 25, 8, 30, 3, 15];
  delays.forEach((d, i) => {
    const serverT = 100_000 + i * SNAP_MS;
    c.onSnapshot(serverT, serverT - offset + d);
  });
  assert.ok(Math.abs(c.offset - (offset - 2)) < 1, `offset ${c.offset}`);
});

test('interpolation delay stays small on a steady link and grows with jitter, within bounds', () => {
  const steady = new ServerClock();
  for (let i = 0; i < 90; i++) steady.onSnapshot(i * SNAP_MS, i * SNAP_MS + 5);
  assert.ok(steady.delay >= ServerClock.MIN_DELAY && steady.delay < 80, `steady delay ${steady.delay}`);

  const jittery = new ServerClock();
  for (let i = 0; i < 90; i++) jittery.onSnapshot(i * SNAP_MS, i * SNAP_MS + 5 + (i % 3 === 0 ? 70 : 0));
  assert.ok(jittery.delay > steady.delay + 30, `jittery delay ${jittery.delay}`);
  assert.ok(jittery.delay <= ServerClock.MAX_DELAY);
});

test('render time is server time minus the interpolation delay', () => {
  const c = new ServerClock();
  for (let i = 0; i < 30; i++) c.onSnapshot(10_000 + i * SNAP_MS, 1_000 + i * SNAP_MS);
  const local = 1_000 + 29 * SNAP_MS;
  assert.ok(Math.abs(c.serverNow(local) - (10_000 + 29 * SNAP_MS)) < 1);
  assert.ok(Math.abs(c.renderTime(local) - (c.serverNow(local) - c.delay)) < 1e-9);
});

test('the offset follows a clock that jumps (sleep/resume) instead of sticking to an old maximum', () => {
  const c = new ServerClock();
  for (let i = 0; i < 30; i++) c.onSnapshot(i * SNAP_MS, i * SNAP_MS - 1000);
  for (let i = 30; i < 200; i++) c.onSnapshot(i * SNAP_MS, i * SNAP_MS - 4000);
  assert.ok(Math.abs(c.offset - 4000) < 5, `offset ${c.offset}`);
});

test('small changes in the offset estimate glide instead of jumping', () => {
  const c = new ServerClock();
  for (let i = 0; i < 90; i++) c.onSnapshot(i * SNAP_MS, i * SNAP_MS - 1000);
  const before = c.offset;
  // A slightly better sample appears (20 ms less delay): the offset moves towards it gradually.
  c.onSnapshot(90 * SNAP_MS, 90 * SNAP_MS - 1020);
  assert.ok(c.offset - before > 0 && c.offset - before <= 2, `step ${c.offset - before}`);
  for (let i = 91; i < 120; i++) c.onSnapshot(i * SNAP_MS, i * SNAP_MS - 1020);
  assert.ok(Math.abs(c.offset - 1020) < 1e-9);
});
