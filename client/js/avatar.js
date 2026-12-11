import * as THREE from 'three';
import { mulberry32, paintedTexture, speckle, shade } from './pixel-art.js';

// Original blocky "voxel operator" for other players. Each player's colour marks the sleeves, collar,
// helmet band and backpack patch so people can be told apart at a glance.
const SKIN = '#c99a74';
const PANTS = '#4a4f45';
const VEST = '#34372f';
const HELMET = '#556045';
const LEATHER = '#2a2420';
const GLOVE = '#26282c';
const GLASS = '#3d6f86';

const HIP_Y = 0.76;
const LEG_LEN = 0.76;

const mat = (map, color = '#ffffff') => new THREE.MeshLambertMaterial({ map, color });

function faceSet(side, overrides = {}) {
  // BoxGeometry face order: +x, -x, +y, -y, +z (back), -z (front).
  const order = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
  return order.map((k) => overrides[k] ?? side);
}

function plain(color, seed) {
  return paintedTexture(`plain:${color}:${seed}`, (ctx, s) => speckle(ctx, s, color, mulberry32(seed)));
}

function head() {
  const face = paintedTexture('face', (ctx, s) => {
    const rng = mulberry32(3);
    speckle(ctx, s, SKIN, rng, 0.08);
    ctx.fillStyle = shade(SKIN, 0.7); // brows
    ctx.fillRect(3, 6, 4, 1);
    ctx.fillRect(9, 6, 4, 1);
    ctx.fillStyle = '#f2eee5'; // eyes
    ctx.fillRect(3, 7, 4, 2);
    ctx.fillRect(9, 7, 4, 2);
    ctx.fillStyle = '#2b3440';
    ctx.fillRect(5, 7, 2, 2);
    ctx.fillRect(9, 7, 2, 2);
    ctx.fillStyle = shade(SKIN, 0.82); // nose shadow
    ctx.fillRect(7, 9, 2, 2);
    ctx.fillStyle = '#7a4a3a'; // mouth
    ctx.fillRect(6, 12, 4, 1);
    ctx.fillStyle = shade(SKIN, 0.75); // stubble
    for (let x = 4; x < 12; x++) if (rng() > 0.5) ctx.fillRect(x, 13 + Math.floor(rng() * 2), 1, 1);
  });
  const side = paintedTexture('head-side', (ctx, s) => {
    speckle(ctx, s, SKIN, mulberry32(4), 0.08);
    ctx.fillStyle = shade(SKIN, 0.8); // ear
    ctx.fillRect(7, 7, 3, 4);
    ctx.fillStyle = '#3a2c22'; // short hair under the helmet
    ctx.fillRect(0, 0, s, 3);
  });
  const back = paintedTexture('head-back', (ctx, s) => {
    speckle(ctx, s, SKIN, mulberry32(5), 0.08);
    speckle(ctx, s, '#3a2c22', mulberry32(6), 0.2, 0, 0, s, 6);
  });
  return new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), faceSet(mat(side), { pz: mat(back), nz: mat(face), py: mat(plain('#3a2c22', 8)) }));
}

function helmet(color) {
  const shell = paintedTexture(`helmet:${color}`, (ctx, s) => {
    speckle(ctx, s, HELMET, mulberry32(9), 0.16);
    speckle(ctx, s, color, mulberry32(10), 0.1, 0, 10, s, 3); // colour band
  });
  const top = plain(HELMET, 12);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.46), faceSet(mat(shell), { py: mat(top), ny: mat(top) })));
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.08), mat(top));
  brim.position.set(0, -0.06, -0.26);
  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.05), faceSet(mat(plain(LEATHER, 13)), { nz: mat(paintedTexture('goggles', (ctx, s) => {
    speckle(ctx, s, LEATHER, mulberry32(14));
    speckle(ctx, s, GLASS, mulberry32(15), 0.25, 1, 3, 6, 10);
    speckle(ctx, s, GLASS, mulberry32(16), 0.25, 9, 3, 6, 10);
  })) }));
  goggles.position.set(0, 0.02, -0.245);
  g.add(brim, goggles);
  return g;
}

function torso(color) {
  const front = paintedTexture(`vest-front:${color}`, (ctx, s) => {
    speckle(ctx, s, color, mulberry32(20), 0.14); // shirt
    speckle(ctx, s, VEST, mulberry32(21), 0.16, 2, 3, 12, 13); // vest panel
    ctx.fillStyle = shade(color, 0.85); // collar
    ctx.fillRect(5, 0, 6, 2);
    ctx.fillStyle = shade(VEST, 0.7); // three magazine pouches
    for (const x of [3, 7, 11]) ctx.fillRect(x, 9, 3, 5);
    ctx.fillStyle = shade(VEST, 1.35);
    for (const x of [3, 7, 11]) ctx.fillRect(x, 9, 3, 1);
  });
  const side = paintedTexture(`vest-side:${color}`, (ctx, s) => {
    speckle(ctx, s, color, mulberry32(22), 0.14);
    speckle(ctx, s, VEST, mulberry32(23), 0.16, 3, 3, 10, 13);
  });
  const back = paintedTexture(`vest-back:${color}`, (ctx, s) => {
    speckle(ctx, s, color, mulberry32(24), 0.14);
    speckle(ctx, s, VEST, mulberry32(25), 0.16, 2, 3, 12, 13);
  });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.3), faceSet(mat(side), { nz: mat(front), pz: mat(back), py: mat(plain(color, 26)) }));
  body.position.y = 0.31;
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.12), faceSet(mat(plain(VEST, 27)), { pz: mat(paintedTexture(`pack:${color}`, (ctx, s) => {
    speckle(ctx, s, VEST, mulberry32(28), 0.16);
    speckle(ctx, s, color, mulberry32(29), 0.1, 5, 4, 6, 4); // patch
    ctx.fillStyle = shade(VEST, 0.65);
    ctx.fillRect(1, 10, 14, 1);
  })) }));
  pack.position.set(0, 0.36, 0.21);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.32), faceSet(mat(plain(LEATHER, 30)), { nz: mat(paintedTexture('buckle', (ctx, s) => {
    speckle(ctx, s, LEATHER, mulberry32(31));
    ctx.fillStyle = '#a89a72';
    ctx.fillRect(6, 3, 4, 10);
  })) }));
  belt.position.y = 0.04;
  g.add(body, pack, belt);
  return g;
}

function leg(x) {
  // Pivot at the hip so walking swings from the hip, not from the knee.
  const pivot = new THREE.Group();
  pivot.position.set(x, HIP_Y, 0);
  const pantsTex = paintedTexture('pants', (ctx, s) => {
    speckle(ctx, s, PANTS, mulberry32(40), 0.16);
    ctx.fillStyle = shade(PANTS, 0.8); // side pocket
    ctx.fillRect(10, 3, 4, 4);
  });
  const kneeTex = paintedTexture('pants-front', (ctx, s) => {
    speckle(ctx, s, PANTS, mulberry32(41), 0.16);
    speckle(ctx, s, '#2b2d30', mulberry32(42), 0.12, 3, 7, 10, 4); // knee pad
  });
  const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.22, LEG_LEN - 0.12, 0.24), faceSet(mat(pantsTex), { nz: mat(kneeTex) }));
  thigh.position.y = -(LEG_LEN - 0.12) / 2;
  const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.32), faceSet(mat(plain(LEATHER, 43)), { ny: mat(plain('#5a5048', 44)) }));
  boot.position.set(0, -LEG_LEN + 0.065, -0.03);
  pivot.add(thigh, boot);
  return pivot;
}

/** Sleeve and glove textures, shared with the first-person arms so they match what others see. */
export function sleeveTexture(color) {
  return paintedTexture(`sleeve:${color}`, (ctx, s) => {
    speckle(ctx, s, color, mulberry32(50), 0.14);
    ctx.fillStyle = shade(color, 0.7);
    ctx.fillRect(0, 11, s, 2); // cuff seam
  });
}

export function gloveTexture() {
  return plain(GLOVE, 51);
}

function arm(x, color) {
  const sleeve = sleeveTexture(color);
  const g = new THREE.Group();
  const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.42), mat(sleeve));
  upperArm.position.set(x, 0, -0.14);
  const glove = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.12), mat(gloveTexture()));
  glove.position.set(x, 0, -0.41);
  g.add(upperArm, glove);
  return g;
}

/**
 * Frees what this avatar owns: its geometry and its cloned materials. Textures are shared through the
 * pixel-art cache and guns through the weapon-model cache, so both are left alone.
 */
export function disposeAvatar(avatar) {
  const visit = (o) => {
    if (o === avatar.gunMount) return;
    if (o.isMesh) {
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
    }
    for (const c of o.children) visit(c);
  };
  visit(avatar.root);
}

/** Same interface the animation code expects: root, legs, upper, head, arms, gunMount, legL, legR, materials. */
export function buildAvatar(color) {
  const root = new THREE.Group();
  const legs = new THREE.Group();
  const legL = leg(-0.13);
  const legR = leg(0.13);
  legs.add(legL, legR);

  const upper = new THREE.Group();
  upper.position.y = HIP_Y;
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.62;
  const h = head();
  h.position.y = 0.2;
  const hel = helmet(color);
  hel.position.y = 0.42;
  headGroup.add(h, hel);

  const arms = new THREE.Group();
  arms.position.set(0, 0.52, 0);
  arms.add(arm(-0.3, color), arm(0.3, color));
  const gunMount = new THREE.Group();
  gunMount.position.set(0.12, -0.02, -0.4);
  arms.add(gunMount);

  upper.add(torso(color), headGroup, arms);
  root.add(legs, upper);

  // Materials are per avatar (textures are shared), so hit flashes only light up this player.
  const materials = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    for (const m of [o.material].flat()) materials.push(m);
  });
  return { root, legs, upper, head: headGroup, arms, gunMount, legL, legR, materials };
}

