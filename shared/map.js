export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  COBBLE: 4,
  PLANKS: 5,
  LOG: 6,
  LEAVES: 7,
  BRICK: 8,
  SAND: 9,
  STONEBRICK: 10,
  BEDROCK: 11,
  CRATE: 12,
};

export const MAP_SIZE = { w: 128, h: 24, d: 64 };
export const GROUND_Y = 3; // players stand on y = 3 at ground level

/**
 * Village layout, given for one quadrant (x 0..63, z 0..31) and mirrored on both axes.
 * Lanes run along x: back alley (by the long wall) → building row → main street (centre).
 */
export const LAYOUT = {
  yardX: [1, 11], // spawn yards at both short ends
  buildingsX: [12, 115], // the lane section between the yards
  alleyZ: [1, 4],
  alleyWalkZ: [2, 3], // kept clear: cover only sits on the alley's edges
  rowZ: [5, 20],
  streetZ: [21, 31],
  streetWalkZ: [23, 24], // kept clear end to end on both sides of the market stalls
  buildings: [
    { x: [12, 25], wall: 'PLANKS', trim: 'LOG' },
    { x: [29, 42], wall: 'BRICK', trim: 'STONEBRICK' },
    { x: [46, 57], wall: 'STONEBRICK', trim: 'COBBLE' },
  ],
  upperFloorY: 7,
  bridgeZ: [11, 13], // rooftop plank bridges over the cross alleys
  yardRoofClosed: 4, // blocks of the end building's roof, from the yard side, that are walled off
  roofY: 10,
};
// Derived from the buildings so the generator and the tests read the same numbers:
// the gaps between neighbouring buildings are the cross alleys; past the last building is the central cross street.
LAYOUT.crossAlleys = LAYOUT.buildings.slice(1).map((b, i) => [LAYOUT.buildings[i].x[1] + 1, b.x[0] - 1]);
LAYOUT.centralStreetX0 = LAYOUT.buildings.at(-1).x[1] + 1;
LAYOUT.crossAlleysX = [...LAYOUT.crossAlleys.map(([a, b]) => Math.floor((a + b) / 2)), LAYOUT.centralStreetX0 + 3];

export class VoxelMap {
  constructor(w, h, d) {
    this.w = w;
    this.h = h;
    this.d = d;
    this.blocks = new Uint8Array(w * h * d);
    this.spawns = [];
  }

  inBounds(x, y, z) {
    return x >= 0 && x < this.w && y >= 0 && y < this.h && z >= 0 && z < this.d;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return BLOCK.AIR;
    return this.blocks[(y * this.d + z) * this.w + x];
  }

  set(x, y, z, b) {
    if (!this.inBounds(x, y, z)) return;
    this.blocks[(y * this.d + z) * this.w + x] = b;
  }

  // Outside the horizontal bounds and below the floor counts as solid so nobody leaves the arena.
  isSolid(x, y, z) {
    if (y < 0) return true;
    if (y >= this.h) return false;
    if (x < 0 || x >= this.w || z < 0 || z >= this.d) return true;
    return this.blocks[(y * this.d + z) * this.w + x] !== BLOCK.AIR;
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateMap(seed = 1337) {
  const { w, h, d } = MAP_SIZE;
  const map = new VoxelMap(w, h, d);
  const rng = mulberry32(seed);
  const L = LAYOUT;
  const mx = (x) => w - 1 - x;
  const mz = (z) => d - 1 - z;

  // Mirror helper keeps the village fair: every feature appears in all four quadrants.
  const put4 = (x, y, z, b) => {
    map.set(x, y, z, b);
    map.set(mx(x), y, z, b);
    map.set(x, y, mz(z), b);
    map.set(mx(x), y, mz(z), b);
  };
  const box = (x0, y0, z0, x1, y1, z1, b) => {
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) put4(x, y, z, b);
  };
  const ground = (x0, z0, x1, z1, b) => box(x0, GROUND_Y - 1, z0, x1, GROUND_Y - 1, z1, b);

  // Ground
  for (let z = 0; z < d; z++) {
    for (let x = 0; x < w; x++) {
      map.set(x, 0, z, BLOCK.BEDROCK);
      map.set(x, 1, z, BLOCK.DIRT);
      map.set(x, 2, z, BLOCK.GRASS);
    }
  }
  // Grass speckles stay symmetric so the decoration doesn't hint at which end you are on.
  for (let z = 0; z < d / 2; z++) for (let x = 0; x < w / 2; x++) if (rng() < 0.04) put4(x, 2, z, BLOCK.DIRT);
  ground(L.buildingsX[0], L.alleyZ[0], 63, L.alleyZ[1], BLOCK.DIRT); // back alley
  ground(L.buildingsX[0], L.streetZ[0], 63, L.streetZ[1], BLOCK.COBBLE); // main street
  ground(L.buildingsX[0], L.streetZ[0], 63, L.streetZ[0], BLOCK.STONE); // kerb
  for (const [a, b] of L.crossAlleys) ground(a, L.alleyZ[1] + 1, b, L.rowZ[1], BLOCK.SAND);
  ground(L.centralStreetX0, 1, 63, 31, BLOCK.COBBLE); // central cross street and square

  // Border wall, taller than the rooftops so nobody sees out of the village.
  for (let y = GROUND_Y; y < GROUND_Y + 10; y++) {
    const b = y === GROUND_Y + 9 ? BLOCK.COBBLE : BLOCK.STONEBRICK;
    for (let i = 0; i < w; i++) {
      map.set(i, y, 0, b);
      map.set(i, y, d - 1, b);
    }
    for (let i = 0; i < d; i++) {
      map.set(0, y, i, b);
      map.set(w - 1, y, i, b);
    }
  }

  // Buildings: ground floor y3–5, upper floor stands on y7, walkable roof stands on y10.
  const SLAB = L.upperFloorY - 1;
  const ROOF = L.roofY - 1;
  for (const { x: [x0, x1], wall, trim } of L.buildings) {
    const [z0, z1] = L.rowZ;
    const W = BLOCK[wall];
    const T = BLOCK[trim];
    box(x0, GROUND_Y, z0, x1, ROOF - 1, z1, W);
    box(x0 + 1, GROUND_Y, z0 + 1, x1 - 1, ROOF - 1, z1 - 1, BLOCK.AIR);
    for (const [cx, cz] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) box(cx, GROUND_Y, cz, cx, ROOF, cz, T);
    box(x0 + 1, SLAB, z0 + 1, x1 - 1, SLAB, z1 - 1, BLOCK.PLANKS); // upper floor
    box(x0, ROOF, z0, x1, ROOF, z1, T); // roof
    // Parapet with gaps to shoot through
    for (let x = x0; x <= x1; x++) if ((x - x0) % 3 !== 1) { put4(x, L.roofY, z0, T); put4(x, L.roofY, z1, T); }
    for (let z = z0; z <= z1; z++) if ((z - z0) % 3 !== 1) { put4(x0, L.roofY, z, T); put4(x1, L.roofY, z, T); }
    // The end building's roof overlooks a spawn yard. Close off the yard end of that roof with a wall too high to climb
    // a few blocks in, so nobody can stand there and fire down onto fresh spawns.
    if (x0 === L.buildingsX[0]) {
      box(x0, L.roofY, z0, x0 + L.yardRoofClosed, L.roofY + 2, z1, T); // 3 high: not climbable from the parapet
      // Its whole parapet ring is solid and 2 high, so there is no 1-block ledge to climb from (parapet → wall
      // → on top of the yard wall); the only opening is where the rooftop bridge joins.
      box(x0, L.roofY, z0, x1, L.roofY + 1, z0, T);
      box(x0, L.roofY, z1, x1, L.roofY + 1, z1, T);
      box(x1, L.roofY, z0, x1, L.roofY + 1, z1, T);
      box(x1, L.roofY, L.bridgeZ[0], x1, L.roofY + 1, L.bridgeZ[1], BLOCK.AIR);
    }

    const mid = Math.floor((x0 + x1) / 2);
    box(mid, GROUND_Y, z1, mid + 1, GROUND_Y + 1, z1, BLOCK.AIR); // street door
    box(mid, GROUND_Y, z0, mid + 1, GROUND_Y + 1, z0, BLOCK.AIR); // alley door
    const sz = Math.floor((z0 + z1) / 2);
    box(x0, GROUND_Y, sz, x0, GROUND_Y + 1, sz + 1, BLOCK.AIR); // side doors onto the cross alleys
    box(x1, GROUND_Y, sz, x1, GROUND_Y + 1, sz + 1, BLOCK.AIR);
    // Windows: ground floor on both long sides, upper floor overlooks street and alley at eye height
    for (let x = x0 + 2; x <= x1 - 2; x += 3) {
      if (x === mid || x === mid + 1) continue;
      put4(x, GROUND_Y + 1, z1, BLOCK.AIR);
      put4(x, L.upperFloorY + 1, z1, BLOCK.AIR);
      put4(x, L.upperFloorY + 1, z0, BLOCK.AIR);
    }

    // Stairs along the alley-side wall, two blocks wide.
    const sz0 = z0 + 1;
    const sz1 = z0 + 2;
    for (let s = 0; s < 4; s++) box(x0 + 2 + s, GROUND_Y, sz0, x0 + 2 + s, GROUND_Y + s, sz1, BLOCK.PLANKS);
    box(x0 + 2, SLAB, sz0, x0 + 4, SLAB, sz1, BLOCK.AIR); // stairwell
    for (let s = 0; s < 3; s++) box(x1 - 2 - s, L.upperFloorY, sz0, x1 - 2 - s, L.upperFloorY + s, sz1, BLOCK.PLANKS);
    box(x1 - 3, ROOF, sz0, x1 - 1, ROOF, sz1, BLOCK.AIR); // roof hatch over the approach and first two steps

    // Furniture-crates on the ground floor (cover, never in front of a door or the stairs)
    box(x0 + 2, GROUND_Y, z1 - 2, x0 + 2, GROUND_Y + 1, z1 - 2, BLOCK.CRATE);
    box(x1 - 3, GROUND_Y, z1 - 3, x1 - 2, GROUND_Y, z1 - 3, BLOCK.CRATE);
  }
  // Plank bridges join the rooftops over the narrow cross alleys: a flanking route above the street.
  for (const [a, b] of L.crossAlleys) box(a, ROOF, L.bridgeZ[0], b, ROOF, L.bridgeZ[1], BLOCK.PLANKS);

  // Market stalls along the street's centre line: posts, a counter for cover, a canopy.
  for (const sx of L.buildings.map((b) => b.x[0] + 3)) {
    const z0 = L.streetZ[1] - 3;
    box(sx, GROUND_Y, z0, sx, GROUND_Y + 2, z0, BLOCK.LOG);
    box(sx + 3, GROUND_Y, z0, sx + 3, GROUND_Y + 2, z0, BLOCK.LOG);
    box(sx + 1, GROUND_Y, z0, sx + 2, GROUND_Y, z0, BLOCK.PLANKS); // counter
    box(sx, GROUND_Y + 3, z0, sx + 3, GROUND_Y + 3, L.streetZ[1], BLOCK.PLANKS); // canopy
  }
  // Barrels/crates by the kerb, clear of the walk lanes
  for (const { x: [x0] } of L.buildings) box(x0 + 1, GROUND_Y, L.streetZ[0], x0 + 2, GROUND_Y, L.streetZ[0], BLOCK.CRATE);

  // Central square: a raised fountain platform with a pillar, the mid-map landmark.
  const fz0 = L.streetZ[1] - 3;
  box(60, GROUND_Y, fz0, 63, GROUND_Y, 31, BLOCK.STONEBRICK);
  // Basin wall: blocks the eye-height sightline down the stall row; one gap on each side to step in.
  box(60, GROUND_Y + 1, fz0, 60, GROUND_Y + 1, 31, BLOCK.STONEBRICK);
  box(60, GROUND_Y + 1, fz0, 63, GROUND_Y + 1, fz0, BLOCK.STONEBRICK);
  put4(62, GROUND_Y + 1, fz0, BLOCK.AIR);
  box(63, GROUND_Y + 1, 31, 63, GROUND_Y + 4, 31, BLOCK.COBBLE);
  box(62, GROUND_Y + 5, 30, 63, GROUND_Y + 5, 31, BLOCK.COBBLE);

  // Back alley: crates on its edges, never across the walk line.
  for (const { x: [x0, x1] } of L.buildings) {
    box(x0 + 1, GROUND_Y, L.alleyZ[1], x0 + 2, GROUND_Y + 1, L.alleyZ[1], BLOCK.CRATE);
    put4(x1 - 3, GROUND_Y, L.alleyZ[0], BLOCK.CRATE);
  }

  // Spawn yards: low walls and crates for cover, a tree in each corner, many ways out.
  const [yx0, yx1] = L.yardX;
  box(yx0 + 3, GROUND_Y, 8, yx0 + 3, GROUND_Y, 13, BLOCK.COBBLE);
  box(yx1 - 2, GROUND_Y, 20, yx1 - 2, GROUND_Y + 1, 23, BLOCK.STONEBRICK);
  const tree = (tx, tz) => {
    box(tx - 2, GROUND_Y + 4, tz - 2, tx + 2, GROUND_Y + 5, tz + 2, BLOCK.LEAVES);
    box(tx - 1, GROUND_Y + 6, tz - 1, tx + 1, GROUND_Y + 6, tz + 1, BLOCK.LEAVES);
    box(tx, GROUND_Y, tz, tx, GROUND_Y + 5, tz, BLOCK.LOG);
  };
  tree(4, 4);

  // Seeded crates in the yards (same seed → same map on the server and every client)
  const isFree = (x0, z0, x1, z1) => {
    for (let z = z0 - 1; z <= z1 + 1; z++)
      for (let x = x0 - 1; x <= x1 + 1; x++)
        for (let y = GROUND_Y; y <= GROUND_Y + 2; y++) if (map.get(x, y, z) !== BLOCK.AIR) return false;
    return true;
  };
  let placed = 0;
  for (let attempt = 0; attempt < 200 && placed < 3; attempt++) {
    const x = yx0 + 2 + Math.floor(rng() * (yx1 - yx0 - 3));
    const z = 6 + Math.floor(rng() * 24);
    if (!isFree(x, z, x, z + 1)) continue;
    box(x, GROUND_Y, z, x, rng() < 0.4 ? GROUND_Y + 1 : GROUND_Y, z + 1, BLOCK.CRATE);
    placed++;
  }

  map.spawns = findSpawns(map);
  map.descents = descentRoutes(w, d);
  return map;
}

/**
 * Waypoints from each building's roof and upper floor back down to the ground floor, for bots that end
 * up upstairs with nobody to fight (they walk in straight lines and would otherwise stay stuck there).
 */
function descentRoutes(w, d) {
  const L = LAYOUT;
  const routes = [];
  for (const { x: [x0, x1] } of L.buildings) {
    const z0 = L.rowZ[0];
    const stairZ = z0 + 2; // between the two stair columns
    const floorZ = z0 + 4.5; // open upper floor, clear of both staircases
    const levels = [
      { minY: L.roofY, path: [[x1 - 3.5, stairZ], [x1 - 0.5, stairZ], [x1 - 0.5, floorZ]] },
      { minY: L.upperFloorY, path: [[x0 + 6.5, floorZ], [x0 + 6.5, stairZ], [x0 + 1.5, stairZ]] },
    ];
    for (const [fx, fz] of [[false, false], [true, false], [false, true], [true, true]]) {
      const X = (x) => (fx ? w - x : x);
      const Z = (z) => (fz ? d - z : z);
      const xs = [X(x0), X(x1 + 1)].sort((a, b) => a - b);
      const zs = [Z(L.rowZ[0]), Z(L.rowZ[1] + 1)].sort((a, b) => a - b);
      for (const { minY, path } of levels) {
        routes.push({ x: xs, z: zs, minY, path: path.map(([x, z]) => [X(x), Z(z)]) });
      }
    }
  }
  // Highest level first, so a bot on a roof follows the roof route.
  return routes.sort((a, b) => b.minY - a.minY);
}

function findSpawns(map) {
  const spawns = [];
  const y = GROUND_Y; // ground level only: no spawning on rooftops or stall canopies
  for (let z = 2; z < map.d - 2; z += 2) {
    for (let x = 2; x < map.w - 2; x += 2) {
      let ok = true;
      for (let dz = -1; dz <= 1 && ok; dz++) {
        for (let dx = -1; dx <= 1 && ok; dx++) {
          if (!map.isSolid(x + dx, y - 1, z + dz)) ok = false;
          if (map.isSolid(x + dx, y, z + dz) || map.isSolid(x + dx, y + 1, z + dz)) ok = false;
        }
      }
      if (ok && !map.isSolid(x, y + 2, z)) spawns.push([x + 0.5, y, z + 0.5]);
    }
  }
  return spawns;
}
