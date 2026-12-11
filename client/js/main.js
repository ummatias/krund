import * as THREE from 'three';
import { generateMap } from '../../shared/map.js';
import { traceShot, viewDir } from '../../shared/raycast.js';
import { DEFAULT_SEED, MODES, NET, MAX_PLAYERS, REBUY_WINDOW_MS, BOT } from '../../shared/constants.js';
import { WEAPONS, DEFAULT_LOADOUT, ARMS_RACE_ORDER, isValidLoadout } from '../../shared/weapons.js';
import { rankPlayers } from '../../shared/ranking.js';
import { MSG, IMPACT, decodeSnapshotPlayer } from '../../shared/protocol.js';
import { loadSettings, saveSettings } from './settings.js';
import { connect, fetchInfo } from './net.js';
import { Input } from './input.js';
import { paintAtlas, blockUV } from './textures.js';
import { createAtlasTexture, createWorldMesh } from './world.js';
import { LocalPlayer } from './local-player.js';
import { ServerClock } from './clock.js';
import { ResolutionScaler } from './perf.js';
import { RemotePlayers } from './remote-players.js';
import { Viewmodel } from './viewmodel.js';
import { Effects } from './effects.js';
import { Audio } from './audio.js';
import { Hud } from './hud.js';
import { $, show, toast, announce } from './dom.js';
import {
  SettingsForm, MainMenu, PauseMenu, LoadoutMenu, renderScoreboard, renderDeath, setDeathCountdown,
  renderMatchEnd, setMatchEndCountdown, showUnsupported,
} from './menus.js';

const MIN_W = 1024;
const MIN_H = 640;
const INFO_POLL_MS = 5000;
const LOADING_DELAY_MS = 150;
const ORBIT_PERIOD_S = 60;
const DEATH_CAM_MS = 600;
const SKY = '#9cc3e4';
const LOADOUT_KEY = 'krund.loadout';
// Where predicted tracers start relative to the eye, roughly at the viewmodel's muzzle (metres).
const MUZZLE_OFFSET = { right: 0.16, forward: 0.5, down: 0.12 };
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- storage (may throw in private mode) ----------
const storage = (() => {
  try {
    const s = window.localStorage;
    s.getItem('x');
    return s;
  } catch {
    return { getItem: () => null, setItem: () => {} };
  }
})();

function loadLoadout() {
  try {
    const l = JSON.parse(storage.getItem(LOADOUT_KEY));
    if (isValidLoadout(l)) return { primary: l.primary, secondary: l.secondary };
  } catch { /* fall through to default */ }
  return { ...DEFAULT_LOADOUT };
}

// ---------- app state ----------
const canvas = $('#game');
const settings = loadSettings(storage);
const app = {
  state: 'boot', // boot | menu | loading | playing | disconnected
  conn: null,
  clock: new ServerClock(),
  myId: null,
  hostId: null,
  players: new Map(),
  match: { mode: MODES.deathmatch.id, state: 'playing', endsAt: 0, winnerId: null, reason: null, restartAt: 0 },
  address: location.host,
  loadout: loadLoadout(),
  death: null,
  chatOpen: false,
  loadoutIntent: false,
  scoresHeld: false,
  scoresFromPause: false,
  seed: null,
  infoTimer: 0,
  lastName: '',
};

let renderer;
let scene;
let camera;
let worldMesh = null;
let atlas = null;
let map = null;
let me = null;
let remote;
let viewmodel;
let effects;
let input;
let hud;
let mainMenu;
let pauseMenu;
let loadoutMenu;
const audio = new Audio();
audio.setVolume(settings.volume);

// ---------- boot ----------
function boot() {
  const touchOnly = window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(any-pointer: fine)').matches;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch {
    showUnsupported('webgl');
    return;
  }
  if (touchOnly) {
    showUnsupported('touch');
    return;
  }
  if (window.innerWidth < MIN_W || window.innerHeight < MIN_H) {
    showUnsupported('small', { onTryAnyway: () => { show($('#unsupported'), false); start(); } });
    return;
  }
  start();
}

function start() {
  scaler = new ResolutionScaler(window.devicePixelRatio);
  renderer.setPixelRatio(scaler.ratio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 60, 140);
  scene.add(new THREE.HemisphereLight('#fff6e8', '#55606a', 2.2));
  camera = new THREE.PerspectiveCamera(settings.fov, window.innerWidth / window.innerHeight, 0.05, 300);
  camera.rotation.order = 'YXZ';

  atlas = createAtlasTexture(paintAtlas(document.createElement('canvas')));
  remote = new RemotePlayers(scene);
  viewmodel = new Viewmodel();
  viewmodel.resize(camera.aspect);
  input = new Input(canvas);
  hud = new Hud();
  hud.setCrosshairColor(settings.crosshair);

  new SettingsForm(settings, onSettingsChange);
  mainMenu = new MainMenu(settings, {
    onJoin: join,
    onNameChange: (name) => { settings.name = name; saveSettings(storage, settings); },
  });
  pauseMenu = new PauseMenu({
    onResume: resume,
    onLoadout: () => openLoadout(),
    onScores: () => { app.scoresFromPause = !app.scoresFromPause; },
    onLeave: leave,
    onSetMode: (mode) => app.conn?.send({ type: MSG.HOST_SET_MODE, mode }),
    onRestart: () => app.conn?.send({ type: MSG.HOST_RESTART }),
    onAddBot: () => app.conn?.send({ type: MSG.HOST_ADD_BOT }),
    onRemoveBot: () => app.conn?.send({ type: MSG.HOST_REMOVE_BOT }),
    onBotDifficulty: (difficulty) => app.conn?.send({ type: MSG.HOST_BOT_DIFFICULTY, difficulty }),
  });
  loadoutMenu = new LoadoutMenu({ onPick: pickLoadout });

  wireInput();
  wireWindow();
  buildWorld(DEFAULT_SEED);
  goMenu();
  requestAnimationFrame(frame);
}

function buildWorld(seed) {
  if (app.seed === seed && worldMesh) return;
  if (worldMesh) {
    scene.remove(worldMesh);
    // The material is created per mesh; the atlas texture is shared and built once in start().
    worldMesh.geometry.dispose();
    worldMesh.material.dispose();
  }
  app.seed = seed;
  map = generateMap(seed);
  worldMesh = createWorldMesh(map, blockUV, atlas);
  scene.add(worldMesh);
  if (effects) {
    scene.remove(effects.particles, effects.decals, ...effects.tracers.map((t) => t.line));
    effects.dispose();
  }
  effects = new Effects(scene, map);
}

function onSettingsChange(s) {
  saveSettings(storage, s);
  audio.setVolume(s.volume);
  hud.setCrosshairColor(s.crosshair);
}

// ---------- menu ----------
function goMenu() {
  app.state = 'menu';
  for (const id of ['#pause', '#loadout', '#death', '#match-end', '#disconnected', '#loading', '#scoreboard']) show($(id), false);
  hud.show(false);
  hud.scope(null);
  hud.resetDamage();
  canvas.classList.remove('dead');
  mainMenu.setJoining(false);
  mainMenu.show(true);
  pollInfo();
}

async function pollInfo() {
  clearTimeout(app.infoTimer);
  if (app.state !== 'menu') return;
  try {
    const info = await fetchInfo();
    app.address = info.address ?? location.host;
    mainMenu.setInfo(info);
    buildWorld(info.seed ?? DEFAULT_SEED);
  } catch {
    mainMenu.setInfo(null);
  }
  app.infoTimer = setTimeout(pollInfo, INFO_POLL_MS);
}

async function join(name) {
  audio.unlock();
  settings.name = name;
  saveSettings(storage, settings);
  mainMenu.setJoining(true);
  const loadingTimer = setTimeout(() => show($('#loading'), true), LOADING_DELAY_MS);
  // Ask for the pointer inside the click gesture; it is released again if joining fails.
  input.requestLock();
  let conn;
  try {
    conn = await connect({ hello: { name, loadout: app.loadout }, onMessage, onClose: onDisconnect });
  } catch (err) {
    input.exitLock();
    mainMenu.setJoining(false);
    if (err.code === 'server_full') {
      toast(`Server is full (${MAX_PLAYERS}/${MAX_PLAYERS}). Try again when someone leaves.`, 'error');
      mainMenu.setInfo({ players: MAX_PLAYERS, max_players: MAX_PLAYERS, mode: app.match.mode, address: app.address });
    } else {
      toast("Can't reach the server. Is it still running?", 'error');
    }
    return;
  } finally {
    clearTimeout(loadingTimer);
    $('.loadbar__fill').style.width = '100%';
  }
  startSession(conn);
}

/** Enters the match; if setting up the client fails, close the socket so no ghost player stays on the server. */
function startSession(conn) {
  try {
    enterGame(conn);
  } catch (err) {
    console.error(err);
    conn.close();
    cleanupSession();
    goMenu();
    toast('Something went wrong joining the match. Try again.', 'error');
  }
}

function enterGame(conn) {
  const w = conn.welcome;
  clearTimeout(app.infoTimer);
  app.conn = conn;
  app.myId = w.id;
  app.hostId = w.host_id;
  app.players = new Map(w.players.map((p) => [p.id, p]));
  applyMatch(w.match, false);
  buildWorld(w.seed);
  remote.clear();
  remote.setInfo(w.players);
  const mine = app.players.get(w.id);
  if (mine?.color) viewmodel.setArmColor(mine.color);
  app.clock = new ServerClock();
  me = new LocalPlayer(map, conn.send, () => (app.clock.ready ? app.clock.renderTime(performance.now()) : null));
  effects.clearDecals();
  hud.clearKillfeed();
  app.state = 'playing';
  mainMenu.show(false);
  show($('#loading'), false);
  hud.show(true);
  hud.setDeadLayout(true);
  if (w.match.state === 'ended') showMatchEnd();
  if (!input.locked) openPause();
}

function leave() {
  app.conn?.close();
  cleanupSession();
  goMenu();
}

function cleanupSession() {
  input.exitLock();
  app.conn = null;
  app.myId = null;
  me = null;
  app.death = null;
  app.chatOpen = false;
  hud.closeChat();
  input.typing = false;
  remote.clear();
  viewmodel.setWeapon(null, 0, 1);
}

// ---------- disconnect / reconnect ----------
function onDisconnect() {
  if (app.state !== 'playing') return;
  const name = settings.name;
  cleanupSession();
  app.state = 'disconnected';
  for (const id of ['#pause', '#loadout', '#death', '#match-end', '#scoreboard']) show($(id), false);
  hud.show(false);
  hud.scope(null);
  canvas.classList.remove('dead');
  $('#disc-reason').textContent = `The server at ${app.address} closed the connection.`;
  const btn = $('#reconnect-btn');
  btn.disabled = false;
  btn.textContent = 'Reconnect';
  show($('#disconnected'), true);
  announce('Disconnected from the server');
  btn.onclick = () => reconnect(name);
  $('#to-menu-btn').onclick = goMenu;
}

async function reconnect(name) {
  audio.unlock();
  const btn = $('#reconnect-btn');
  btn.disabled = true;
  btn.textContent = 'Reconnecting…';
  for (const delay of NET.reconnectBackoffMs) {
    await new Promise((r) => setTimeout(r, delay));
    try {
      const conn = await connect({ hello: { name, loadout: app.loadout }, onMessage, onClose: onDisconnect });
      show($('#disconnected'), false);
      startSession(conn);
      return;
    } catch (err) {
      if (err.code === 'server_full') break;
    }
  }
  btn.disabled = false;
  btn.textContent = 'Reconnect';
  $('#disc-reason').textContent = "Still can't reach the server.";
}

// ---------- overlays & input precedence ----------
function overlayOpen() {
  return pauseMenu.visible || loadoutMenu.visible || !$('#match-end').hidden;
}

function openPause() {
  if (app.state !== 'playing' || !$('#match-end').hidden) return;
  show($('#loadout'), false);
  pauseMenu.show(true, pauseContext());
}

function pauseContext() {
  const host = app.players.get(app.hostId);
  return { isHost: app.hostId === app.myId, hostName: host?.name, mode: app.match.mode, cooldownMs: input.lockCooldown(), bots: botInfo() };
}

function botInfo() {
  const all = [...app.players.values()];
  return { count: all.filter((p) => p.bot).length, total: all.length, difficulty: app.botDifficulty ?? BOT.defaultDifficulty };
}

async function resume() {
  if (input.lockCooldown() > 0) return;
  audio.unlock();
  const ok = await input.requestLock();
  if (!ok || (!input.locked && input.lockFailures > 0)) {
    if (input.lockFailures >= 3) toast('Mouse capture blocked. Check browser permissions.', 'error', { persistent: true });
    else toast('Click RESUME again', 'info');
  }
}

function openLoadout() {
  if (app.match.mode !== MODES.deathmatch.id) {
    toast('Loadout is fixed in Arms Race. Kill to level up', 'info');
    return;
  }
  pauseMenu.show(false);
  loadoutMenu.show(true, app.loadout, loadoutWhen());
}

function loadoutWhen() {
  if (!me?.alive) return { text: 'applies on respawn', ok: false };
  const canNow = performance.now() - me.spawnedAt <= REBUY_WINDOW_MS && !me.firedSinceSpawn;
  return canNow ? { text: 'applies now', ok: true } : { text: 'applies next spawn', ok: false };
}

function pickLoadout(loadout) {
  app.loadout = loadout;
  try { storage.setItem(LOADOUT_KEY, JSON.stringify(loadout)); } catch { /* not persisted */ }
  app.conn?.send({ type: MSG.LOADOUT, primary: loadout.primary, secondary: loadout.secondary });
  audio.blip();
  loadoutMenu.setWhen(loadoutWhen());
}

function closeLoadout(relock) {
  show($('#loadout'), false);
  if (relock) resume();
  else openPause();
}

function wireInput() {
  input.on('lock', (locked) => {
    if (app.state !== 'playing') return;
    if (locked) {
      pauseMenu.show(false);
      show($('#loadout'), false);
      app.scoresFromPause = false;
      canvas.focus();
      return;
    }
    if (app.chatOpen) {
      closeChat();
      toast('Click to resume', 'info');
      return;
    }
    if (app.loadoutIntent) {
      app.loadoutIntent = false;
      openLoadout();
      return;
    }
    if (!$('#match-end').hidden) return;
    openPause();
  });
  input.on('lockError', (n) => {
    if (app.state === 'playing' && n >= 3) toast('Mouse capture blocked. Check browser permissions.', 'error', { persistent: true });
  });

  input.on('key', (e) => {
    if (app.state !== 'playing') return;
    const now = performance.now();
    if (loadoutMenu.visible) {
      if (e.code === 'KeyB') { e.preventDefault(); closeLoadout(true); }
      else if (e.code === 'Escape') closeLoadout(false);
      return;
    }
    if (e.code === 'Tab' && input.locked) {
      e.preventDefault();
      app.scoresHeld = true;
      return;
    }
    if (!input.locked) return;
    switch (e.code) {
      case 'Enter':
        e.preventDefault();
        openChat();
        break;
      case 'KeyR':
        if (me?.reload(now)) audio.reload();
        break;
      case 'Digit1': me?.switchSlot('primary', now); break;
      case 'Digit2': me?.switchSlot('secondary', now); break;
      case 'Digit3': me?.switchSlot('melee', now); break;
      case 'KeyQ': me?.switchLast(now); break;
      case 'KeyB':
        if (app.match.mode !== MODES.deathmatch.id) {
          toast('Loadout is fixed in Arms Race. Kill to level up', 'info');
        } else {
          app.loadoutIntent = true;
          input.exitLock();
        }
        break;
      default:
        break;
    }
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Tab') app.scoresHeld = false;
  });

  canvas.addEventListener('click', () => {
    if (app.state === 'playing' && !input.locked && $('#match-end').hidden) resume();
  });

  const chatInput = $('#chat-input');
  $('#chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = chatInput.value.trim();
    if (text) app.conn?.send({ type: MSG.CHAT, text });
    closeChat();
  });
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeChat();
    e.stopPropagation();
  });
}

function openChat() {
  app.chatOpen = true;
  input.typing = true;
  input.clear();
  hud.openChat();
}

function closeChat() {
  app.chatOpen = false;
  input.typing = false;
  hud.closeChat();
  canvas.focus();
}

function wireWindow() {
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    viewmodel.resize(camera.aspect);
  });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    show($('#gl-lost'), true);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    show($('#gl-lost'), false);
    const seed = app.seed;
    app.seed = null;
    buildWorld(seed);
  });
  $('#gl-lost').addEventListener('click', () => location.reload());
}

// ---------- server messages ----------
function onMessage(msg) {
  const now = performance.now();
  switch (msg.type) {
    case MSG.SNAPSHOT:
      if (!Number.isFinite(msg.t)) break;
      app.clock.onSnapshot(msg.t, now);
      remote.onSnapshot(msg.players.map(decodeSnapshotPlayer), app.myId, msg.t);
      break;
    case MSG.PLAYER_JOINED:
      app.players.set(msg.player.id, msg.player);
      remote.setInfo([msg.player]);
      toast(`${msg.player.name} joined`);
      break;
    case MSG.PLAYER_LEFT: {
      const p = app.players.get(msg.id);
      if (p) toast(`${p.name} left`);
      app.players.delete(msg.id);
      remote.remove(msg.id);
      break;
    }
    case MSG.SCORES: {
      for (const p of msg.players) app.players.set(p.id, p);
      for (const id of [...app.players.keys()]) if (!msg.players.some((p) => p.id === id)) app.players.delete(id);
      remote.setInfo(msg.players);
      const mine = app.players.get(app.myId);
      if (mine?.color) viewmodel.setArmColor(mine.color);
      app.botDifficulty = msg.bot_difficulty;
      if (msg.host_id !== app.hostId) {
        app.hostId = msg.host_id;
        const h = app.players.get(app.hostId);
        if (h) toast(app.hostId === app.myId ? 'You are now host' : `${h.name} is now host`);
        if (pauseMenu.visible) pauseMenu.update(pauseContext());
      }
      pauseMenu.updateBots(app.hostId === app.myId, botInfo());
      if (msg.mode !== app.match.mode) app.match.mode = msg.mode;
      if (app.match.state === 'playing') app.match.endsAt = now + msg.time_left_ms;
      else if (!$('#match-end').hidden) showMatchEnd();
      break;
    }
    case MSG.SPAWN:
      if (!me) break;
      me.applySpawn(msg, now);
      app.death = null;
      show($('#death'), false);
      canvas.classList.remove('dead');
      hud.setDeadLayout(false);
      hud.resetDamage();
      hud.spawnHint(app.match.mode === MODES.deathmatch.id);
      viewmodel.setWeapon(me.active, now, WEAPONS[me.active].drawMs);
      if (loadoutMenu.visible) loadoutMenu.setWhen(loadoutWhen());
      break;
    case MSG.EQUIP:
      if (!me) break;
      me.applyEquip(msg, now);
      viewmodel.weaponId = null;
      viewmodel.setWeapon(me.active, now, WEAPONS[me.active].drawMs);
      if (msg.reason === 'level_up') {
        hud.banner(`Level ${msg.level + 1} · ${WEAPONS[ARMS_RACE_ORDER[msg.level]].name}`);
        audio.levelUp();
      } else if (msg.reason === 'loadout') {
        toast(`Equipped ${WEAPONS[me.active].name}`, 'ok');
      }
      break;
    case MSG.AMMO:
      me?.applyAmmo(msg, now);
      break;
    case MSG.CORRECTION:
      me?.applyCorrection(msg);
      break;
    case MSG.SHOT:
      onRemoteShot(msg);
      break;
    case MSG.HIT:
      hud.hitmarker(msg.headshot, msg.killed);
      if (msg.killed) audio.kill();
      else audio.hit(msg.headshot);
      remote.hitFlash(msg.victim_id, now);
      break;
    case MSG.DAMAGED:
      onDamaged(msg);
      break;
    case MSG.KILL:
      onKill(msg, now);
      break;
    case MSG.MATCH:
      applyMatch(msg, true);
      break;
    case MSG.CHAT: {
      const p = app.players.get(msg.id);
      hud.chat({ name: msg.name, color: p?.color ?? 'var(--c-text)', text: msg.text });
      break;
    }
    case MSG.PING:
      app.conn?.send({ type: MSG.PONG, server_time: msg.server_time });
      break;
    case MSG.TOAST:
      if (msg.code === 'loadout_next_spawn') toast('Loadout applies on next spawn', 'info');
      break;
    default:
      break;
  }
}

function onRemoteShot(msg) {
  const w = WEAPONS[msg.weapon];
  if (!w) return;
  audio.shot(w, msg.origin);
  if (w.type === 'knife') return;
  for (const imp of msg.impacts) {
    effects.tracer(msg.origin, imp, performance.now());
    effects.impact(imp, msg.origin);
  }
}

function onDamaged(msg) {
  if (!me) return;
  me.hp = msg.hp;
  const dx = msg.from[0] - me.body.x;
  const dz = msg.from[2] - me.body.z;
  let rel = Math.atan2(-dx, -dz) - me.yaw;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  hud.damage(msg.damage, -rel);
  audio.hurt();
}

function onKill(msg, now) {
  const killer = app.players.get(msg.killer_id);
  const victim = app.players.get(msg.victim_id);
  hud.killfeed({
    killer, victim, weapon: msg.weapon, headshot: msg.headshot,
    mine: msg.killer_id === app.myId && msg.victim_id !== app.myId,
    victimMe: msg.victim_id === app.myId,
  });
  if (msg.killer_id === app.myId && msg.victim_id !== app.myId) announce(`You killed ${victim?.name ?? 'a player'}`);
  if (msg.victim_id !== app.myId || !me) return;

  me.die();
  hud.scope(null);
  hud.setDeadLayout(true);
  canvas.classList.add('dead');
  const ar = app.match.mode === MODES.armsrace.id;
  let arLine = null;
  if (ar) {
    arLine = msg.demoted
      ? { text: `DEMOTED TO LVL ${msg.victim_level + 1}`, danger: true }
      : { text: `YOU: LVL ${msg.victim_level + 1} · ${WEAPONS[ARMS_RACE_ORDER[msg.victim_level]].name}` };
    if (msg.demoted) hud.banner(`Demoted · knifed by ${killer?.name ?? '?'}`, true);
  }
  const startYaw = me.yaw;
  const kp = remote.position(msg.killer_id);
  const targetYaw = kp ? Math.atan2(-(kp.x - me.body.x), -(kp.z - me.body.z)) : startYaw;
  app.death = { respawnAt: now + msg.respawn_ms, startYaw, targetYaw, at: now };
  renderDeath($('#death'), {
    killer, weapon: msg.weapon, headshot: msg.headshot, killerHp: msg.killer_hp, arLine,
    suicide: msg.killer_id === msg.victim_id,
  });
  setDeathCountdown($('#death'), msg.respawn_ms);
  show($('#death'), $('#match-end').hidden);
  announce(`Killed by ${killer?.name ?? 'unknown'}`);
}


function applyMatch(m, notify) {
  const now = performance.now();
  const modeChanged = m.mode !== app.match.mode;
  Object.assign(app.match, {
    mode: m.mode, state: m.state, winnerId: m.winner_id, reason: m.reason,
    endsAt: now + m.time_left_ms, restartAt: now + (m.restart_in_ms ?? 0),
  });
  if (!notify) return;
  if (m.state === 'ended') {
    showMatchEnd();
  } else {
    show($('#match-end'), false);
    hud.clearKillfeed();
    effects.clearDecals();
    toast(`New match: ${m.mode === MODES.armsrace.id ? 'Arms Race' : 'Deathmatch'}`, 'info');
    if (modeChanged && loadoutMenu.visible) closeLoadout(false);
    if (pauseMenu.visible) pauseMenu.update(pauseContext());
    if (!input.locked) openPause();
  }
}

function showMatchEnd() {
  pauseMenu.show(false);
  show($('#loadout'), false);
  show($('#death'), false);
  hud.scope(null);
  app.loadoutIntent = false;
  input.exitLock();
  const scores = rankPlayers(app.match.mode, [...app.players.values()]);
  const winner = app.players.get(app.match.winnerId) ?? null;
  renderMatchEnd($('#match-end'), {
    winner, meId: app.myId, mode: app.match.mode, reason: app.match.reason, scores, hostId: app.hostId, address: app.address,
  });
  setMatchEndCountdown($('#match-end'), app.match.restartAt - performance.now());
  show($('#match-end'), true);
  announce(winner ? `${winner.name} wins the match` : 'Match over, no winner');
}

// ---------- frame loop ----------
let last = performance.now();
let scoreboardRenderedAt = 0;

const NET_STATS_EVERY_MS = 500;
let scaler = null;
let netStatsAt = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const frameMs = now - last;
  const dt = Math.min(0.05, frameMs / 1000);
  last = now;
  // Only judge performance during play: the menu orbit and world-mesh building are not representative.
  const ratio = app.state === 'playing' ? scaler.sample(frameMs) : null;
  if (ratio !== null) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  if (app.state === 'playing' && now - netStatsAt > NET_STATS_EVERY_MS) {
    netStatsAt = now;
    const ping = app.players.get(app.myId)?.ping;
    $('#net-stats').textContent = `${Math.round(scaler.fps)} FPS · ${ping > 0 ? `${ping} ms` : '— ms'}`;
  }

  let zoom = 1;
  let vmState = { visible: false };
  if (app.state === 'playing' && me) {
    const [mdx, mdy] = input.consumeMouse();
    const wheel = input.consumeWheel();
    const active = input.locked && !app.chatOpen && app.match.state === 'playing';
    const scoped = me.scoped(now);
    zoom = me.zoom(now);
    if (active && me.alive) {
      me.look(mdx, mdy, settings.sensitivity, zoom);
      // While scoped the wheel changes zoom level instead of switching guns.
      if (wheel && !me.cycleZoom()) me.cycle(wheel > 0 ? 1 : -1, now);
    }
    const controls = active ? {
      forward: input.down('KeyW'), back: input.down('KeyS'), left: input.down('KeyA'), right: input.down('KeyD'),
      jump: input.down('Space'), crouch: input.down('KeyC') || input.down('ControlLeft'),
      fire: input.button(0), aim: input.button(2),
    } : {};
    const events = me.update(dt, now, controls);
    handleLocalEvents(events, now);
    if (me.alive && me.active) viewmodel.setWeapon(me.active, now, WEAPONS[me.active].drawMs);

    // Camera
    if (me.alive) {
      const [x, y, z] = me.eyePosition();
      camera.position.set(x, y, z);
      camera.rotation.set(me.viewPitch(), me.viewYaw(), 0);
    } else if (app.death) {
      const t = Math.min(1, (now - app.death.at) / DEATH_CAM_MS);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      let d = app.death.targetYaw - app.death.startYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      camera.rotation.set(-0.15 * e, app.death.startYaw + d * e, 0);
      setDeathCountdown($('#death'), app.death.respawnAt - now);
    }
    audio.setListener(camera.position.x, camera.position.y, camera.position.z, camera.rotation.y);

    // HUD
    const ws = me.weaponState;
    hud.setMatch({ mode: app.match.mode, timeLeftMs: app.match.endsAt - now, kills: app.players.get(app.myId)?.kills ?? 0, level: me.level });
    if (me.alive && ws) {
      hud.setHp(me.hp, now < me.protectedUntil);
      hud.setWeapon(ws, now);
      const mode = scoped ? 'hidden' : ws.melee ? 'dot' : 'normal';
      hud.updateCrosshair(mode, ws.spread({ moving: me.moveFactor, airborne: !me.body.onGround, crouch: me.crouch, ads: me.adsSince > 0, scopeReady: me.scopeReady(now) }), camera.fov, dt);
      hud.scope(scoped ? me.scopeKind : null, zoom);
    } else {
      hud.updateCrosshair('hidden', 0, camera.fov, dt);
    }
    vmState = {
      visible: me.alive && !scoped, melee: ws?.melee, ads: me.adsSince > 0 && !me.weapon?.scope,
      reloadProgress: ws ? ws.reloadProgress(now) : 0, speed: Math.hypot(me.body.vx, me.body.vz), onGround: me.body.onGround,
      mouseDX: mdx, mouseDY: mdy,
    };

    // Overlays tied to time
    if (!$('#match-end').hidden) setMatchEndCountdown($('#match-end'), app.match.restartAt - now);
    const wantScores = (app.scoresHeld || app.scoresFromPause) && $('#match-end').hidden;
    show($('#scoreboard'), wantScores);
    if (wantScores && now - scoreboardRenderedAt > 250) {
      scoreboardRenderedAt = now;
      renderScoreboard($('#scoreboard'), {
        scores: rankPlayers(app.match.mode, [...app.players.values()]), meId: app.myId, hostId: app.hostId,
        mode: app.match.mode, timeLeftMs: app.match.endsAt - now, address: app.address,
      });
    }
  } else {
    // Menu / disconnected: slow orbit over the arena
    const t = REDUCED_MOTION ? 0.6 : (now / 1000 / ORBIT_PERIOD_S) * Math.PI * 2;
    const cx = (map?.w ?? 64) / 2;
    const cz = (map?.d ?? 64) / 2;
    // Elliptical orbit that follows the map's shape, so the long village stays in frame.
    camera.position.set(cx + Math.cos(t) * (cx + 10), 28, cz + Math.sin(t) * (cz + 10));
    camera.lookAt(cx, 4, cz);
  }

  const targetFov = settings.fov / zoom;
  if (Math.abs(camera.fov - targetFov) > 0.01) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 20);
    camera.updateProjectionMatrix();
  }

  remote?.update(app.clock.renderTime(now), now);
  effects?.update(now, dt);
  viewmodel.update(dt, now, vmState);
  renderer.render(scene, camera);
  viewmodel.render(renderer);
}

function handleLocalEvents(events, now) {
  if (events.footstep) audio.footstep(null);
  if (events.jumped) audio.jump();
  if (events.dry) audio.dryFire();
  for (const shot of events.shots) {
    const w = WEAPONS[shot.weapon];
    audio.shot(w, null);
    viewmodel.onFire(now, w.type === 'knife', shot.heavy);
    if (w.type === 'knife') continue;
    // Predicted tracers/impacts. Damage and hitmarkers only come from the server.
    const yaw = me.viewYaw();
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const fwd = viewDir(yaw, me.viewPitch());
    const muzzle = [0, 1, 2].map((i) => shot.origin[i] + right[i] * MUZZLE_OFFSET.right + fwd[i] * MUZZLE_OFFSET.forward - (i === 1 ? MUZZLE_OFFSET.down : 0));
    const targets = remote.sampled(app.clock.renderTime(now));
    for (const d of shot.dirs) {
      const t = traceShot(map, targets, app.myId, shot.origin, d, w.maxRange);
      const end = [0, 1, 2].map((i) => shot.origin[i] + d[i] * t.dist);
      const kind = t.playerId !== null ? IMPACT.PLAYER : t.wall.hit ? IMPACT.WALL : IMPACT.NONE;
      effects.tracer(muzzle, end, now);
      effects.impact([...end, kind], shot.origin);
    }
  }
}

boot();
