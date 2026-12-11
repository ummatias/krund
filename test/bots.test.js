import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/game.js';
import { BotBrain } from '../server/bots.js';
import { MSG } from '../shared/protocol.js';
import { BLOCK, generateMap } from '../shared/map.js';
import { MAX_PLAYERS, BOT, BOT_DIFFICULTY } from '../shared/constants.js';
import { flatMap } from './helpers.js';

function seeded(seed = 7) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setup({ map = flatMap(40, 10, 40), spawns = [[5.5, 1, 5.5], [34.5, 1, 34.5], [5.5, 1, 34.5], [34.5, 1, 5.5]], mode = 'deathmatch', seed = 7 } = {}) {
  let t = 1_000_000;
  const sent = [];
  map.spawns = spawns;
  const game = new Game({
    map, seed: 1, mode, now: () => t, rng: seeded(seed),
    send: (to, msg) => sent.push({ to, msg }),
    broadcast: (msg, except) => sent.push({ to: 'all', except, msg }),
  });
  const h = {
    game, sent, map,
    now: () => t,
    advance(ms, step = 1000 / 30) {
      for (let done = 0; done < ms; done += step) { t += step; game.tick(); }
    },
    of(type, to) { return sent.filter((s) => s.msg.type === type && (to === undefined || s.to === to)).map((s) => s.msg); },
    last(type, to) { return h.of(type, to).at(-1); },
    join(name = 'P') { return game.join(name).id; },
    p(id) { return game.players.get(id); },
    bots() { return [...game.players.values()].filter((p) => p.isBot); },
    addBot(by) { game.handle(by, { type: MSG.HOST_ADD_BOT }); return h.bots().at(-1); },
  };
  return h;
}

// --- lifecycle ---

test('only the host can add a bot; it is a normal player marked as a bot in the scores', () => {
  const h = setup();
  const host = h.join('Host');
  const guest = h.join('Guest');
  h.game.handle(guest, { type: MSG.HOST_ADD_BOT });
  assert.equal(h.bots().length, 0);
  const bot = h.addBot(host);
  assert.ok(bot);
  assert.ok(bot.name.startsWith(BOT.namePrefix));
  assert.equal(bot.alive, true, 'bots spawn straight away during a match');
  const row = h.last(MSG.SCORES).players.find((p) => p.id === bot.id);
  assert.equal(row.bot, true);
  assert.equal(h.last(MSG.SCORES).players.find((p) => p.id === host).bot, false);
  assert.equal(h.last(MSG.PLAYER_JOINED).player.bot, true);
});

test('the host sets bot difficulty; unknown values and non-hosts are ignored', () => {
  const h = setup();
  const host = h.join('Host');
  const guest = h.join('Guest');
  assert.equal(h.last(MSG.SCORES).bot_difficulty, BOT.defaultDifficulty);
  h.game.handle(host, { type: MSG.HOST_BOT_DIFFICULTY, difficulty: 'hard' });
  assert.equal(h.last(MSG.SCORES).bot_difficulty, 'hard');
  h.game.handle(host, { type: MSG.HOST_BOT_DIFFICULTY, difficulty: '__proto__' });
  h.game.handle(guest, { type: MSG.HOST_BOT_DIFFICULTY, difficulty: 'easy' });
  assert.equal(h.game.botDifficulty, 'hard');
});

test('remove takes out the newest bot, and does nothing when there are no bots', () => {
  const h = setup();
  const host = h.join('Host');
  h.game.handle(host, { type: MSG.HOST_REMOVE_BOT });
  assert.equal(h.game.players.size, 1);
  const first = h.addBot(host);
  const second = h.addBot(host);
  h.game.handle(host, { type: MSG.HOST_REMOVE_BOT });
  assert.deepEqual(h.bots().map((b) => b.id), [first.id]);
  assert.ok(h.of(MSG.PLAYER_LEFT).some((m) => m.id === second.id));
});

test('bots count toward the cap but always make room for a human', () => {
  const h = setup();
  const host = h.join('Host');
  for (let i = 0; i < MAX_PLAYERS + 3; i++) h.addBot(host);
  assert.equal(h.game.players.size, MAX_PLAYERS);
  const newest = h.bots().at(-1).id;
  const res = h.game.join('Friend');
  assert.equal(res.ok, true);
  assert.equal(h.game.players.size, MAX_PLAYERS);
  assert.ok(!h.game.players.has(newest));
  assert.ok(h.of(MSG.PLAYER_LEFT).some((m) => m.id === newest));
});

test('host status never goes to a bot, and bots leave with the last human', () => {
  const h = setup();
  const host = h.join('Host');
  h.addBot(host);
  const friend = h.join('Friend');
  h.game.leave(host);
  assert.equal(h.game.hostId, friend);
  h.game.leave(friend);
  assert.equal(h.game.players.size, 0);
  assert.equal(h.game.hostId, null);
});

test('/info counts humans and bots separately', () => {
  const h = setup();
  const host = h.join('Host');
  h.addBot(host);
  assert.equal(h.game.info().players, 1);
  assert.equal(h.game.info().bots, 1);
});

// --- behaviour ---

function duel(difficulty, { wall = false, seed = 7 } = {}) {
  const map = flatMap(40, 10, 40);
  if (wall) for (let z = 10; z < 30; z++) for (let y = 1; y < 6; y++) map.set(20, y, z, BLOCK.STONE);
  const h = setup({ map, spawns: [[10.5, 1, 20.5]], seed });
  const human = h.join('Target');
  h.game.handle(human, { type: MSG.HOST_BOT_DIFFICULTY, difficulty });
  const bot = h.addBot(human);
  Object.assign(h.p(human), { x: 30.5, y: 1, z: 20.5, protectedUntil: 0 });
  Object.assign(bot, { x: 10.5, y: 1, z: 20.5, protectedUntil: 0 });
  bot.brain.resetBody(bot);
  h.p(human).history.clear();
  return { h, human, bot };
}

function timeToKill(difficulty, seed) {
  const { h, human } = duel(difficulty, { seed });
  for (let ms = 0; ms < 20_000; ms += 100) {
    h.advance(100);
    if (!h.p(human).alive) return ms;
    Object.assign(h.p(human), { x: 30.5, y: 1, z: 20.5 }); // the target stands still
  }
  return Infinity;
}

test('a bot that sees an enemy kills them within a bounded time, faster on Hard than on Easy', () => {
  const seeds = [1, 2, 3, 4, 5];
  const avg = (d) => seeds.reduce((s, seed) => s + timeToKill(d, seed), 0) / seeds.length;
  const easy = avg('easy');
  const hard = avg('hard');
  assert.ok(hard < 5000, `hard took ${hard} ms`);
  assert.ok(easy < 15_000, `easy took ${easy} ms`);
  assert.ok(hard < easy, `hard ${hard} ms vs easy ${easy} ms`);
});

test('a bot waits its reaction time before the first shot', () => {
  for (const difficulty of Object.keys(BOT_DIFFICULTY)) {
    const { h, bot } = duel(difficulty);
    const start = h.now();
    for (let i = 0; i < 200 && !h.of(MSG.SHOT).some((m) => m.id === bot.id); i++) h.advance(1000 / 30);
    const first = h.of(MSG.SHOT).length ? h.now() - start : Infinity;
    assert.ok(Number.isFinite(first), `${difficulty}: never fired`);
    assert.ok(first >= BOT_DIFFICULTY[difficulty].reactionMs, `${difficulty}: first shot after ${first} ms`);
  }
});

function shotsInDuel({ wall }) {
  const map = flatMap(40, 10, 40);
  // A wall across the whole arena, so the bot cannot walk around it.
  if (wall) for (let z = 0; z < 40; z++) for (let y = 1; y < 8; y++) map.set(20, y, z, BLOCK.STONE);
  const h = setup({ map, spawns: [[10.5, 1, 20.5]] });
  const human = h.join('Target');
  h.game.handle(human, { type: MSG.HOST_BOT_DIFFICULTY, difficulty: 'hard' });
  const bot = h.addBot(human);
  Object.assign(h.p(human), { x: 30.5, y: 1, z: 20.5, protectedUntil: 0 });
  Object.assign(bot, { x: 10.5, y: 1, z: 20.5, yaw: -Math.PI / 2, protectedUntil: 0 });
  bot.brain.resetBody(bot);
  for (let ms = 0; ms < 5000; ms += 100) {
    h.advance(100);
    Object.assign(h.p(human), { x: 30.5, y: 1, z: 20.5, hp: 100, alive: true });
  }
  return { shots: h.of(MSG.SHOT).filter((m) => m.id === bot.id).length, bot };
}

test('a bot never shoots at an enemy behind a wall (and does with the wall removed)', () => {
  const open = shotsInDuel({ wall: false });
  assert.ok(open.shots > 0, 'control: the bot must fire when nothing is in the way');
  const blocked = shotsInDuel({ wall: true });
  assert.equal(blocked.shots, 0);
  assert.equal(blocked.bot.brain.enemyId, null);
});

for (const [seed, mode] of [[1, 'deathmatch'], [2, 'armsrace'], [3, 'deathmatch']]) {
  test(`bot movement always passes the server movement check on a real map (seed ${seed}, ${mode})`, () => {
    const map = generateMap(seed);
    const h = setup({ map, spawns: map.spawns, mode, seed });
    const host = h.join('Host');
    h.p(host).alive = false; // nobody to fight: bots wander over stairs, steps and edges
    h.p(host).respawnAt = Infinity;
    const bots = [h.addBot(host), h.addBot(host), h.addBot(host), h.addBot(host)];
    const start = bots.map((b) => [b.x, b.z]);
    h.advance(20_000);
    for (const b of bots) assert.equal(h.of(MSG.CORRECTION, b.id).length, 0, `${b.name} was corrected`);
    const moved = bots.map((b, i) => Math.hypot(b.x - start[i][0], b.z - start[i][1]));
    assert.ok(moved.every((d) => d > 3), `moved ${moved.map((d) => d.toFixed(1))}`);
  });
}

test('a bot reloads when its magazine is empty', () => {
  const { h, bot } = duel('normal');
  bot.ammo[bot.activeWeapon].mag = 0;
  h.advance(100);
  assert.ok(bot.reloadEndsAt > 0);
});

test('a stuck bot picks a new wander target', () => {
  const map = flatMap(20, 10, 20);
  for (const [x, z] of [[4, 5], [6, 5], [5, 4], [5, 6]]) for (let y = 1; y < 5; y++) map.set(x, y, z, BLOCK.STONE);
  const rng = seeded(3);
  const brain = new BotBrain({ map, rng });
  map.spawns = [[15.5, 1, 15.5], [2.5, 1, 15.5]];
  const self = { id: 1, x: 5.5, y: 1, z: 5.5, yaw: 0, alive: true, activeWeapon: 'ak47', ammo: { ak47: { mag: 30, reserve: 90 } }, weapons: ['ak47'], reloadEndsAt: 0, lastShotAt: 0, spawnSeq: 1, crouch: false };
  brain.resetBody(self);
  let t = 0;
  brain.think(self, [], t, 'normal');
  const first = brain.target;
  for (; t < BOT.stuckMs + 500; t += 33) {
    const out = brain.think(self, [], t, 'normal');
    Object.assign(self, { x: out.state.pos[0], y: out.state.pos[1], z: out.state.pos[2] });
  }
  assert.notDeepEqual(brain.target, first);
});

// --- brain perception and aim (called directly) ---

function brainScene({ targetPatch = {}, selfPatch = {} } = {}) {
  const map = flatMap(40, 10, 40);
  map.spawns = [[5.5, 1, 5.5]];
  const brain = new BotBrain({ map, rng: seeded(11) });
  const self = {
    id: 1, x: 10.5, y: 1, z: 20.5, yaw: -Math.PI / 2, alive: true, spawnSeq: 1, crouch: false,
    activeWeapon: 'ak47', weapons: ['ak47'], ammo: { ak47: { mag: 30, reserve: 90 } },
    reloadEndsAt: 0, drawEndsAt: 0, lastShotAt: 0, lastAttackerId: null, lastDamagedAt: -Infinity, ...selfPatch,
  };
  const target = { id: 2, x: 30.5, y: 1, z: 20.5, alive: true, crouch: false, protectedUntil: 0, ...targetPatch };
  brain.resetBody(self);
  const run = (ms, difficulty = 'hard') => {
    const shots = [];
    for (let t = 0; t <= ms; t += 33) {
      const out = brain.think(self, [self, target], t, difficulty);
      if (out.shoot) { shots.push({ ...out.shoot, pos: out.state.pos }); self.lastShotAt = t; }
    }
    return shots;
  };
  return { brain, self, target, run };
}

test('a bot ignores spawn-protected and dead enemies', () => {
  for (const patch of [{ protectedUntil: Infinity }, { alive: false }]) {
    const s = brainScene({ targetPatch: patch });
    assert.equal(s.run(2000).length, 0, JSON.stringify(patch));
    assert.equal(s.brain.enemyId, null);
  }
  assert.ok(brainScene().run(2000).length > 0, 'control: a normal enemy is shot');
});

test('a bot does not notice an enemy behind it, unless that enemy just shot it', () => {
  const behind = { yaw: Math.PI / 2 }; // facing away from the target
  const unseen = brainScene({ selfPatch: { ...behind, lastAttackerId: null } });
  unseen.run(300);
  assert.equal(unseen.brain.enemyId, null);
  const shotAt = brainScene({ selfPatch: { ...behind, lastAttackerId: 2, lastDamagedAt: 0 } });
  shotAt.run(300);
  assert.equal(shotAt.brain.enemyId, 2);
});

test('easy bots aim much wider than hard bots', () => {
  const spread = (difficulty) => {
    const errs = [];
    for (let seed = 1; seed <= 20; seed++) {
      const s = brainScene();
      s.brain.rng = seeded(seed);
      for (const shot of s.run(3000, difficulty)) {
        // Error against the true direction from where the bot stood when it fired (it may be strafing).
        const [x, y, z] = shot.pos;
        const dx = 30.5 - x;
        const dz = 20.5 - z;
        const yaw = Math.atan2(-dx, -dz);
        const pitch = Math.atan2(1 + 1.25 - (y + 1.62), Math.hypot(dx, dz));
        errs.push(Math.hypot(shot.yaw - yaw, shot.pitch - pitch));
      }
    }
    return errs.reduce((a, b) => a + b, 0) / errs.length;
  };
  const easy = spread('easy');
  const hard = spread('hard');
  assert.ok(easy > hard * 2.5, `easy ${easy.toFixed(4)} vs hard ${hard.toFixed(4)} rad`);
});

test('if the server moves a bot, the bot carries on from the new position instead of freezing', () => {
  const s = brainScene();
  s.run(100);
  Object.assign(s.self, { x: 25.5, z: 10.5 }); // e.g. a server-side correction or teleport
  const out = s.brain.think(s.self, [s.self, s.target], 200, 'hard');
  // One tick of walking from the new spot at most; without the resync it would report ~15 m away.
  assert.ok(Math.hypot(out.state.pos[0] - 25.5, out.state.pos[2] - 10.5) < 1, `bot sent ${out.state.pos}`);
});

// A bot that wanders upstairs with nobody to fight must find its way back down: it walks in straight lines,
// so without help it stays stuck on a roof or upper floor for the whole match.
test('a bot left on any rooftop or upper floor comes back down to street level', async () => {
  const { LAYOUT, GROUND_Y } = await import('../shared/map.js');
  const map = generateMap(1);
  const W = map.w;
  const D = map.d;
  const places = [];
  for (const { x: [x0, x1] } of LAYOUT.buildings) {
    const z0 = LAYOUT.rowZ[0];
    // roof centre and an upper-floor spot, in all four mirrored copies of the building
    for (const [x, y, z] of [[(x0 + x1) / 2 + 0.5, LAYOUT.roofY, z0 + 8.5], [x0 + 8.5, LAYOUT.upperFloorY, z0 + 5.5]]) {
      for (const [mx, mz] of [[x, z], [W - x, z], [x, D - z], [W - x, D - z]]) places.push([mx, y, mz]);
    }
  }
  for (const [x, y, z] of places) {
    assert.ok(!map.isSolid(Math.floor(x), y, Math.floor(z)) && map.isSolid(Math.floor(x), y - 1, Math.floor(z)), `test spot (${x}, ${y}, ${z}) is not a floor`);
    const h = setup({ map, spawns: map.spawns, seed: 5 });
    const host = h.join('Host');
    h.p(host).alive = false;
    h.p(host).respawnAt = Infinity;
    const bot = h.addBot(host);
    Object.assign(bot, { x, y, z });
    bot.brain.resetBody(bot);
    let downAt = null;
    for (let s = 0; s < 60 && downAt === null; s++) {
      h.advance(1000);
      if (bot.y <= GROUND_Y + 0.01) downAt = s;
    }
    assert.notEqual(downAt, null, `bot placed at (${x}, ${y}, ${z}) was still at y=${bot.y.toFixed(1)} (${bot.x.toFixed(1)}, ${bot.z.toFixed(1)}) after 60 s`);
    assert.equal(h.of(MSG.CORRECTION, bot.id).length, 0, 'the way down passes the server movement check');
  }
});
