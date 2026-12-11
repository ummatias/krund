import * as THREE from 'three';
import { buildWeaponModel } from './weapon-models.js';
import { sleeveTexture, gloveTexture } from './avatar.js';

const HIP = new THREE.Vector3(0.17, -0.17, -0.5);
const MODEL_SCALE = 0.62;
// When aiming, the gun's sight point sits this far in front of the eye, exactly on the view axis.
const SIGHT_DIST = 0.24;
const KNIFE_POS = new THREE.Vector3(0.2, -0.17, -0.4);
const FLASH_MS = 45;
const SWING_MS = 220;
// First-person arms, in gun-model units. Each arm runs from its glove on the gun back to an elbow below
// and behind the camera, so the forearm reaches in from off-screen.
const ARM_LEN = 1.0;
const ARM_W = 0.12;
const GLOVE_SIZE = 0.11;
const ELBOW_DIR = { right: new THREE.Vector3(0.18, -0.62, 0.55), left: new THREE.Vector3(-0.45, -0.6, 0.45) };
const DEFAULT_ARM_COLOR = '#6b7280';
const armGeometry = new THREE.BoxGeometry(ARM_W, ARM_W, ARM_LEN);
armGeometry.translate(0, 0, ARM_LEN / 2 + GLOVE_SIZE / 2);
const gloveGeometry = new THREE.BoxGeometry(GLOVE_SIZE, GLOVE_SIZE, GLOVE_SIZE);
const Z = new THREE.Vector3(0, 0, 1);

function buildArm(name) {
  const g = new THREE.Group();
  g.name = name;
  const forearm = new THREE.Mesh(armGeometry);
  forearm.name = 'sleeve';
  const glove = new THREE.Mesh(gloveGeometry);
  glove.name = 'glove';
  const elbow = new THREE.Object3D();
  elbow.name = 'elbow'; // marks the arm's far end (used to check it leaves the screen)
  elbow.position.z = ARM_LEN + GLOVE_SIZE / 2;
  g.add(forearm, glove, elbow);
  return g;
}

/** First-person weapon, drawn in its own scene on top of the world so it never clips into walls. */
export class Viewmodel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight('#f2eee5', '#3a3020', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 1.4);
    sun.position.set(1, 2, 1);
    this.scene.add(sun);
    this.holder = new THREE.Group();
    this.camera.add(this.holder);
    this.scene.add(this.camera);

    const flashMat = new THREE.MeshBasicMaterial({ color: '#ffd37a' });
    this.flash = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), flashMat);
    this.flash.visible = false;

    this.model = null;
    this.weaponId = null;
    this.kick = 0;
    this.swingStart = -Infinity;
    this.swingHeavy = false;
    this.flashUntil = 0;
    this.bobPhase = 0;
    this.sway = new THREE.Vector2();
    this.adsBlend = 0;
    this.drawStart = 0;
    this.drawMs = 1;
    this.adsPos = new THREE.Vector3(0, -0.085, -SIGHT_DIST);
    this.arms = [buildArm('right'), buildArm('left')];
    this.armColor = null;
    this.setArmColor(DEFAULT_ARM_COLOR);
  }

  /** Sleeves show the player's own colour, the same as their avatar. */
  setArmColor(color) {
    if (color === this.armColor) return;
    this.armColor = color;
    // Textures are shared through the pixel-art cache; only the per-viewmodel materials are freed.
    for (const arm of this.arms) {
      // Freshly built arms still carry three.js's default material; anything after that is ours to free.
      for (const part of ['sleeve', 'glove']) {
        const m = arm.getObjectByName(part).material;
        if (arm.userData.color) m.dispose();
      }
      arm.getObjectByName('sleeve').material = new THREE.MeshLambertMaterial({ map: sleeveTexture(color) });
      arm.getObjectByName('glove').material = new THREE.MeshLambertMaterial({ map: gloveTexture() });
      arm.userData.color = color;
    }
  }

  #attachArms() {
    const points = { right: this.model.userData.grip, left: this.model.userData.support };
    for (const arm of this.arms) {
      const hand = points[arm.name];
      arm.visible = !!hand;
      this.model.add(arm);
      if (!hand) continue;
      arm.position.copy(hand);
      arm.quaternion.setFromUnitVectors(Z, ELBOW_DIR[arm.name].clone().normalize());
    }
  }

  setWeapon(id, now, drawMs) {
    if (this.weaponId === id) return;
    if (this.model) this.holder.remove(this.model);
    this.weaponId = id;
    this.model = id ? buildWeaponModel(id) : null;
    if (this.model) {
      this.model.scale.setScalar(MODEL_SCALE);
      this.holder.add(this.model);
      this.flash.position.copy(this.model.userData.muzzle);
      this.model.add(this.flash);
      this.#attachArms();
      const sight = this.model.userData.sight;
      if (sight) this.adsPos.set(-sight.x * MODEL_SCALE, -sight.y * MODEL_SCALE, -SIGHT_DIST - sight.z * MODEL_SCALE);
    }
    this.drawStart = now;
    this.drawMs = Math.max(1, drawMs);
  }

  onFire(now, melee, heavy) {
    if (melee) {
      this.swingStart = now;
      this.swingHeavy = heavy;
    } else {
      this.kick = Math.min(1.5, this.kick + 1);
      this.flashUntil = now + FLASH_MS;
    }
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** state: { visible, melee, ads, reloadProgress, speed, onGround, mouseDX, mouseDY } */
  update(dt, now, state) {
    this.holder.visible = !!(state.visible && this.model);
    if (!this.holder.visible) return;

    this.adsBlend += ((state.ads ? 1 : 0) - this.adsBlend) * Math.min(1, dt * 14);
    const base = state.melee ? KNIFE_POS : HIP.clone().lerp(this.adsPos, this.adsBlend);

    this.bobPhase += dt * (state.onGround ? Math.min(state.speed, 9) * 1.4 : 0);
    const bobAmt = (state.onGround ? Math.min(state.speed / 7.5, 1.2) : 0) * (1 - this.adsBlend * 0.85);
    const bobX = Math.cos(this.bobPhase) * 0.012 * bobAmt;
    const bobY = -Math.abs(Math.sin(this.bobPhase)) * 0.014 * bobAmt;

    this.sway.x += (-state.mouseDX * 0.0004 - this.sway.x) * Math.min(1, dt * 10);
    this.sway.y += (state.mouseDY * 0.0004 - this.sway.y) * Math.min(1, dt * 10);

    this.kick *= Math.exp(-dt * 14);
    const drawT = Math.min(1, (now - this.drawStart) / this.drawMs);
    const drawDrop = (1 - drawT) ** 2 * 0.35;
    const reload = state.reloadProgress > 0 ? Math.sin(state.reloadProgress * Math.PI) : 0;

    this.model.position.set(base.x + bobX + this.sway.x, base.y + bobY - drawDrop - reload * 0.18 + this.sway.y, base.z + this.kick * 0.035);
    this.model.rotation.set(this.kick * 0.07 + reload * -0.6 - drawDrop * 1.4, this.sway.x * 2, reload * 0.5);

    const swingT = (now - this.swingStart) / (this.swingHeavy ? SWING_MS * 1.6 : SWING_MS);
    if (state.melee && swingT >= 0 && swingT < 1) {
      const s = Math.sin(swingT * Math.PI);
      if (this.swingHeavy) {
        this.model.rotation.x += -s * 1.2;
        this.model.position.z -= s * 0.12;
      } else {
        this.model.rotation.y += s * 1.1;
        this.model.position.x -= s * 0.16;
      }
    }
    this.flash.visible = now < this.flashUntil;
    if (this.flash.visible) this.flash.rotation.z = Math.random() * Math.PI;
  }

  render(renderer) {
    if (!this.holder.visible) return;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
  }
}
