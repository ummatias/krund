import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, clampSettings, loadSettings, saveSettings, CROSSHAIR_COLORS } from '../client/js/settings.js';

const memoryStorage = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('defaults are within range', () => {
  assert.deepEqual(clampSettings(DEFAULT_SETTINGS), DEFAULT_SETTINGS);
});

test('out-of-range and wrong-typed values are clamped or replaced', () => {
  const s = clampSettings({ name: 'x'.repeat(40), sensitivity: 99, fov: 10, volume: -1, crosshair: 'pink', extra: 1 });
  assert.equal(s.name.length, 16);
  assert.equal(s.sensitivity, 5);
  assert.equal(s.fov, 70);
  assert.equal(s.volume, 0);
  assert.equal(s.crosshair, DEFAULT_SETTINGS.crosshair);
  assert.equal('extra' in s, false);
  assert.equal(clampSettings({ sensitivity: 'abc' }).sensitivity, DEFAULT_SETTINGS.sensitivity);
});

test('crosshair colours are the four design options', () => {
  assert.deepEqual(Object.keys(CROSSHAIR_COLORS), ['text', 'accent', 'green', 'cyan']);
});

test('round-trips through storage', () => {
  const st = memoryStorage();
  saveSettings(st, { ...DEFAULT_SETTINGS, name: 'Ana', fov: 100 });
  const s = loadSettings(st);
  assert.equal(s.name, 'Ana');
  assert.equal(s.fov, 100);
});

test('falls back to defaults when storage is corrupt or throws', () => {
  const st = memoryStorage();
  st.setItem('krund.settings', '{not json');
  assert.deepEqual(loadSettings(st), DEFAULT_SETTINGS);
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(loadSettings(throwing), DEFAULT_SETTINGS);
  assert.doesNotThrow(() => saveSettings(throwing, DEFAULT_SETTINGS));
});
