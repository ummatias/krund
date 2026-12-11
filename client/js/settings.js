import { MAX_NAME_LENGTH } from '../../shared/constants.js';

const KEY = 'krund.settings';

// Values match the design tokens --c-text, --c-accent, --c-player-3, --c-player-6.
export const CROSSHAIR_COLORS = {
  text: '#f2eee5',
  accent: '#f2a33a',
  green: '#6fdc5a',
  cyan: '#4fe0d8',
};

export const DEFAULT_SETTINGS = Object.freeze({
  name: '',
  sensitivity: 1,
  fov: 90,
  volume: 0.7,
  crosshair: 'text',
});

export const RANGES = {
  sensitivity: { min: 0.1, max: 5, step: 0.05 },
  fov: { min: 70, max: 110, step: 1 },
  volume: { min: 0, max: 1, step: 0.05 },
};

const clampNum = (v, { min, max }, fallback) => {
  const n = Number(v);
  if (typeof v === 'boolean' || v === null || v === '' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

export function clampSettings(raw = {}) {
  return {
    name: typeof raw.name === 'string' ? raw.name.slice(0, MAX_NAME_LENGTH) : DEFAULT_SETTINGS.name,
    sensitivity: clampNum(raw.sensitivity, RANGES.sensitivity, DEFAULT_SETTINGS.sensitivity),
    fov: clampNum(raw.fov, RANGES.fov, DEFAULT_SETTINGS.fov),
    volume: clampNum(raw.volume, RANGES.volume, DEFAULT_SETTINGS.volume),
    crosshair: raw.crosshair in CROSSHAIR_COLORS ? raw.crosshair : DEFAULT_SETTINGS.crosshair,
  };
}

export function loadSettings(storage) {
  try {
    const raw = storage.getItem(KEY);
    return raw ? clampSettings(JSON.parse(raw)) : { ...DEFAULT_SETTINGS };
  } catch {
    // Private mode or corrupted JSON: settings still work for this session, just not persisted.
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(storage, settings) {
  try {
    storage.setItem(KEY, JSON.stringify(clampSettings(settings)));
    return true;
  } catch {
    return false;
  }
}
