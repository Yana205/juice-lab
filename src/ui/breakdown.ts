/**
 * The Breakdown page: what each effect does and when it fires, for someone who
 * wants the short version. The timing chart is generated from the same timeline
 * data the game plays, and the shader previews compile the game's own GLSL.
 */
import { hexToRgb, type LayerKey } from '../core/juice';
import { buildRewardTimeline } from '../core/timeline';
import { itemKey } from '../render/art';
import { PARTICLE_BUDGET } from '../render/particles';
import dissolveFrag from '../render/shaders/dissolve.frag?raw';
import raysFrag from '../render/shaders/rays.frag?raw';
import type { Stage } from '../render/stage';
import { h } from './dom';
import { ShaderPreview } from './shaderPreview';
import type { JuiceStore } from './store';

const LAYER_COLORS: Partial<Record<LayerKey, string>> = {
  anticipation: '#9f84f5',
  hitStop: '#ff7a6b',
  flash: '#fff8ea',
  screenShake: '#ff9fb8',
  glowRays: '#ffc94d',
  particles: '#e89a2b',
  coinFly: '#5fd8a4',
  counterTick: '#3fc1c9',
  dissolve: '#5db8f5',
};

function card(title: string, ...children: (Node | string)[]): HTMLElement {
  return h('article', { class: 'bd-card' }, h('h3', {}, title), ...children);
}

function list(...items: string[]): HTMLElement {
  return h('ul', {}, ...items.map((t) => h('li', {}, t)));
}

/** Small diagram of the two coin phases. */
function coinDiagram(): Node {
  const tpl = document.createElement('template');
  tpl.innerHTML = `<svg viewBox="0 0 320 170" role="img" aria-label="Coins burst up from the chest, then curve into the wallet">
    <rect x="16" y="14" width="86" height="26" rx="13" fill="#3f3063" stroke="#2a1b3d" stroke-width="3"/>
    <circle cx="30" cy="27" r="10" fill="#ffc94d" stroke="#2a1b3d" stroke-width="3"/>
    <text x="48" y="32" fill="#fff8ea" font-size="13" font-weight="800" font-family="system-ui">+120</text>
    <rect x="190" y="128" width="70" height="34" rx="8" fill="#3fc1c9" stroke="#2a1b3d" stroke-width="3"/>
    <g fill="none" stroke="#e89a2b" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round">
      <path d="M225 128 Q 205 40 160 96"/><path d="M225 128 Q 230 20 262 84"/><path d="M225 128 Q 262 50 300 110"/>
    </g>
    <g fill="none" stroke="#5fd8a4" stroke-width="2.5" stroke-linecap="round">
      <path d="M160 96 Q 60 120 30 27"/><path d="M262 84 Q 180 -10 30 27"/><path d="M300 110 Q 220 150 30 27"/>
    </g>
    <g fill="#ffc94d" stroke="#2a1b3d" stroke-width="2.5"><circle cx="160" cy="96" r="8"/><circle cx="262" cy="84" r="8"/><circle cx="300" cy="110" r="8"/></g>
    <text x="266" y="150" fill="#e89a2b" font-size="11" font-family="system-ui">1 ballistic</text>
    <text x="24" y="150" fill="#5fd8a4" font-size="11" font-family="system-ui">2 homing bezier</text>
  </svg>`;
  return tpl.content.firstElementChild!;
}

export function buildBreakdown(root: HTMLElement, store: JuiceStore, stage: Stage): { setActive: (on: boolean) => void } {
  const timeline = h('div', { class: 'timeline' });
  const renderTimeline = () => {
    const tl = buildRewardTimeline(store.config);
    const pct = (ms: number) => `${(ms / tl.total) * 100}%`;
    const ticks: HTMLElement[] = [];
    for (let ms = 0; ms <= tl.total; ms += 500) ticks.push(h('i', { style: `left:${pct(ms)}` }, String(ms)));
    const rows = tl.cues.map((cue) => {
      const bar = h(
        'div',
        {
          class: `tl-bar${cue.start / tl.total > 0.6 ? ' flip' : ''}`,
          style: `left:${pct(cue.start)};width:${pct(cue.dur)};background:${(cue.layer && LAYER_COLORS[cue.layer]) || '#8a7fa8'}`,
        },
        h('span', {}, `${cue.start} to ${cue.start + cue.dur} ms`),
      );
      return h('div', { class: 'tl-row' }, h('div', {}, cue.label), h('div', { class: 'tl-track' }, bar));
    });
    timeline.replaceChildren(
      h('div', { class: 'tl-row tl-axis' }, h('div', {}, `Total ${tl.total} ms`), h('div', { class: 'tl-track' }, ...ticks)),
      ...rows,
    );
  };

  const raysCanvas = h('canvas', { class: 'square' });
  const dissolveCanvas = h('canvas', { class: 'square' });
  const rays = new ShaderPreview(raysCanvas, raysFrag, { additive: true, fit: 'cover', clear: [0.08, 0.045, 0.13] });
  const dissolve = new ShaderPreview(dissolveCanvas, dissolveFrag, {
    additive: false, fit: 'contain', texture: stage.atlas.canvas, clear: [0.1, 0.063, 0.16],
  });
  const region = stage.atlas.regions[itemKey(6)];
  const aw = stage.atlas.canvas.width;
  const ah = stage.atlas.canvas.height;
  const frame = [region.x / aw, region.y / ah, region.w / aw, region.h / ah];

  const atlasView = h('canvas', { width: stage.atlas.canvas.width / 2, height: stage.atlas.canvas.height / 2 });
  atlasView.getContext('2d')!.drawImage(stage.atlas.canvas, 0, 0, atlasView.width, atlasView.height);
  const info = stage.report();

  root.replaceChildren(
    h(
      'div',
      { class: 'bd' },
      h('h1', {}, 'Reward moment breakdown'),
      h(
        'p',
        { class: 'lead' },
        'One chest open, taken apart. Each layer below can be switched off in the Juice panel on the Play tab, so you can see what it adds. ',
        'The chart and the shader previews on this page are live: they read the current panel settings.',
      ),

      h('h2', {}, 'Timing chart (ms from the tap)'),
      timeline,
      h(
        'p',
        { class: 'note' },
        'Impact cues (lid, hit-stop, flash, shake, rays, burst) share one frame so they read as a single hit. ',
        'The item reveal overlaps the coin flight so there is always something new to look at. Hit-stop pauses this clock, so on screen everything after the pop lands that many ms later.',
      ),

      h('h2', {}, 'Effects'),
      h(
        'div',
        { class: 'bd-grid' },
        card(
          'Glow and god rays (GLSL)',
          raysCanvas,
          h('p', {}, 'One additive quad behind the chest, no textures. The fragment shader works in polar coordinates:'),
          list(
            'Core: a gaussian blob, the light source.',
            'Rays: two sets of angular beams (9 and 14) spinning in opposite directions. Multiplying them makes beams appear and vanish instead of one rigid pinwheel.',
            'A radial mask fades beams in after the core and out before the quad edge, so the quad border never shows.',
            'Cost: 1 draw call, about a dozen math ops per pixel.',
          ),
        ),
        card(
          'Dissolve reveal (GLSL)',
          dissolveCanvas,
          h('p', {}, 'A noise threshold dissolve run in reverse to materialize the bonus item:'),
          list(
            'Two octaves of value noise give each pixel a number from 0 to 1.',
            'A vertical gradient is mixed in, so the item appears bottom first, as if rising out of the chest.',
            'Pixels above a moving cut level are visible. Pixels just above it get an emissive edge: colored band, white hot at the cut.',
            'Edge width and color are panel dials. Samples the shared atlas, 1 draw call.',
          ),
        ),
        card(
          'Coin burst, then fly to wallet',
          coinDiagram(),
          list(
            'Phase 1, ballistic: coins leave the chest in an upward cone with gravity and drag.',
            'Phase 2, homing: after 520 ms each coin follows its own quadratic bezier to the wallet with ease-in, staggered so arrivals drum instead of clumping.',
            'Each arrival punches the wallet, ticks the counter and plays a note one step higher.',
            `Coin spin is a fake: scaleX follows cos(phase). Particles come from a fixed pool of ${PARTICLE_BUDGET}, nothing is allocated mid burst.`,
          ),
        ),
        card(
          'Squash and stretch, easing',
          list(
            'Chest crouches (wide and short) before the pop, then stretches tall and settles.',
            'Items stretch on merge and squash on landing, scaled around their feet so they stay grounded.',
            'One easing curve (picked in the panel) drives every pop, which keeps the motion language consistent.',
          ),
        ),
        card(
          'Screen shake and hit-stop',
          list(
            'Shake: amplitude in pixels with exponential decay (half life about 80 ms), offset from summed sines so it reads as impact, not jitter.',
            'Hit-stop: game time freezes for a few frames on the pop while the shake keeps running on real time. That contrast is what sells the hit.',
            'Merges use a fraction of the same dials, so one preset stays coherent across the game.',
          ),
        ),
        card(
          'Sound (WebAudio, no files)',
          list(
            'Every sound is one or two oscillators or a filtered noise burst with a gain envelope.',
            'Pitches come from a pentatonic scale: merge combos and coin arrivals climb it, so faster play sounds more musical.',
            'The chest rattle speeds up and rises in pitch during anticipation, then resolves in a chord.',
          ),
        ),
      ),

      h('h2', {}, 'Art: one atlas, drawn in code'),
      h(
        'div',
        { class: 'bd-grid' },
        card(
          'Texture atlas',
          atlasView,
          h(
            'p',
            {},
            `Every sprite is drawn with Canvas 2D at startup into one ${info.atlas.width} x ${info.atlas.height} atlas (${info.atlas.sprites} sprites, ${(info.atlas.gpuBytes / 1048576).toFixed(0)} MB on the GPU). `,
            'Board, HUD, chest and particles share it, so they batch into a handful of draw calls. White pieces are tinted at runtime.',
          ),
        ),
        card(
          'Performance budget',
          h(
            'table',
            {},
            h('tr', {}, h('th', {}, 'Budget'), h('th', {}, 'Target')),
            h('tr', {}, h('td', {}, 'Frame rate'), h('td', {}, '60 fps')),
            h('tr', {}, h('td', {}, 'Draw calls'), h('td', {}, '12 or fewer during the reward')),
            h('tr', {}, h('td', {}, 'Particles'), h('td', {}, `${PARTICLE_BUDGET} pooled, hard cap`)),
            h('tr', {}, h('td', {}, 'Textures'), h('td', {}, '1 atlas plus text')),
            h('tr', {}, h('td', {}, 'Render scale'), h('td', {}, 'capped at 2x device pixels')),
          ),
          h(
            'p',
            {},
            'The same reward loop also ships as a ',
            h('a', { href: './playable.html' }, 'playable-ad style build'),
            ': one self-contained HTML file, no network requests, end card with a call to action.',
          ),
          h('p', { class: 'note' }, 'The Juice panel shows fps, CPU ms, real GL draw calls (counted by wrapping the context) and live particles. Measured numbers are in the README.'),
        ),
      ),
    ),
  );

  let active = false;
  let raf = 0;
  const frameLoop = (now: number) => {
    if (!active) return;
    const t = now / 1000;
    const j = store.config;
    rays.draw({ uTime: t, uIntensity: Math.max(0.35, j.glowIntensity), uAlpha: 1, uColorCore: [1, 0.96, 0.78], uColorRay: [1, 0.79, 0.3] });
    // Loop: dissolve in over 1.6 s, hold, repeat.
    const cycle = (t % 3.2) / 1.6;
    dissolve.draw({
      uFrame: frame, uProgress: Math.min(1, cycle), uEdgeWidth: j.dissolveEdgeWidth,
      uEdgeColor: hexToRgb(j.dissolveEdgeColor), uNoiseScale: 7, uSeed: Math.floor(t / 3.2) * 3.7, uAlpha: 1,
    });
    raf = requestAnimationFrame(frameLoop);
  };

  store.subscribe(() => active && renderTimeline());
  return {
    setActive(on: boolean) {
      active = on;
      cancelAnimationFrame(raf);
      if (on) {
        renderTimeline();
        raf = requestAnimationFrame(frameLoop);
      }
    },
  };
}
