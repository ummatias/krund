import * as THREE from 'three';
import { BLOCK } from '../../shared/map.js';

// corners are listed counter-clockwise seen from outside: bottom-left, bottom-right, top-right, top-left
const FACES = [
  { dir: [1, 0, 0], kind: 'side', shade: 0.8, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { dir: [-1, 0, 0], kind: 'side', shade: 0.8, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { dir: [0, 1, 0], kind: 'top', shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { dir: [0, -1, 0], kind: 'bottom', shade: 0.5, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { dir: [0, 0, 1], kind: 'side', shade: 0.68, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { dir: [0, 0, -1], kind: 'side', shade: 0.68, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];
const AO_LEVELS = [0.45, 0.65, 0.82, 1];

function vertexAO(map, x, y, z, dir, corner) {
  // Neighbours live in the layer the face looks into; step toward the corner on the two tangent axes.
  const n = [x + dir[0], y + dir[1], z + dir[2]];
  const axes = [0, 1, 2].filter((a) => dir[a] === 0);
  const step = axes.map((a) => (corner[a] === 1 ? 1 : -1));
  const at = (da, db) => {
    const p = [...n];
    p[axes[0]] += da;
    p[axes[1]] += db;
    return map.isSolid(p[0], p[1], p[2]) ? 1 : 0;
  };
  const s1 = at(step[0], 0);
  const s2 = at(0, step[1]);
  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + at(step[0], step[1]));
}

/** Pure mesher: visible faces only, per-vertex AO baked into colours. */
export function buildGeometry(map, uvLookup) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  let faceCount = 0;

  for (let y = 0; y < map.h; y++) {
    for (let z = 0; z < map.d; z++) {
      for (let x = 0; x < map.w; x++) {
        const block = map.get(x, y, z);
        if (block === BLOCK.AIR) continue;
        for (const f of FACES) {
          if (map.isSolid(x + f.dir[0], y + f.dir[1], z + f.dir[2])) continue;
          const [u0, v0, u1, v1] = uvLookup(block, f.kind);
          const faceUV = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
          const base = positions.length / 3;
          const ao = [];
          f.corners.forEach((c, i) => {
            positions.push(x + c[0], y + c[1], z + c[2]);
            normals.push(...f.dir);
            uvs.push(...faceUV[i]);
            const level = vertexAO(map, x, y, z, f.dir, c);
            ao.push(level);
            const shade = f.shade * AO_LEVELS[level];
            colors.push(shade, shade, shade);
          });
          // Flip the diagonal so AO gradients don't show a visible seam.
          if (ao[0] + ao[2] < ao[1] + ao[3]) indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
          else indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
          faceCount++;
        }
      }
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    faceCount,
  };
}

export function createAtlasTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWorldMesh(map, uvLookup, texture) {
  const g = buildGeometry(map, uvLookup);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(g.normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(g.uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(g.colors, 3));
  geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
  geo.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial({ map: texture, vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'world';
  return mesh;
}
