import * as THREE from 'three';
import { WEAPONS } from '../../shared/weapons.js';
import { tiledBoxGeometry, grainTexture, woodTexture } from './pixel-art.js';

// Original blocky weapon models. Units are metres, barrel points down -z, grip near the origin.
const C = {
  metal: '#43474e',
  dark: '#2a2c31',
  wood: '#8a5a2e',
  woodLight: '#a66d38',
  olive: '#55603b',
  tan: '#b49a6a',
  green: '#3e5a3a',
  blade: '#c9ced4',
  glass: '#2a4a5c',
  orange: '#c7742d',
  rail: '#53575e',
  steel: '#8a9096',
  dot: '#ff3b2f',
};
// The 8px grain tile repeats every TILE_M metres, so every part shares the same pixel size.
const TILE_M = 0.02;
const WOODS = new Set([C.wood, C.woodLight]);

// Modern platforms get an original reflex (red-dot) sight; classic guns keep irons, scoped rifles keep scopes.
export const REFLEX_SIGHT_WEAPONS = new Set(['m4a4', 'famas', 'ump45', 'mp9', 'p90', 'xm1014', 'negev']);

const materials = new Map();
function mat(color) {
  if (!materials.has(color) && color === C.dot) {
    // Unlit so the dot stays bright in shade, like an illuminated reticle.
    materials.set(color, new THREE.MeshBasicMaterial({ color }));
  }
  if (!materials.has(color)) {
    const map = WOODS.has(color) ? woodTexture() : grainTexture();
    materials.set(color, new THREE.MeshLambertMaterial({ color, map }));
  }
  return materials.get(color);
}

// Geometry is immutable and keyed by size, so every gun built (viewmodel, every remote player, every
// Arms Race swap) shares it; nothing needs disposing when a gun is dropped.
const geometries = new Map();
function geometry(w, h, l) {
  const key = `${w}|${h}|${l}`;
  if (!geometries.has(key)) geometries.set(key, tiledBoxGeometry(w, h, l, TILE_M));
  return geometries.get(key);
}

// part: [width, height, length, x, y, z, color, rotX?, name?]
// sight: the point the shooter's eye lines up on (rear iron, red dot or scope axis); the viewmodel centres it when aiming.
// grip / support: where the trigger hand and the other hand hold the gun (support is null for one-handed weapons).
function build(parts, muzzleZ, muzzleY = 0.02, sight = null, { grip = new THREE.Vector3(0, -0.06, 0.035), support = null } = {}) {
  const g = new THREE.Group();
  for (const [w, h, l, x, y, z, color, rx = 0, name = ''] of parts) {
    const m = new THREE.Mesh(geometry(w, h, l), mat(color));
    m.position.set(x, y, z);
    m.rotation.x = rx;
    m.name = name;
    g.add(m);
  }
  g.userData.muzzle = new THREE.Vector3(0, muzzleY, muzzleZ);
  g.userData.sight = sight;
  g.userData.grip = grip;
  g.userData.support = support;
  return g;
}

// An open-frame reflex sight sitting on a mount surface at height y; returns its parts and the dot position.
function reflexSight(y, z) {
  // A riser lifts the sight so less of the gun blocks the lower screen while aiming.
  const base = 0.026;
  const winW = 0.038;
  const winH = 0.03;
  const post = 0.008;
  const dotY = y + base + winH / 2;
  return {
    parts: [
      [0.036, base, 0.056, 0, y + base / 2, z + 0.004, C.dark],
      [post, winH + post, 0.03, (winW + post) / 2, y + base + (winH + post) / 2, z, C.dark],
      [post, winH + post, 0.03, -(winW + post) / 2, y + base + (winH + post) / 2, z, C.dark],
      [winW + post * 2, post, 0.03, 0, y + base + winH + post / 2, z, C.dark],
      [0.03, 0.006, 0.012, 0, y + base + 0.003, z + 0.024, C.rail], // brightness dial
      [0.007, 0.007, 0.002, 0, dotY, z, C.dot, 0, 'reflex-dot'],
    ],
    dot: new THREE.Vector3(0, dotY, z),
  };
}

function pistol({ slide = C.metal, frame = C.dark, length = 0.2, height = 0.06, suppressor = 0 }) {
  const slideZ = -length / 2 + 0.04;
  const top = 0.03 + height / 2;
  const parts = [
    [0.04, height, length, 0, 0.03, slideZ, slide],
    [0.036, 0.11, 0.05, 0, -0.04, 0.03, frame, -0.25],
    [0.03, 0.02, 0.05, 0, -0.005, -0.03, frame],
    // trigger guard and trigger
    [0.03, 0.008, 0.05, 0, -0.035, -0.02, frame],
    [0.03, 0.03, 0.008, 0, -0.022, -0.045, frame],
    [0.008, 0.018, 0.006, 0, -0.018, -0.012, C.steel],
    // sights
    [0.012, 0.012, 0.012, 0, top + 0.006, -length + 0.06, C.dark],
    [0.03, 0.012, 0.012, 0, top + 0.006, 0.03, C.dark],
    // ejection port
    [0.042, 0.02, 0.04, 0, 0.04, -0.01, C.dark],
  ];
  // slide serrations
  for (let i = 0; i < 4; i++) parts.push([0.042, height * 0.7, 0.004, 0, 0.03, 0.015 + i * 0.008, C.dark]);
  if (suppressor) parts.push([0.035, 0.035, suppressor, 0, 0.03, -length + 0.04 - suppressor / 2, C.dark]);
  // Two-handed pistol grip: the support hand cups the trigger hand from the left.
  return build(parts, -length + 0.04 - suppressor, 0.03, new THREE.Vector3(0, top + 0.012, 0.03), {
    grip: new THREE.Vector3(0, -0.06, 0.035),
    support: new THREE.Vector3(-0.03, -0.075, 0.025),
  });
}

function longGun({ length, body = C.metal, stock = C.dark, stockLen = 0.2, furniture = C.dark, mag = 'curved', magColor = C.dark, scope = 0, bullpup = false, barrel = 0.25, thick = 0.07, bipod = false, reflex = false }) {
  const recvLen = length - barrel;
  const recvZ = bullpup ? -recvLen / 2 + 0.15 : -recvLen / 2 + 0.06;
  const front = recvZ - recvLen / 2;
  const parts = [
    [0.06, thick, recvLen, 0, 0.03, recvZ, body],
    [0.025, 0.025, barrel, 0, 0.045, front - barrel / 2, C.dark],
    [0.05, 0.05, barrel * 0.55, 0, 0.02, front - barrel * 0.2, furniture],
    [0.04, 0.1, 0.05, 0, -0.05, 0.03, C.dark, -0.3],
  ];
  const top = 0.03 + thick / 2;
  if (!bullpup) {
    parts.push([0.05, 0.08, stockLen, 0, 0.0, 0.06 + stockLen / 2, stock]);
    parts.push([0.054, 0.1, 0.02, 0, -0.005, 0.06 + stockLen, C.dark]); // butt pad
  }
  // trigger guard, trigger, charging handle, ejection port, muzzle device, sights
  parts.push(
    [0.03, 0.008, 0.06, 0, -0.035, -0.03, C.dark],
    [0.006, 0.02, 0.006, 0, -0.022, -0.018, C.steel],
    [0.07, 0.012, 0.012, 0.0, top - 0.01, recvZ + recvLen * 0.25, C.steel],
    [0.064, 0.022, 0.06, 0, 0.035, recvZ + recvLen * 0.1, C.dark],
    [0.034, 0.034, 0.045, 0, 0.045, front - barrel - 0.0225 + 0.005, C.dark],
  );
  let sight = new THREE.Vector3(0, top + 0.03, recvZ);
  const irons = !scope && !reflex && mag !== 'top';
  if (irons) {
    parts.push([0.008, 0.035, 0.008, 0, top + 0.015, front - barrel * 0.35, C.dark]);
    parts.push([0.03, 0.02, 0.02, 0, top + 0.01, recvZ + recvLen * 0.35, C.dark]);
    sight = new THREE.Vector3(0, top + 0.025, recvZ + recvLen * 0.35);
  }
  const railTop = mag === 'top' ? 0.095 : top + 0.012;
  if (!scope && (body === C.dark || reflex) && mag !== 'top') parts.push([0.03, 0.012, recvLen * 0.7, 0, top + 0.006, recvZ, C.rail]); // top rail
  if (reflex) {
    const r = reflexSight(railTop, recvZ - recvLen * 0.05);
    parts.push(...r.parts);
    sight = r.dot;
  }
  if (mag === 'curved') parts.push([0.035, 0.14, 0.06, 0, -0.07, recvZ - recvLen * 0.15, magColor, 0.25]);
  if (mag === 'straight') parts.push([0.035, 0.12, 0.05, 0, -0.06, recvZ - recvLen * 0.15, magColor]);
  if (mag === 'box') parts.push([0.08, 0.1, 0.12, 0, -0.06, recvZ - recvLen * 0.1, magColor]);
  if (mag === 'tube') parts.push([0.035, 0.035, barrel * 0.9, 0, 0.0, front - barrel * 0.45, C.dark]);
  if (mag === 'top') parts.push([0.05, 0.03, recvLen * 0.8, 0, 0.08, recvZ, magColor]);
  if (scope) {
    const sy = top + 0.05;
    parts.push([0.05, 0.05, scope, 0, sy, recvZ - 0.02, C.dark]);
    parts.push([0.064, 0.064, 0.04, 0, sy, recvZ - 0.02 - scope / 2, C.dark]); // objective bell
    parts.push([0.05, 0.05, 0.006, 0, sy, recvZ - 0.02 - scope / 2 - 0.022, C.glass]);
    parts.push([0.04, 0.04, 0.006, 0, sy, recvZ - 0.02 + scope / 2 + 0.003, C.glass]);
    parts.push([0.02, 0.025, 0.012, 0.03, sy, recvZ - 0.02, C.dark]); // turret
    for (const dz of [-scope * 0.3, scope * 0.3]) parts.push([0.03, sy - top, 0.02, 0, top + (sy - top) / 2 - 0.02, recvZ - 0.02 + dz, C.rail]); // rings
    sight = new THREE.Vector3(0, sy, recvZ - 0.02 + scope / 2);
  }
  if (bipod) parts.push([0.02, 0.1, 0.02, 0.03, -0.03, front - barrel * 0.6, C.dark], [0.02, 0.1, 0.02, -0.03, -0.03, front - barrel * 0.6, C.dark]);
  // Support hand under the front of the receiver / handguard, ahead of the magazine.
  const support = new THREE.Vector3(0, 0.03 - thick / 2 - 0.02, front - Math.min(barrel * 0.25, 0.08));
  return build(parts, front - barrel, 0.045, sight, { grip: new THREE.Vector3(0, -0.07, 0.04), support });
}

function knife() {
  return build([
    [0.03, 0.035, 0.11, 0, 0, 0.03, C.dark],
    [0.034, 0.008, 0.11, 0, 0.0, 0.03, C.rail], // grip wrap
    [0.032, 0.038, 0.012, 0, 0, 0.09, C.metal], // pommel
    [0.05, 0.015, 0.02, 0, 0.005, -0.03, C.metal],
    [0.008, 0.04, 0.17, 0, 0.01, -0.12, C.blade],
    [0.009, 0.008, 0.17, 0, 0.027, -0.12, C.steel], // spine
    [0.008, 0.02, 0.04, 0, 0.0, -0.22, C.blade],
  ], -0.24, 0.01, null, { grip: new THREE.Vector3(0, 0, 0.03), support: null });
}

const BUILDERS = {
  knife,
  glock18: () => pistol({ slide: C.dark, frame: C.dark, length: 0.19 }),
  usps: () => pistol({ slide: C.metal, frame: C.dark, length: 0.2, suppressor: 0.14 }),
  p250: () => pistol({ slide: C.metal, frame: C.dark, length: 0.18 }),
  deagle: () => pistol({ slide: '#8c8f94', frame: C.dark, length: 0.27, height: 0.08 }),
  mac10: () => longGun({ length: 0.3, barrel: 0.05, stockLen: 0.06, mag: 'straight', thick: 0.09 }),
  mp9: () => longGun({ length: 0.36, barrel: 0.07, stockLen: 0.14, mag: 'straight', thick: 0.08, reflex: true }),
  ump45: () => longGun({ length: 0.5, barrel: 0.1, stockLen: 0.2, mag: 'straight', body: C.dark, reflex: true }),
  p90: () => longGun({ length: 0.5, barrel: 0.06, bullpup: true, mag: 'top', magColor: C.glass, body: C.olive, thick: 0.1, reflex: true }),
  nova: () => longGun({ length: 0.85, barrel: 0.45, stock: C.wood, furniture: C.woodLight, stockLen: 0.24, mag: 'tube' }),
  xm1014: () => longGun({ length: 0.85, barrel: 0.42, stockLen: 0.24, mag: 'tube', body: C.dark, reflex: true }),
  galil: () => longGun({ length: 0.75, barrel: 0.3, stock: C.wood, furniture: C.wood, mag: 'curved', body: C.olive }),
  famas: () => longGun({ length: 0.6, barrel: 0.15, bullpup: true, mag: 'straight', body: C.metal, thick: 0.1, reflex: true }),
  ak47: () => longGun({ length: 0.8, barrel: 0.32, stock: C.wood, furniture: C.woodLight, mag: 'curved', magColor: C.orange }),
  m4a4: () => longGun({ length: 0.78, barrel: 0.3, stockLen: 0.2, mag: 'straight', body: C.dark, reflex: true }),
  aug: () => longGun({ length: 0.65, barrel: 0.18, bullpup: true, mag: 'straight', body: C.green, scope: 0.14, thick: 0.09 }),
  sg553: () => longGun({ length: 0.72, barrel: 0.26, mag: 'curved', body: C.tan, stock: C.tan, scope: 0.12 }),
  ssg08: () => longGun({ length: 0.95, barrel: 0.45, mag: 'straight', body: C.dark, stock: C.dark, stockLen: 0.24, scope: 0.24 }),
  awp: () => longGun({ length: 1.05, barrel: 0.5, mag: 'straight', body: C.green, stock: C.green, stockLen: 0.26, scope: 0.28, thick: 0.08 }),
  negev: () => longGun({ length: 0.9, barrel: 0.35, mag: 'box', body: C.dark, stockLen: 0.22, thick: 0.09, bipod: true, reflex: true }),
};

export function buildWeaponModel(id) {
  return (BUILDERS[id] ?? BUILDERS[WEAPONS[id] ? 'm4a4' : 'knife'])();
}
