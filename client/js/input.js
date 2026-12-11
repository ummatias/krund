// Keyboard/mouse state plus pointer-lock bookkeeping. Game-level decisions (what Esc means
// while chat is open, etc.) live in main.js; this module only reports what happened.
const LOCK_COOLDOWN_MS = 1100;
const PREVENT = new Set(['Tab', 'Space', 'Backquote']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.buttons = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.typing = false;
    this.lastUnlockAt = -Infinity;
    this.lockFailures = 0;
    this.listeners = { key: [], lock: [], lockError: [] };

    document.addEventListener('keydown', (e) => this.#onKeyDown(e));
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    document.addEventListener('mousedown', (e) => {
      if (this.locked) {
        this.buttons.add(e.button);
        e.preventDefault();
      }
    });
    document.addEventListener('mouseup', (e) => this.buttons.delete(e.button));
    document.addEventListener('contextmenu', (e) => {
      if (this.locked || e.target === canvas) e.preventDefault();
    });
    document.addEventListener('wheel', (e) => {
      if (this.locked) this.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === canvas;
      if (this.locked && !locked) this.lastUnlockAt = performance.now();
      this.locked = locked;
      if (locked) this.lockFailures = 0;
      else this.clear();
      this.#emit('lock', locked);
    });
    document.addEventListener('pointerlockerror', () => {
      this.lockFailures++;
      this.#emit('lockError', this.lockFailures);
    });
    window.addEventListener('blur', () => this.clear());
  }

  on(event, fn) {
    this.listeners[event].push(fn);
  }

  #emit(event, arg) {
    for (const fn of this.listeners[event]) fn(arg);
  }

  #onKeyDown(e) {
    if (this.typing) return; // the chat input handles its own keys
    if (this.locked && PREVENT.has(e.code)) e.preventDefault();
    if (e.target instanceof HTMLInputElement) return;
    if (!e.repeat) this.#emit('key', e);
    if (this.locked) this.keys.add(e.code);
  }

  down(code) {
    return this.keys.has(code);
  }

  button(n) {
    return this.buttons.has(n);
  }

  /** Clears held keys/buttons: used on blur, unlock and when chat opens, so nothing sticks. */
  clear() {
    this.keys.clear();
    this.buttons.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
  }

  consumeMouse() {
    const d = [this.mouseDX, this.mouseDY];
    this.mouseDX = 0;
    this.mouseDY = 0;
    return d;
  }

  consumeWheel() {
    const w = this.wheel;
    this.wheel = 0;
    return w;
  }

  /** Milliseconds until the browser will accept a re-lock after Esc. */
  lockCooldown() {
    return Math.max(0, LOCK_COOLDOWN_MS - (performance.now() - this.lastUnlockAt));
  }

  requestLock() {
    if (this.locked) return Promise.resolve(true);
    try {
      const r = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (r && typeof r.then === 'function') {
        return r.then(() => true, () => {
          // Some browsers reject unadjustedMovement; retry without it.
          const r2 = this.canvas.requestPointerLock();
          return r2 && r2.then ? r2.then(() => true, () => false) : true;
        });
      }
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
}
