import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crosshairGap, CROSSHAIR } from '../client/js/crosshair.js';

const H = 1080;
const FOV = 90;

test('the crosshair is tight at rest: a small base gap and short bars', () => {
  assert.equal(CROSSHAIR.minGap, 2);
  assert.equal(CROSSHAIR.barLength, 6);
  assert.equal(crosshairGap(0, FOV, H), 2);
});

test('the gap is the real spread cone in pixels on top of the base, capped', () => {
  const spread = 0.02;
  const px = Math.tan(spread) * (H / 2) / Math.tan((FOV * Math.PI) / 360);
  assert.ok(Math.abs(crosshairGap(spread, FOV, H) - (2 + px)) < 1e-9);
  assert.equal(crosshairGap(1, FOV, H), CROSSHAIR.maxGap);
});

test('the gap grows with spread and with zoom', () => {
  assert.ok(crosshairGap(0.01, FOV, H) < crosshairGap(0.03, FOV, H));
  assert.ok(crosshairGap(0.01, FOV, H) < crosshairGap(0.01, FOV / 1.3, H));
});
