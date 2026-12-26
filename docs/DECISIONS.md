# Decisions

Short records of the choices that shaped the project, with what was given up.

## 1. PixiJS v8, WebGL, no game framework

**Why:** the game is 2D sprites plus two custom shaders. Pixi gives sprite batching, a fast particle container and a mesh API for raw GLSL, and nothing else to learn or carry.
**Cost:** tweening, particles, layout, input and the frame loop are written by hand here. That was the point of the exercise, but in a product a tween library would be the faster choice.

## 2. A logic core with no rendering imports

**Why:** board rules, orders, energy and chests are plain TypeScript, driven by commands and answering with events. An ESLint rule blocks Pixi and DOM imports in `src/core`. This makes the rules unit-testable in milliseconds and lets the Flat and juiced presentations share one source of truth.
**Cost:** more wiring. Views must translate events into animation and must cope with state that is already ahead of what they show (the reward is granted instantly, then shown over three seconds).

## 3. Juice as one data object

**Why:** every toggle and number lives in `JuiceConfig`. Presets are instances, the panel edits it live, JSON export and import fall out for free, and a designer can tune without a programmer.
**Cost:** views read config every frame instead of caching, and each layer needs an explicit off path. Imported JSON must be sanitized (unknown keys dropped, numbers clamped).

## 4. Reward timing as data

**Why:** `buildRewardTimeline(config)` returns the cue list. The sequence plays it, the Breakdown page draws it, the README table is checked against it by a test. The docs cannot drift from the game.
**Cost:** the timeline describes when cues start, not how they look, so adding a new kind of cue still needs code in the sequence.

## 5. Fixed 60 Hz simulation, interpolated rendering

**Why:** particle arcs and energy timers behave the same on a 60 Hz phone and a 120 Hz laptop. Rendering interpolates between the last two states.
**Cost:** two copies of position per particle, and tweens (which run per frame, not per step) follow a different clock than particles.

## 6. Hit-stop and time scale act on game time only

**Why:** the freeze should stop the chest and the coins but not the screen shake or the UI, and slow motion should be usable for inspecting the sequence.
**Cost:** published timings are in sequence time. On screen, everything after the pop is later by the hit-stop length.

## 7. All art drawn in code into one atlas

**Why:** zero image files, one 2048 x 512 texture, so the whole board, HUD and particles batch into very few draw calls. A shared set of drawing rules (outline weight, gradient, gloss, face) keeps the style consistent.
**Cost:** slower to iterate than painting, limited to simple shapes, and the atlas is drawn at startup instead of being loaded ready-made.

## 8. HUD panels inside the canvas

**Why:** coins fly into the wallet and the wallet reacts with the same tween and particle systems.
**Cost:** text layout is manual. Numbers that change every frame use a bitmap font, because canvas text re-uploads a texture on each change.

## 9. Sound synthesized with WebAudio

**Why:** no audio files, and pitch can follow gameplay exactly (combo count, coin index).
**Cost:** it sounds like a synth. Real sound design would use recorded or designed samples.

## 10. Prewarm at load

**Why:** the first chest open compiled shaders and created buffers mid-animation, which showed up as one very long frame. Drawing every effect once, invisibly, at load moves that cost to startup.
**Cost:** a slightly longer load, and one more thing to keep in sync when an effect is added.

## 11. Playable build inlines everything

**Why:** ad containers want one file with no network requests. The build script inlines JS and CSS, fails if a URL reference survives, and writes a size report.
**Cost:** the file carries all of Pixi (about 671 KB). A trimmed WebGL-only build would be smaller. It has not been run through an ad network validator.

## Not done, on purpose

- No backend, accounts or analytics: out of scope for a feel study.
- No Unity code here. The Unity and HLSL version of the reward moment is a separate project.
