import { test, before } from 'node:test';
import assert from 'node:assert/strict';

before(() => {
  const ctx = { fillRect() {}, measureText: () => ({ width: 10 }), fillText() {} };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});

const still = { visible: true, melee: false, ads: true, reloadProgress: 0, speed: 0, onGround: true, mouseDX: 0, mouseDY: 0 };

test('aiming down sights puts the sight point (the red dot) exactly on the screen centre for every gun', async () => {
  const THREE = await import('three');
  const { Viewmodel } = await import('../client/js/viewmodel.js');
  const { WEAPON_IDS } = await import('../shared/weapons.js');
  for (const id of WEAPON_IDS.filter((w) => w !== 'knife')) {
    const vm = new Viewmodel();
    vm.resize(16 / 9);
    vm.setWeapon(id, 0, 1);
    for (let i = 0; i < 120; i++) vm.update(1 / 60, 10_000 + i * 16, still);
    vm.scene.updateMatrixWorld(true);
    const p = vm.model.localToWorld(vm.model.userData.sight.clone()).project(vm.camera);
    assert.ok(Math.abs(p.x) < 0.01 && Math.abs(p.y) < 0.01, `${id}: sight at screen (${p.x.toFixed(3)}, ${p.y.toFixed(3)})`);
    assert.ok(p.z > -1 && p.z < 1, `${id}: sight is clipped by the camera`);
  }
});

test('switching guns while aiming moves straight to the new gun\'s sight picture', async () => {
  const { Viewmodel } = await import('../client/js/viewmodel.js');
  const vm = new Viewmodel();
  vm.setWeapon('ak47', 0, 1);
  for (let i = 0; i < 120; i++) vm.update(1 / 60, 10_000 + i * 16, still);
  vm.setWeapon('m4a4', 12_000, 1);
  for (let i = 0; i < 120; i++) vm.update(1 / 60, 20_000 + i * 16, still);
  vm.scene.updateMatrixWorld(true);
  const p = vm.model.localToWorld(vm.model.userData.sight.clone()).project(vm.camera);
  assert.ok(Math.abs(p.x) < 0.01 && Math.abs(p.y) < 0.01);
});

// --- first-person arms ---

async function armed(id, color = '#3aa0ff') {
  const { Viewmodel } = await import('../client/js/viewmodel.js');
  const vm = new Viewmodel();
  vm.resize(16 / 9);
  vm.setArmColor(color);
  vm.setWeapon(id, 0, 1);
  for (let i = 0; i < 60; i++) vm.update(1 / 60, 10_000 + i * 16, { ...still, ads: false });
  vm.scene.updateMatrixWorld(true);
  return vm;
}

test('every weapon model marks where the hands go', async () => {
  const { buildWeaponModel } = await import('../client/js/weapon-models.js');
  const { WEAPON_IDS } = await import('../shared/weapons.js');
  for (const id of WEAPON_IDS) {
    const m = buildWeaponModel(id);
    assert.ok(m.userData.grip?.isVector3, `${id}: no grip point`);
    if (id === 'knife') assert.equal(m.userData.support, null, 'the knife is held in one hand');
    else assert.ok(m.userData.support?.isVector3, `${id}: no support-hand point`);
  }
});

test('two arms hold every gun: one glove on the grip, the other on the support point', async () => {
  const THREE = await import('three');
  const { WEAPON_IDS } = await import('../shared/weapons.js');
  for (const id of WEAPON_IDS.filter((w) => w !== 'knife')) {
    const vm = await armed(id);
    assert.equal(vm.arms.filter((a) => a.visible).length, 2, id);
    const [right, left] = vm.arms;
    for (const [arm, point] of [[right, vm.model.userData.grip], [left, vm.model.userData.support]]) {
      const hand = arm.getObjectByName('glove').getWorldPosition(new THREE.Vector3());
      const target = vm.model.localToWorld(point.clone());
      assert.ok(hand.distanceTo(target) < 1e-6, `${id}: ${arm.name} glove is ${hand.distanceTo(target).toFixed(4)} from its point`);
    }
  }
});

test('the forearms leave the screen through its bottom or side edge, at the hip and while aiming', async () => {
  const THREE = await import('three');
  const { Viewmodel } = await import('../client/js/viewmodel.js');
  const { WEAPON_IDS } = await import('../shared/weapons.js');
  for (const ads of [false, true]) {
    for (const id of WEAPON_IDS) {
      const vm = new Viewmodel();
      vm.resize(16 / 9);
      vm.setWeapon(id, 0, 1);
      for (let i = 0; i < 90; i++) vm.update(1 / 60, 10_000 + i * 16, { ...still, ads, melee: id === 'knife' });
      vm.scene.updateMatrixWorld(true);
      const view = vm.camera.matrixWorldInverse;
      for (const arm of vm.arms.filter((a) => a.visible)) {
        const hand = arm.getObjectByName('glove').getWorldPosition(new THREE.Vector3());
        const elbow = arm.getObjectByName('elbow').getWorldPosition(new THREE.Vector3());
        // Walk from the hand toward the elbow; the arm must exit the view before it reaches the camera plane.
        let exited = false;
        for (let t = 0; t <= 1 && !exited; t += 0.01) {
          const p = hand.clone().lerp(elbow, t);
          if (p.clone().applyMatrix4(view).z > -vm.camera.near) break;
          const s = p.project(vm.camera);
          exited = s.y < -1 || Math.abs(s.x) > 1;
        }
        assert.ok(exited, `${id} ${ads ? 'aiming' : 'hip'}: ${arm.name} forearm never leaves the screen`);
      }
    }
  }
});

test('the knife is held in the right hand only', async () => {
  const vm = await armed('knife');
  assert.deepEqual(vm.arms.map((a) => a.visible), [true, false]);
});

test('sleeves wear the player\'s colour and follow a colour change', async () => {
  const vm = await armed('ak47', '#3aa0ff');
  assert.equal(vm.arms[0].userData.color, '#3aa0ff');
  vm.setArmColor('#e0533c');
  assert.ok(vm.arms.every((a) => a.userData.color === '#e0533c'));
  assert.ok(vm.arms[0].parent === vm.model, 'the arms stay on the gun after a colour change');
});

test('arms move with the gun when switching weapons', async () => {
  const THREE = await import('three');
  const vm = await armed('ak47');
  vm.setWeapon('deagle', 20_000, 1);
  for (let i = 0; i < 60; i++) vm.update(1 / 60, 30_000 + i * 16, { ...still, ads: false });
  vm.scene.updateMatrixWorld(true);
  const hand = vm.arms[0].getObjectByName('glove').getWorldPosition(new THREE.Vector3());
  assert.ok(hand.distanceTo(vm.model.localToWorld(vm.model.userData.grip.clone())) < 1e-6);
});
