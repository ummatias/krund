import * as THREE from 'three';
import { PLAYER } from '../../shared/constants.js';
import { SnapshotBuffer } from './interp.js';
import { buildWeaponModel } from './weapon-models.js';
import { buildAvatar, disposeAvatar } from './avatar.js';

const SHIMMER = new THREE.Color('#f2a33a');
const BLACK = new THREE.Color(0, 0, 0);
const HIP_Y = 0.76;

const HIT_FLASH_MS = 90;
const DEATH_TIP_MS = 300;
const CORPSE_MS = 2200;

function nameTag(name, color) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = '700 28px ui-monospace, "DejaVu Sans Mono", Consolas, monospace';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(name).width) + 24;
  canvas.width = w;
  canvas.height = 44;
  ctx.font = font;
  ctx.fillStyle = 'rgba(16,18,24,0.9)';
  ctx.fillRect(0, 0, w, 44);
  ctx.fillStyle = color;
  ctx.fillRect(0, 40, w, 4);
  ctx.fillStyle = '#f2eee5';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 12, 21);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  sprite.scale.set((w / 44) * 0.32, 0.32, 1);
  return sprite;
}

function disposeTag(tag) {
  if (!tag) return;
  tag.material.map.dispose();
  tag.material.dispose();
}

export class RemotePlayers {
  constructor(scene) {
    this.scene = scene;
    this.players = new Map(); // id → entry
    this.info = new Map(); // id → { name, color, slot }
  }

  setInfo(list) {
    for (const p of list) {
      const prev = this.info.get(p.id);
      this.info.set(p.id, p);
      const e = this.players.get(p.id);
      if (e && prev && prev.name !== p.name) this.#refreshTag(e, p);
    }
  }

  remove(id) {
    const e = this.players.get(id);
    if (e) {
      this.scene.remove(e.avatar.root);
      disposeTag(e.tag);
      disposeAvatar(e.avatar);
    }
    this.players.delete(id);
    this.info.delete(id);
  }

  clear() {
    for (const id of [...this.players.keys()]) this.remove(id);
  }

  #ensure(id) {
    let e = this.players.get(id);
    if (e) return e;
    const info = this.info.get(id) ?? { name: `#${id}`, color: '#b8c4cc' };
    const avatar = buildAvatar(info.color);
    // everAlive: a player who joined but has not spawned yet (match-end screen) must not show a corpse.
    e = { id, avatar, buffer: new SnapshotBuffer(), weapon: null, tag: null, flashUntil: 0, diedAt: 0, alive: false, everAlive: false, walk: 0 };
    this.#refreshTag(e, info);
    this.scene.add(avatar.root);
    this.players.set(id, e);
    return e;
  }

  #refreshTag(e, info) {
    if (e.tag) {
      e.avatar.root.remove(e.tag);
      disposeTag(e.tag);
    }
    e.tag = nameTag(info.name, info.color);
    e.tag.position.y = PLAYER.height + 0.45;
    e.avatar.root.add(e.tag);
  }

  /** serverTime: the snapshot's server timestamp; interpolation runs on server time, not arrival time. */
  onSnapshot(rows, localId, serverTime) {
    const seen = new Set();
    for (const s of rows) {
      if (s.id === localId) continue;
      seen.add(s.id);
      this.#ensure(s.id).buffer.push(serverTime, s);
    }
    for (const id of this.players.keys()) {
      if (!seen.has(id)) this.remove(id);
    }
  }

  hitFlash(id, now) {
    const e = this.players.get(id);
    if (e) e.flashUntil = now + HIT_FLASH_MS;
  }

  /** Latest known position (no interpolation delay) — for audio and the death camera. */
  position(id) {
    const e = this.players.get(id);
    const s = e?.buffer.latest();
    return s ? new THREE.Vector3(s.x, s.y, s.z) : null;
  }

  /** Positions where this client draws them: what the shooter sees, and what lag compensation rewinds to. */
  sampled(renderTime) {
    const out = [];
    for (const e of this.players.values()) {
      const s = e.buffer.sample(renderTime);
      if (s) out.push({ ...s, id: e.id });
    }
    return out;
  }

  /** renderTime is in server time (ServerClock.renderTime); now is local time for effects. */
  update(renderTime, now) {
    for (const e of this.players.values()) {
      const s = e.buffer.sample(renderTime);
      if (!s) continue;
      const a = e.avatar;
      a.root.position.set(s.x, s.y, s.z);
      a.root.rotation.y = s.yaw;

      if (s.weapon !== e.weapon) {
        a.gunMount.clear();
        a.gunMount.add(buildWeaponModel(s.weapon));
        e.weapon = s.weapon;
      }

      // Pose
      const crouchDrop = s.crouch ? PLAYER.height - PLAYER.crouchHeight : 0;
      a.legs.scale.y = (HIP_Y - crouchDrop) / HIP_Y;
      a.upper.position.y = HIP_Y - crouchDrop;
      a.head.rotation.x = s.pitch * 0.8;
      a.arms.rotation.x = s.pitch;
      const prev = e.lastPos ?? s;
      const moved = Math.hypot(s.x - prev.x, s.z - prev.z);
      e.lastPos = { x: s.x, z: s.z };
      e.walk += moved * 3.2;
      const swing = s.onGround && moved > 0.001 ? Math.sin(e.walk) * 0.6 : 0;
      a.legL.rotation.x = swing;
      a.legR.rotation.x = -swing;

      // Death tip-over, then hide
      if (!s.alive && e.alive) e.diedAt = now;
      e.alive = s.alive;
      if (s.alive) e.everAlive = true;
      if (!s.alive && !e.everAlive) {
        a.root.visible = false;
        continue;
      }
      if (!s.alive) {
        const t = Math.min(1, (now - e.diedAt) / DEATH_TIP_MS);
        a.root.rotation.x = -t * (Math.PI / 2);
        a.root.visible = now - e.diedAt < CORPSE_MS;
        e.tag.visible = false;
      } else {
        a.root.rotation.x = 0;
        a.root.visible = true;
        e.tag.visible = true;
      }

      // Hit flash + spawn-protection shimmer
      const flash = now < e.flashUntil;
      const shimmer = s.protected && Math.floor(now / 120) % 2 === 0;
      // Emissive (not colour) so the pixel textures stay visible under the flash.
      for (const m of a.materials) {
        if (flash) m.emissive.setRGB(0.9, 0.9, 0.9);
        else if (shimmer) m.emissive.copy(SHIMMER).multiplyScalar(0.35);
        else m.emissive.copy(BLACK);
      }
    }
  }
}
