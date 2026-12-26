# Juice Lab

A small playable merge game plus a live game-feel workbench: open a reward chest, then switch every layer of "juice" on and off and tune it while it plays.

**Live demo:** https://yana205.github.io/juice-lab/

Built with TypeScript, PixiJS v8 and hand-written GLSL. No backend, no image files, no audio files.

![Reward moment with the Juice panel docked](docs/img/hero-desktop.jpg)

| Board (phone size) | Reward, juice off | Reward, juice on |
| --- | --- | --- |
| ![Merge board](docs/img/mobile-board.png) | ![Flat preset](docs/img/reward-flat.png) | ![Casual mobile preset](docs/img/reward-juice.png) |

## Try it in 60 seconds

1. Drag two matching items together to merge them. Tap the pot for more items (costs energy).
2. Fill an order card (top), tap it, and a chest arrives. Tap the chest.
3. Press **Juice: on** in the top bar to turn all juice off, and open another chest with **Replay reward**. That is the same game with the same logic and zero polish.
4. Turn juice back on, tick **Loop**, and drag sliders while the reward repeats: coin count, gravity, shake, hit-stop, glow, dissolve edge, time scale (try 0.2x).
5. Try the presets, especially **Over the top**, and watch the perf readout (fps, CPU ms, draw calls, particles).
6. Open the **Breakdown** tab for the timing chart and live shader previews.

## What is in here

- **A playable merge-2 game.** 5 x 6 board, 7 tier chain, a generator with energy, two orders, chests, combos, save and load.
- **The reward moment.** Anticipation rattle, crouch, lid pop, hit-stop, flash, screen shake, god rays shader, coin burst that flies into the wallet, counter tick, item reveal with a dissolve shader, synthesized sound with rising pitch.
- **The Juice panel, a tuning tool for designers and artists.** Every feel parameter is a live control. Layers toggle one by one. Four presets (Flat, Subtle, Casual mobile, Over the top). Presets export and import as JSON, so a tuned feel can be shared, reviewed in a pull request, or A/B tested, without touching code.
- **A Breakdown page** that explains each effect and draws the timing chart from the same data the game plays.
- **A playable-ad style build** (`npm run build:playable`): the reward loop as one self-contained HTML file with an end card and a call to action.

## Architecture

```mermaid
flowchart LR
  input[Pointer input] --> stage[Stage: frame loop]
  stage -- "commands: spawn, move, deliver, openChest" --> core[Game core<br/>pure TypeScript]
  core -- "events: merged, chestOpened..." --> bus((Event bus))
  bus --> board[BoardView]
  bus --> hud[HUD]
  bus --> reward[RewardMoment]
  juice[(JuiceConfig<br/>JSON)] --> board & hud & reward
  timeline[Reward timeline<br/>data] --> reward
  timeline --> docs[Breakdown page]
  panel[Juice panel] --> juice
  reward & board --> fx[Tweens, pooled particles,<br/>shake, GLSL meshes, WebAudio]
```

| Folder | What it holds | Depends on |
| --- | --- | --- |
| `src/core` | Board state, merge rules, orders, chests, seeded RNG, save validation, juice config and presets, reward timeline, layout math, object pool, fixed timestep | nothing (no Pixi, no DOM; enforced by an ESLint rule) |
| `src/render` | Pixi stage, board and HUD views, reward sequence, particles, tweens, shake, shaders, procedural art atlas | core |
| `src/audio` | WebAudio synth | nothing |
| `src/ui` | Juice panel, Breakdown page, shader previews (plain DOM) | core, render |
| `tests` | Vitest unit tests for the core (49 tests) | core |

The points worth discussing:

- **Logic and presentation are separate.** The core is driven by commands and answers with events. It applies a chest reward to the state instantly, and the view takes three seconds to show it. The wallet number on screen is a presentation value that catches up as coins land.
- **Fixed timestep.** Game time and particle physics advance in 1/60 s steps with an accumulator. Particles are drawn interpolated, so motion is smooth on 120 Hz screens and identical on 60 Hz ones.
- **Three clocks.** Real time drives the screen shake. Game time is real time multiplied by the time scale, and it stops during hit-stop. The reward sequence runs on game time, so slow motion and hit-stop affect it for free.
- **Object pooling.** All 700 particles are created at load. A burst allocates nothing.
- **Data-driven feel.** `JuiceConfig` is one plain object. The panel edits it, presets are instances of it, the views read it every frame.
- **Deterministic core.** The RNG is seeded and its state is saved, so the same seed and the same inputs give the same board. This is what makes the core easy to unit test.

## Reward moment timing

Casual mobile preset, milliseconds from the tap. Generated from `src/core/timeline.ts`; a unit test fails if this table goes stale.

| Cue | Start | End | Layer |
| --- | --- | --- | --- |
| Rattle, amplitude and pitch rising | 0 | 620 | Anticipation |
| Crouch (squash) before the jump | 620 | 730 | Anticipation |
| Lid pops off, chest stretches | 730 | 990 | Squash and stretch |
| Hit-stop freeze | 730 | 790 | Hit-stop |
| White flash | 730 | 890 | Flash |
| Screen shake decay | 730 | 1110 | Screen shake |
| God rays fade in and spin | 730 | 1050 | Glow and god rays |
| Coin burst (ballistic) | 730 | 1250 | Particles |
| Item dissolves in | 1100 | 1850 | Dissolve reveal |
| Coins fly to wallet, staggered | 1250 | 1986 | Coins fly to wallet |
| Counter ticks per coin | 1550 | 1986 | Counter tick up |
| Hold: player reads the reward | 1986 | 2436 | |
| Item flies to the board, overlay fades | 2436 | 2916 | |

Six cues share the frame at 730 ms so they read as one hit. The reveal overlaps the coin flight so the eye always has something new. Hit-stop pauses this clock, so on screen everything after the pop lands 60 ms later. With the Flat preset the same sequence is 1600 ms and has no juice cues at all.

More detail in [docs/BREAKDOWN.md](docs/BREAKDOWN.md).

## Shader notes

Both shaders are in `src/render/shaders`, written by hand and commented line by line.

- **`rays.frag`, glow and god rays.** One additive quad behind the chest, no textures. Polar coordinates: a gaussian core, a wide halo, and two sets of angular beams (9 and 14) rotating in opposite directions. The product of the two sets makes beams appear and fade instead of one rigid pinwheel. A radial mask keeps the beams off the quad border. The quad is not drawn at all while its alpha is zero.
- **`dissolve.frag`, item reveal.** Noise-threshold dissolve run in reverse. Two octaves of value noise, biased with a vertical gradient so the item appears bottom first, as if rising out of the chest. Pixels just above the moving cut line get an emissive edge (colored band, white at the cut). Edge width and color are panel dials. Samples the shared atlas through a UV sub-rectangle.

The Breakdown page compiles these same files in small WebGL2 previews, so the page cannot show a stale copy.

## Performance

Budget: 60 fps on a mid-range phone, 12 draw calls or fewer during the reward, 700 pooled particles as a hard cap, one texture atlas, render scale capped at 2x.

**How it is measured.** The panel shows fps, CPU ms per frame (update plus render submit), live particles and sprites, and real GL draw calls counted by wrapping the WebGL context's draw functions. For numbers, `await juiceLab.stage.benchmark(8000, true)` in the console loops the reward for 8 seconds and reports frame intervals, CPU time and peaks.

**Measured** on 2026-12-26: a Chromium 158 browser, macOS, Apple M1 Pro, 120 Hz display, production build, canvas constrained to a phone-sized 390 x 796 CSS px at 2x. This is a desktop GPU, not a phone, and the machine was busy with other jobs, so fps is indicative only. Draw calls and particle counts are exact. Raw data: [docs/perf/measurements.json](docs/perf/measurements.json).

| Scenario (reward looping) | Avg fps | Avg CPU ms | Worst frame ms | Draw calls (peak) | Particles (peak) |
| --- | --- | --- | --- | --- | --- |
| Board idle | 120 | 0.21 | 13.2 | 1 | 0 |
| Flat (juice off) | 120 | 0.30 | 10.4 | 3 | 0 |
| Casual mobile | 120 | 0.40 | 11.3 | 7 | 72 |
| Over the top | 120 | 0.42 | 10.3 | 7 | 280 |

**Before and after.** Three problems were found with the readout and fixed:

| Problem | Before | After | Fix |
| --- | --- | --- | --- |
| Draw calls, board idle | 13 | 1 | The six rounded HUD panels were each their own draw call and split the sprite batch. Forced them into the batch. |
| Draw calls, Flat reward | 5 | 3 | The rays quad was submitted even at zero alpha. It is now skipped while invisible. |
| Longest CPU frame on the first chest open | 140 ms and 397 ms (two runs, `?prewarm=0`) | 3.4 ms (one clean run) | Shader programs compiled on first use. Now every effect is drawn once, invisibly, at load. The wallet counter moved to a bitmap font (a canvas text re-uploads its texture on every change), and the particle pool and its vertex buffers are created up front. |

The first-open runs were taken minutes apart on a loaded machine, so the gap is real but the exact figures are noisy. Load the app with `?prewarm=0` to reproduce the hitch.

**Real phone: not measured yet.**

| Device | Browser | Preset | Avg fps | Worst frame ms |
| --- | --- | --- | --- | --- |
| _(mid-range Android, to fill in)_ | | Casual mobile | | |
| _(mid-range Android, to fill in)_ | | Over the top | | |

## Playable-ad build

`npm run build:playable` writes `dist-playable/juice-lab-playable.html`: one file, JS and CSS inlined, no network requests (the build fails if any tag references a URL). Flow: a pointer shows one merge, the merge completes the order, the chest arrives, the player taps it, the full reward plays, then an end card with a call to action. Every step plays itself after a few seconds if nobody touches it, so the loop always completes in 15 to 30 seconds. The call to action uses `mraid.open` when an ad container provides it and falls back to a plain link.

Current size: about 671 KB (198 KB gzipped) against a 5 MB budget. The generated report with the bundle breakdown, atlas facts and draw calls is in [docs/PLAYABLE_REPORT.md](docs/PLAYABLE_REPORT.md). It has not been run through an ad network's validator.

## How this maps to Unity

This project is web tech. It shows game-feel, shader and tooling thinking, and it is not evidence of Unity skills on its own. A Unity and HLSL version of the same reward moment lives in a separate project: [juice-lab-unity](https://github.com/Yana205/juice-lab-unity) ([play the WebGL build](https://yana205.github.io/juice-lab-unity/)). The concepts map like this:

| Here | Unity equivalent |
| --- | --- |
| `JuiceConfig` and JSON presets | A `ScriptableObject` per preset, swapped at runtime, with a custom inspector |
| Juice panel | An `EditorWindow` or in-game debug panel bound to that ScriptableObject |
| `rays.frag`, `dissolve.frag` | Shader Graph (Polar Coordinates, Simple Noise, Step and Smoothstep nodes) or hand-written HLSL in URP |
| Pooled particle system | Shuriken Particle System with sub-emitters, or VFX Graph. Coin flight to the wallet is usually scripted UI objects from an `ObjectPool<T>` |
| Tweens and easing names | DOTween sequences, or `AnimationCurve` fields so artists draw their own curves |
| Reward timeline as data | A DOTween `Sequence`, or Timeline with signal emitters |
| Hit-stop and slow motion | `Time.timeScale`, with UI and shake on unscaled time |
| Screen shake | Cinemachine Impulse |
| Event bus between logic and views | C# events or ScriptableObject event channels |
| Pure logic core with tests | A plain C# assembly (asmdef with no UnityEngine reference) tested in Edit Mode |
| Texture atlas, draw call readout | Sprite Atlas, Frame Debugger and the Profiler |

## Design decisions and trade-offs

The short version (full list in [docs/DECISIONS.md](docs/DECISIONS.md)):

- **PixiJS over Three.js.** The game is 2D and sprite heavy. Pixi gives batching and a particle container, and still allows raw GLSL on a mesh.
- **Art drawn in code.** Consistent style rules are easy to enforce (one outline weight, two-tone gradients, one gloss blob), the whole game ships with zero image files, and everything lands in one atlas. The cost: it is slower to iterate than painting, and the look is limited to simple shapes.
- **HUD inside the canvas.** Coins can fly into the wallet and the wallet can react with the same systems. The cost: text layout is manual.
- **Hit-stop freezes the sequence clock.** Simple and correct, but the timing table is in sequence time, not wall-clock time.
- **Flat keeps the same code path.** Each layer checks its toggle. No second "plain" implementation exists that could drift.

## Asset credits

All art is original and procedural: every sprite is drawn by code in `src/render/art.ts` at startup. All sound is synthesized with WebAudio in `src/audio/sfx.ts`. There are no third-party images, fonts, sounds or models in the repository. The only runtime dependency is PixiJS (MIT license). Item names and designs are made up for this project and are not taken from any existing game.

## Limitations and next steps

- Not tested on a real phone yet. Touch input is implemented with pointer events and was exercised with a mouse and at a 390 x 844 viewport only.
- Sound was not verified by ear in the automated checks, only that it runs without errors.
- The game is a slice: one item chain, no shop, no progression beyond harder orders, no way to discard an unwanted item.
- The playable build inlines all of Pixi, including its WebGPU code path. A WebGL-only custom build would cut the size.
- No texture compression or mipmaps: the atlas is 2048 x 512 RGBA8 (4 MB of GPU memory).
- Next: per-item idle animations, a second chain, a curve editor in the panel instead of named easings, haptics on supported phones.

## Run it

```bash
npm install
npm run dev            # local dev server
npm test               # unit tests for the logic core
npm run typecheck
npm run lint
npm run build          # static site in dist/
npm run build:playable # single-file playable in dist-playable/ plus docs/PLAYABLE_REPORT.md
```

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and the build on every push and pull request.

## Related projects

- [juice-lab-unity](https://github.com/Yana205/juice-lab-unity): the Unity 6 and HLSL twin of this reward moment, with artist tools. [Play the WebGL build](https://yana205.github.io/juice-lab-unity/).
