// All sounds are synthesised with Web Audio — no audio files, works offline.
const PROFILES = {
  pistol: { dur: 0.12, freq: 2400, q: 0.8, thump: 150, gain: 0.55 },
  smg: { dur: 0.09, freq: 2000, q: 0.8, thump: 130, gain: 0.5 },
  rifle: { dur: 0.16, freq: 1500, q: 0.7, thump: 110, gain: 0.7 },
  lmg: { dur: 0.15, freq: 1300, q: 0.7, thump: 100, gain: 0.65 },
  shotgun: { dur: 0.28, freq: 900, q: 0.6, thump: 80, gain: 0.85 },
  sniper: { dur: 0.45, freq: 800, q: 0.6, thump: 60, gain: 1 },
  suppressed: { dur: 0.08, freq: 3200, q: 1.2, thump: 0, gain: 0.25 },
};
const MAX_HEAR = 90;

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.volume = 0.7;
    this.listener = { x: 0, y: 0, z: 0, yaw: 0 };
  }

  /** Must be called from a user gesture (browsers block autoplay). */
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  setListener(x, y, z, yaw) {
    Object.assign(this.listener, { x, y, z, yaw });
  }

  /** Distance attenuation + stereo pan relative to where the listener faces. */
  #spatial(pos) {
    if (!pos) return { gain: 1, pan: 0 };
    const dx = pos[0] - this.listener.x;
    const dz = pos[2] - this.listener.z;
    const dist = Math.hypot(dx, pos[1] - this.listener.y, dz);
    if (dist > MAX_HEAR) return null;
    const rightX = Math.cos(this.listener.yaw);
    const rightZ = -Math.sin(this.listener.yaw);
    const pan = dist > 0.01 ? Math.max(-1, Math.min(1, (dx * rightX + dz * rightZ) / dist)) : 0;
    return { gain: 1 / (1 + dist * 0.09), pan: pan * 0.8 };
  }

  #out(spatial) {
    const g = this.ctx.createGain();
    g.gain.value = spatial.gain;
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = spatial.pan;
      g.connect(p).connect(this.master);
    } else {
      g.connect(this.master);
    }
    return g;
  }

  #noiseBurst(out, { dur, freq, q, gain, type = 'bandpass', at = 0 }) {
    const t = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(env).connect(out);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  #tone(out, { freq, to = freq, dur, gain, type = 'sine', at = 0 }) {
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(gain, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(env).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  shot(weapon, pos) {
    if (!this.ctx) return;
    const sp = this.#spatial(pos);
    if (!sp) return;
    const out = this.#out(sp);
    if (weapon.type === 'knife') {
      this.#noiseBurst(out, { dur: 0.12, freq: 3500, q: 2, gain: 0.25, type: 'highpass' });
      return;
    }
    const p = weapon.id === 'usps' ? PROFILES.suppressed : PROFILES[weapon.type] ?? PROFILES.rifle;
    this.#noiseBurst(out, { dur: p.dur, freq: p.freq, q: p.q, gain: p.gain });
    if (p.thump) this.#tone(out, { freq: p.thump, to: 40, dur: p.dur * 0.9, gain: p.gain * 0.9 });
    if (weapon.type === 'sniper') this.#noiseBurst(out, { dur: 0.6, freq: 400, q: 0.5, gain: 0.25, type: 'lowpass', at: 0.05 });
  }

  reload() {
    if (!this.ctx) return;
    const out = this.#out({ gain: 0.6, pan: 0.2 });
    this.#tone(out, { freq: 900, to: 600, dur: 0.05, gain: 0.3, type: 'square' });
    this.#tone(out, { freq: 1200, to: 800, dur: 0.05, gain: 0.3, type: 'square', at: 0.35 });
  }

  dryFire() {
    if (!this.ctx) return;
    this.#tone(this.#out({ gain: 0.5, pan: 0 }), { freq: 1800, to: 1500, dur: 0.03, gain: 0.25, type: 'square' });
  }

  footstep(pos) {
    if (!this.ctx) return;
    const sp = this.#spatial(pos);
    if (!sp || sp.gain < 0.08) return;
    this.#noiseBurst(this.#out(sp), { dur: 0.06, freq: 500 + Math.random() * 200, q: 1, gain: 0.35, type: 'lowpass' });
  }

  jump() {
    if (!this.ctx) return;
    this.#noiseBurst(this.#out({ gain: 0.4, pan: 0 }), { dur: 0.08, freq: 600, q: 1, gain: 0.3, type: 'lowpass' });
  }

  hit(headshot) {
    if (!this.ctx) return;
    const out = this.#out({ gain: 0.7, pan: 0 });
    this.#tone(out, { freq: headshot ? 1900 : 1300, to: headshot ? 1600 : 1100, dur: 0.06, gain: 0.35, type: 'triangle' });
  }

  kill() {
    if (!this.ctx) return;
    const out = this.#out({ gain: 0.7, pan: 0 });
    this.#tone(out, { freq: 880, dur: 0.09, gain: 0.3, type: 'square' });
    this.#tone(out, { freq: 1320, dur: 0.14, gain: 0.3, type: 'square', at: 0.08 });
  }

  hurt() {
    if (!this.ctx) return;
    this.#tone(this.#out({ gain: 0.6, pan: 0 }), { freq: 220, to: 120, dur: 0.15, gain: 0.35, type: 'sawtooth' });
  }

  levelUp() {
    if (!this.ctx) return;
    const out = this.#out({ gain: 0.6, pan: 0 });
    [660, 880, 1100].forEach((f, i) => this.#tone(out, { freq: f, dur: 0.1, gain: 0.25, type: 'square', at: i * 0.07 }));
  }

  blip() {
    if (!this.ctx) return;
    this.#tone(this.#out({ gain: 0.5, pan: 0 }), { freq: 1000, dur: 0.04, gain: 0.2, type: 'square' });
  }
}
