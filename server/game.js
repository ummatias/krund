import {
  MODES, PLAYER, PLAYER_COLORS, MAX_PLAYERS, MAX_NAME_LENGTH, MAX_CHAT_LENGTH,
  SPAWN_PROTECTION_MS, REBUY_WINDOW_MS, MATCH_END_DELAY_MS, MOVE_TOLERANCE, NET, TRADE_WINDOW_MS,
  CHAT_LIMIT, isModeId, MAX_REWIND_MS, BOT, isBotDifficulty,
} from '../shared/constants.js';
import { WEAPONS, DEFAULT_LOADOUT, DM_PRIMARIES, DM_SECONDARIES, fullAmmo, isMelee, isValidLoadout } from '../shared/weapons.js';
import { MSG, ERROR_CODE, encodeSnapshotPlayer } from '../shared/protocol.js';
import { pickSpawn } from './spawns.js';
import { PositionHistory } from './history.js';
import { validateMove, newMoveBudget } from './movement.js';
import { validateShot, resolveShot } from './combat.js';
import { equipFor, applyKill, timeoutWinner } from './modes.js';
import { BotBrain } from './bots.js';

const MAX_PING_MS = 9999;
// 'origin' too: the server's eye can sit behind a corner the client already cleared, and the client spent the round.
const RESYNC_REASONS = new Set(['empty', 'rate', 'busy', 'not_active', 'origin']);

// Control characters, line breaks and invisible format characters (zero-width, bidi overrides)
// never belong in names or chat: they enable look-alike names and reordered text.
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\p{Cf}]/gu;

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

export class Game {
  constructor({ map, seed, mode = MODES.deathmatch.id, now = Date.now, rng = Math.random, send, broadcast }) {
    this.map = map;
    this.seed = seed;
    this.now = now;
    this.rng = rng;
    this.send = send;
    this.broadcast = broadcast;
    this.players = new Map();
    this.nextId = 1;
    this.hostId = null;
    this.lastPingAt = 0;
    this.lastScoresAt = 0;
    this.scoresDirty = false;
    this.botDifficulty = BOT.defaultDifficulty;
    this.botNameSeq = 0;
    this.match = this.#newMatch(isModeId(mode) ? mode : MODES.deathmatch.id);
  }

  // ---------- public API used by transport ----------

  join(rawName, rawLoadout) {
    if (this.players.size >= MAX_PLAYERS) {
      // Bots only fill empty slots: a joining human always takes the newest bot's place.
      const bot = this.#bots().at(-1);
      if (!bot) return { ok: false, code: ERROR_CODE.SERVER_FULL };
      this.#removePlayer(bot.id);
    }
    const name = cleanText(rawName, MAX_NAME_LENGTH) || 'Player';
    const loadout = isValidLoadout(rawLoadout) ? { primary: rawLoadout.primary, secondary: rawLoadout.secondary } : { ...DEFAULT_LOADOUT };
    const p = this.#addPlayer(name, loadout, false);
    return { ok: true, id: p.id };
  }

  leave(id) {
    if (!this.#removePlayer(id)) return;
    // Bots exist for the humans playing; with nobody left there is nothing to simulate.
    if (this.#humans().length === 0) for (const bot of this.#bots()) this.#removePlayer(bot.id);
    this.#broadcastScores();
  }

  handle(id, msg) {
    const p = this.players.get(id);
    if (!p) return;
    switch (msg.type) {
      case MSG.STATE: return this.#onState(p, msg);
      case MSG.SHOOT: return this.#onShoot(p, msg);
      case MSG.RELOAD: return this.#onReload(p);
      case MSG.SWITCH_WEAPON: return this.#onSwitch(p, msg.weapon);
      case MSG.LOADOUT: return this.#onLoadout(p, msg);
      case MSG.CHAT: return this.#onChat(p, msg.text);
      case MSG.HOST_SET_MODE: return this.#onSetMode(p, msg.mode);
      case MSG.HOST_RESTART: return p.id === this.hostId && this.#startMatch(this.match.mode);
      case MSG.HOST_ADD_BOT: return p.id === this.hostId && this.#addBot();
      case MSG.HOST_REMOVE_BOT: return p.id === this.hostId && this.#removeNewestBot();
      case MSG.HOST_BOT_DIFFICULTY: return p.id === this.hostId && this.#setBotDifficulty(msg.difficulty);
      case MSG.PONG: return this.#onPong(p, msg.server_time);
      default: return undefined;
    }
  }

  tick() {
    const now = this.now();
    if (this.match.state === 'playing') {
      if (now >= this.match.endsAt) {
        const winner = timeoutWinner(this.match.mode, [...this.players.values()]);
        this.#endMatch(winner ? winner.id : null, 'time');
      } else {
        this.#runBots(now);
        for (const p of this.players.values()) {
          this.#completeReload(p, now);
          if (!p.alive && p.respawnAt && now >= p.respawnAt) this.#spawn(p);
        }
      }
    } else if (now >= this.match.restartAt) {
      this.#startMatch(this.match.mode);
    }

    if (now - this.lastPingAt >= NET.pingIntervalMs) {
      this.lastPingAt = now;
      for (const p of this.players.values()) this.send(p.id, { type: MSG.PING, server_time: now });
    }
    if (this.scoresDirty || now - this.lastScoresAt >= NET.scoresIntervalMs) this.#broadcastScores();
  }

  snapshot() {
    const now = this.now();
    return {
      type: MSG.SNAPSHOT,
      t: now,
      players: [...this.players.values()].map((p) =>
        encodeSnapshotPlayer({ ...p, weapon: p.activeWeapon, protected: p.alive && now < p.protectedUntil })),
    };
  }

  info() {
    return { mode: this.match.mode, players: this.#humans().length, bots: this.#bots().length, max_players: MAX_PLAYERS, seed: this.seed };
  }

  // ---------- message handlers ----------

  #onState(p, msg) {
    if (!p.alive || msg.spawn_seq !== p.spawnSeq || !Array.isArray(msg.pos)) return;
    const now = this.now();
    if (Number.isFinite(msg.yaw)) p.yaw = msg.yaw;
    if (Number.isFinite(msg.pitch)) p.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, msg.pitch));
    p.ads = !!msg.ads;

    const next = { x: msg.pos[0], y: msg.pos[1], z: msg.pos[2], crouch: !!msg.crouch };
    const check = validateMove(this.map, p, next, (now - p.lastMoveAt) / 1000, p.moveBudget);
    p.moveBudget = check.budget;
    p.lastMoveAt = now;
    if (!check.ok) {
      if (now - p.lastCorrectionAt >= MOVE_TOLERANCE.correctionCooldownMs) {
        p.lastCorrectionAt = now;
        this.send(p.id, { type: MSG.CORRECTION, spawn_seq: p.spawnSeq, pos: [p.x, p.y, p.z] });
      }
      return;
    }
    p.x = next.x;
    p.y = next.y;
    p.z = next.z;
    p.crouch = next.crouch;
    p.onGround = !!msg.on_ground;
    p.history.record(now, p);
  }

  #onShoot(p, msg) {
    if (this.match.state !== 'playing') return;
    const now = this.now();
    this.#completeReload(p, now);
    const inTradeWindow = !p.alive && p.diedAt > 0 && now - p.diedAt <= TRADE_WINDOW_MS;
    const check = validateShot({ ...p, alive: p.alive || inTradeWindow }, msg, now, this.map);
    if (!check.ok) {
      if (RESYNC_REASONS.has(check.reason)) this.#sendAmmo(p, p.activeWeapon, Math.max(0, p.reloadEndsAt - now));
      return;
    }

    const weapon = WEAPONS[msg.weapon];
    p.lastShotAt = now;
    p.firedSinceSpawn = true;
    p.protectedUntil = 0;
    p.yaw = msg.yaw;
    p.pitch = msg.pitch;
    if (!isMelee(weapon)) p.ammo[msg.weapon].mag--;

    const heavy = !!msg.heavy && isMelee(weapon);
    const targets = this.#rewoundTargets(p.id, msg.view_time, now);
    const { hits, impacts } = resolveShot(this.map, targets, p.id, weapon, msg.origin, msg.dirs, heavy);
    this.broadcast({ type: MSG.SHOT, id: p.id, weapon: msg.weapon, origin: msg.origin, impacts }, p.id);

    for (const [victimId, hit] of hits) {
      const v = this.players.get(victimId);
      if (!v || !v.alive || now < v.protectedUntil) continue;
      v.hp = Math.max(0, v.hp - hit.damage);
      v.lastAttackerId = p.id;
      v.lastDamagedAt = now;
      const killed = v.hp === 0;
      this.send(p.id, { type: MSG.HIT, victim_id: v.id, damage: hit.damage, headshot: hit.headshot, killed });
      this.send(v.id, { type: MSG.DAMAGED, hp: v.hp, attacker_id: p.id, from: [p.x, p.y, p.z], damage: hit.damage });
      if (killed) this.#kill(p, v, msg.weapon, hit.headshot);
      if (this.match.state !== 'playing') break;
    }
  }

  /**
   * Other players as the shooter saw them: positions rewound to the client's render time, capped at
   * MAX_REWIND_MS so a client cannot claim to have shot someone a second ago. Alive/protection stay current.
   */
  #rewoundTargets(shooterId, viewTime, now) {
    const t = Number.isFinite(viewTime) ? Math.max(now - MAX_REWIND_MS, Math.min(now, viewTime)) : now;
    return [...this.players.values()].map((q) => {
      if (q.id === shooterId || !q.alive || t >= now) return q;
      const past = q.history.at(t);
      return past ? { id: q.id, alive: q.alive, x: past.x, y: past.y, z: past.z, crouch: past.crouch } : q;
    });
  }

  #onReload(p) {
    const w = WEAPONS[p.activeWeapon];
    const ammo = p.ammo[p.activeWeapon];
    if (!p.alive || isMelee(w) || p.reloadEndsAt || ammo.mag >= w.mag || ammo.reserve <= 0) return;
    p.reloadEndsAt = this.now() + w.reloadMs;
    this.#sendAmmo(p, p.activeWeapon, w.reloadMs);
  }

  #onSwitch(p, weaponId) {
    if (!p.alive || !p.weapons.includes(weaponId) || weaponId === p.activeWeapon) return;
    p.activeWeapon = weaponId;
    p.reloadEndsAt = 0;
    p.drawEndsAt = this.now() + WEAPONS[weaponId].drawMs;
  }

  #onLoadout(p, msg) {
    if (this.match.mode !== MODES.deathmatch.id || !isValidLoadout(msg)) return;
    p.loadout = { primary: msg.primary, secondary: msg.secondary };
    const now = this.now();
    if (p.alive && !p.firedSinceSpawn && now - p.spawnedAt <= REBUY_WINDOW_MS) {
      this.#equip(p, 'loadout');
    } else {
      this.send(p.id, { type: MSG.TOAST, code: 'loadout_next_spawn' });
    }
  }

  #onChat(p, raw) {
    const text = cleanText(raw, MAX_CHAT_LENGTH);
    if (!text) return;
    const now = this.now();
    p.chatTokens = Math.min(CHAT_LIMIT.burst, p.chatTokens + ((now - p.chatRefillAt) / 1000) * CHAT_LIMIT.perSecond);
    p.chatRefillAt = now;
    if (p.chatTokens < 1) return;
    p.chatTokens -= 1;
    this.broadcast({ type: MSG.CHAT, id: p.id, name: p.name, text });
  }

  #onSetMode(p, mode) {
    if (p.id !== this.hostId || !isModeId(mode)) return;
    this.#startMatch(mode);
  }

  #onPong(p, sentAt) {
    if (!Number.isFinite(sentAt)) return;
    p.ping = Math.max(0, Math.min(MAX_PING_MS, Math.round(this.now() - sentAt)));
  }

  // ---------- internals ----------

  #newMatch(mode) {
    const now = this.now();
    return { mode, state: 'playing', startedAt: now, endsAt: now + MODES[mode].timeLimitMs, winnerId: null, reason: null, restartAt: 0 };
  }

  #startMatch(mode) {
    this.match = this.#newMatch(isModeId(mode) ? mode : MODES.deathmatch.id);
    for (const p of this.players.values()) {
      Object.assign(p, { kills: 0, deaths: 0, level: 0, alive: false, respawnAt: 0, diedAt: 0 });
    }
    this.broadcast({ type: MSG.MATCH, ...this.#matchInfo() });
    for (const p of this.players.values()) this.#spawn(p);
    this.#broadcastScores();
  }

  #endMatch(winnerId, reason) {
    const now = this.now();
    Object.assign(this.match, { state: 'ended', winnerId, reason, restartAt: now + MATCH_END_DELAY_MS });
    // Scores first, so the end screen is built from final numbers (including the winning kill).
    this.#broadcastScores();
    this.broadcast({ type: MSG.MATCH, ...this.#matchInfo() });
  }

  #matchInfo() {
    const now = this.now();
    const m = this.match;
    return {
      mode: m.mode, state: m.state,
      time_left_ms: Math.max(0, m.endsAt - now),
      frag_limit: MODES.deathmatch.fragLimit,
      winner_id: m.winnerId, reason: m.reason,
      restart_in_ms: m.state === 'ended' ? Math.max(0, m.restartAt - now) : 0,
    };
  }

  #spawn(p) {
    const now = this.now();
    const enemies = [...this.players.values()].filter((q) => q.id !== p.id);
    const [x, y, z] = pickSpawn(this.map.spawns, enemies, this.rng);
    const dx = this.map.w / 2 - x;
    const dz = this.map.d / 2 - z;
    Object.assign(p, {
      x, y, z, yaw: Math.atan2(-dx, -dz), pitch: 0, crouch: false, onGround: true, ads: false,
      alive: true, hp: PLAYER.maxHealth, respawnAt: 0, diedAt: 0,
      spawnSeq: p.spawnSeq + 1, spawnedAt: now, protectedUntil: now + SPAWN_PROTECTION_MS,
      firedSinceSpawn: false, lastMoveAt: now, moveBudget: newMoveBudget(), lastShotAt: 0,
    });
    // Never rewind a freshly spawned player back to where they died.
    p.history.clear();
    p.history.record(now, p);
    this.#setWeapons(p);
    this.send(p.id, {
      type: MSG.SPAWN, spawn_seq: p.spawnSeq, pos: [x, y, z], yaw: p.yaw, hp: p.hp,
      weapons: p.weapons, active_weapon: p.activeWeapon, ammo: p.ammo, level: p.level,
      protected_ms: SPAWN_PROTECTION_MS,
    });
  }

  #setWeapons(p) {
    const { weapons, active } = equipFor(this.match.mode, p);
    p.weapons = weapons;
    p.activeWeapon = active;
    p.ammo = fullAmmo(weapons);
    p.reloadEndsAt = 0;
    p.drawEndsAt = this.now() + WEAPONS[active].drawMs;
  }

  #equip(p, reason) {
    this.#setWeapons(p);
    this.send(p.id, {
      type: MSG.EQUIP, reason, weapons: p.weapons, active_weapon: p.activeWeapon, ammo: p.ammo, level: p.level,
    });
  }

  #kill(killer, victim, weaponId, headshot) {
    const now = this.now();
    victim.alive = false;
    victim.hp = 0;
    victim.diedAt = now;
    victim.reloadEndsAt = 0;
    victim.respawnAt = now + MODES[this.match.mode].respawnMs;

    const result = applyKill(this.match.mode, killer, victim, weaponId);
    this.broadcast({
      type: MSG.KILL, killer_id: killer.id, victim_id: victim.id, weapon: weaponId, headshot,
      killer_hp: killer.hp, killer_level: killer.level, victim_level: victim.level,
      demoted: result.demoted, respawn_ms: MODES[this.match.mode].respawnMs,
    });
    this.scoresDirty = true;
    if (result.win) {
      this.#endMatch(killer.id, this.match.mode === MODES.armsrace.id ? 'knife_win' : 'frag_limit');
      return;
    }
    if (result.promoted && killer.alive) this.#equip(killer, 'level_up');
  }

  #completeReload(p, now) {
    if (!p.reloadEndsAt || now < p.reloadEndsAt) return;
    const w = WEAPONS[p.activeWeapon];
    const ammo = p.ammo[p.activeWeapon];
    const take = Math.min(w.mag - ammo.mag, ammo.reserve);
    ammo.mag += take;
    ammo.reserve -= take;
    p.reloadEndsAt = 0;
    this.#sendAmmo(p, p.activeWeapon);
  }

  #sendAmmo(p, weaponId, reloadingMs = 0) {
    const a = p.ammo[weaponId];
    if (!a) return;
    this.send(p.id, { type: MSG.AMMO, weapon: weaponId, mag: a.mag, reserve: a.reserve, reloading_ms: reloadingMs });
  }

  #broadcastScores() {
    const now = this.now();
    this.lastScoresAt = now;
    this.scoresDirty = false;
    this.broadcast({
      type: MSG.SCORES, host_id: this.hostId, mode: this.match.mode, bot_difficulty: this.botDifficulty,
      time_left_ms: Math.max(0, this.match.endsAt - now),
      players: [...this.players.values()].map((p) => this.#info(p)),
    });
  }

  // ---------- players and bots ----------

  #addPlayer(name, loadout, isBot) {
    const now = this.now();
    const wasEmpty = this.#humans().length === 0;
    const id = this.nextId++;
    const slot = this.#freeSlot();
    const p = {
      id, slot, color: PLAYER_COLORS[slot], isBot,
      name: this.#uniqueName(name),
      joinedAt: now, kills: 0, deaths: 0, level: 0, ping: 0, loadout,
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: false, onGround: true, ads: false,
      alive: false, hp: 0, diedAt: 0, respawnAt: 0,
      weapons: [], activeWeapon: 'knife', ammo: {}, reloadEndsAt: 0, drawEndsAt: 0, lastShotAt: 0,
      spawnSeq: 0, spawnedAt: 0, protectedUntil: 0, firedSinceSpawn: false, lastAttackerId: null, lastDamagedAt: -Infinity,
      history: new PositionHistory(), lastMoveAt: now, moveBudget: newMoveBudget(), lastCorrectionAt: 0, chatTokens: CHAT_LIMIT.burst, chatRefillAt: now,
      brain: isBot ? new BotBrain({ map: this.map, rng: this.rng }) : null,
    };
    this.players.set(id, p);
    if (this.hostId === null && !isBot) this.hostId = id;

    if (wasEmpty && !isBot) this.match = this.#newMatch(this.match.mode);
    this.send(id, {
      type: MSG.WELCOME, id, seed: this.seed, host_id: this.hostId,
      match: this.#matchInfo(), players: [...this.players.values()].map((q) => this.#info(q)),
    });
    this.broadcast({ type: MSG.PLAYER_JOINED, player: this.#info(p) }, id);
    if (this.match.state === 'playing') this.#spawn(p);
    this.#broadcastScores();
    return p;
  }

  #removePlayer(id) {
    if (!this.players.delete(id)) return false;
    if (this.hostId === id) {
      const next = this.#humans().sort((a, b) => a.joinedAt - b.joinedAt || a.id - b.id)[0];
      this.hostId = next ? next.id : null;
    }
    this.broadcast({ type: MSG.PLAYER_LEFT, id });
    return true;
  }

  #humans() {
    return [...this.players.values()].filter((p) => !p.isBot);
  }

  #bots() {
    return [...this.players.values()].filter((p) => p.isBot);
  }

  #addBot() {
    if (this.players.size >= MAX_PLAYERS) return;
    const names = BOT.names;
    const name = BOT.namePrefix + names[this.botNameSeq++ % names.length];
    const pick = (list) => list[Math.min(list.length - 1, Math.floor(this.rng() * list.length))];
    this.#addPlayer(name, { primary: pick(DM_PRIMARIES), secondary: pick(DM_SECONDARIES) }, true);
  }

  #removeNewestBot() {
    const bot = this.#bots().at(-1);
    if (!bot) return;
    this.#removePlayer(bot.id);
    this.#broadcastScores();
  }

  #setBotDifficulty(difficulty) {
    if (!isBotDifficulty(difficulty)) return;
    this.botDifficulty = difficulty;
    this.#broadcastScores();
  }

  // Bots act through the same handlers as clients, so every server check applies to them too.
  #runBots(now) {
    const everyone = [...this.players.values()];
    for (const p of everyone) {
      if (!p.isBot || !p.alive || !this.players.has(p.id)) continue;
      const out = p.brain.think(p, everyone, now, this.botDifficulty);
      this.handle(p.id, out.state);
      if (out.switchTo) this.handle(p.id, out.switchTo);
      if (out.reload) this.handle(p.id, out.reload);
      if (out.shoot) this.handle(p.id, out.shoot);
      if (this.match.state !== 'playing') return;
    }
  }

  #info(p) {
    return { id: p.id, name: p.name, color: p.color, slot: p.slot + 1, kills: p.kills, deaths: p.deaths, level: p.level, ping: p.ping, bot: p.isBot };
  }

  #freeSlot() {
    const used = new Set([...this.players.values()].map((p) => p.slot));
    for (let i = 0; i < MAX_PLAYERS; i++) if (!used.has(i)) return i;
    return 0;
  }

  #uniqueName(base) {
    const taken = new Set([...this.players.values()].map((p) => p.name));
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) {
      const candidate = `${base} (${n})`;
      if (!taken.has(candidate)) return candidate;
    }
  }
}
