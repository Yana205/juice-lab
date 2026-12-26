/**
 * The Juice panel: a designer-facing tuning tool. Every control writes straight
 * into the live JuiceConfig, so changes are visible on the next frame.
 */
import { EASING_NAMES, Easings, type EasingName } from '../core/easing';
import {
  exportPreset, importPreset, LAYERS, PARAMS, PRESET_NAMES, PRESETS, type LayerKey, type ParamSpec,
} from '../core/juice';
import type { Stage } from '../render/stage';
import { h } from './dom';
import type { JuiceStore } from './store';

export interface PanelActions {
  newGame: () => void;
}

export function buildPanel(root: HTMLElement, store: JuiceStore, stage: Stage, actions: PanelActions): void {
  const syncers: (() => void)[] = [];
  const sync = () => syncers.forEach((fn) => fn());
  let status: HTMLElement;
  const say = (msg: string) => {
    status.textContent = msg;
    window.setTimeout(() => {
      if (status.textContent === msg) status.textContent = '';
    }, 2500);
  };

  // ------------------------------------------------------------- replay + perf
  const loop = h('input', { type: 'checkbox', id: 'loop-reward' });
  loop.addEventListener('change', () => {
    stage.loopReward = loop.checked;
    if (loop.checked) stage.replayReward();
  });
  const perfCells: Record<string, HTMLElement> = {};
  const perfItem = (key: string, name: string) =>
    h('div', { class: 'perf-item' }, (perfCells[key] = h('b', {}, '0')), h('span', {}, name));
  const head = h(
    'div',
    { class: 'panel-head' },
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn primary', id: 'btn-replay', onclick: () => stage.replayReward() }, 'Replay reward'),
      h('label', { class: 'check inline', for: 'loop-reward', title: 'Replay forever while you tune' }, loop, 'Loop'),
    ),
    h(
      'div',
      { class: 'perf', title: 'Live readout. Frame ms is CPU time for update plus render submit.' },
      perfItem('fps', 'fps'),
      perfItem('frameMs', 'cpu ms'),
      perfItem('drawCalls', 'draw calls'),
      perfItem('sprites', 'sprites'),
      perfItem('particles', 'particles'),
    ),
  );
  window.setInterval(() => {
    const p = stage.perf;
    perfCells.fps.textContent = String(p.fps);
    perfCells.frameMs.textContent = p.frameMs.toFixed(1);
    perfCells.drawCalls.textContent = String(p.drawCalls);
    perfCells.sprites.textContent = String(p.sprites);
    perfCells.particles.textContent = `${p.particles}/${p.particlePool}`;
    perfCells.fps.classList.toggle('warn', p.fps < 55);
  }, 250);

  // ------------------------------------------------------------------- presets
  const presetButtons = PRESET_NAMES.map((name) =>
    h('button', { class: 'btn preset', onclick: () => store.set(PRESETS[name]) }, name),
  );
  syncers.push(() => {
    const match = store.matchingPreset();
    presetButtons.forEach((b, i) => b.classList.toggle('is-active', PRESET_NAMES[i] === match));
  });
  const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    try {
      const { name, config } = importPreset(await f.text());
      store.set(config);
      say(`Imported "${name}"`);
    } catch (err) {
      say(`Import failed: ${(err as Error).message}`);
    }
    file.value = '';
  });
  const doExport = () => {
    const name = store.matchingPreset() ?? 'Custom';
    const blob = new Blob([exportPreset(name, store.config)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `juice-${name.toLowerCase().replace(/\s+/g, '-')}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
    say('Preset exported');
  };
  const doCopy = async () => {
    try {
      await navigator.clipboard.writeText(exportPreset(store.matchingPreset() ?? 'Custom', store.config));
      say('JSON copied');
    } catch {
      say('Clipboard not available');
    }
  };
  const presets = section(
    'Presets',
    h('div', { class: 'preset-grid' }, ...presetButtons),
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn', onclick: doExport }, 'Export JSON'),
      h('button', { class: 'btn', onclick: () => file.click() }, 'Import'),
      h('button', { class: 'btn', onclick: doCopy }, 'Copy'),
      file,
    ),
    (status = h('div', { class: 'status', role: 'status' })),
  );

  // -------------------------------------------------------------------- layers
  const setAll = (on: boolean) => {
    for (const l of LAYERS) store.config.layers[l.key] = on;
    store.changed();
  };
  const layerRows = LAYERS.map((l) => {
    const input = h('input', { type: 'checkbox', id: `layer-${l.key}` });
    input.addEventListener('change', () => {
      store.config.layers[l.key as LayerKey] = input.checked;
      store.changed();
    });
    syncers.push(() => (input.checked = store.config.layers[l.key]));
    return h('label', { class: 'check', for: `layer-${l.key}`, title: l.hint }, input, h('span', {}, l.label), h('small', {}, l.hint));
  });
  const layers = section(
    'Layers',
    h(
      'div',
      { class: 'row' },
      h('button', { class: 'btn small', onclick: () => setAll(true) }, 'All on'),
      h('button', { class: 'btn small', onclick: () => setAll(false) }, 'All off'),
    ),
    ...layerRows,
  );

  // ------------------------------------------------------------------- sliders
  const slider = (p: ParamSpec) => {
    const input = h('input', { type: 'range', min: p.min, max: p.max, step: p.step, id: `param-${p.key}` });
    const out = h('output', {});
    const show = () => {
      const v = store.config[p.key];
      out.textContent = `${p.step < 1 ? v.toFixed(2) : v}${p.unit ? ' ' + p.unit : ''}`;
    };
    input.addEventListener('input', () => {
      store.config[p.key] = Number(input.value);
      show();
      store.changed();
    });
    syncers.push(() => {
      input.value = String(store.config[p.key]);
      show();
    });
    return h('div', { class: 'slider' }, h('label', { for: `param-${p.key}` }, p.label), out, input);
  };
  const group = (name: ParamSpec['group']) => PARAMS.filter((p) => p.group === name).map(slider);

  // -------------------------------------------------------------------- easing
  const curve = h('canvas', { width: 220, height: 96, class: 'curve' });
  const drawCurve = () => {
    const c = curve.getContext('2d')!;
    const fn = Easings[store.config.easing];
    const w = curve.width;
    const hgt = curve.height;
    const padY = 22;
    c.clearRect(0, 0, w, hgt);
    c.strokeStyle = 'rgba(255,255,255,0.14)';
    c.lineWidth = 1;
    for (const y of [padY, hgt - padY]) {
      c.beginPath();
      c.moveTo(6, y);
      c.lineTo(w - 6, y);
      c.stroke();
    }
    c.strokeStyle = '#ffc94d';
    c.lineWidth = 3;
    c.lineJoin = 'round';
    c.beginPath();
    for (let i = 0; i <= 80; i++) {
      const t = i / 80;
      const x = 6 + t * (w - 12);
      const y = hgt - padY - fn(t) * (hgt - padY * 2);
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
  };
  const easing = h('select', { id: 'param-easing' });
  for (const name of EASING_NAMES) easing.append(h('option', { value: name }, name));
  easing.addEventListener('change', () => {
    store.config.easing = easing.value as EasingName;
    store.changed();
  });
  syncers.push(() => {
    easing.value = store.config.easing;
    drawCurve();
  });

  const color = h('input', { type: 'color', id: 'param-edge-color' });
  color.addEventListener('input', () => {
    store.config.dissolveEdgeColor = color.value;
    store.changed();
  });
  syncers.push(() => (color.value = store.config.dissolveEdgeColor));

  root.replaceChildren(
    head,
    presets,
    layers,
    section('Particles', ...group('Particles')),
    section(
      'Motion',
      h('div', { class: 'slider' }, h('label', { for: 'param-easing' }, 'Pop easing'), easing),
      curve,
      h('p', { class: 'note' }, 'Drives every pop: merges, landings, the chest lid and the item reveal.'),
    ),
    section('Impact', ...group('Impact')),
    section(
      'Shaders',
      ...group('Shaders'),
      h('div', { class: 'slider' }, h('label', { for: 'param-edge-color' }, 'Dissolve edge color'), color),
    ),
    section('Time and sound', ...group('Time and sound')),
    section(
      'Game',
      h('button', { class: 'btn', onclick: actions.newGame }, 'New game'),
      h('p', { class: 'note' }, 'The board and your presets are saved in this browser (localStorage).'),
    ),
  );

  store.subscribe(sync);
  sync();
}

function section(title: string, ...children: (Node | string)[]): HTMLElement {
  return h('section', { class: 'panel-section' }, h('h3', {}, title), ...children);
}
