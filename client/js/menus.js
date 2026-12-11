import { $, el, kbd, playerName, swatch, fmtTime, show } from './dom.js';
import { RANGES, CROSSHAIR_COLORS } from './settings.js';
import { WEAPONS, DM_PRIMARIES, DM_SECONDARIES, ARMS_RACE_ORDER } from '../../shared/weapons.js';
import { MODES, MAX_NAME_LENGTH, MAX_PLAYERS, BOT_DIFFICULTY } from '../../shared/constants.js';

const CONFIRM_MS = 3000;
const SLIDERS = [
  { key: 'sensitivity', label: 'Sensitivity', fmt: (v) => v.toFixed(2) },
  { key: 'fov', label: 'Field of view', fmt: (v) => String(Math.round(v)) },
  { key: 'volume', label: 'Volume', fmt: (v) => `${Math.round(v * 100)}%` },
];
const LOADOUT_GROUPS = [
  { label: 'Rifles', type: 'rifle' },
  { label: 'Snipers', type: 'sniper' },
  { label: 'SMGs', type: 'smg' },
  { label: 'Heavy', type: ['shotgun', 'lmg'] },
];
const CLASS_LETTER = { rifle: 'R', sniper: 'S', smg: 'M', shotgun: 'H', lmg: 'H', pistol: 'P' };

// ---------- settings sliders (shared by main menu and pause) ----------

export class SettingsForm {
  constructor(settings, onChange) {
    this.settings = settings;
    this.onChange = onChange;
    this.inputs = [];
    for (const container of document.querySelectorAll('[data-settings]')) this.#build(container);
    this.#buildSwatches();
  }

  #build(container) {
    const scope = container.dataset.settings;
    for (const s of SLIDERS) {
      const id = `${scope}-${s.key}`;
      const r = RANGES[s.key];
      const input = el('input', { attrs: { type: 'range', id, min: r.min, max: r.max, step: r.step } });
      input.value = this.settings[s.key];
      const out = el('output', { attrs: { for: id }, text: s.fmt(this.settings[s.key]) });
      input.setAttribute('aria-valuetext', out.textContent);
      input.addEventListener('input', () => {
        this.settings[s.key] = Number(input.value);
        this.sync();
        this.onChange(this.settings);
      });
      this.inputs.push({ input, out, s });
      container.append(el('div', { class: 'field' }, [el('label', { text: s.label, attrs: { for: id } }), el('div', { class: 'slider' }, [input, out])]));
    }
  }

  #buildSwatches() {
    const box = $('#crosshair-swatches');
    for (const [key, color] of Object.entries(CROSSHAIR_COLORS)) {
      const b = el('button', { class: 'swatch-btn', style: { background: color }, attrs: { type: 'button', 'aria-label': `Crosshair ${key}`, 'aria-pressed': String(this.settings.crosshair === key) } });
      b.addEventListener('click', () => {
        this.settings.crosshair = key;
        for (const sb of box.children) sb.setAttribute('aria-pressed', String(sb === b));
        this.onChange(this.settings);
      });
      box.append(b);
    }
  }

  sync() {
    for (const { input, out, s } of this.inputs) {
      input.value = this.settings[s.key];
      out.textContent = s.fmt(this.settings[s.key]);
      input.setAttribute('aria-valuetext', out.textContent);
    }
  }
}

// ---------- 2.1 main menu ----------

export class MainMenu {
  constructor(settings, { onJoin, onNameChange }) {
    this.root = $('#menu');
    this.nameInput = $('#name-input');
    this.counter = $('#name-counter');
    this.joinBtn = $('#join-btn');
    this.serverLine = $('#server-line');
    this.full = false;
    this.joining = false;
    this.nameInput.value = settings.name;
    this.#updateCounter();
    this.nameInput.addEventListener('input', () => {
      this.#updateCounter();
      onNameChange(this.nameInput.value);
    });
    $('#join-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!this.joinBtn.disabled) onJoin(this.nameInput.value.trim());
    });
  }

  #updateCounter() {
    const n = this.nameInput.value.length;
    this.counter.textContent = `${n}/${MAX_NAME_LENGTH}`;
    this.counter.classList.toggle('full', n >= MAX_NAME_LENGTH);
  }

  show(v) {
    show(this.root, v);
    if (v) this.nameInput.focus();
  }

  setInfo(info) {
    if (!info) {
      this.serverLine.textContent = `SERVER ${location.host} · not responding`;
      return;
    }
    const full = info.players >= info.max_players;
    this.full = full;
    const count = el('span', { class: full ? 'danger' : '', text: full ? `${info.players}/${info.max_players} PLAYING` : `${info.players} PLAYING` });
    this.serverLine.replaceChildren(`SERVER ${info.address ?? location.host} · ${info.mode === MODES.armsrace.id ? 'ARMS RACE' : 'DEATHMATCH'} · `, count);
    this.#refresh();
  }

  setJoining(v) {
    this.joining = v;
    this.joinBtn.textContent = v ? 'Joining…' : 'Join match';
    for (const input of this.root.querySelectorAll('input')) input.disabled = v;
    this.#refresh();
  }

  #refresh() {
    this.joinBtn.disabled = this.joining || this.full;
  }
}

// ---------- 2.3 scoreboard ----------

export function renderScoreboard(container, { scores, meId, hostId, mode, timeLeftMs, address, static: isStatic = false }) {
  const ar = mode === MODES.armsrace.id;
  const head = el('tr', {}, [
    el('th', { text: '#' }),
    ar ? el('th', { text: 'LVL' }) : null,
    el('th', { class: 'left', text: 'PLAYER' }),
    el('th', { text: 'K' }),
    el('th', { text: 'D' }),
    el('th', { text: 'K/D' }),
    el('th', { text: 'PING' }),
  ]);
  const rows = scores.map((p, i) => {
    const kd = p.deaths === 0 ? p.kills.toFixed(2) : (p.kills / p.deaths).toFixed(2);
    return el('tr', { class: p.id === meId ? 'me' : '' }, [
      el('td', { text: `${p.id === meId ? '>' : ''}${i + 1}` }),
      ar ? el('td', {}, [el('span', { text: p.level + 1 }), el('span', { class: 'dim', text: ` ${WEAPONS[ARMS_RACE_ORDER[p.level]].name}` })]) : null,
      el('td', { class: 'left' }, [swatch(p), playerName(p), p.id === hostId ? kbd('HOST') : null]),
      el('td', { text: p.kills }),
      el('td', { text: p.deaths }),
      el('td', { text: kd }),
      el('td', {}, [p.bot ? kbd('BOT') : (p.ping > 0 ? String(p.ping) : '—')]),
    ]);
  });
  const footerText = scores.length <= 1
    ? `Share ${address} with friends on your network`
    : `${ar ? 'Knife kill on the last level wins' : `First to ${MODES.deathmatch.fragLimit} frags wins`} · ${address}`;
  const panel = el('div', { class: 'score-panel' }, [
    isStatic ? null : el('div', { class: 'score-title title', text: `${ar ? 'Arms Race' : 'Deathmatch'} · ${fmtTime(timeLeftMs)}` }),
    el('table', { class: 'score-table' }, [el('thead', {}, head), el('tbody', {}, rows)]),
    el('div', { class: 'score-footer', text: footerText }),
  ]);
  container.replaceChildren(panel);
}

// ---------- 2.4 pause ----------

export class PauseMenu {
  constructor({ onResume, onLoadout, onScores, onLeave, onSetMode, onRestart, onAddBot, onRemoveBot, onBotDifficulty }) {
    this.root = $('#pause');
    this.resumeBtn = $('#resume-btn');
    this.loadoutBtn = $('#pause-loadout-btn');
    this.hostPanel = $('#host-panel');
    this.handlers = { onSetMode, onRestart, onAddBot, onRemoveBot, onBotDifficulty };
    this.botKey = '';
    this.cooldownTimer = 0;
    this.resumeBtn.addEventListener('click', onResume);
    this.loadoutBtn.addEventListener('click', onLoadout);
    $('#pause-scores-btn').addEventListener('click', onScores);
    $('#leave-btn').addEventListener('click', onLeave);
  }

  get visible() {
    return !this.root.hidden;
  }

  show(v, ctx) {
    show(this.root, v);
    if (!v) {
      clearInterval(this.cooldownTimer);
      return;
    }
    this.update(ctx);
  }

  update({ isHost, hostName, mode, cooldownMs, bots }) {
    show(this.loadoutBtn, mode === MODES.deathmatch.id);
    this.#renderHost(isHost, hostName, mode, bots);
    this.#cooldown(cooldownMs);
  }

  /** Re-renders only the bot section, so a scores update never disarms a pending Confirm button. */
  updateBots(isHost, bots) {
    const key = `${isHost}|${bots.count}|${bots.total}|${bots.difficulty}`;
    if (!this.visible || key === this.botKey) return;
    const section = this.hostPanel.querySelector('.bot-controls');
    if (!section) return;
    // Keep keyboard focus on the same control (e.g. Add bot) across the re-render.
    const focused = section.contains(document.activeElement) ? document.activeElement.textContent : null;
    const next = this.#botSection(isHost, bots);
    section.replaceWith(next);
    if (focused) [...next.querySelectorAll('button')].find((b) => b.textContent === focused && !b.disabled)?.focus();
  }

  #cooldown(ms) {
    clearInterval(this.cooldownTimer);
    const ends = performance.now() + ms;
    const tick = () => {
      const left = ends - performance.now();
      this.resumeBtn.disabled = left > 0;
      this.resumeBtn.textContent = left > 0 ? `Resume (${Math.ceil(left / 1000)})` : 'Resume';
      if (left <= 0) {
        clearInterval(this.cooldownTimer);
        if (this.visible) this.resumeBtn.focus();
      }
    };
    tick();
    if (ms > 0) this.cooldownTimer = setInterval(tick, 100);
  }

  #renderHost(isHost, hostName, mode, bots) {
    if (!isHost) {
      this.hostPanel.replaceChildren(
        el('p', { class: 'host-note' }, ['HOST: ', el('span', { text: hostName ?? '—' }), ' · only the host can change mode']),
        this.#botSection(false, bots),
      );
      return;
    }
    const seg = el('div', { class: 'seg', attrs: { role: 'group', 'aria-label': 'Mode' } });
    for (const m of [MODES.deathmatch.id, MODES.armsrace.id]) {
      const b = el('button', { text: m === MODES.deathmatch.id ? 'Deathmatch' : 'Arms Race', attrs: { type: 'button', 'aria-pressed': String(m === mode) } });
      if (m !== mode) this.#confirmable(b, () => this.handlers.onSetMode(m), 'Confirm: restarts');
      seg.append(b);
    }
    const restart = el('button', { class: 'btn', text: 'Restart match', attrs: { type: 'button' } });
    this.#confirmable(restart, this.handlers.onRestart, 'Confirm: restarts match');
    this.hostPanel.replaceChildren(
      el('div', { class: 'panel__title title', text: 'Host controls' }),
      el('div', { class: 'field' }, [el('span', { class: 'label', text: 'Mode' }), seg]),
      this.#botSection(true, bots),
      restart,
    );
  }

  #botSection(isHost, bots) {
    this.botKey = `${isHost}|${bots.count}|${bots.total}|${bots.difficulty}`;
    const level = bots.difficulty.charAt(0).toUpperCase() + bots.difficulty.slice(1);
    if (!isHost) return el('p', { class: 'host-note bot-controls', text: `BOTS: ${bots.count} (${level})` });
    const add = el('button', { class: 'btn btn--ghost', text: 'Add bot', attrs: { type: 'button' } });
    const remove = el('button', { class: 'btn btn--ghost', text: 'Remove bot', attrs: { type: 'button' } });
    add.disabled = bots.total >= MAX_PLAYERS;
    remove.disabled = bots.count === 0;
    add.addEventListener('click', this.handlers.onAddBot);
    remove.addEventListener('click', this.handlers.onRemoveBot);
    const seg = el('div', { class: 'seg', attrs: { role: 'group', 'aria-label': 'Bot difficulty' } });
    for (const d of Object.keys(BOT_DIFFICULTY)) {
      const b = el('button', { text: d.charAt(0).toUpperCase() + d.slice(1), attrs: { type: 'button', 'aria-pressed': String(d === bots.difficulty) } });
      b.addEventListener('click', () => this.handlers.onBotDifficulty(d));
      seg.append(b);
    }
    return el('div', { class: 'field bot-controls' }, [
      el('span', { class: 'label', text: `Bots: ${bots.count}` }),
      el('div', { class: 'button-row' }, [add, remove]),
      seg,
    ]);
  }

  #confirmable(button, action, confirmText) {
    const original = button.textContent;
    let armed = 0;
    button.addEventListener('click', () => {
      if (armed) {
        clearTimeout(armed);
        armed = 0;
        button.textContent = original;
        action();
        return;
      }
      button.textContent = confirmText;
      armed = setTimeout(() => {
        armed = 0;
        button.textContent = original;
      }, CONFIRM_MS);
    });
  }
}

// ---------- 2.5 loadout ----------

export class LoadoutMenu {
  constructor({ onPick }) {
    this.root = $('#loadout');
    this.body = $('#loadout-body');
    this.when = $('#loadout-when');
    this.stat = $('#stat-line');
    this.onPick = onPick;
    this.loadout = null;
    this.tiles = [];
  }

  get visible() {
    return !this.root.hidden;
  }

  show(v, loadout, whenText) {
    show(this.root, v);
    if (!v) return;
    this.loadout = { ...loadout };
    this.setWhen(whenText);
    this.#render();
    (this.tiles.find((t) => t.getAttribute('aria-checked') === 'true') ?? this.tiles[0])?.focus();
  }

  setWhen({ text, ok }) {
    this.when.textContent = text;
    this.when.className = ok ? '' : 'dim';
    this.when.style.color = ok ? 'var(--c-ok)' : '';
  }

  #tile(id, slot) {
    const w = WEAPONS[id];
    const checked = this.loadout[slot] === id;
    const t = el('button', { class: 'tile', attrs: { type: 'button', role: 'radio', 'aria-checked': String(checked), tabindex: checked ? '0' : '-1', 'data-id': id, 'data-slot': slot } }, [
      el('span', { text: w.name }),
      el('span', { class: 'cls', text: CLASS_LETTER[w.type] ?? '' }),
    ]);
    t.addEventListener('mouseenter', () => this.#showStats(id));
    t.addEventListener('focus', () => this.#showStats(id));
    t.addEventListener('click', () => this.#pick(id, slot));
    t.addEventListener('keydown', (e) => this.#nav(e, t));
    this.tiles.push(t);
    return t;
  }

  #render() {
    this.tiles = [];
    const sections = [el('div', { class: 'loadout-section title', text: 'Primary' })];
    for (const g of LOADOUT_GROUPS) {
      const types = [].concat(g.type);
      const ids = DM_PRIMARIES.filter((id) => types.includes(WEAPONS[id].type));
      sections.push(el('div', { class: 'loadout-group' }, [el('span', { class: 'label', text: g.label }), el('div', { class: 'tiles', attrs: { role: 'radiogroup', 'aria-label': `${g.label}` } }, ids.map((id) => this.#tile(id, 'primary')))]));
    }
    sections.push(el('div', { class: 'loadout-section title', text: 'Pistol' }));
    sections.push(el('div', { class: 'loadout-group' }, [el('span'), el('div', { class: 'tiles', attrs: { role: 'radiogroup', 'aria-label': 'Pistol' } }, DM_SECONDARIES.map((id) => this.#tile(id, 'secondary')))]));
    this.body.replaceChildren(...sections);
    this.#showStats(this.loadout.primary);
  }

  #pick(id, slot) {
    this.loadout[slot] = id;
    for (const t of this.tiles) {
      if (t.dataset.slot !== slot) continue;
      const on = t.dataset.id === id;
      t.setAttribute('aria-checked', String(on));
    }
    this.onPick({ ...this.loadout }, id);
  }

  #nav(e, tile) {
    const i = this.tiles.indexOf(tile);
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = this.tiles[(i + keys[e.key] + this.tiles.length) % this.tiles.length];
    tile.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }

  #showStats(id) {
    const w = WEAPONS[id];
    const oneTap = Math.round(w.damage * w.headMult) >= 100;
    const parts = [w.name, `DMG ${w.damage}${w.pellets > 1 ? `×${w.pellets}` : ''}`, `RPM ${w.rpm}`, `MAG ${w.mag}`];
    if (oneTap) parts.push('ONE-TAP HEAD');
    if (w.scope) parts.push('SCOPE');
    this.stat.textContent = parts.join(' · ');
  }
}

// ---------- 2.6 death ----------

export function renderDeath(container, { killer, weapon, headshot, killerHp, arLine, suicide }) {
  const sub = suicide ? [el('span', { text: 'Fell out of the fight' })] : [
    el('span', { text: WEAPONS[weapon]?.name ?? weapon }),
    headshot ? el('span', {}, [' · ', el('span', { class: 'danger', text: 'HEADSHOT' })]) : null,
    killerHp > 0 ? el('span', { text: ` · ${killerHp} HP LEFT` }) : null,
  ];
  container.replaceChildren(
    el('div', { class: 'headline title' }, suicide ? ['YOU DIED'] : ['KILLED BY  ', playerName(killer)]),
    el('div', { class: 'sub' }, sub),
    arLine ? el('div', { class: `sub${arLine.danger ? ' danger' : ''}`, text: arLine.text }) : null,
    el('div', { class: 'count num' }, [el('span', { class: 'count-label title', text: 'Respawn in' }), el('span', { class: 'count-n', text: '' })]),
  );
}

export function setDeathCountdown(container, ms) {
  const n = container.querySelector('.count-n');
  if (n) n.textContent = String(Math.max(0, Math.ceil(ms / 1000)));
}

// ---------- 2.7 match end ----------

export function renderMatchEnd(container, { winner, meId, mode, reason, scores, hostId, address }) {
  const ar = mode === MODES.armsrace.id;
  let headline;
  let sub;
  if (!winner) {
    headline = el('div', { class: 'winner dim', text: 'NO WINNER' });
    sub = 'TIME UP';
  } else if (winner.id === meId) {
    headline = el('div', { class: 'winner accent', text: 'YOU WIN' });
  } else {
    headline = el('div', { class: 'winner', text: winner.name, style: { color: winner.color } });
  }
  if (winner && !sub) {
    if (reason === 'time') sub = ar ? 'TIME UP · HIGHEST LEVEL' : 'TIME UP · MOST FRAGS';
    else sub = ar ? `KNIFE KILL · ${winner.kills} KILLS` : `${winner.kills} FRAGS`;
  }
  const board = el('div');
  renderScoreboard(board, { scores, meId, hostId, mode, timeLeftMs: 0, address, static: true });
  container.replaceChildren(el('div', { class: 'end-cols' }, [
    el('div', { class: 'end-left' }, [
      el('div', { class: 'dim title', text: 'Match over' }),
      headline,
      winner && winner.id !== meId ? el('div', { class: 'wins title', text: 'WINS' }) : null,
      el('div', { class: 'title', style: { fontSize: 'var(--fs-lg)' }, text: sub }),
      el('div', { class: 'next num title' }, ['NEXT MATCH IN ', el('span', { class: 'next-n', text: '' })]),
      el('div', { class: 'dim title', text: ar ? 'Arms Race' : 'Deathmatch' }),
    ]),
    board,
  ]));
}

export function setMatchEndCountdown(container, ms) {
  const n = container.querySelector('.next-n');
  if (n) n.textContent = String(Math.max(0, Math.ceil(ms / 1000)));
}

// ---------- 2.9 unsupported ----------

export function showUnsupported(kind, { onTryAnyway } = {}) {
  const msg = $('#unsupported-msg');
  const size = $('#unsupported-size');
  const btn = $('#try-anyway-btn');
  if (kind === 'webgl') {
    msg.textContent = "Your browser can't run WebGL. Try Chrome, Firefox or Edge.";
    size.textContent = '';
    show(btn, false);
  } else {
    msg.textContent = 'KRUND needs a desktop browser with a mouse and keyboard.';
    size.textContent = `window ${window.innerWidth}×${window.innerHeight} · need 1024×640+`;
    show(btn, kind === 'small');
    btn.onclick = onTryAnyway;
  }
  show($('#unsupported'), true);
}

