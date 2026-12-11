export const SERVER_TICK_HZ = 30;
export const SNAPSHOT_HZ = 30;
export const CLIENT_SEND_HZ = 30;
export const INTERP_DELAY_MS = 100;
// Lag compensation: how far back the server may rewind targets to match what a shooter saw.
// A shooter sees targets (interpolation delay + round trip) in the past; this covers the client's largest
// interpolation delay (ServerClock.MAX_DELAY, 200 ms) plus a 100 ms LAN round trip.
export const MAX_REWIND_MS = 300;

export const PLAYER = {
  radius: 0.3,
  height: 1.8,
  crouchHeight: 1.35,
  eyeHeight: 1.62,
  crouchEyeHeight: 1.2,
  maxHealth: 100,
  walkSpeed: 7.5,
  crouchSpeedMult: 0.45,
  adsSpeedMult: 0.7,
  jumpVelocity: 8.2,
  gravity: 24,
  groundAccel: 10,
  airAccel: 2.2,
  // Bunny-hop top speed. The server's movement check is derived from it, so the two can never drift apart.
  maxAirSpeed: 13,
  friction: 6,
  stopSpeed: 2,
  stepHeight: 1.0,
};

export const SPAWN_PROTECTION_MS = 1500;
export const REBUY_WINDOW_MS = 8000;
export const MATCH_END_DELAY_MS = 10000;
export const MAX_NAME_LENGTH = 16;
export const MAX_CHAT_LENGTH = 120;

export const MODES = {
  deathmatch: {
    id: 'deathmatch',
    name: 'Deathmatch',
    fragLimit: 30,
    timeLimitMs: 10 * 60 * 1000,
    respawnMs: 2500,
  },
  armsrace: {
    id: 'armsrace',
    name: 'Arms Race',
    timeLimitMs: 15 * 60 * 1000,
    respawnMs: 2000,
  },
};

/** Guards against prototype keys ('constructor', '__proto__') and non-strings from the wire. */
export const isModeId = (mode) => typeof mode === 'string' && Object.hasOwn(MODES, mode);

// Per-player chat token bucket.
export const CHAT_LIMIT = { burst: 3, perSecond: 1 };

// Same values as the --c-player-1…12 design tokens so 3D models match the HUD.
export const PLAYER_COLORS = [
  '#ff7a5c', '#5ab0ff', '#6fdc5a', '#ffd24a', '#c38cff', '#4fe0d8',
  '#ff9f43', '#ff7ac6', '#b8c4cc', '#c6e85a', '#8f9cff', '#e8b07c',
];

export const MAX_PLAYERS = 12;
export const DEFAULT_SEED = 1337;
export const DEFAULT_PORT = 3000;

export const NET = {
  helloTimeoutMs: 5000,
  connectTimeoutMs: 5000,
  reconnectBackoffMs: [1000, 2000, 4000],
  pingIntervalMs: 2000,
  scoresIntervalMs: 2000,
  maxMessagesPerSecond: 120,
  maxMessageBytes: 4096,
};

// Server-side movement validation. Bunny-hopping legitimately exceeds walk speed,
// so the allowance is generous; it exists to stop teleports, not to police skill.
export const MOVE_TOLERANCE = {
  speedMult: 1.15,
  slackPerSec: 2,
  flatSlack: 0.5,
  maxFallSpeed: 40,
  correctionCooldownMs: 250,
};

// Accepted jitter between client fire cadence and server clock.
export const FIRE_RATE_TOLERANCE = 0.85;
// Extra cone (radians) allowed between reported view and bullet directions.
export const AIM_CONE_SLACK = 0.02;
export const MAX_SHOT_ORIGIN_OFFSET = 1.5;
// Client and server start reload/draw timers at slightly different moments.
export const TIMING_SLACK_MS = 100;
// Shots that arrive just after the shooter died still count, so mutual kills ("trades") work.
export const TRADE_WINDOW_MS = 120;

// Server-side bots for testing and filling small lobbies. Reaction is how long an enemy must be in sight
// before the first shot; aim error is the cone the bot's aim wanders in once it has settled on a target.
export const BOT_DIFFICULTY = {
  easy: { reactionMs: 700, aimErrorDeg: 6, strafe: false, jump: false },
  normal: { reactionMs: 400, aimErrorDeg: 3, strafe: true, jump: false },
  hard: { reactionMs: 220, aimErrorDeg: 1.2, strafe: true, jump: true },
};
export const isBotDifficulty = (d) => typeof d === 'string' && Object.hasOwn(BOT_DIFFICULTY, d);

export const BOT = {
  defaultDifficulty: 'normal',
  namePrefix: 'BOT ',
  names: ['Ash', 'Birch', 'Cobble', 'Dusk', 'Ember', 'Flint', 'Gravel', 'Hazel', 'Iron', 'Jade', 'Kelp', 'Loam'],
  viewRange: 50,
  fovDeg: 150,
  // While newly tracking a target the aim error starts this many times wider and settles over trackSettleMs.
  initialAimErrorMult: 3,
  trackSettleMs: 600,
  // A bot that was just shot turns toward the attacker even if they were outside its field of view.
  attackerMemoryMs: 1500,
  stuckMs: 2000,
  stuckDist: 0.5,
  arriveDist: 1.5,
  waypointDist: 0.35, // close enough to a stair waypoint to head for the next one
  strafeSwitchMs: [350, 900],
  jumpChancePerSec: 0.6,
};
