import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ResolutionScaler } from '../client/js/perf.js';

const run = (s, frameMs, seconds) => {
  let changed = null;
  for (let t = 0; t < seconds * 1000; t += frameMs) changed = s.sample(frameMs) ?? changed;
  return changed;
};

test('starts at the device ratio capped at 1.5', () => {
  assert.equal(new ResolutionScaler(3).ratio, 1.5);
  assert.equal(new ResolutionScaler(1).ratio, 1);
});

test('drops resolution when frames are slow, never below the floor', () => {
  const s = new ResolutionScaler(2);
  run(s, 40, 20);
  assert.equal(s.ratio, ResolutionScaler.MIN_RATIO);
  assert.ok(s.fps > 20 && s.fps < 30);
});

test('a single hitch does not change resolution; steady fast frames climb back up to the cap', () => {
  const s = new ResolutionScaler(1);
  s.sample(200);
  run(s, 16.7, 0.5);
  assert.equal(s.ratio, 1);
  run(s, 40, 10);
  const low = s.ratio;
  assert.ok(low < 1);
  run(s, 8, 30);
  assert.equal(s.ratio, 1);
});

test('on a 60 Hz display (frames never faster than 16.7 ms) resolution recovers after a slow patch', () => {
  const s = new ResolutionScaler(1.5);
  run(s, 16.7, 5);
  run(s, 40, 5);
  assert.ok(s.ratio < 1.5);
  run(s, 16.7, 30);
  assert.equal(s.ratio, 1.5);
});

// A GPU-bound laptop on a 60 Hz screen: frame time grows with the number of pixels drawn.
const laptop = (ratio) => Math.max(16.7, 26 * (ratio / 1.5) ** 2);
function runPlant(s, seconds) {
  let changes = 0;
  for (let t = 0; t < seconds * 1000;) {
    const ms = laptop(s.ratio);
    if (s.sample(ms) !== null) changes++;
    t += ms;
  }
  return changes;
}

test('when a higher resolution is what made frames slow, it is not retried every second', () => {
  const s = new ResolutionScaler(1.5);
  assert.ok(runPlant(s, 30) <= 3, 'at most drop, one retry, drop in the first 30 s');
  assert.ok(runPlant(s, 120) <= 4, 'retries back off (15 s, 30 s, 60 s...) instead of every second');
  assert.ok(s.ratio < 1.5);
});
