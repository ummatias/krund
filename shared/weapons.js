// Distances are in blocks (1 block ≈ 1 m). Angles (spread, recoil) are in radians.
const GUN_DEFAULTS = {
  headMult: 2.5,
  legMult: 0.75,
  auto: false,
  pellets: 1,
  mag: 30,
  reserve: 90,
  reloadMs: 2500,
  drawMs: 550,
  spread: 0.004,
  moveSpread: 0.04,
  airSpread: 0.12,
  bloomPerShot: 0.004,
  bloomMax: 0.035,
  bloomRecover: 0.08,
  recoil: 0.012,
  recoilHoriz: 0.005,
  recoilRecover: 7,
  falloffPer10: 0.97,
  maxRange: 200,
  speedMult: 1,
  adsZoom: 1.3,
  adsSpreadMult: 0.6,
  scope: false,
  unscopedSpread: 0,
  // 'rifle' (low-power, AUG/SG 553) or 'sniper' (SSG 08/AWP) scope view; zoomLevels are the magnifications.
  scopeType: null,
  zoomLevels: null,
};

function gun(id, name, slot, type, props) {
  return { id, name, slot, type, ...GUN_DEFAULTS, ...props };
}

export const WEAPONS = {
  knife: {
    id: 'knife', name: 'Knife', slot: 'melee', type: 'knife',
    damage: 40, heavyDamage: 65, headMult: 1.5, legMult: 1,
    rpm: 150, heavyRpm: 60, auto: true, pellets: 1,
    // mag/reserve of -1 = melee, never runs out (JSON-safe stand-in for Infinity)
    mag: -1, reserve: -1, reloadMs: 0, drawMs: 400,
    spread: 0, moveSpread: 0, airSpread: 0, bloomPerShot: 0, bloomMax: 0, bloomRecover: 0,
    recoil: 0, recoilHoriz: 0, recoilRecover: 0,
    falloffPer10: 1, maxRange: 2.4, speedMult: 1.1,
    adsZoom: 1, adsSpreadMult: 1, scope: false, unscopedSpread: 0, scopeType: null, zoomLevels: null,
  },

  // Pistols
  glock18: gun('glock18', 'Glock-18', 'secondary', 'pistol', {
    damage: 26, rpm: 400, mag: 20, reserve: 120, reloadMs: 2200,
    spread: 0.010, moveSpread: 0.025, recoil: 0.014, falloffPer10: 0.92, speedMult: 1.05,
  }),
  usps: gun('usps', 'USP-S', 'secondary', 'pistol', {
    damage: 34, headMult: 2.8, rpm: 350, mag: 12, reserve: 72, reloadMs: 2200,
    spread: 0.006, moveSpread: 0.025, recoil: 0.016, falloffPer10: 0.95, speedMult: 1.05,
  }),
  p250: gun('p250', 'P250', 'secondary', 'pistol', {
    damage: 38, rpm: 400, mag: 13, reserve: 52, reloadMs: 2200,
    spread: 0.009, moveSpread: 0.03, recoil: 0.02, falloffPer10: 0.92, speedMult: 1.05,
  }),
  deagle: gun('deagle', 'Desert Eagle', 'secondary', 'pistol', {
    damage: 56, headMult: 2.5, rpm: 160, mag: 7, reserve: 35, reloadMs: 2200,
    spread: 0.008, moveSpread: 0.07, airSpread: 0.2, recoil: 0.05, recoilHoriz: 0.015,
    bloomPerShot: 0.02, bloomMax: 0.05, falloffPer10: 0.94,
  }),

  // SMGs
  mac10: gun('mac10', 'MAC-10', 'primary', 'smg', {
    damage: 22, headMult: 2.2, rpm: 800, auto: true, mag: 30, reserve: 120, reloadMs: 2600,
    spread: 0.018, moveSpread: 0.015, airSpread: 0.06, bloomPerShot: 0.002, bloomMax: 0.03,
    recoil: 0.007, recoilHoriz: 0.008, falloffPer10: 0.85, speedMult: 1.08,
  }),
  mp9: gun('mp9', 'MP9', 'primary', 'smg', {
    damage: 23, headMult: 2.2, rpm: 857, auto: true, mag: 30, reserve: 120, reloadMs: 2100,
    spread: 0.016, moveSpread: 0.015, airSpread: 0.06, bloomPerShot: 0.002, bloomMax: 0.028,
    recoil: 0.007, recoilHoriz: 0.006, falloffPer10: 0.87, speedMult: 1.08,
  }),
  ump45: gun('ump45', 'UMP-45', 'primary', 'smg', {
    damage: 30, headMult: 2.3, rpm: 666, auto: true, mag: 25, reserve: 100, reloadMs: 3500,
    spread: 0.014, moveSpread: 0.018, airSpread: 0.07, bloomPerShot: 0.003, bloomMax: 0.03,
    recoil: 0.009, recoilHoriz: 0.006, falloffPer10: 0.88, speedMult: 1.05,
  }),
  p90: gun('p90', 'P90', 'primary', 'smg', {
    damage: 22, headMult: 2.2, rpm: 857, auto: true, mag: 50, reserve: 100, reloadMs: 3300,
    spread: 0.017, moveSpread: 0.015, airSpread: 0.06, bloomPerShot: 0.0015, bloomMax: 0.03,
    recoil: 0.006, recoilHoriz: 0.006, falloffPer10: 0.88, speedMult: 1.05,
  }),

  // Shotguns
  nova: gun('nova', 'Nova', 'primary', 'shotgun', {
    damage: 18, headMult: 2, pellets: 9, rpm: 68, mag: 8, reserve: 32, reloadMs: 3000,
    spread: 0.075, moveSpread: 0.01, airSpread: 0.03, bloomPerShot: 0, recoil: 0.05, recoilHoriz: 0.01,
    falloffPer10: 0.55, maxRange: 60, adsSpreadMult: 0.85, speedMult: 1.0,
  }),
  xm1014: gun('xm1014', 'XM1014', 'primary', 'shotgun', {
    damage: 16, headMult: 2, pellets: 6, rpm: 240, mag: 7, reserve: 32, reloadMs: 3000,
    spread: 0.08, moveSpread: 0.01, airSpread: 0.03, bloomPerShot: 0.004, bloomMax: 0.02,
    recoil: 0.035, recoilHoriz: 0.012, falloffPer10: 0.55, maxRange: 60, adsSpreadMult: 0.85,
  }),

  // Rifles
  galil: gun('galil', 'Galil AR', 'primary', 'rifle', {
    damage: 28, headMult: 2.8, rpm: 666, auto: true, mag: 35, reserve: 90, reloadMs: 3000,
    spread: 0.005, bloomPerShot: 0.0045, recoil: 0.011, falloffPer10: 0.96,
  }),
  famas: gun('famas', 'FAMAS', 'primary', 'rifle', {
    damage: 27, headMult: 2.8, rpm: 666, auto: true, mag: 25, reserve: 90, reloadMs: 3300,
    spread: 0.005, bloomPerShot: 0.004, recoil: 0.010, falloffPer10: 0.96,
  }),
  ak47: gun('ak47', 'AK-47', 'primary', 'rifle', {
    damage: 34, headMult: 3, rpm: 600, auto: true, mag: 30, reserve: 90, reloadMs: 2500,
    spread: 0.004, moveSpread: 0.05, bloomPerShot: 0.005, bloomMax: 0.04,
    recoil: 0.016, recoilHoriz: 0.008, falloffPer10: 0.98, speedMult: 0.95,
  }),
  m4a4: gun('m4a4', 'M4A4', 'primary', 'rifle', {
    damage: 31, headMult: 2.9, rpm: 666, auto: true, mag: 30, reserve: 90, reloadMs: 3100,
    spread: 0.0035, moveSpread: 0.045, bloomPerShot: 0.004, bloomMax: 0.035,
    recoil: 0.012, recoilHoriz: 0.006, falloffPer10: 0.97, speedMult: 0.96,
  }),
  aug: gun('aug', 'AUG', 'primary', 'rifle', {
    damage: 30, headMult: 2.9, rpm: 600, auto: true, mag: 30, reserve: 90, reloadMs: 3800,
    spread: 0.0035, bloomPerShot: 0.0035, recoil: 0.011, falloffPer10: 0.98,
    adsZoom: 2, adsSpreadMult: 0.35, speedMult: 0.94, scopeType: 'rifle', zoomLevels: [2],
  }),
  sg553: gun('sg553', 'SG 553', 'primary', 'rifle', {
    damage: 32, headMult: 2.9, rpm: 545, auto: true, mag: 30, reserve: 90, reloadMs: 2800,
    spread: 0.0035, bloomPerShot: 0.004, recoil: 0.013, falloffPer10: 0.98,
    adsZoom: 2, adsSpreadMult: 0.35, speedMult: 0.93, scopeType: 'rifle', zoomLevels: [2],
  }),

  // Snipers
  ssg08: gun('ssg08', 'SSG 08', 'primary', 'sniper', {
    damage: 88, headMult: 2.5, rpm: 48, mag: 10, reserve: 90, reloadMs: 3700,
    spread: 0.0008, unscopedSpread: 0.07, moveSpread: 0.03, airSpread: 0.0, bloomPerShot: 0,
    recoil: 0.04, recoilHoriz: 0.006, falloffPer10: 0.99, speedMult: 1.02,
    scope: true, adsZoom: 4, adsSpreadMult: 1, scopeType: 'sniper', zoomLevels: [4, 8],
  }),
  awp: gun('awp', 'AWP', 'primary', 'sniper', {
    damage: 115, headMult: 2, legMult: 0.8, rpm: 41, mag: 5, reserve: 30, reloadMs: 3700,
    spread: 0.0005, unscopedSpread: 0.1, moveSpread: 0.08, airSpread: 0.15, bloomPerShot: 0,
    recoil: 0.06, recoilHoriz: 0.01, falloffPer10: 0.99, speedMult: 0.85,
    scope: true, adsZoom: 4.5, adsSpreadMult: 1, scopeType: 'sniper', zoomLevels: [4.5, 10],
  }),

  // Machine gun
  negev: gun('negev', 'Negev', 'primary', 'lmg', {
    damage: 26, headMult: 2.5, rpm: 800, auto: true, mag: 150, reserve: 200, reloadMs: 5700,
    spread: 0.03, moveSpread: 0.04, bloomPerShot: -0.0006, bloomMax: 0, recoil: 0.006, recoilHoriz: 0.008,
    falloffPer10: 0.95, speedMult: 0.82,
  }),
};

export const WEAPON_IDS = Object.keys(WEAPONS);
export const WEAPON_INDEX = Object.fromEntries(WEAPON_IDS.map((id, i) => [id, i]));
export const WEAPON_BY_INDEX = WEAPON_IDS;

export const isMelee = (weapon) => weapon.mag < 0;

export function fullAmmo(weaponIds) {
  return Object.fromEntries(weaponIds.map((id) => [id, { mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve }]));
}

/** Upper bound of spread a legit client could produce for this weapon (used by server validation). */
export function maxSpread(weapon) {
  const base = Math.max(weapon.spread, weapon.unscopedSpread || 0);
  return base + weapon.moveSpread + weapon.airSpread + Math.max(0, weapon.bloomMax);
}

// Arms race: each kill promotes you one weapon. Kill with the final knife to win.
export const ARMS_RACE_ORDER = [
  'm4a4', 'ak47', 'aug', 'famas', 'galil', 'p90', 'ump45', 'mp9',
  'mac10', 'xm1014', 'nova', 'negev', 'ssg08', 'awp', 'deagle', 'p250', 'glock18', 'knife',
];

export const DM_PRIMARIES = [
  'ak47', 'm4a4', 'aug', 'sg553', 'famas', 'galil', 'awp', 'ssg08',
  'p90', 'ump45', 'mp9', 'mac10', 'nova', 'xm1014', 'negev',
];
export const DM_SECONDARIES = ['glock18', 'usps', 'p250', 'deagle'];
export const DEFAULT_LOADOUT = { primary: 'ak47', secondary: 'usps' };

export function isValidLoadout(l) {
  return !!l && typeof l === 'object' && DM_PRIMARIES.includes(l.primary) && DM_SECONDARIES.includes(l.secondary);
}

export function falloffDamage(weapon, base, dist) {
  return base * Math.pow(weapon.falloffPer10, dist / 10);
}
