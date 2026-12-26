# Reward moment breakdown

What happens between the tap on the chest and the item landing on the board, and why each piece is there. The in-app Breakdown tab shows the same content with live shader previews.

![Breakdown page](img/breakdown.jpg)

## Timing (Casual mobile preset, ms from the tap)

| Cue | Start | End | Why |
| --- | --- | --- | --- |
| Rattle | 0 | 620 | Anticipation. Amplitude and sound pitch rise, so the player feels pressure building. |
| Crouch | 620 | 730 | The chest squashes down before it jumps, like a character winding up. |
| Lid pops off | 730 | 990 | The release. The body stretches up, then settles with an overshoot. |
| Hit-stop | 730 | 790 | The game freezes for 60 ms on the impact frame. The pause is what makes the hit feel heavy. |
| White flash | 730 | 890 | One bright frame that fades. Sells the impact to the eye. |
| Screen shake | 730 | 1110 | Decaying shake on the world layer. The HUD stays readable. |
| God rays | 730 | 1050 | Shader glow behind the chest, fading in and rotating slowly. |
| Coin burst | 730 | 1250 | Coins leave the chest on ballistic arcs with gravity and spin. |
| Item dissolve | 1100 | 1850 | The bonus item appears through a noise dissolve with a glowing edge. |
| Coins fly to wallet | 1250 | 1986 | Each coin homes to the wallet on a curved path, staggered. |
| Counter tick | 1550 | 1986 | The wallet number rises as each coin lands, with a small punch and a rising note. |
| Hold | 1986 | 2436 | Nothing moves. The player reads what they got. |
| Outro | 2436 | 2916 | The item flies to its board cell, the overlay fades. |

Total: 2916 ms. With the Flat preset the same sequence is 1600 ms: the chest swaps to its open sprite, the number changes, the item appears.

Rules the timing follows:

- **One hit, many layers.** Lid, hit-stop, flash, shake, rays and burst all start on the same frame. Spread out, they read as noise.
- **Always something new.** The item reveal starts while coins are still in the air, and the coins land while the item is finishing.
- **A quiet beat at the end.** The hold exists so the reward registers before the board comes back.

## The layers

Each one is a checkbox in the Juice panel, so it can be judged alone.

| Layer | What it does | Main dials |
| --- | --- | --- |
| Anticipation | Rattle and crouch before the open | (on or off) |
| Squash and stretch | Scale pops on merges, spawns, the chest and the wallet | Easing |
| Particles | Coin burst, merge sparks, confetti | Count, speed, gravity, lifetime |
| Coins fly to wallet | Two-phase coin motion, see below | Count, speed |
| Counter tick up | Wallet number follows the coins instead of jumping | |
| Glow and god rays | `rays.frag` behind the chest | Glow intensity |
| Dissolve reveal | `dissolve.frag` on the bonus item | Edge width, edge color |
| Flash | Full-screen white, fading | |
| Screen shake | Decaying offset and small rotation | Amplitude |
| Hit-stop | Freezes game time on impact | Milliseconds |
| Sound | Synthesized notes, pitch rises with combo and with each coin | |

## Coin motion

1. **Ballistic.** Each coin gets a random velocity in an upward cone, then gravity and drag act on it at a fixed 60 Hz step. Coins flip by scaling on one axis.
2. **Homing.** After a short, staggered delay each coin switches to a quadratic bezier from where it is to the wallet. The control point is pushed sideways by a random amount, so paths fan out and no two coins overlap. Progress is eased in, so coins accelerate into the wallet.
3. **Landing.** The coin returns to the pool, the counter adds its share, the wallet icon punches, and a note plays one scale step higher than the last.

## Shaders

**God rays (`src/render/shaders/rays.frag`).** A single quad, additive blend, no texture.

- Convert the pixel to polar coordinates (distance and angle from the center).
- Core: a tight gaussian of the distance. Halo: a wider, dimmer one.
- Beams: a sharpened cosine of the angle times a beam count, rotating with time. A second set with a different count rotates the other way. Multiplying the two makes beams grow and fade.
- A radial mask fades everything out before the edge of the quad.

**Dissolve (`src/render/shaders/dissolve.frag`).** Runs on the item sprite, sampling the atlas.

- Build a mask from two octaves of value noise plus a vertical gradient, so the bottom of the item crosses the threshold first.
- `uProgress` moves a cut line through the mask. Pixels below the line are discarded.
- Pixels within `uEdgeWidth` above the line are tinted with the edge color and pushed toward white right at the cut, which gives the burning-edge look.

## Reading the perf readout

| Field | Meaning |
| --- | --- |
| fps | Frames per second, averaged over half a second |
| cpu ms | Time spent in update plus render submit per frame |
| draw calls | Real GL draw calls in the last frame |
| sprites | Visible sprites and meshes |
| particles | Live particles out of the 700 budget |
