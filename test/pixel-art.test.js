import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tiledBoxGeometry, mulberry32 } from '../client/js/pixel-art.js';

const faceUvRange = (geo, face) => {
  const uv = geo.attributes.uv;
  let maxU = 0;
  let maxV = 0;
  for (let i = face * 4; i < face * 4 + 4; i++) {
    maxU = Math.max(maxU, uv.getX(i));
    maxV = Math.max(maxV, uv.getY(i));
  }
  return [maxU, maxV];
};

test('tiled boxes repeat the texture by real size so long parts are not stretched', () => {
  const g = tiledBoxGeometry(0.1, 0.05, 0.8, 0.05);
  // Face order is +x, -x, +y, -y, +z, -z. Side faces span depth x height.
  assert.deepEqual(faceUvRange(g, 0).map((v) => +v.toFixed(6)), [16, 1]);
  // Top faces span width x depth.
  assert.deepEqual(faceUvRange(g, 2).map((v) => +v.toFixed(6)), [2, 16]);
  // Front/back span width x height.
  assert.deepEqual(faceUvRange(g, 5).map((v) => +v.toFixed(6)), [2, 1]);
  assert.equal(g.parameters.depth, 0.8);
});

test('the seeded random generator is deterministic so every client paints the same textures', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  const seqA = Array.from({ length: 5 }, a);
  assert.deepEqual(seqA, Array.from({ length: 5 }, b));
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
  assert.notDeepEqual(seqA, Array.from({ length: 5 }, mulberry32(43)));
});
