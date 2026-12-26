/**
 * The juice config: every game-feel parameter in one serializable object.
 * The Juice panel edits it live, presets are just saved instances of it, and
 * export/import is JSON. (In Unity this would be a ScriptableObject.)
 */
import { clamp, EASING_NAMES, type EasingName } from './easing';

export const LAYERS = [
  { key: 'anticipation', label: 'Anticipation', hint: 'Chest rattles and crouches before it opens' },
  { key: 'squashStretch', label: 'Squash and stretch', hint: 'Scale pops on merges, spawns and the chest' },
  { key: 'particles', label: 'Particles', hint: 'Coin burst, sparks and confetti' },
  { key: 'coinFly', label: 'Coins fly to wallet', hint: 'Coins arc into the counter instead of fading' },
  { key: 'counterTick', label: 'Counter tick up', hint: 'Wallet number eases up instead of jumping' },
  { key: 'glowRays', label: 'Glow and god rays', hint: 'Shader behind the open chest' },
  { key: 'dissolve', label: 'Dissolve reveal', hint: 'Noise dissolve shader on the bonus item' },
  { key: 'flash', label: 'Flash', hint: 'One white frame burst on impact' },
  { key: 'screenShake', label: 'Screen shake', hint: 'Trauma based camera shake' },
  { key: 'hitStop', label: 'Hit-stop', hint: 'Freeze a few frames on impact' },
  { key: 'sound', label: 'Sound', hint: 'WebAudio synth, pitch rises on combos' },
] as const;

export type LayerKey = (typeof LAYERS)[number]['key'];

export interface JuiceConfig {
  layers: Record<LayerKey, boolean>;
  particleCount: number;
  particleSpeed: number;
  gravity: number;
  lifetime: number;
  easing: EasingName;
  shakeAmp: number;
  hitStopMs: number;
  glowIntensity: number;
  dissolveEdgeWidth: number;
  dissolveEdgeColor: string;
  timeScale: number;
  volume: number;
}

export type NumericParam = {
  [K in keyof JuiceConfig]: JuiceConfig[K] extends number ? K : never;
}[keyof JuiceConfig];

export interface ParamSpec {
  key: NumericParam;
  label: string;
  group: 'Particles' | 'Impact' | 'Shaders' | 'Time and sound';
  min: number;
  max: number;
  step: number;
  unit: string;
}

/** Single source of truth for slider ranges. Import clamps to the same ranges. */
export const PARAMS: ParamSpec[] = [
  { key: 'particleCount', label: 'Coin count', group: 'Particles', min: 0, max: 160, step: 1, unit: '' },
  { key: 'particleSpeed', label: 'Burst speed', group: 'Particles', min: 100, max: 1600, step: 10, unit: 'px/s' },
  { key: 'gravity', label: 'Gravity', group: 'Particles', min: 0, max: 4000, step: 50, unit: 'px/s²' },
  { key: 'lifetime', label: 'Lifetime', group: 'Particles', min: 0.2, max: 2.5, step: 0.05, unit: 's' },
  { key: 'shakeAmp', label: 'Shake amplitude', group: 'Impact', min: 0, max: 40, step: 1, unit: 'px' },
  { key: 'hitStopMs', label: 'Hit-stop', group: 'Impact', min: 0, max: 250, step: 5, unit: 'ms' },
  { key: 'glowIntensity', label: 'Glow intensity', group: 'Shaders', min: 0, max: 2.5, step: 0.05, unit: 'x' },
  { key: 'dissolveEdgeWidth', label: 'Dissolve edge width', group: 'Shaders', min: 0.01, max: 0.5, step: 0.01, unit: '' },
  { key: 'timeScale', label: 'Time scale', group: 'Time and sound', min: 0.1, max: 1.5, step: 0.05, unit: 'x' },
  { key: 'volume', label: 'Volume', group: 'Time and sound', min: 0, max: 1, step: 0.05, unit: '' },
];

const allLayers = (on: boolean): Record<LayerKey, boolean> =>
  Object.fromEntries(LAYERS.map((l) => [l.key, on])) as Record<LayerKey, boolean>;

export const PRESET_NAMES = ['Flat', 'Subtle', 'Casual mobile', 'Over the top'] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

export const PRESETS: Record<PresetName, JuiceConfig> = {
  /** The "before": same game, same timing skeleton, zero juice. */
  Flat: {
    layers: allLayers(false),
    particleCount: 0,
    particleSpeed: 500,
    gravity: 1400,
    lifetime: 0.8,
    easing: 'linear',
    shakeAmp: 0,
    hitStopMs: 0,
    glowIntensity: 0,
    dissolveEdgeWidth: 0.1,
    dissolveEdgeColor: '#ffc94d',
    timeScale: 1,
    volume: 0.6,
  },
  Subtle: {
    layers: { ...allLayers(true), screenShake: false, hitStop: false, flash: false },
    particleCount: 14,
    particleSpeed: 420,
    gravity: 1300,
    lifetime: 0.8,
    easing: 'cubicOut',
    shakeAmp: 3,
    hitStopMs: 0,
    glowIntensity: 0.6,
    dissolveEdgeWidth: 0.08,
    dissolveEdgeColor: '#ffe9a8',
    timeScale: 1,
    volume: 0.45,
  },
  'Casual mobile': {
    layers: allLayers(true),
    particleCount: 36,
    particleSpeed: 640,
    gravity: 1700,
    lifetime: 1.0,
    easing: 'backOut',
    shakeAmp: 9,
    hitStopMs: 60,
    glowIntensity: 1.0,
    dissolveEdgeWidth: 0.14,
    dissolveEdgeColor: '#ffc94d',
    timeScale: 1,
    volume: 0.6,
  },
  'Over the top': {
    layers: allLayers(true),
    particleCount: 140,
    particleSpeed: 1150,
    gravity: 2300,
    lifetime: 1.5,
    easing: 'elasticOut',
    shakeAmp: 26,
    hitStopMs: 140,
    glowIntensity: 2.0,
    dissolveEdgeWidth: 0.3,
    dissolveEdgeColor: '#ff7a6b',
    timeScale: 1,
    volume: 0.75,
  },
};

export const DEFAULT_PRESET: PresetName = 'Casual mobile';

export function cloneJuice(c: JuiceConfig): JuiceConfig {
  return { ...c, layers: { ...c.layers } };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Turn anything (parsed JSON from a file, an old save) into a valid config.
 * Unknown keys are dropped, missing ones fall back, numbers are clamped to slider ranges.
 */
export function sanitizeJuice(input: unknown, fallback: JuiceConfig = PRESETS[DEFAULT_PRESET]): JuiceConfig {
  const out = cloneJuice(fallback);
  if (!input || typeof input !== 'object') return out;
  const src = input as Record<string, unknown>;
  const layers = src.layers;
  if (layers && typeof layers === 'object') {
    for (const l of LAYERS) {
      const v = (layers as Record<string, unknown>)[l.key];
      if (typeof v === 'boolean') out.layers[l.key] = v;
    }
  }
  for (const p of PARAMS) {
    const v = src[p.key];
    if (typeof v === 'number' && Number.isFinite(v)) out[p.key] = clamp(v, p.min, p.max);
  }
  if (typeof src.easing === 'string' && (EASING_NAMES as string[]).includes(src.easing)) {
    out.easing = src.easing as EasingName;
  }
  if (typeof src.dissolveEdgeColor === 'string' && HEX.test(src.dissolveEdgeColor)) {
    out.dissolveEdgeColor = src.dissolveEdgeColor.toLowerCase();
  }
  return out;
}

export interface PresetFile {
  format: 'juice-lab-preset';
  version: 1;
  name: string;
  config: JuiceConfig;
}

export function exportPreset(name: string, config: JuiceConfig): string {
  const file: PresetFile = { format: 'juice-lab-preset', version: 1, name, config: cloneJuice(config) };
  return JSON.stringify(file, null, 2);
}

/** Parse a preset file. Throws with a readable message when it is not one. */
export function importPreset(text: string): { name: string; config: JuiceConfig } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Not valid JSON');
  }
  const file = raw as Partial<PresetFile>;
  if (!file || typeof file !== 'object' || file.format !== 'juice-lab-preset' || !file.config) {
    throw new Error('Not a Juice Lab preset file');
  }
  const name = typeof file.name === 'string' && file.name.trim() ? file.name.trim().slice(0, 40) : 'Imported';
  return { name, config: sanitizeJuice(file.config) };
}

/** "#rrggbb" to [r, g, b] in 0..1, for shader uniforms. */
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
