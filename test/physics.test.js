import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveBody, canStand, accelerate, applyFriction } from '../shared/physics.js';
import { PLAYER } from '../shared/constants.js';
import { BLOCK } from '../shared/map.js';
import { flatMap, makeBody } from './helpers.js';

const step = (map, b, seconds, fn) => {
  const dt = 1 / 60;
  for (let t = 0; t < seconds; t += dt) {
    fn?.(b);
    b.vy -= PLAYER.gravity * dt;
    moveBody(map, b, dt);
  }
};

test('body falls and lands on the floor', () => {
  const m = flatMap();
  const b = makeBody(5.5, 4, 5.5);
  step(m, b, 1.5);
  assert.equal(b.y, 1);
  assert.ok(b.onGround);
  assert.equal(b.vy, 0);
});

test('walls block horizontal movement', () => {
  const m = flatMap();
  for (let y = 1; y <= 3; y++) for (let z = 0; z < 16; z++) m.set(8, y, z, BLOCK.STONE);
  const b = makeBody(5.5, 1, 5.5);
  step(m, b, 2, (body) => { body.vx = 7; });
  assert.ok(b.x < 8 - PLAYER.radius + 1e-3, `went through wall: x=${b.x}`);
  assert.ok(b.x > 7.6);
});

test('auto-steps up a one-block ledge while grounded', () => {
  const m = flatMap();
  for (let x = 8; x < 16; x++) for (let z = 0; z < 16; z++) m.set(x, 1, z, BLOCK.STONE);
  const b = makeBody(5.5, 1, 5.5);
  step(m, b, 0.6, (body) => { body.vx = 6; });
  assert.ok(b.x > 8.5, `did not climb: x=${b.x}`);
  assert.equal(b.y, 2);
});

test('does not auto-step a two-block wall', () => {
  const m = flatMap();
  for (let y = 1; y <= 2; y++) for (let z = 0; z < 16; z++) m.set(8, y, z, BLOCK.STONE);
  const b = makeBody(5.5, 1, 5.5);
  step(m, b, 1, (body) => { body.vx = 6; });
  assert.ok(b.x < 8);
  assert.equal(b.y, 1);
});

test('ceiling stops an upward jump', () => {
  const m = flatMap();
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) m.set(x, 3, z, BLOCK.STONE);
  const b = makeBody(5.5, 1, 5.5, { vy: PLAYER.jumpVelocity });
  const dt = 1 / 60;
  b.vy -= PLAYER.gravity * dt;
  moveBody(m, b, dt);
  for (let i = 0; i < 10; i++) {
    b.vy -= PLAYER.gravity * dt;
    moveBody(m, b, dt);
  }
  assert.ok(b.y + b.height <= 3 + 1e-3, `head in ceiling: top=${b.y + b.height}`);
});

test('canStand is false under a low ceiling and true in the open', () => {
  const m = flatMap();
  m.set(5, 3, 5, BLOCK.STONE); // ceiling at y=3: standing (1.8) from y=1 reaches 2.8 — fits
  assert.equal(canStand(m, makeBody(5.5, 1, 5.5)), true);
  m.set(5, 2, 5, BLOCK.STONE); // ceiling at y=2: crouch (1.35) fits under 2? no -> but standing definitely not
  assert.equal(canStand(m, makeBody(5.5, 1, 5.5)), false);
});

test('ground acceleration converges to wish speed; friction stops the body', () => {
  const b = makeBody(0, 0, 0);
  for (let i = 0; i < 60; i++) {
    applyFriction(b, 1 / 60);
    accelerate(b, 1, 0, PLAYER.walkSpeed, PLAYER.groundAccel, 1 / 60);
  }
  assert.ok(Math.abs(b.vx - PLAYER.walkSpeed) < 1.2, `vx=${b.vx}`);
  for (let i = 0; i < 60; i++) applyFriction(b, 1 / 60);
  assert.equal(b.vx, 0);
});
