import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LocalPlayer, movementFactor } from '../client/js/local-player.js';
import { MSG } from '../shared/protocol.js';
import { BLOCK } from '../shared/map.js';
import { WEAPONS, fullAmmo } from '../shared/weapons.js';
import { PLAYER } from '../shared/constants.js';
import { flatMap } from './helpers.js';

const IDLE = { forward: false, back: false, left: false, right: false, jump: false, crouch: false, fire: false, aim: false };

function spawned(map = flatMap(), weapons = ['ak47', 'usps', 'knife'], active = 'ak47') {
  const sent = [];
  const me = new LocalPlayer(map, (m) => sent.push(m));
  me.applySpawn({
    spawn_seq: 3, pos: [5.5, 1, 5.5], yaw: 0, hp: 100,
    weapons, active_weapon: active, ammo: fullAmmo(weapons), level: 0, protected_ms: 1500,
  }, 0);
  const of = (type) => sent.filter((m) => m.type === type);
  return { me, sent, of };
}

test('spawn places the player, orders weapons by slot and arms spawn protection', () => {
  const { me } = spawned(flatMap(), ['knife', 'usps', 'ak47'], 'ak47');
  assert.deepEqual([me.body.x, me.body.y, me.body.z], [5.5, 1, 5.5]);
  assert.deepEqual(me.weapons, ['ak47', 'usps', 'knife']);
  assert.equal(me.spawnSeq, 3);
  assert.equal(me.protectedUntil, 1500);
  assert.equal(me.alive, true);
});

test('state is sent at 30 Hz with snake_case fields and the current spawn_seq', () => {
  const { me, of } = spawned();
  let t = 1000;
  for (let i = 0; i < 30; i++) {
    me.update(1 / 60, t, { ...IDLE, forward: true });
    t += 1000 / 60;
  }
  const states = of(MSG.STATE);
  assert.ok(states.length >= 14 && states.length <= 16, `sent ${states.length} in 0.5 s`);
  const s = states.at(-1);
  assert.equal(s.spawn_seq, 3);
  assert.ok('on_ground' in s && !('onGround' in s));
  assert.ok(s.pos.every(Number.isFinite));
});

test('walking forward moves along -z at yaw 0 and never faster than walk speed on the ground', () => {
  const { me } = spawned();
  let t = 0;
  for (let i = 0; i < 120; i++) me.update(1 / 60, (t += 16.7), { ...IDLE, forward: true });
  assert.ok(me.body.z < 5.5 - 5);
  assert.ok(Math.hypot(me.body.vx, me.body.vz) <= PLAYER.walkSpeed * WEAPONS.ak47.speedMult + 1e-6);
});

test('corrections with a stale spawn_seq are ignored; current ones snap the body back', () => {
  const { me } = spawned();
  me.applyCorrection({ spawn_seq: 2, pos: [1, 1, 1] });
  assert.equal(me.body.x, 5.5);
  me.body.vx = 4;
  me.applyCorrection({ spawn_seq: 3, pos: [2.5, 1, 2.5] });
  assert.deepEqual([me.body.x, me.body.z, me.body.vx], [2.5, 2.5, 0]);
});

test('firing sends one shoot with unit directions and spends predicted ammo', () => {
  const { me, of } = spawned();
  const t = WEAPONS.ak47.drawMs + 10;
  const ev = me.update(1 / 60, t, { ...IDLE, fire: true });
  assert.equal(ev.shots.length, 1);
  const shot = of(MSG.SHOOT)[0];
  assert.equal(shot.weapon, 'ak47');
  assert.equal(shot.dirs.length, 1);
  assert.ok(Math.abs(Math.hypot(...shot.dirs[0]) - 1) < 1e-9);
  assert.equal(me.weaponState.mag, WEAPONS.ak47.mag - 1);
  assert.equal(me.protectedUntil, 0, 'firing ends spawn protection');
  assert.equal(me.firedSinceSpawn, true);
});

test('semi-automatic weapons need a fresh press for each shot', () => {
  const { me, of } = spawned(flatMap(), ['usps', 'knife'], 'usps');
  let t = WEAPONS.usps.drawMs + 10;
  for (let i = 0; i < 20; i++) me.update(1 / 60, (t += 200), { ...IDLE, fire: true });
  assert.equal(of(MSG.SHOOT).length, 1);
  me.update(1 / 60, (t += 200), IDLE);
  me.update(1 / 60, (t += 200), { ...IDLE, fire: true });
  assert.equal(of(MSG.SHOOT).length, 2);
});

test('an empty magazine reloads automatically; with no reserve it dry-fires instead', () => {
  const { me, of } = spawned();
  const ws = me.weaponState;
  ws.mag = 0;
  me.update(1 / 60, 1000, { ...IDLE, fire: true });
  assert.equal(of(MSG.RELOAD).length, 1);
  assert.equal(ws.reloading, true);

  const dry = spawned();
  Object.assign(dry.me.weaponState, { mag: 0, reserve: 0 });
  const ev = dry.me.update(1 / 60, 1000, { ...IDLE, fire: true });
  assert.equal(ev.dry, true);
  assert.equal(dry.of(MSG.RELOAD).length, 0);
});

test('switching slots sends switch_weapon and cancels a reload', () => {
  const { me, of } = spawned();
  me.weaponState.mag = 10;
  assert.equal(me.reload(1000), true);
  assert.equal(me.switchSlot('secondary', 1100), true);
  assert.equal(me.active, 'usps');
  assert.equal(me.states.get('ak47').reloading, false);
  assert.deepEqual(of(MSG.SWITCH_WEAPON)[0], { type: MSG.SWITCH_WEAPON, weapon: 'usps' });
  assert.equal(me.switchLast(1200), true);
  assert.equal(me.active, 'ak47');
});

test('server ammo messages resync reload timing and final counts', () => {
  const { me } = spawned();
  const ws = me.weaponState;
  me.applyAmmo({ weapon: 'ak47', mag: 5, reserve: 90, reloading_ms: 400 }, 1000);
  assert.equal(ws.reloadEndsAt, 1400);
  assert.ok(Math.abs(ws.reloadProgress(1000) - (1 - 400 / WEAPONS.ak47.reloadMs)) < 1e-9);
  me.applyAmmo({ weapon: 'ak47', mag: 30, reserve: 65, reloading_ms: 0 }, 1400);
  assert.deepEqual([ws.mag, ws.reserve, ws.reloading], [30, 65, false]);
});

test('crouch lowers the body and standing back up needs headroom', () => {
  const map = flatMap();
  const { me } = spawned(map);
  me.update(1 / 60, 10, { ...IDLE, crouch: true });
  assert.equal(me.body.height, PLAYER.crouchHeight);
  map.set(5, 2, 5, BLOCK.STONE); // something now blocks the space a standing player needs
  me.update(1 / 60, 20, IDLE);
  assert.equal(me.crouch, true);
  map.set(5, 2, 5, BLOCK.AIR);
  me.update(1 / 60, 30, IDLE);
  assert.equal(me.crouch, false);
  assert.equal(me.body.height, PLAYER.height);
});

test('a dead player does not move or send state', () => {
  const { me, sent } = spawned();
  me.die();
  const before = sent.length;
  me.update(1 / 60, 5000, { ...IDLE, forward: true, fire: true });
  assert.equal(sent.length, before);
  assert.equal(me.body.z, 5.5);
});

test('shots carry view_time from the clock so the server can rewind targets', () => {
  const sent = [];
  const me = new LocalPlayer(flatMap(), (m) => sent.push(m), () => 123456.7);
  me.applySpawn({ spawn_seq: 1, pos: [5.5, 1, 5.5], yaw: 0, hp: 100, weapons: ['ak47', 'knife'], active_weapon: 'ak47', ammo: fullAmmo(['ak47', 'knife']), level: 0, protected_ms: 0 }, 0);
  me.update(1 / 60, 1000, { ...IDLE, fire: true });
  assert.equal(sent.find((m) => m.type === MSG.SHOOT).view_time, 123457);
});

test('strafe-jumping is capped at maxAirSpeed, which the server movement check accepts', () => {
  const sent = [];
  const map = flatMap(64, 10, 64);
  const me = new LocalPlayer(map, (m) => sent.push(m));
  me.applySpawn({ spawn_seq: 1, pos: [32, 1, 32], yaw: 0, hp: 100, weapons: ['knife'], active_weapon: 'knife', ammo: fullAmmo(['knife']), level: 0, protected_ms: 0 }, 0);
  let top = 0;
  let t = 0;
  for (let i = 0; i < 600; i++) {
    const phase = Math.floor(i / 60) % 2;
    me.yaw += phase ? 0.02 : -0.02;
    me.update(1 / 60, (t += 1000 / 60), { ...IDLE, forward: true, left: !phase, right: !!phase, jump: true });
    top = Math.max(top, Math.hypot(me.body.vx, me.body.vz));
    me.body.x = 32;
    me.body.z = 32;
  }
  assert.ok(top > PLAYER.walkSpeed * 1.3, `bhop still gains speed (${top.toFixed(2)})`);
  assert.ok(top <= PLAYER.maxAirSpeed + 1e-6, `top ${top.toFixed(2)}`);
});

// --- scopes ---

function aim(me, from, ms, extra = {}) {
  for (let t = from; t <= from + ms; t += 16) me.update(0.016, t, { ...IDLE, aim: true, ...extra });
  return from + ms;
}

test('speed below 1 m/s adds no movement spread; full walk speed adds all of it', () => {
  assert.equal(movementFactor(0), 0);
  assert.equal(movementFactor(1), 0);
  assert.equal(movementFactor(PLAYER.walkSpeed), 1);
  assert.equal(movementFactor(PLAYER.maxAirSpeed), 1);
  const mid = movementFactor((1 + PLAYER.walkSpeed) / 2);
  assert.ok(Math.abs(mid - 0.5) < 1e-9);
});

test('the AUG scopes in after holding aim, at its fixed low zoom, and hides the gun', () => {
  const { me } = spawned(flatMap(), ['aug', 'usps', 'knife'], 'aug');
  assert.equal(me.scopeKind, 'rifle');
  assert.equal(me.scoped(0), false);
  const t = aim(me, 1, 200);
  assert.equal(me.scoped(t), true);
  assert.equal(me.zoom(t), 2);
  assert.equal(me.cycleZoom(), true, 'the wheel is used by the scope, so it must not switch weapons');
  assert.equal(me.zoom(t), 2, 'one zoom level: nothing changes');
});

test('the AWP has two zoom levels; the wheel cycles them only while scoped; unscoping resets to the first', () => {
  const { me } = spawned(flatMap(), ['awp', 'usps', 'knife'], 'awp');
  assert.equal(me.scopeKind, 'sniper');
  assert.equal(me.cycleZoom(), false, 'not scoped: the wheel is free to switch weapons');
  let t = aim(me, 1, 200);
  assert.equal(me.zoom(t), 4.5);
  assert.equal(me.cycleZoom(), true);
  assert.equal(me.zoom(t), 10);
  assert.equal(me.cycleZoom(), true);
  assert.equal(me.zoom(t), 4.5);
  me.cycleZoom();
  me.update(0.016, t + 16, IDLE); // release aim
  t = aim(me, t + 32, 200);
  assert.equal(me.zoom(t), 4.5);
});

test('switching weapons, reloading or dying drops the scope and its zoom level', () => {
  const { me } = spawned(flatMap(), ['awp', 'usps', 'knife'], 'awp');
  let t = aim(me, 1, 200);
  me.cycleZoom();
  me.switchTo('usps', t);
  me.switchTo('awp', t + 1);
  t = aim(me, t + 600, 800);
  assert.equal(me.zoom(t), 4.5);
  me.cycleZoom();
  me.weaponState.mag = 3;
  me.reload(t);
  assert.equal(me.scoped(t + 200), false);
  me.die();
  assert.equal(me.scoped(t + 400), false);
});

test('a sniper stays at its zoom level through the bolt cycle while aim is held', () => {
  const { me } = spawned(flatMap(), ['awp', 'usps', 'knife'], 'awp');
  let t = aim(me, 1, 300);
  me.cycleZoom();
  me.update(0.016, t + 16, { ...IDLE, aim: true, fire: true });
  t = aim(me, t + 32, 2000);
  assert.equal(me.zoom(t), 10);
});

test('non-scoped guns zoom only by their aim-down-sights amount', () => {
  const { me } = spawned();
  assert.equal(me.scopeKind, null);
  const t = aim(me, 1, 200);
  assert.equal(me.scoped(t), false);
  assert.equal(me.zoom(t), WEAPONS.ak47.adsZoom);
  assert.equal(me.zoom(t + 1, false), 1);
});

test('sniper accuracy only applies once fully scoped in; rifle scopes never use it', () => {
  const { me } = spawned(flatMap(), ['awp', 'usps', 'knife'], 'awp');
  assert.equal(me.scopeReady(1000), false, 'not aiming');
  me.update(0.016, 1, { ...IDLE, aim: true });
  assert.equal(me.scopeReady(51), false, 'still settling');
  assert.equal(me.scopeReady(201), true);
  const aug = spawned(flatMap(), ['aug', 'usps', 'knife'], 'aug').me;
  const t = aim(aug, 1, 300);
  assert.equal(aug.scoped(t), true);
  assert.equal(aug.scopeReady(t), false);
});

test('a scoped sniper keeps the wheel for zoom right after its bolt-action shot', () => {
  const { me, of } = spawned(flatMap(), ['awp', 'usps', 'knife'], 'awp');
  const t = aim(me, 1, 1500); // past the draw time
  me.update(0.016, t + 16, { ...IDLE, aim: true, fire: true }); // bolt cycle drops the scope this frame
  assert.equal(of(MSG.SHOOT).length, 1, 'the shot must actually fire');
  assert.equal(me.cycleZoom(), true, 'aim is still held: the wheel must not switch weapons');
  assert.equal(me.active, 'awp');
});

test('the movement factor of a shot is the same one the crosshair reads', () => {
  const { me, of } = spawned();
  me.update(0.016, 1500, IDLE); // past the draw time
  me.body.vx = (1 + PLAYER.walkSpeed) / 2; // half way between still and full walking speed
  const seen = [];
  const orig = me.weaponState.spread.bind(me.weaponState);
  me.weaponState.spread = (c) => { seen.push(c.moving); return orig(c); };
  me.update(0.001, 1501, { ...IDLE, fire: true });
  assert.equal(of(MSG.SHOOT).length, 1);
  assert.ok(seen[0] > 0.3 && seen[0] < 0.7, `shot used ${seen[0]}`);
  assert.equal(seen[0], me.moveFactor);
});
