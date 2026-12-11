import * as THREE from 'three';

// Procedural pixel-art textures for models. Everything is painted in code at runtime: no image files,
// and seeded so every client sees the same pixels.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// BoxGeometry face order: +x, -x, +y, -y, +z, -z. Which box dimensions each face's (u, v) spans.
const FACE_DIMS = [['d', 'h'], ['d', 'h'], ['w', 'd'], ['w', 'd'], ['w', 'h'], ['w', 'h']];

/** A box whose UVs repeat a texture once per `tile` metres, so long barrels keep square pixels. */
export function tiledBoxGeometry(w, h, d, tile) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const dims = { w, h, d };
  const uv = geo.attributes.uv;
  for (let face = 0; face < 6; face++) {
    const [du, dv] = FACE_DIMS[face];
    const su = dims[du] / tile;
    const sv = dims[dv] / tile;
    for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  uv.needsUpdate = true;
  return geo;
}

function canvasTexture(size, paint, repeat = false) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  paint(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const hex = (c) => new THREE.Color(c);
const shade = (color, k) => `#${hex(color).multiplyScalar(k).getHexString()}`;

/** Fill with a colour, each pixel nudged lighter/darker: the basic "voxel material" look. */
function speckle(ctx, size, color, rng, spread = 0.14, x0 = 0, y0 = 0, w = size, h = size) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      ctx.fillStyle = shade(color, 1 - spread / 2 + rng() * spread);
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

const cache = new Map();
function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

/** Tileable grey grain; tinted by the material colour, so one texture serves every gun part. */
export function grainTexture() {
  return cached('grain', () => canvasTexture(8, (ctx, s) => {
    const rng = mulberry32(7);
    speckle(ctx, s, '#ffffff', rng, 0.3);
  }, true));
}

/** Wood with darker horizontal streaks, tileable. */
export function woodTexture() {
  return cached('wood', () => canvasTexture(8, (ctx, s) => {
    const rng = mulberry32(11);
    speckle(ctx, s, '#ffffff', rng, 0.12);
    ctx.fillStyle = 'rgba(60,30,10,0.35)';
    for (let y = 1; y < s; y += 3) ctx.fillRect(Math.floor(rng() * 3), y, s - 2, 1);
  }, true));
}

/** Painted single-face textures (16x16), keyed by name + colour. */
export function paintedTexture(key, paint) {
  return cached(`p:${key}`, () => canvasTexture(16, paint));
}

export { speckle, shade };
