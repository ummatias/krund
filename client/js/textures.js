import { BLOCK } from '../../shared/map.js';

export const TILE_PX = 16;
export const ATLAS_TILES = 8; // 8×8 grid → 128×128 canvas

// Original pixel palettes — earthy, slightly desaturated so the amber UI accent stays the loudest colour.
const TILES = {
  grassTop: { i: 0, base: '#5f9e3f', spots: ['#4f8a33', '#6fb04a', '#578f39'] },
  grassSide: { i: 1, base: '#7a5634', spots: ['#6a4a2c', '#86613c'], cap: '#5f9e3f' },
  dirt: { i: 2, base: '#7a5634', spots: ['#6a4a2c', '#86613c', '#704f30'] },
  stone: { i: 3, base: '#7d7f84', spots: ['#6e7075', '#8a8c91', '#75777c'] },
  cobble: { i: 4, base: '#6a6c70', pattern: 'cobble', spots: ['#585a5e', '#7f8185'] },
  planks: { i: 5, base: '#a7804c', pattern: 'planks', spots: ['#946f40', '#b58c55'] },
  logSide: { i: 6, base: '#5e4426', pattern: 'bark', spots: ['#4d371f', '#6b4e2d'] },
  logTop: { i: 7, base: '#a7804c', pattern: 'rings', spots: ['#8c6a3d'] },
  leaves: { i: 8, base: '#3f7a2e', spots: ['#336826', '#4b8c37', '#2b5a20'] },
  brick: { i: 9, base: '#9a4a3a', pattern: 'brick', spots: ['#8a4033', '#a85645'] },
  sand: { i: 10, base: '#d8c68e', spots: ['#cdb981', '#e1d09a'] },
  stoneBrick: { i: 11, base: '#76787d', pattern: 'stonebrick', spots: ['#6a6c71', '#83858a'] },
  bedrock: { i: 12, base: '#3b3c40', spots: ['#2c2d30', '#4a4b50', '#222326'] },
  crateSide: { i: 13, base: '#9c7442', pattern: 'crate', spots: ['#8a6538'] },
  crateTop: { i: 14, base: '#9c7442', pattern: 'crate', spots: ['#8a6538'] },
};

const BLOCK_TILES = {
  [BLOCK.GRASS]: { top: 'grassTop', bottom: 'dirt', side: 'grassSide' },
  [BLOCK.DIRT]: { top: 'dirt', bottom: 'dirt', side: 'dirt' },
  [BLOCK.STONE]: { top: 'stone', bottom: 'stone', side: 'stone' },
  [BLOCK.COBBLE]: { top: 'cobble', bottom: 'cobble', side: 'cobble' },
  [BLOCK.PLANKS]: { top: 'planks', bottom: 'planks', side: 'planks' },
  [BLOCK.LOG]: { top: 'logTop', bottom: 'logTop', side: 'logSide' },
  [BLOCK.LEAVES]: { top: 'leaves', bottom: 'leaves', side: 'leaves' },
  [BLOCK.BRICK]: { top: 'brick', bottom: 'brick', side: 'brick' },
  [BLOCK.SAND]: { top: 'sand', bottom: 'sand', side: 'sand' },
  [BLOCK.STONEBRICK]: { top: 'stoneBrick', bottom: 'stoneBrick', side: 'stoneBrick' },
  [BLOCK.BEDROCK]: { top: 'bedrock', bottom: 'bedrock', side: 'bedrock' },
  [BLOCK.CRATE]: { top: 'crateTop', bottom: 'crateTop', side: 'crateSide' },
};

// Half-texel inset stops neighbouring tiles bleeding in at mip/filter edges.
const INSET = 0.5 / (TILE_PX * ATLAS_TILES);

export function tileUV(index) {
  const col = index % ATLAS_TILES;
  const row = Math.floor(index / ATLAS_TILES);
  const u0 = col / ATLAS_TILES + INSET;
  const u1 = (col + 1) / ATLAS_TILES - INSET;
  // CanvasTexture flips Y: canvas row 0 is v = 1.
  const v1 = 1 - row / ATLAS_TILES - INSET;
  const v0 = 1 - (row + 1) / ATLAS_TILES + INSET;
  return [u0, v0, u1, v1];
}

export function blockUV(block, face) {
  const name = BLOCK_TILES[block]?.[face] ?? 'stone';
  return tileUV(TILES[name].i);
}

/** Average colour of a block's side tile, used for impact particles. */
export function blockColor(block) {
  return TILES[BLOCK_TILES[block]?.side ?? 'stone'].base;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintTile(ctx, tile) {
  const ox = (tile.i % ATLAS_TILES) * TILE_PX;
  const oy = Math.floor(tile.i / ATLAS_TILES) * TILE_PX;
  const r = rng(tile.i * 7919 + 13);
  const px = (x, y, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(ox + x, oy + y, 1, 1);
  };
  ctx.fillStyle = tile.base;
  ctx.fillRect(ox, oy, TILE_PX, TILE_PX);
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      if (r() < 0.45) px(x, y, tile.spots[Math.floor(r() * tile.spots.length)]);
    }
  }
  const dark = 'rgba(0,0,0,0.28)';
  const light = 'rgba(255,255,255,0.10)';
  switch (tile.pattern) {
    case 'planks':
      for (const y of [3, 7, 11, 15]) for (let x = 0; x < 16; x++) px(x, y, dark);
      for (const [x, y0] of [[5, 0], [12, 4], [3, 8], [10, 12]]) for (let y = y0; y < y0 + 3; y++) px(x, y, dark);
      break;
    case 'brick':
    case 'stonebrick': {
      const h = tile.pattern === 'brick' ? 4 : 8;
      const w = tile.pattern === 'brick' ? 8 : 16;
      for (let y = 0; y < 16; y += h) {
        for (let x = 0; x < 16; x++) px(x, y + h - 1, dark);
        const off = (y / h) % 2 ? w / 2 : 0;
        for (let x = off; x < 16; x += w) for (let yy = y; yy < y + h; yy++) px(x % 16, yy, dark);
        for (let x = 0; x < 16; x++) px(x, y, light);
      }
      break;
    }
    case 'cobble':
      for (let i = 0; i < 14; i++) {
        const cx = Math.floor(r() * 16);
        const cy = Math.floor(r() * 16);
        for (let k = 0; k < 4; k++) px((cx + k) % 16, cy, dark);
        for (let k = 0; k < 3; k++) px(cx, (cy + k) % 16, dark);
      }
      break;
    case 'bark':
      for (const x of [2, 6, 9, 13]) for (let y = 0; y < 16; y++) if (r() < 0.8) px(x, y, dark);
      break;
    case 'rings':
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const d = Math.round(Math.hypot(x - 7.5, y - 7.5));
          if (d % 3 === 0) px(x, y, dark);
        }
      }
      for (let i = 0; i < 16; i++) { px(i, 0, '#5e4426'); px(i, 15, '#5e4426'); px(0, i, '#5e4426'); px(15, i, '#5e4426'); }
      break;
    case 'crate':
      for (let i = 0; i < 16; i++) {
        px(i, 0, dark); px(i, 15, dark); px(0, i, dark); px(15, i, dark);
        px(i, 1, '#6e4f2a'); px(i, 14, '#6e4f2a'); px(1, i, '#6e4f2a'); px(14, i, '#6e4f2a');
        px(i, i, '#6e4f2a');
      }
      break;
    default:
      break;
  }
  if (tile.cap) {
    for (let x = 0; x < 16; x++) {
      const depth = 3 + (r() < 0.5 ? 1 : 0);
      for (let y = 0; y < depth; y++) px(x, y, y === depth - 1 ? '#4f8a33' : tile.cap);
    }
  }
}

export function paintAtlas(canvas) {
  canvas.width = TILE_PX * ATLAS_TILES;
  canvas.height = TILE_PX * ATLAS_TILES;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (const tile of Object.values(TILES)) paintTile(ctx, tile);
  return canvas;
}
