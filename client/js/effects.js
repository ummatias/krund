import * as THREE from 'three';
import { IMPACT } from '../../shared/protocol.js';
import { blockColor } from './textures.js';

const TRACER_POOL = 48;
const TRACER_MS = 70;
const PARTICLES = 384;
const PARTICLE_LIFE = 0.6;
const DECALS = 96;
const GRAVITY = 14;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

export class Effects {
  constructor(scene, map) {
    this.scene = scene;
    this.map = map;

    this.tracers = [];
    for (let i = 0; i < TRACER_POOL; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#ffe2a0', transparent: true, opacity: 0 }));
      line.frustumCulled = false;
      line.visible = false;
      scene.add(line);
      this.tracers.push({ line, until: 0 });
    }
    this.nextTracer = 0;

    this.particles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), new THREE.MeshBasicMaterial(), PARTICLES);
    this.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particles.frustumCulled = false;
    this.pState = Array.from({ length: PARTICLES }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3() }));
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PARTICLES; i++) {
      this.particles.setMatrixAt(i, hidden);
      this.particles.setColorAt(i, new THREE.Color('#ffffff'));
    }
    scene.add(this.particles);
    this.nextParticle = 0;

    const decalMat = new THREE.MeshBasicMaterial({ color: '#111114', transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.decals = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.1), decalMat, DECALS);
    this.decals.frustumCulled = false;
    for (let i = 0; i < DECALS; i++) this.decals.setMatrixAt(i, hidden);
    scene.add(this.decals);
    this.nextDecal = 0;
  }

  tracer(from, to, now) {
    const t = this.tracers[this.nextTracer];
    this.nextTracer = (this.nextTracer + 1) % TRACER_POOL;
    const a = t.line.geometry.attributes.position;
    a.setXYZ(0, from[0], from[1], from[2]);
    a.setXYZ(1, to[0], to[1], to[2]);
    a.needsUpdate = true;
    t.line.visible = true;
    t.line.material.opacity = 0.85;
    t.until = now + TRACER_MS;
  }

  burst(point, color, count, speed) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const idx = this.nextParticle;
      this.nextParticle = (this.nextParticle + 1) % PARTICLES;
      const st = this.pState[idx];
      st.life = PARTICLE_LIFE * (0.6 + Math.random() * 0.4);
      st.p.set(point[0], point[1], point[2]);
      st.v.set((Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed);
      this.particles.setColorAt(idx, c);
    }
    this.particles.instanceColor.needsUpdate = true;
  }

  /** impact: [x, y, z, kind] from the server or local prediction; `from` is the shot origin. */
  impact(impact, from) {
    const [x, y, z, kind] = impact;
    if (kind === IMPACT.PLAYER) {
      this.burst([x, y, z], '#b3261e', 6, 3);
      return;
    }
    if (kind !== IMPACT.WALL) return;
    // Step back toward the shooter to find which face we hit.
    const d = new THREE.Vector3(x - from[0], y - from[1], z - from[2]).normalize();
    const inside = [x + d.x * 0.02, y + d.y * 0.02, z + d.z * 0.02].map(Math.floor);
    this.burst([x - d.x * 0.05, y - d.y * 0.05, z - d.z * 0.05], blockColor(this.map.get(...inside)), 5, 2.5);

    const normal = new THREE.Vector3();
    const frac = [x, y, z].map((v) => Math.abs(v - Math.round(v)));
    const axis = frac.indexOf(Math.min(...frac));
    normal.setComponent(axis, -Math.sign(d.getComponent(axis)) || 1);
    _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    _p.set(x, y, z).addScaledVector(normal, 0.01);
    _s.set(1, 1, 1);
    _m.compose(_p, _q, _s);
    this.decals.setMatrixAt(this.nextDecal, _m);
    this.decals.instanceMatrix.needsUpdate = true;
    this.nextDecal = (this.nextDecal + 1) % DECALS;
  }

  clearDecals() {
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < DECALS; i++) this.decals.setMatrixAt(i, hidden);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  /** Frees everything this instance created (called when the map changes and a new instance replaces it). */
  dispose() {
    for (const t of this.tracers) {
      t.line.geometry.dispose();
      t.line.material.dispose();
    }
    for (const mesh of [this.particles, this.decals]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  }

  update(now, dt) {
    for (const t of this.tracers) {
      if (!t.line.visible) continue;
      const left = t.until - now;
      if (left <= 0) t.line.visible = false;
      else t.line.material.opacity = 0.85 * (left / TRACER_MS);
    }
    let dirty = false;
    for (let i = 0; i < PARTICLES; i++) {
      const st = this.pState[i];
      if (st.life <= 0) continue;
      dirty = true;
      st.life -= dt;
      st.v.y -= GRAVITY * dt;
      st.p.addScaledVector(st.v, dt);
      const s = st.life > 0 ? Math.min(1, st.life / 0.2) : 0;
      _s.set(s, s, s);
      _m.compose(st.p, _q.identity(), _s);
      this.particles.setMatrixAt(i, _m);
    }
    if (dirty) this.particles.instanceMatrix.needsUpdate = true;
  }
}
