import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, MAP_SIZE, BLOCK, GROUND_Y, LAYOUT } from '../shared/map.js';
import { DEFAULT_SEED } from '../shared/constants.js';
import { raycastVoxels } from '../shared/raycast.js';

test('map generation is deterministic for the same seed', () => {
  const a = generateMap(DEFAULT_SEED);
  const b = generateMap(DEFAULT_SEED);
  assert.deepEqual(Buffer.from(a.blocks), Buffer.from(b.blocks));
  assert.deepEqual(a.spawns, b.spawns);
});

test('different seeds only change decorations, never the arena size', () => {
  const a = generateMap(1);
  const b = generateMap(2);
  assert.equal(a.blocks.length, b.blocks.length);
  assert.equal(a.w, MAP_SIZE.w);
});

test('map is mirror-symmetric on both horizontal axes (fair spawns)', () => {
  const m = generateMap(DEFAULT_SEED);
  for (let y = 3; y < m.h; y++) {
    for (let z = 0; z < m.d; z++) {
      for (let x = 0; x < m.w; x++) {
        const b = m.get(x, y, z);
        assert.equal(m.get(m.w - 1 - x, y, z), b, `x-mirror at ${x},${y},${z}`);
        assert.equal(m.get(x, y, m.d - 1 - z), b, `z-mirror at ${x},${y},${z}`);
      }
    }
  }
});

test('map has plenty of valid spawns with ground below and headroom above', () => {
  const m = generateMap(DEFAULT_SEED);
  assert.ok(m.spawns.length >= 40, `only ${m.spawns.length} spawns`);
  for (const [sx, sy, sz] of m.spawns) {
    const x = Math.floor(sx);
    const z = Math.floor(sz);
    assert.ok(m.isSolid(x, sy - 1, z), 'ground below spawn');
    assert.ok(!m.isSolid(x, sy, z) && !m.isSolid(x, sy + 1, z), 'headroom at spawn');
  }
});

test('arena is enclosed: outside bounds is solid, floor is bedrock', () => {
  const m = generateMap(DEFAULT_SEED);
  assert.ok(m.isSolid(-1, 5, 10));
  assert.ok(m.isSolid(10, 5, m.d));
  assert.ok(m.isSolid(10, -1, 10));
  assert.equal(m.get(10, 0, 10), BLOCK.BEDROCK);
});

// --- layout: a long village with lanes and alleys ---

const M = generateMap(DEFAULT_SEED);
const open = (x, z, y0 = GROUND_Y, y1 = GROUND_Y + 1) => {
  for (let y = y0; y <= y1; y++) if (M.isSolid(x, y, z)) return false;
  return true;
};

test('the map is a long 128×64 village', () => {
  assert.deepEqual([M.w, M.d], [128, 64]);
  assert.deepEqual(MAP_SIZE, { w: 128, h: 24, d: 64 });
});

test('both back alleys are open corridors along the whole building section', () => {
  const [x0, x1] = LAYOUT.buildingsX;
  for (const z of LAYOUT.alleyWalkZ) {
    for (let x = x0; x <= x1; x++) {
      assert.ok(open(x, z), `alley blocked at ${x},${z}`);
      assert.ok(open(x, M.d - 1 - z), `alley blocked at ${x},${M.d - 1 - z}`);
    }
  }
});

test('the main street is open from one spawn yard to the other on both sub-lanes', () => {
  for (const z of LAYOUT.streetWalkZ) {
    for (let x = LAYOUT.buildingsX[0]; x <= M.w - 1 - LAYOUT.buildingsX[0]; x++) {
      assert.ok(open(x, z), `street blocked at ${x},${z}`);
      assert.ok(open(x, M.d - 1 - z), `street blocked at ${x},${M.d - 1 - z}`);
    }
  }
});

test('every cross alley runs straight from its back alley to the main street', () => {
  assert.ok(LAYOUT.crossAlleysX.length >= 3);
  for (const x of LAYOUT.crossAlleysX) {
    for (let z = LAYOUT.alleyWalkZ[0]; z <= LAYOUT.streetWalkZ[0]; z++) {
      for (const [cx, cz] of [[x, z], [M.w - 1 - x, z], [x, M.d - 1 - z], [M.w - 1 - x, M.d - 1 - z]]) {
        assert.ok(open(cx, cz), `cross alley blocked at ${cx},${cz}`);
      }
    }
  }
});

// Walk graph: stand where there is ground below and 2 blocks of headroom; walk to a 4-neighbour
// stepping up at most one block (auto-step) or dropping any height.
function walkGraph(map) {
  const stand = (x, y, z) => map.isSolid(x, y - 1, z) && !map.isSolid(x, y, z) && !map.isSolid(x, y + 1, z);
  const key = (x, y, z) => (y * map.d + z) * map.w + x;
  const next = (x, y, z) => {
    const out = [];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const nz = z + dz;
      if (stand(nx, y + 1, nz) && !map.isSolid(x, y + 2, z)) out.push([nx, y + 1, nz]);
      for (let ny = y; ny >= 1; ny--) {
        if (map.isSolid(nx, ny, nz) || map.isSolid(nx, ny + 1, nz)) break;
        if (stand(nx, ny, nz)) { out.push([nx, ny, nz]); break; }
      }
    }
    return out;
  };
  const reach = (start) => {
    const seen = new Set([key(...start)]);
    const queue = [start];
    while (queue.length) {
      for (const n of next(...queue.pop())) {
        const k = key(...n);
        if (!seen.has(k)) { seen.add(k); queue.push(n); }
      }
    }
    return seen;
  };
  // Cells from which `target` can be reached: the forward graph over `within`, walked backwards.
  const reachableFrom = (within, target) => {
    const back = new Map();
    for (const k of within) {
      const x = k % map.w;
      const z = Math.floor(k / map.w) % map.d;
      const y = Math.floor(k / (map.w * map.d));
      for (const n of next(x, y, z)) {
        const nk = key(...n);
        if (!back.has(nk)) back.set(nk, []);
        back.get(nk).push(k);
      }
    }
    const seen = new Set([target]);
    const queue = [target];
    while (queue.length) for (const p of back.get(queue.pop()) ?? []) if (!seen.has(p)) { seen.add(p); queue.push(p); }
    return seen;
  };
  return { reach, key, next, reachableFrom };
}

// Every mirrored copy of every building, as cell bounds [x0, x1] × [z0, z1].
function allBuildings() {
  const out = [];
  for (const b of LAYOUT.buildings) {
    for (const fx of [false, true]) {
      for (const fz of [false, true]) {
        const xs = fx ? [M.w - 1 - b.x[1], M.w - 1 - b.x[0]] : b.x;
        const zs = fz ? [M.d - 1 - LAYOUT.rowZ[1], M.d - 1 - LAYOUT.rowZ[0]] : LAYOUT.rowZ;
        out.push({ x: xs, z: zs, alleySide: fz ? zs[1] : zs[0], streetSide: fz ? zs[0] : zs[1] });
      }
    }
  }
  return out;
}

const firstSpawn = () => M.spawns.map(([x, y, z]) => [Math.floor(x), y, Math.floor(z)])[0];

test('every spawn can walk to every other spawn (no sealed rooms, no stranded roofs)', () => {
  const g = walkGraph(M);
  const spawns = M.spawns.map(([x, y, z]) => [Math.floor(x), y, Math.floor(z)]);
  const from = g.reach(spawns[0]);
  const stranded = spawns.filter((s) => !from.has(g.key(...s)));
  assert.deepEqual(stranded, [], 'spawns unreachable from the first spawn');
  // ...and back: from every spawn the first spawn is reachable.
  const target = g.key(...spawns[0]);
  const back = g.reachableFrom(from, target);
  assert.deepEqual(spawns.filter((sp) => !back.has(g.key(...sp))), [], 'spawns that cannot walk back');
});

test('each quadrant has a building with a reachable second floor and rooftop', () => {
  const g = walkGraph(M);
  const reached = g.reach(M.spawns.map(([x, y, z]) => [Math.floor(x), y, Math.floor(z)])[0]);
  const levels = { upper: LAYOUT.upperFloorY, roof: LAYOUT.roofY };
  for (const [qx, qz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    for (const [name, y] of Object.entries(levels)) {
      let found = false;
      for (let z = qz * 32; z < qz * 32 + 32 && !found; z++) {
        for (let x = qx * 64; x < qx * 64 + 64 && !found; x++) found = reached.has(g.key(x, y, z));
      }
      assert.ok(found, `no reachable ${name} floor in quadrant ${qx},${qz}`);
    }
  }
});

test('every building has a reachable upper floor and rooftop, and you can walk back down from both', () => {
  const g = walkGraph(M);
  const from = g.reach(firstSpawn());
  const back = g.reachableFrom(from, g.key(...firstSpawn()));
  for (const b of allBuildings()) {
    for (const [name, y] of [['upper floor', LAYOUT.upperFloorY], ['roof', LAYOUT.roofY]]) {
      let up = 0;
      let down = 0;
      for (let z = b.z[0]; z <= b.z[1]; z++) {
        for (let x = b.x[0]; x <= b.x[1]; x++) {
          const k = g.key(x, y, z);
          if (from.has(k)) up++;
          if (from.has(k) && back.has(k)) down++;
        }
      }
      assert.ok(up > 0, `${name} of building x${b.x} z${b.z} is unreachable`);
      assert.equal(down, up, `${name} of building x${b.x} z${b.z}: ${up - down} cells you can't walk back from`);
    }
  }
});

test('every building has a door at least 2 wide and 2 high onto the street and onto the alley', () => {
  for (const b of allBuildings()) {
    for (const [side, z] of [['street', b.streetSide], ['alley', b.alleySide]]) {
      let run = 0;
      let best = 0;
      for (let x = b.x[0] + 1; x < b.x[1]; x++) {
        run = !M.isSolid(x, GROUND_Y, z) && !M.isSolid(x, GROUND_Y + 1, z) ? run + 1 : 0;
        best = Math.max(best, run);
      }
      assert.ok(best >= 2, `building x${b.x} z${b.z}: ${side} door is ${best} wide`);
    }
  }
});

test('rooftop bridges join neighbouring buildings without going back down', () => {
  const g = walkGraph(M);
  const roofs = allBuildings().filter((b) => b.z[0] < M.d / 2 && b.x[0] < M.w / 2).sort((a, c) => a.x[0] - c.x[0]);
  const roofCell = (b) => {
    for (let z = b.z[0]; z <= b.z[1]; z++) for (let x = b.x[0]; x <= b.x[1]; x++) if (!M.isSolid(x, LAYOUT.roofY, z) && M.isSolid(x, LAYOUT.roofY - 1, z) && !M.isSolid(x, LAYOUT.roofY + 1, z)) return [x, LAYOUT.roofY, z];
    return null;
  };
  for (let i = 0; i + 1 < roofs.length; i++) {
    const start = roofCell(roofs[i]);
    const seen = new Set([g.key(...start)]);
    const queue = [start];
    while (queue.length) {
      for (const n of g.next(...queue.pop())) {
        if (n[1] < LAYOUT.roofY) continue;
        const k = g.key(...n);
        if (!seen.has(k)) { seen.add(k); queue.push(n); }
      }
    }
    const [tx, , tz] = roofCell(roofs[i + 1]);
    assert.ok(seen.has(g.key(tx, LAYOUT.roofY, tz)), `no rooftop route from building ${i + 1} to building ${i + 2}`);
  }
});

test('the border wall is too high to jump over from a rooftop', () => {
  for (let x = 0; x < M.w; x++) {
    for (const z of [0, M.d - 1]) for (let y = GROUND_Y; y <= LAYOUT.roofY + 2; y++) assert.ok(M.isSolid(x, y, z), `gap at ${x},${y},${z}`);
  }
  for (let z = 0; z < M.d; z++) {
    for (const x of [0, M.w - 1]) for (let y = GROUND_Y; y <= LAYOUT.roofY + 2; y++) assert.ok(M.isSolid(x, y, z), `gap at ${x},${y},${z}`);
  }
});

// A roof right next to a yard, looking down onto fresh spawns, is a spawn-camping spot. From 12+ blocks away a
// roof edge can still see across the open street or alley into the mouth of a yard, exactly as a player
// standing in that street can, so that is allowed.
const OVERLOOK_DIST = 12;

test('no reachable roof spot near a spawn yard can see the spawns in it', () => {
  const g = walkGraph(M);
  const from = g.reach(firstSpawn());
  const [yard0, yard1] = LAYOUT.yardX;
  const yardSpawns = M.spawns.filter(([x]) => (x >= yard0 && x <= yard1 + 1) || (x >= M.w - 1 - yard1 && x <= M.w - yard0));
  assert.ok(yardSpawns.length > 20);
  const eyes = [];
  for (const k of from) {
    const y = Math.floor(k / (M.w * M.d));
    if (y < LAYOUT.roofY) continue;
    eyes.push([k % M.w + 0.5, y + 1.6, Math.floor(k / M.w) % M.d + 0.5]);
  }
  assert.ok(eyes.length > 100);
  let checked = 0;
  const seen = [];
  for (const [ex, ey, ez] of eyes) {
    for (const [sx, sy, sz] of yardSpawns) {
      if (Math.hypot(sx - ex, sz - ez) > OVERLOOK_DIST) continue;
      const d = [sx - ex, sy + 1 - ey, sz - ez];
      const l = Math.hypot(...d);
      checked++;
      if (!raycastVoxels(M, ex, ey, ez, d[0] / l, d[1] / l, d[2] / l, l).hit) seen.push(`${ex},${ey},${ez} -> ${sx},${sz}`);
    }
  }
  assert.ok(checked > 1000, `only ${checked} roof/spawn pairs within ${OVERLOOK_DIST} blocks were checked`);
  assert.deepEqual(seen.filter((_, i) => i % Math.max(1, Math.floor(seen.length / 8)) === 0), [], `${seen.length} roof-to-yard sightlines`);
});
