/** Holds the live juice config, persists it, and tells listeners when it changes. */
import { cloneJuice, DEFAULT_PRESET, PRESET_NAMES, PRESETS, sanitizeJuice, type JuiceConfig, type PresetName } from '../core/juice';

const KEY = 'juice-lab:juice:v1';

export class JuiceStore {
  config: JuiceConfig;
  private listeners: (() => void)[] = [];

  constructor(persist = true) {
    this.persist = persist;
    let saved: unknown = null;
    if (persist) {
      try {
        saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      } catch {
        saved = null;
      }
    }
    this.config = saved ? sanitizeJuice(saved) : cloneJuice(PRESETS[DEFAULT_PRESET]);
  }

  private persist: boolean;

  subscribe(fn: () => void): void {
    this.listeners.push(fn);
  }

  /** Replace the whole config (preset, import). */
  set(config: JuiceConfig): void {
    this.config = cloneJuice(config);
    this.changed();
  }

  /** Call after mutating `config` in place (slider drag). */
  changed(): void {
    if (this.persist) {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.config));
      } catch {
        // Storage can be unavailable (private mode): the panel still works.
      }
    }
    for (const fn of this.listeners) fn();
  }

  /** Name of the built-in preset the config currently equals, if any. */
  matchingPreset(): PresetName | null {
    const now = JSON.stringify(this.config);
    return PRESET_NAMES.find((name) => JSON.stringify(PRESETS[name]) === now) ?? null;
  }
}
