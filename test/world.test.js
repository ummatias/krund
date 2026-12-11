import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGeometry } from '../client/js/world.js';
import { VoxelMap, BLOCK } from '../shared/map.js';

const uv = () => [0, 0, 1, 1];
const empty = () => new VoxelMap(16, 16, 16);

test('a lone block produces 6 faces', () => {
  const m = empty();
  m.set(5, 5, 5, BLOCK.STONE);
  const g = buildGeometry(m, uv);
  assert.equal(g.faceCount, 6);
  assert.equal(g.positions.length, 6 * 4 * 3);
  assert.equal(g.indices.length, 6 * 6);
});

test('two adjacent blocks share no inner faces (10 faces)', () => {
  const m = empty();
  m.set(5, 5, 5, BLOCK.STONE);
  m.set(6, 5, 5, BLOCK.STONE);
  assert.equal(buildGeometry(m, uv).faceCount, 10);
});

test('faces against the arena border and below y=0 are culled', () => {
  const m = empty();
  m.set(0, 0, 0, BLOCK.STONE); // touches x=-1, z=-1 and y=-1, all treated as solid
  assert.equal(buildGeometry(m, uv).faceCount, 3);
});

test('ambient occlusion darkens vertices next to neighbours', () => {
  const m = empty();
  m.set(5, 5, 5, BLOCK.STONE);
  const lone = buildGeometry(m, uv);
  m.set(6, 6, 5, BLOCK.STONE); // sits over the +x top edge
  const occluded = buildGeometry(m, uv);
  // compare only top-facing vertices: face shading already darkens sides and bottoms
  const topMin = (g) => {
    let m = Infinity;
    for (let v = 0; v < g.normals.length / 3; v++) if (g.normals[v * 3 + 1] === 1) m = Math.min(m, g.colors[v * 3]);
    return m;
  };
  assert.ok(topMin(occluded) < topMin(lone));
});

test('uv rectangles come from the lookup and normals point outward', () => {
  const m = empty();
  m.set(5, 5, 5, BLOCK.GRASS);
  const seen = new Set();
  const g = buildGeometry(m, (block, face) => { seen.add(`${block}:${face}`); return [0.25, 0.5, 0.5, 0.75]; });
  assert.ok(seen.has(`${BLOCK.GRASS}:top`) && seen.has(`${BLOCK.GRASS}:bottom`) && seen.has(`${BLOCK.GRASS}:side`));
  assert.ok(g.uvs.every((v) => v >= 0.25 && v <= 0.75));
  // top face normal is +y
  const ys = [];
  for (let i = 1; i < g.normals.length; i += 3) ys.push(g.normals[i]);
  assert.ok(ys.includes(1) && ys.includes(-1));
});
