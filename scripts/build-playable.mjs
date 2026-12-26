// Builds the playable-ad style version into ONE self-contained HTML file
// (JS and CSS inlined, no network requests) and writes a build report.
//
//   npm run build:playable
//   -> dist-playable/juice-lab-playable.html
//   -> docs/PLAYABLE_REPORT.md
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'dist-playable');
const BUDGET_BYTES = 5 * 1024 * 1024;

const result = await build({
  root,
  configFile: false,
  logLevel: 'warn',
  base: './',
  build: {
    outDir,
    emptyOutDir: true,
    write: false,
    target: 'es2022',
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    rollupOptions: {
      input: resolve(root, 'playable.html'),
      // Pixi loads its renderer with dynamic imports; fold them into the one chunk.
      output: { codeSplitting: false },
    },
  },
});

const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output);
const chunks = outputs.filter((o) => o.type === 'chunk');
const assets = outputs.filter((o) => o.type === 'asset');
if (chunks.length !== 1) throw new Error(`Expected exactly one JS chunk, got ${chunks.length}`);
const js = chunks[0].code;
const css = assets.filter((a) => a.fileName.endsWith('.css')).map((a) => String(a.source)).join('\n');
const htmlAsset = assets.find((a) => a.fileName.endsWith('.html'));
if (!htmlAsset) throw new Error('No HTML in build output');

let html = String(htmlAsset.source);
// Drop the tags that point at separate files, then inline their content.
html = html.replace(/<script[^>]*type="module"[^>]*src="[^"]*"[^>]*><\/script>/g, '');
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, '');
html = html.replace(/<link[^>]*rel="modulepreload"[^>]*>/g, '');
const safeJs = js.replace(/<\/script/gi, '<\\/script');
html = html.replace('</head>', () => `<style>${css}</style>\n</head>`);
html = html.replace('</body>', () => `<script type="module">${safeJs}</script>\n</body>`);

// Self-containment check: no tag may load anything from a URL.
const external = [...html.matchAll(/<(?:script|link|img|iframe|audio|video|source)\b[^>]*\b(?:src|href)="([^"]+)"/g)]
  .map((m) => m[1])
  .filter((u) => !u.startsWith('data:'));
if (external.length) throw new Error(`Playable is not self-contained, it references: ${external.join(', ')}`);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const outFile = resolve(outDir, 'juice-lab-playable.html');
writeFileSync(outFile, html);

// ------------------------------------------------------------------ report
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const totalBytes = Buffer.byteLength(html);
const gzipBytes = gzipSync(html).length;

const groups = new Map();
for (const [id, mod] of Object.entries(chunks[0].modules)) {
  let group = 'other';
  if (id.includes('node_modules/pixi.js')) group = 'pixi.js (renderer)';
  else if (id.includes('node_modules')) group = 'pixi.js dependencies';
  else if (id.includes('/shaders/')) group = 'app: GLSL shaders';
  else if (id.includes('/src/core/')) group = 'app: game logic core';
  else if (id.includes('/src/render/')) group = 'app: rendering and effects';
  else if (id.includes('/src/audio/')) group = 'app: audio synth';
  else if (id.includes('/src/')) group = 'app: playable flow and UI';
  groups.set(group, (groups.get(group) ?? 0) + mod.renderedLength);
}
const moduleTotal = [...groups.values()].reduce((a, b) => a + b, 0);
const rows = [...groups.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([name, bytes]) => `| ${name} | ${kb(bytes)} | ${((bytes / moduleTotal) * 100).toFixed(1)}% |`);

const measuredPath = resolve(root, 'docs/perf/measurements.json');
const measured = existsSync(measuredPath) ? JSON.parse(readFileSync(measuredPath, 'utf8')) : null;
const p = measured?.playable;
const runtime = p
  ? [
      `Measured in a browser on ${measured.date} (${measured.environment}), viewport ${p.viewport}.`,
      'Draw calls are real GL draw calls, counted by wrapping the WebGL context.',
      '',
      '| Metric | Value |',
      '| --- | --- |',
      `| Texture atlas | ${p.atlas.width} x ${p.atlas.height}, ${p.atlas.sprites} sprites, 1 texture (${(p.atlas.gpuBytes / 1048576).toFixed(0)} MB RGBA8 on the GPU) |`,
      `| Other textures | 1 background gradient (4 x 256) plus one small texture per text label |`,
      `| Image files shipped | 0 (all art is drawn in code at startup) |`,
      `| Audio files shipped | 0 (WebAudio synthesis) |`,
      `| Renderer | ${p.renderer}, render scale ${p.resolution}x |`,
      `| Draw calls, board idle | ${p.drawCallsIdle} |`,
      `| Draw calls, reward moment peak | ${p.drawCallsPeak} |`,
      `| Particles alive, reward moment peak | ${p.particlesPeak} (pool cap ${p.particleBudget}) |`,
      `| Network requests after load | ${p.networkRequests} |`,
    ]
  : ['No runtime measurement file found (docs/perf/measurements.json). Run the app and record one.'];

const report = [
  '# Playable build report',
  '',
  'Generated by `npm run build:playable` (scripts/build-playable.mjs). Do not edit by hand.',
  '',
  '## Output',
  '',
  '| File | Size | Gzip | Budget |',
  '| --- | --- | --- | --- |',
  `| dist-playable/juice-lab-playable.html | ${kb(totalBytes)} | ${kb(gzipBytes)} | ${kb(BUDGET_BYTES)} (${totalBytes <= BUDGET_BYTES ? 'pass' : 'FAIL'}, ${((totalBytes / BUDGET_BYTES) * 100).toFixed(1)}% used) |`,
  '',
  'One HTML file, JS and CSS inlined, no external URLs in any tag (the build fails if one appears).',
  '',
  '## Bundle breakdown (minified JS, before gzip)',
  '',
  '| Part | Size | Share |',
  '| --- | --- | --- |',
  ...rows,
  `| CSS | ${kb(Buffer.byteLength(css))} | |`,
  '',
  'The renderer is most of the file. The dynamic imports Pixi uses to pick a renderer are folded into the single chunk, which also pulls in its WebGPU path. A custom Pixi build with only the WebGL renderer is the obvious next size win.',
  '',
  '## Runtime facts',
  '',
  ...runtime,
  '',
].join('\n');
writeFileSync(resolve(root, 'docs/PLAYABLE_REPORT.md'), report);

console.log(`playable: ${outFile}`);
console.log(`size: ${kb(totalBytes)} (gzip ${kb(gzipBytes)}), budget ${kb(BUDGET_BYTES)}: ${totalBytes <= BUDGET_BYTES ? 'pass' : 'FAIL'}`);
if (totalBytes > BUDGET_BYTES) process.exit(1);
