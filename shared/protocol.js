import { WEAPON_INDEX, WEAPON_BY_INDEX } from './weapons.js';

export const MSG = {
  // client → server
  HELLO: 'hello',
  STATE: 'state',
  SHOOT: 'shoot',
  RELOAD: 'reload',
  SWITCH_WEAPON: 'switch_weapon',
  LOADOUT: 'loadout',
  CHAT: 'chat',
  HOST_SET_MODE: 'host_set_mode',
  HOST_RESTART: 'host_restart',
  HOST_ADD_BOT: 'host_add_bot',
  HOST_REMOVE_BOT: 'host_remove_bot',
  HOST_BOT_DIFFICULTY: 'host_bot_difficulty',
  PONG: 'pong',
  // server → client
  WELCOME: 'welcome',
  ERROR: 'error',
  SNAPSHOT: 'snapshot',
  PLAYER_JOINED: 'player_joined',
  PLAYER_LEFT: 'player_left',
  SCORES: 'scores',
  SPAWN: 'spawn',
  EQUIP: 'equip',
  AMMO: 'ammo',
  CORRECTION: 'correction',
  SHOT: 'shot',
  HIT: 'hit',
  DAMAGED: 'damaged',
  KILL: 'kill',
  MATCH: 'match',
  PING: 'ping',
  TOAST: 'toast',
};

export const ERROR_CODE = {
  SERVER_FULL: 'server_full',
};

export const FLAGS = {
  CROUCH: 1,
  ALIVE: 2,
  ON_GROUND: 4,
  PROTECTED: 8,
  ADS: 16,
};

// Impact kinds inside a `shot` message
export const IMPACT = { NONE: 0, WALL: 1, PLAYER: 2 };

/** Rounds to millimetres for the wire and normalises -0. */
export const round3 = (v) => {
  const n = Math.round(v * 1000) / 1000;
  return n === 0 ? 0 : n; // normalise -0
};

export function encodeSnapshotPlayer(p) {
  const flags =
    (p.crouch ? FLAGS.CROUCH : 0) |
    (p.alive ? FLAGS.ALIVE : 0) |
    (p.onGround ? FLAGS.ON_GROUND : 0) |
    (p.protected ? FLAGS.PROTECTED : 0) |
    (p.ads ? FLAGS.ADS : 0);
  return [p.id, round3(p.x), round3(p.y), round3(p.z), round3(p.yaw), round3(p.pitch), flags, WEAPON_INDEX[p.weapon] ?? 0];
}

export function decodeSnapshotPlayer(a) {
  const [id, x, y, z, yaw, pitch, flags, w] = a;
  return {
    id, x, y, z, yaw, pitch,
    crouch: !!(flags & FLAGS.CROUCH),
    alive: !!(flags & FLAGS.ALIVE),
    onGround: !!(flags & FLAGS.ON_GROUND),
    protected: !!(flags & FLAGS.PROTECTED),
    ads: !!(flags & FLAGS.ADS),
    weapon: WEAPON_BY_INDEX[w] ?? 'knife',
  };
}
