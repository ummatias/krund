import { $, el, kbd, playerName, fmtTime, show, announce } from './dom.js';
import { WEAPONS, ARMS_RACE_ORDER } from '../../shared/weapons.js';
import { MODES } from '../../shared/constants.js';
import { CROSSHAIR_COLORS } from './settings.js';
import { crosshairGap, CROSSHAIR } from './crosshair.js';

const KILLFEED_MAX = 5;
const KILLFEED_MS = 6000;
const CHAT_LINES = 6;
const CHAT_FADE_MS = 8000;
const HINT_MS = 5000;
const BANNER_MS = 1200;
const LOW_HP = 30;
const LOW_AMMO_FRACTION = 0.25;
const GAP_EASE_S = 0.06;

export class Hud {
  constructor() {
    this.root = $('#hud');
    this.matchPanel = $('#match-panel');
    this.killfeedBox = $('#killfeed');
    this.crosshair = $('#crosshair');
    this.hitmarkerEl = $('#hitmarker');
    this.hpPanel = $('#hp-panel');
    this.weaponPanel = $('#weapon-panel');
    this.hintEl = $('#hint');
    this.bannerEl = $('#banner');
    this.chatBox = $('#chat');
    this.chatLog = $('#chat-log');
    this.chatForm = $('#chat-form');
    this.chatInput = $('#chat-input');
    this.vignette = $('#vignette');
    this.damageBox = $('#damage');
    this.gap = CROSSHAIR.minGap;
    this.scopeKind = null;
    this.zoomText = '';
    this.crossMode = null;
    this.hintTimer = 0;
    this.bannerTimer = 0;
    this.lastWeaponKey = '';
    this.lastMatchKey = '';
    this.knifeLevelShown = false;
    this.vignetteLevel = 0;
    this.#buildCrosshair('normal');
  }

  show(v) {
    show(this.root, v);
  }

  setCrosshairColor(key) {
    document.documentElement.style.setProperty('--crosshair', CROSSHAIR_COLORS[key] ?? CROSSHAIR_COLORS.text);
  }

  #buildCrosshair(mode) {
    if (this.crossMode === mode) return;
    this.crossMode = mode;
    this.crosshair.replaceChildren();
    if (mode === 'dot') this.crosshair.append(el('div', { class: 'dot' }));
    if (mode === 'normal') for (const c of ['v t', 'v b', 'h l', 'h r']) this.crosshair.append(el('div', { class: `bar ${c}` }));
    this.bars = this.crosshair.querySelectorAll('.bar');
  }

  /** The gap shows the real spread cone at the current FOV, eased so it breathes instead of jumping. */
  updateCrosshair(mode, spreadRad, fovDeg, dt) {
    this.#buildCrosshair(mode);
    show(this.crosshair, mode !== 'hidden');
    if (mode !== 'normal') return;
    const target = crosshairGap(spreadRad, fovDeg, window.innerHeight);
    this.gap += (target - this.gap) * Math.min(1, dt / GAP_EASE_S);
    const g = Math.round(this.gap);
    const len = CROSSHAIR.barLength;
    const [t, b, l, r] = this.bars;
    t.style.top = `${-g - len}px`;
    b.style.top = `${g}px`;
    l.style.left = `${-g - len}px`;
    r.style.left = `${g}px`;
  }

  hitmarker(headshot, kill) {
    const h = this.hitmarkerEl;
    h.className = '';
    void h.offsetWidth; // restart the CSS animation
    h.className = `show${headshot || kill ? ' head' : ''}${kill ? ' kill' : ''}`;
  }

  setMatch({ mode, timeLeftMs, kills, level }) {
    const key = `${mode}|${fmtTime(timeLeftMs)}|${kills}|${level}`;
    if (key === this.lastMatchKey) return;
    this.lastMatchKey = key;
    const parts = [
      el('span', { class: 'mode', text: mode === MODES.armsrace.id ? 'Arms Race' : 'Deathmatch' }),
      el('span', { class: 'timer num', text: fmtTime(timeLeftMs) }),
    ];
    if (mode === MODES.armsrace.id) {
      const cur = ARMS_RACE_ORDER[level];
      if (cur === 'knife') {
        const k = el('span', { class: `knife-level${this.knifeLevelShown ? '' : ' blink'}`, text: 'KNIFE LEVEL' });
        this.knifeLevelShown = true;
        parts.push(k);
      } else {
        this.knifeLevelShown = false;
        parts.push(el('span', {}, [
          el('span', { class: 'num', text: `LVL ${level + 1}/${ARMS_RACE_ORDER.length}  ` }),
          el('span', { text: WEAPONS[cur].name }),
          el('span', { class: 'dim', text: ` → ${WEAPONS[ARMS_RACE_ORDER[level + 1]].name}` }),
        ]));
      }
    } else {
      parts.push(el('span', {}, [el('span', { class: 'dim', text: 'FRAGS ' }), el('span', { class: 'num', text: `${kills}/${MODES.deathmatch.fragLimit}` })]));
    }
    this.matchPanel.replaceChildren(...parts);
  }

  setHp(hp, isProtected) {
    this.hpPanel.querySelector('.hp-num').textContent = String(hp);
    this.hpPanel.querySelector('.hpbar__fill').style.width = `${Math.max(0, Math.min(100, hp))}%`;
    this.hpPanel.classList.toggle('low', hp <= LOW_HP);
    this.hpPanel.classList.toggle('protected', isProtected);
    show(this.hpPanel.querySelector('.protected-label'), isProtected);
    const lowHp = hp > 0 && hp <= LOW_HP;
    this.vignette.classList.toggle('lowhp', lowHp);
  }

  setWeapon(ws, now) {
    if (!ws) return;
    const w = ws.weapon;
    const progress = ws.reloadProgress(now);
    const key = `${w.id}|${ws.mag}|${ws.reserve}|${ws.reloading}|${Math.round(progress * 20)}`;
    if (key === this.lastWeaponKey) return;
    this.lastWeaponKey = key;
    const p = this.weaponPanel;
    p.classList.toggle('low', !ws.melee && ws.mag > 0 && ws.mag <= w.mag * LOW_AMMO_FRACTION);
    p.classList.toggle('empty', !ws.melee && ws.mag === 0 && ws.reserve === 0);
    const name = el('div', { class: 'wname', text: w.name });
    let ammo;
    if (ws.melee) {
      ammo = el('div', { class: 'ammo' }, el('span', { class: 'mag num', text: '—' }));
    } else if (ws.reloading) {
      ammo = el('div', {}, [
        el('div', { class: 'reloading', text: 'RELOADING' }),
        el('div', { class: 'reload-bar', style: { width: `${Math.round(progress * 100)}%` } }),
      ]);
    } else {
      ammo = el('div', { class: 'ammo' }, [el('span', { class: 'mag num', text: ws.mag }), el('span', { class: 'reserve num', text: `/ ${ws.reserve}` })]);
    }
    p.replaceChildren(name, ammo);
    if (!ws.melee && ws.mag === 0 && ws.reserve === 0) {
      this.hint([el('span', { class: 'danger', text: 'NO AMMO, switch ' }), kbd('1'), kbd('2'), kbd('3')]);
    }
  }

  killfeed({ killer, victim, weapon, headshot, mine, victimMe }) {
    const row = el('div', { class: `kf-row${mine ? ' mine' : ''}${victimMe ? ' victim' : ''}` }, [
      playerName(killer),
      el('span', { class: 'dim', text: `[${WEAPONS[weapon]?.name ?? weapon}]` }),
      playerName(victim),
      headshot ? kbd('HS', 'hs') : null,
    ]);
    this.killfeedBox.append(row);
    while (this.killfeedBox.children.length > KILLFEED_MAX) this.killfeedBox.firstChild.remove();
    setTimeout(() => {
      row.classList.add('fade');
      setTimeout(() => row.remove(), 400);
    }, KILLFEED_MS);
  }

  clearKillfeed() {
    this.killfeedBox.replaceChildren();
  }

  banner(text, danger = false) {
    const b = this.bannerEl;
    clearTimeout(this.bannerTimer);
    b.textContent = text;
    b.className = `show${danger ? ' danger' : ''}`;
    show(b, true);
    announce(text);
    this.bannerTimer = setTimeout(() => {
      b.className = `hide${danger ? ' danger' : ''}`;
      this.bannerTimer = setTimeout(() => show(b, false), 200);
    }, BANNER_MS);
  }

  hint(content) {
    clearTimeout(this.hintTimer);
    this.hintEl.replaceChildren(...[].concat(content));
    this.hintEl.classList.remove('fade');
    show(this.hintEl, true);
    this.hintTimer = setTimeout(() => this.hintEl.classList.add('fade'), HINT_MS);
  }

  spawnHint(isDeathmatch) {
    this.hint(isDeathmatch
      ? [kbd('B'), ' Loadout · ', kbd('TAB'), ' Scores · ', kbd('ENTER'), ' Chat']
      : [kbd('TAB'), ' Scores · ', kbd('ENTER'), ' Chat · knife kills demote']);
  }

  /** angle: radians, 0 = attacker straight ahead, positive = to the right. */
  damage(amount, angle) {
    const v = this.vignette;
    const opacity = Math.min(0.6, amount / 100 + 0.15);
    v.style.transition = 'none';
    v.style.opacity = String(opacity);
    void v.offsetWidth;
    v.style.transition = 'opacity 400ms ease-out';
    v.style.opacity = v.classList.contains('lowhp') ? '' : '0';
    if (angle !== null) {
      const arc = el('div', { class: 'arc', style: { transform: `rotate(${angle}rad)` } });
      this.damageBox.append(arc);
      requestAnimationFrame(() => requestAnimationFrame(() => arc.classList.add('fade')));
      setTimeout(() => arc.remove(), 1100);
    }
  }

  resetDamage() {
    this.vignette.classList.remove('lowhp');
    this.vignette.style.opacity = '0';
  }

  /** kind: null (no scope), 'rifle' or 'sniper'; zoom is shown under sniper lenses. */
  scope(kind, zoom = 0) {
    if (kind !== this.scopeKind) {
      this.scopeKind = kind;
      for (const id of ['#scope', '#scope-reticle']) {
        const node = $(id);
        node.dataset.kind = kind ?? '';
        show(node, !!kind);
      }
    }
    const text = kind === 'sniper' ? `${zoom}×` : '';
    if (text !== this.zoomText) {
      this.zoomText = text;
      $('#scope-zoom').textContent = text;
    }
  }

  chat({ name, color, text }) {
    const line = el('div', { class: 'chat-line' }, [el('span', { text: name, style: { color } }), el('span', { text: `: ${text}` })]);
    this.chatLog.append(line);
    while (this.chatLog.children.length > CHAT_LINES) this.chatLog.firstChild.remove();
    setTimeout(() => line.classList.add('fade'), CHAT_FADE_MS);
  }

  openChat() {
    show(this.chatForm, true);
    this.chatBox.classList.add('open');
    this.chatInput.value = '';
    this.chatInput.focus();
  }

  closeChat() {
    show(this.chatForm, false);
    this.chatBox.classList.remove('open');
    this.chatInput.blur();
  }

  /** While dead only the killfeed and match panel remain. */
  setDeadLayout(dead) {
    for (const n of [this.hpPanel, this.weaponPanel, this.crosshair, this.hintEl]) n.style.visibility = dead ? 'hidden' : '';
  }
}
