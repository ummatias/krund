import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game.js';
import { MSG, ERROR_CODE } from '../shared/protocol.js';
import { MODES, MAX_PLAYERS, SPAWN_PROTECTION_MS, MATCH_END_DELAY_MS, REBUY_WINDOW_MS, PLAYER, MAX_REWIND_MS } from '../shared/constants.js';
import { WEAPONS } from '../shared/weapons.js';
import { viewDir } from '../server/combat.js';
import { flatMap } from './helpers.js';
import { MOVE_CAP, MOVE_RATE } from '../server/movement.js';

const YAW_PLUS_X = -Math.PI / 2;

function setup(mode = 'deathmatch') {
  let t = 1_000_000;
  const sent = [];
  const map = flatMap(40, 10, 40);
  map.spawns = [[5.5, 1, 5.5], [34.5, 1, 34.5], [5.5, 1, 34.5], [34.5, 1, 5.5]];
  const game = new Game({
    map, seed: 1, mode,
    now: () => t,
    rng: () => 0.5,
    send: (to, msg) => sent.push({ to, msg }),
    broadcast: (msg, except) => sent.push({ to: 'all', except, msg }),
  });
  const h = {
    game, sent,
    advance(ms) { t += ms; game.tick(); },
    now: () => t,
    of(type, to) { return sent.filter((s) => s.msg.type === type && (to === undefined || s.to === to)).map((s) => s.msg); },
    last(type, to) { return h.of(type, to).at(-1); },
    join(name = 'P') { return game.join(name).id; },
    p(id) { return game.players.get(id); },
    place(id, x, z) { Object.assign(game.players.get(id), { x, y: 1, z, protectedUntil: 0 }); },
    fire(id, overrides = {}) {
      const p = game.players.get(id);
      game.handle(id, {
        type: MSG.SHOOT, weapon: p.activeWeapon,
        origin: [p.x, p.y + PLAYER.eyeHeight, p.z], dirs: [viewDir(YAW_PLUS_X, 0)],
        yaw: YAW_PLUS_X, pitch: 0, ...overrides,
      });
    },
    killWithRifle(shooterId, victimId) {
      for (let i = 0; i < 20 && game.players.get(victimId).alive; i++) {
        h.fire(shooterId);
        t += 200;
      }
    },
  };
  return h;
}

// --- join / leave / host ---

test('join sends welcome, spawns the player and makes the first player host', () => {
  const h = setup();
  const id = h.join('Ana');
  const welcome = h.last(MSG.WELCOME, id);
  assert.equal(welcome.id, id);
  assert.equal(welcome.host_id, id);
  assert.equal(welcome.seed, 1);
  assert.equal(welcome.match.mode, 'deathmatch');
  const spawn = h.last(MSG.SPAWN, id);
  assert.equal(spawn.spawn_seq, 1);
  assert.equal(spawn.hp, 100);
  assert.deepEqual(spawn.weapons, ['ak47', 'usps', 'knife']);
  assert.equal(h.p(id).alive, true);
});

test('names are trimmed, capped, defaulted and de-duplicated', () => {
  const h = setup();
  const a = h.join('  Matias  ');
  const b = h.join('Matias');
  const c = h.join('   ');
  const d = h.join('A'.repeat(40));
  const e = h.join('bad\u0000\nname');
  assert.equal(h.p(a).name, 'Matias');
  assert.equal(h.p(b).name, 'Matias (2)');
  assert.equal(h.p(c).name, 'Player');
  assert.equal(h.p(d).name.length, 16);
  assert.equal(h.p(e).name, 'badname');
});

test('the 13th player is rejected with server_full', () => {
  const h = setup();
  for (let i = 0; i < MAX_PLAYERS; i++) assert.equal(h.game.join(`p${i}`).ok, true);
  const r = h.game.join('late');
  assert.deepEqual(r, { ok: false, code: ERROR_CODE.SERVER_FULL });
});

test('host passes to the next-oldest player when the host leaves', () => {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  h.join('C');
  h.game.leave(a);
  assert.equal(h.game.hostId, b);
  assert.equal(h.last(MSG.PLAYER_LEFT).id, a);
  assert.equal(h.last(MSG.SCORES).host_id, b);
});

test('colour slots are reused after a player leaves', () => {
  const h = setup();
  const a = h.join('A');
  h.join('B');
  const slotA = h.p(a).slot;
  h.game.leave(a);
  const c = h.join('C');
  assert.equal(h.p(c).slot, slotA);
});

// --- state / movement ---

test('state with a stale spawn_seq is ignored', () => {
  const h = setup();
  const id = h.join();
  const before = { ...h.p(id) };
  h.advance(33);
  h.game.handle(id, { type: MSG.STATE, spawn_seq: 0, pos: [before.x + 0.1, 1, before.z], yaw: 0, pitch: 0 });
  assert.equal(h.p(id).x, before.x);
});

test('valid movement is accepted; a teleport is corrected', () => {
  const h = setup();
  const id = h.join();
  const p = h.p(id);
  const x0 = p.x;
  h.advance(33);
  h.game.handle(id, { type: MSG.STATE, spawn_seq: 1, pos: [x0 + 0.2, 1, p.z], yaw: 1, pitch: 0.1, crouch: true });
  assert.equal(p.x, x0 + 0.2);
  assert.equal(p.crouch, true);
  h.advance(33);
  h.game.handle(id, { type: MSG.STATE, spawn_seq: 1, pos: [30, 1, 30], yaw: 1, pitch: 0 });
  assert.equal(p.x, x0 + 0.2);
  assert.deepEqual(h.last(MSG.CORRECTION, id).pos, [p.x, p.y, p.z]);
});

// --- reload / switch / loadout ---

test('reload refills the magazine from reserve after reloadMs', () => {
  const h = setup();
  const id = h.join();
  const p = h.p(id);
  p.ammo.ak47.mag = 10;
  h.game.handle(id, { type: MSG.RELOAD });
  assert.ok(h.last(MSG.AMMO, id).reloading_ms > 0);
  h.advance(WEAPONS.ak47.reloadMs + 10);
  assert.equal(p.ammo.ak47.mag, 30);
  assert.equal(p.ammo.ak47.reserve, WEAPONS.ak47.reserve - 20);
  assert.equal(h.last(MSG.AMMO, id).mag, 30);
});

test('switching weapons cancels a reload', () => {
  const h = setup();
  const id = h.join();
  const p = h.p(id);
  p.ammo.ak47.mag = 10;
  h.game.handle(id, { type: MSG.RELOAD });
  h.game.handle(id, { type: MSG.SWITCH_WEAPON, weapon: 'usps' });
  h.advance(WEAPONS.ak47.reloadMs + 10);
  assert.equal(p.activeWeapon, 'usps');
  assert.equal(p.ammo.ak47.mag, 10);
});

test('loadout applies now inside the rebuy window, otherwise on next spawn', () => {
  const h = setup();
  const id = h.join();
  h.game.handle(id, { type: MSG.LOADOUT, primary: 'awp', secondary: 'deagle' });
  assert.deepEqual(h.last(MSG.EQUIP, id).weapons, ['awp', 'deagle', 'knife']);

  h.advance(REBUY_WINDOW_MS + 1);
  h.game.handle(id, { type: MSG.LOADOUT, primary: 'nova', secondary: 'glock18' });
  assert.equal(h.p(id).activeWeapon, 'awp');
  assert.equal(h.last(MSG.TOAST, id).code, 'loadout_next_spawn');
});

test('invalid loadout ids are ignored', () => {
  const h = setup();
  const id = h.join();
  h.game.handle(id, { type: MSG.LOADOUT, primary: 'knife', secondary: 'awp' });
  assert.deepEqual(h.p(id).loadout, { primary: 'ak47', secondary: 'usps' });
});

// --- combat ---

test('killing a player broadcasts kill, updates scores and respawns the victim', () => {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, 5.5);
  h.place(b, 15.5, 5.5);
  h.killWithRifle(a, b);
  const kill = h.last(MSG.KILL);
  assert.equal(kill.killer_id, a);
  assert.equal(kill.victim_id, b);
  assert.equal(kill.weapon, 'ak47');
  assert.equal(h.p(a).kills, 1);
  assert.equal(h.p(b).deaths, 1);
  assert.ok(h.of(MSG.HIT, a).length > 0);
  assert.ok(h.of(MSG.DAMAGED, b).length > 0);
  assert.ok(h.of(MSG.SHOT).every((s) => s.id === a));

  h.advance(MODES.deathmatch.respawnMs + 10);
  assert.equal(h.p(b).alive, true);
  assert.equal(h.last(MSG.SPAWN, b).spawn_seq, 2);
});

test('spawn protection blocks damage until it expires or the protected player fires', () => {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  Object.assign(h.p(a), { x: 5.5, z: 5.5, protectedUntil: 0 });
  Object.assign(h.p(b), { x: 15.5, z: 5.5 }); // still protected
  h.advance(600); // past weapon draw, still inside the 1.5s protection
  h.fire(a);
  assert.equal(h.p(b).hp, 100);
  h.advance(300);
  h.fire(b, { dirs: [viewDir(Math.PI, 0)], yaw: Math.PI }); // b fires away from a → loses protection
  h.advance(300);
  h.fire(a);
  assert.ok(h.p(b).hp < 100);
});

test('empty magazine shot is rejected and ammo is resynced', () => {
  const h = setup();
  const a = h.join('A');
  h.p(a).ammo.ak47.mag = 0;
  h.fire(a);
  assert.equal(h.of(MSG.SHOT).length, 0);
  assert.equal(h.last(MSG.AMMO, a).mag, 0);
});

test('players who trade kills inside the trade window both die and both score', () => {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, 5.5);
  h.place(b, 15.5, 5.5);
  Object.assign(h.p(a), { hp: 1 });
  Object.assign(h.p(b), { hp: 1 });
  h.fire(a);
  assert.equal(h.p(b).alive, false);
  h.fire(b, { dirs: [viewDir(Math.PI / 2, 0)], yaw: Math.PI / 2 });
  assert.equal(h.p(a).alive, false);
  assert.equal(h.p(a).kills, 1);
  assert.equal(h.p(b).kills, 1);
});

// --- match lifecycle ---

test('reaching the frag limit ends the match, blocks shooting and restarts after the delay', () => {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, 5.5);
  h.place(b, 15.5, 5.5);
  h.p(a).kills = MODES.deathmatch.fragLimit - 1;
  h.killWithRifle(a, b);
  const ended = h.last(MSG.MATCH);
  assert.equal(ended.state, 'ended');
  assert.equal(ended.winner_id, a);
  assert.equal(ended.reason, 'frag_limit');

  const shotsBefore = h.of(MSG.SHOT).length;
  h.fire(a);
  assert.equal(h.of(MSG.SHOT).length, shotsBefore);

  h.advance(MATCH_END_DELAY_MS + 10);
  assert.equal(h.last(MSG.MATCH).state, 'playing');
  assert.equal(h.p(a).kills, 0);
  assert.equal(h.p(b).alive, true);
});

test('time limit ends the match with the leader as winner', () => {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  h.p(b).kills = 3;
  h.advance(MODES.deathmatch.timeLimitMs + 10);
  const ended = h.last(MSG.MATCH);
  assert.equal(ended.state, 'ended');
  assert.equal(ended.winner_id, b);
  assert.equal(ended.reason, 'time');
  assert.ok(a);
});

test('a player joining during match end waits for the next match', () => {
  const h = setup();
  h.join('A');
  h.advance(MODES.deathmatch.timeLimitMs + 10);
  const late = h.join('Late');
  assert.equal(h.p(late).alive, false);
  assert.equal(h.last(MSG.WELCOME, late).match.state, 'ended');
  h.advance(MATCH_END_DELAY_MS + 10);
  assert.equal(h.p(late).alive, true);
});

test('only the host can change mode; changing mode restarts in arms race', () => {
  const h = setup();
  const host = h.join('Host');
  const guest = h.join('Guest');
  h.game.handle(guest, { type: MSG.HOST_SET_MODE, mode: 'armsrace' });
  assert.equal(h.game.match.mode, 'deathmatch');
  h.game.handle(host, { type: MSG.HOST_SET_MODE, mode: 'armsrace' });
  assert.equal(h.game.match.mode, 'armsrace');
  assert.deepEqual(h.p(guest).weapons, ['m4a4', 'knife']);
  h.game.handle(host, { type: MSG.HOST_SET_MODE, mode: 'nonsense' });
  assert.equal(h.game.match.mode, 'armsrace');
});

test('arms race kill promotes and re-equips the killer', () => {
  const h = setup('armsrace');
  const a = h.join('A');
  const b = h.join('B');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, 5.5);
  h.place(b, 15.5, 5.5);
  h.killWithRifle(a, b);
  assert.equal(h.p(a).level, 1);
  const equip = h.last(MSG.EQUIP, a);
  assert.deepEqual(equip.weapons, ['ak47', 'knife']);
  assert.equal(equip.level, 1);
});

test('chat is trimmed, capped and broadcast; empty chat is dropped', () => {
  const h = setup();
  const a = h.join('A');
  h.game.handle(a, { type: MSG.CHAT, text: '  hi there  ' });
  assert.equal(h.last(MSG.CHAT).text, 'hi there');
  h.game.handle(a, { type: MSG.CHAT, text: 'x'.repeat(500) });
  assert.equal(h.last(MSG.CHAT).text.length, 120);
  const count = h.of(MSG.CHAT).length;
  h.game.handle(a, { type: MSG.CHAT, text: '   ' });
  assert.equal(h.of(MSG.CHAT).length, count);
});

test('snapshot encodes every player; info reports mode and count', () => {
  const h = setup();
  h.join('A');
  h.join('B');
  assert.equal(h.game.snapshot().players.length, 2);
  assert.deepEqual(h.game.info(), { mode: 'deathmatch', players: 2, bots: 0, max_players: MAX_PLAYERS, seed: 1 });
});

test('pong updates ping', () => {
  const h = setup();
  const a = h.join('A');
  const sentAt = h.now();
  h.advance(12);
  h.game.handle(a, { type: MSG.PONG, server_time: sentAt });
  assert.equal(h.p(a).ping, 12);
});

// --- review round 1 ---

test('host_set_mode ignores prototype keys, arrays and non-strings', () => {
  const h = setup();
  const host = h.join('Host');
  for (const mode of ['constructor', '__proto__', 'toString', ['armsrace'], 42, null]) {
    h.game.handle(host, { type: MSG.HOST_SET_MODE, mode });
    assert.equal(h.game.match.mode, 'deathmatch');
    assert.ok(Number.isFinite(h.game.match.endsAt));
  }
});

test('a burst of state messages cannot move faster than the time-based budget', () => {
  const h = setup();
  const id = h.join();
  const p = h.p(id);
  h.advance(1000);
  const x0 = p.x;
  // 100 packets, 1 ms apart, each claiming a 0.3-block step: 30 blocks in 100 ms.
  for (let i = 1; i <= 100; i++) {
    h.advance(1);
    h.game.handle(id, { type: MSG.STATE, spawn_seq: 1, pos: [Math.min(38, x0 + 0.3 * i), 1, p.z], yaw: 0, pitch: 0 });
  }
  // At most the banked allowance (which absorbs Wi-Fi stalls) plus 100 ms of refill — never the 30 claimed.
  const allowed = MOVE_CAP.h + MOVE_RATE.h * 0.1;
  assert.ok(p.x - x0 <= allowed + 1e-9, `moved ${(p.x - x0).toFixed(2)} blocks, allowed ${allowed.toFixed(2)}`);
});

test('normal 30 Hz walking keeps being accepted over time', () => {
  const h = setup();
  const id = h.join();
  const p = h.p(id);
  const x0 = p.x;
  for (let i = 1; i <= 60; i++) {
    h.advance(33);
    h.game.handle(id, { type: MSG.STATE, spawn_seq: 1, pos: [x0 + (PLAYER.walkSpeed * 0.033) * i, 1, p.z], yaw: 0, pitch: 0 });
  }
  assert.ok(Math.abs(p.x - (x0 + PLAYER.walkSpeed * 0.033 * 60)) < 1e-9);
  assert.equal(h.of(MSG.CORRECTION, id).length, 0);
});

test('final scores are broadcast before match(ended) so the end screen is current', () => {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, 5.5);
  h.place(b, 15.5, 5.5);
  h.p(a).kills = MODES.deathmatch.fragLimit - 1;
  h.killWithRifle(a, b);
  const types = h.sent.filter((s) => s.to === 'all').map((s) => s.msg.type);
  const endIdx = types.lastIndexOf(MSG.MATCH);
  assert.equal(types[endIdx - 1], MSG.SCORES);
  const scores = h.sent.filter((s) => s.msg.type === MSG.SCORES).at(-1).msg;
  assert.equal(scores.players.find((p) => p.id === a).kills, MODES.deathmatch.fragLimit);
});

test('arms race knife kill demotes the victim but never below level 1', () => {
  const h = setup('armsrace');
  const a = h.join('A');
  const b = h.join('B');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, 5.5);
  h.place(b, 6.5, 5.5);
  h.p(b).level = 1;
  h.game.handle(a, { type: MSG.SWITCH_WEAPON, weapon: 'knife' });
  h.advance(600);
  for (let i = 0; i < 10 && h.p(b).alive; i++) {
    h.fire(a, { heavy: true });
    h.advance(1100);
  }
  assert.equal(h.p(b).alive, false);
  assert.equal(h.p(b).level, 0);
  assert.equal(h.last(MSG.KILL).demoted, true);
});

test('names lose zero-width and bidi control characters', () => {
  const h = setup();
  const a = h.join('Ad​min‮');
  assert.equal(h.p(a).name, 'Admin');
});

test('chat is throttled per player', () => {
  const h = setup();
  const a = h.join('A');
  for (let i = 0; i < 20; i++) h.game.handle(a, { type: MSG.CHAT, text: `msg ${i}` });
  assert.ok(h.of(MSG.CHAT).length <= 3);
  h.advance(2000);
  h.game.handle(a, { type: MSG.CHAT, text: 'later' });
  assert.equal(h.last(MSG.CHAT).text, 'later');
});

test('ammo resync during a server-side reload reports the remaining reload time', () => {
  const h = setup();
  const a = h.join('A');
  h.advance(600);
  h.fire(a);
  h.advance(200);
  h.game.handle(a, { type: MSG.RELOAD });
  h.advance(300);
  h.fire(a); // rejected as busy → resync
  const resync = h.last(MSG.AMMO, a);
  assert.ok(resync.reloading_ms > 0 && resync.reloading_ms <= WEAPONS.ak47.reloadMs);
});

// --- lag compensation ---

test('snapshots carry the server time', () => {
  const h = setup();
  h.join('A');
  assert.equal(h.game.snapshot().t, h.now());
});

test("shots are checked against where the target was on the shooter's screen (lag compensation)", () => {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, 5.5);
  h.place(b, 15.5, 5.5);
  const seen = h.now();
  h.game.handle(b, { type: MSG.STATE, spawn_seq: h.p(b).spawnSeq, pos: [15.5, 1, 5.5], yaw: 0, pitch: 0 });
  // B strafes 2 blocks sideways over the next 100 ms; A fires at where B was 100 ms ago.
  for (let i = 1; i <= 3; i++) {
    h.advance(33);
    h.game.handle(b, { type: MSG.STATE, spawn_seq: h.p(b).spawnSeq, pos: [15.5, 1, 5.5 + 0.66 * i], yaw: 0, pitch: 0 });
  }
  h.fire(a, { view_time: seen });
  assert.ok(h.p(b).hp < 100, 'rewound hit should land');
});


// Lane away from every spawn point so respawns never land on the line of fire.
const LANE = 20.5;
const STEP_MS = 30;
const STEP_M = 0.4; // 13.3 m/s: top bunny-hop speed, well inside the movement check

function laneDuel() {
  const h = setup();
  const a = h.join('A');
  const b = h.join('B');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, LANE);
  h.place(b, 15.5, LANE);
  h.p(b).history.record(h.now(), h.p(b));
  const walkB = (toZ) => {
    const p = h.p(b);
    while (Math.abs(p.z - toZ) > 1e-6) {
      h.advance(STEP_MS);
      const z = p.z + Math.sign(toZ - p.z) * Math.min(STEP_M, Math.abs(toZ - p.z));
      h.game.handle(b, { type: MSG.STATE, spawn_seq: p.spawnSeq, pos: [15.5, 1, z], yaw: 0, pitch: 0, on_ground: true });
      assert.equal(p.z, z, 'B\'s movement must be accepted');
    }
  };
  const holdB = (ms) => {
    const p = h.p(b);
    for (let waited = 0; waited < ms; waited += STEP_MS) {
      h.advance(STEP_MS);
      h.game.handle(b, { type: MSG.STATE, spawn_seq: p.spawnSeq, pos: [p.x, p.y, p.z], yaw: 0, pitch: 0, on_ground: true });
    }
  };
  const fireLane = (overrides) => h.fire(a, overrides);
  return { h, a, b, walkB, holdB, fireLane };
}

test('a shot aimed where the target was just under the rewind limit ago lands; without view_time it misses', () => {
  for (const withViewTime of [true, false]) {
    const { h, b, walkB, fireLane } = laneDuel();
    const seen = h.now();
    // Strafe for almost the whole rewind window, so this checks the limit itself, not just "some" rewind.
    const steps = Math.floor((MAX_REWIND_MS - 20) / STEP_MS);
    walkB(LANE + steps * STEP_M);
    assert.ok(h.now() - seen > MAX_REWIND_MS - STEP_MS - 20 && h.now() - seen < MAX_REWIND_MS);
    fireLane(withViewTime ? { view_time: seen } : {});
    assert.equal(h.p(b).hp < 100, withViewTime, `view_time ${withViewTime}`);
  }
});

test('a view_time older than the limit is clamped to MAX_REWIND_MS, not honoured', () => {
  const { h, b, walkB, holdB, fireLane } = laneDuel();
  walkB(LANE + 4); // B starts off the line of fire...
  const longAgo = h.now();
  walkB(LANE); // ...walks onto it...
  holdB(MAX_REWIND_MS + 60); // ...stays there...
  walkB(LANE + 2); // ...and steps off it again in the last 150 ms.
  assert.ok(h.now() - longAgo > MAX_REWIND_MS * 2);
  // Honouring view_time would put B 4 blocks off the line (miss); clamping puts B on it (hit).
  fireLane({ view_time: longAgo });
  assert.ok(h.p(b).hp < 100);
});

// End-to-end guarantee. Two mechanisms provide it: the history is cleared on spawn, and the respawn delay is
// longer than the history window (see history.test.js), so either alone keeps this test green.
test('a respawned player is never rewound to where they died', () => {
  const { h, a, b } = laneDuel();
  h.killWithRifle(a, b);
  assert.equal(h.p(b).alive, false);
  for (let i = 0; i < 500 && !h.p(b).alive; i++) h.advance(10);
  assert.equal(h.p(b).alive, true);
  const spawn = [h.p(b).x, h.p(b).y, h.p(b).z];
  assert.notEqual(spawn[2], LANE);
  // The oldest moment a shot may rewind to is before the respawn; B must already be at the spawn there.
  const past = h.p(b).history.at(h.now() - MAX_REWIND_MS);
  assert.deepEqual([past.x, past.y, past.z], spawn);
  h.p(b).protectedUntil = 0;
  h.fire(a, { view_time: h.now() - MAX_REWIND_MS });
  assert.equal(h.p(b).hp, 100);
});

test('a shot refused because its origin crosses a wall resyncs the shooter\'s ammo', () => {
  const h = setup();
  const a = h.join('A');
  h.advance(SPAWN_PROTECTION_MS + 10);
  h.place(a, 5.5, LANE);
  const before = h.of(MSG.AMMO, a).length;
  h.game.map.set(4, 2, 20, 1); // a block between the eye and the claimed origin
  const p = h.p(a);
  h.fire(a, { origin: [p.x - 1.4, p.y + PLAYER.eyeHeight, p.z - 0.3] });
  assert.equal(h.of(MSG.AMMO, a).length, before + 1);
});
