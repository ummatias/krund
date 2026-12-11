import { test, before } from 'node:test';
import assert from 'node:assert/strict';

// Minimal canvas stub: the model code paints textures through the 2D API, which Node lacks.
before(() => {
  const ctx = { fillRect() {}, measureText: () => ({ width: 10 }), fillText() {} };
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
});

test('rebuilding a weapon reuses cached geometry and materials, so weapon swaps allocate nothing new', async () => {
  const { buildWeaponModel } = await import('../client/js/weapon-models.js');
  const a = buildWeaponModel('ak47');
  const b = buildWeaponModel('ak47');
  assert.ok(a.children.length > 5);
  a.children.forEach((m, i) => {
    assert.equal(m.geometry, b.children[i].geometry);
    assert.equal(m.material, b.children[i].material);
  });
});

test('disposing an avatar frees its own geometry and materials but not shared textures or the held gun', async () => {
  const { buildAvatar, disposeAvatar } = await import('../client/js/avatar.js');
  const { buildWeaponModel } = await import('../client/js/weapon-models.js');
  const avatar = buildAvatar('#e05a47');
  const gun = buildWeaponModel('awp');
  avatar.gunMount.add(gun);

  const disposed = new Set();
  const textures = new Set();
  avatar.root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.addEventListener('dispose', () => disposed.add(o.geometry));
    for (const m of [o.material].flat()) {
      m.addEventListener('dispose', () => disposed.add(m));
      if (m.map) {
        textures.add(m.map);
        m.map.addEventListener('dispose', () => disposed.add(m.map));
      }
    }
  });
  disposeAvatar(avatar);

  for (const m of avatar.materials) assert.ok(disposed.has(m), 'avatar material disposed');
  for (const t of textures) assert.ok(!disposed.has(t), 'shared texture kept');
  gun.traverse((o) => {
    if (o.isMesh) assert.ok(!disposed.has(o.geometry) && !disposed.has(o.material), 'shared gun parts kept');
  });
});

test('exactly the modern platforms carry a red-dot sight, with an unlit dot', async () => {
  const { buildWeaponModel, REFLEX_SIGHT_WEAPONS } = await import('../client/js/weapon-models.js');
  const { WEAPON_IDS } = await import('../shared/weapons.js');
  assert.deepEqual([...REFLEX_SIGHT_WEAPONS].sort(), ['famas', 'm4a4', 'mp9', 'negev', 'p90', 'ump45', 'xm1014']);
  for (const id of WEAPON_IDS) {
    const dot = buildWeaponModel(id).getObjectByName('reflex-dot');
    assert.equal(!!dot, REFLEX_SIGHT_WEAPONS.has(id), id);
    if (dot) assert.equal(dot.material.type, 'MeshBasicMaterial', `${id} dot must stay bright in shade`);
  }
});

test('every gun exposes the point its sights line up on, and for red-dot guns that point is the dot', async () => {
  const { buildWeaponModel, REFLEX_SIGHT_WEAPONS } = await import('../client/js/weapon-models.js');
  const { WEAPON_IDS } = await import('../shared/weapons.js');
  for (const id of WEAPON_IDS.filter((w) => w !== 'knife')) {
    const model = buildWeaponModel(id);
    const sight = model.userData.sight;
    assert.ok(sight, `${id} has no sight point`);
    assert.ok(sight.y > model.userData.muzzle.y - 0.001, `${id} sight sits below the barrel`);
    if (REFLEX_SIGHT_WEAPONS.has(id)) {
      const dot = model.getObjectByName('reflex-dot');
      assert.ok(dot.position.distanceTo(sight) < 1e-9, `${id} sight point is not the dot`);
    }
  }
});
