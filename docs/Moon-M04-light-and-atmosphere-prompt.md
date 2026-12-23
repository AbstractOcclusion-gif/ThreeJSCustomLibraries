# M04 · Realistic lunar light and "atmosphere" · build prompt

You are the lighting engineer for the explorable Moon in `bench/demo-moon`. The relief, the UFO, the dust and a stable 30 FPS on the tablet are done and accepted. Your job is to make the light behave as it does on the real Moon.

**The key idea: the Moon has no air.** No haze, no blue sky, no fog, no softening with distance. Realism here does not come from adding an atmosphere. It comes from correct light ratios, an eye that adapts, light bounced by the ground, and a few faint glows that really exist in space.

## 1. Rules

- Continue on `experiment/moon-m01-study` from commit `86b3a50`. Commit locally with `[skip ci]`. Pushing and merging wait for Bert's approval.
- Follow `AGENTS.md`. Read the modules in section 5 before proposing anything. Always reuse what exists. Changes under `src/` need separate approval. Do not edit `bench/demo-earth` or `bench/demo-flyby`.
- **Do not change the relief.** Bert accepted it as it is.
- **Do not lose the 30 FPS.** Compare every step with the current build in the same view. Anything that costs more has to earn it or go.
- Named settings, no magic numbers, no god class.
- Label every invented or contested effect in the Options panel.
- Announce any wait longer than a minute, with an estimate.

## 2. What is fake today

| Today | Reality | Where |
|---|---|---|
| Shadows receive 28% of full sunlight | They receive only light bounced from sunlit ground nearby, and earthlight | `SHADOW_LIGHT` in `view.js` |
| That light is the same everywhere | Strong at the foot of a sunlit wall, almost none in a deep crater | `surface.js`, `bounce` |
| Earthlight is roughly 100 times too bright | Full Earth gives about 0.01% of sunlight, half of it heat rather than visible light ([study](https://arxiv.org/abs/1904.00236)) | `earthLight` in `view.js` |
| The ground brightens by 28% as the angle between sun and viewer falls from 4° to 0° | More than 40% ([Clementine](https://ntrs.nasa.gov/citations/19990098019)) | `SURGE` in `reflectance.js` |
| Exposure follows the height of the sun only | An eye also reacts to what it looks at: shadow, sunlit wall, night | `meter` in `view.js` |
| The night sky is empty | Stars, Milky Way, zodiacal light and corona show once the sun and the lit ground are out of view | `sky.js` |
| The sun's glow is the same everywhere | In space there is a sharp disc. The glow belongs to the lens | `sky.js`, post pass |
| Metal reflects an invented soft light | It reflects black sky, bright ground and a hard sun | `SOFTBOX` in `view.js` |

## 3. Two modes, one switch

Bert found earlier shadows too dark, and real ones are darker still. Do not settle this by choosing one:

- **Readable** (default): real behaviour and direction of light, with shadows lifted enough to play in.
- **Real:** true ratios. Shadows and night become visible only because the eye adapts, or because the UFO lights them.

Both use the same code and differ only in named values. The existing **Light in shadows** slider stays.

## 4. What to build, in this order

### A · Light budget
Put all light on one scale in one small file, `light.js`. Sunlight on level ground with the sun overhead is 1. Everything else is a ratio of it: earthlight by Earth's phase, bounced light, zodiacal light, stars, UFO lamps. The other files read their values from there. Print the table in the document.

### B · The eye
- Measure the brightness of the picture from a very small copy of it, read back **without waiting** (pixel buffer and fence, result a few frames late). A synchronous GPU read is forbidden.
- Weight the centre of the view. Ignore the sun's disc and the lamps.
- Adapt fast to bright light (under 1 s) and slowly to the dark (several seconds, named setting).
- Limits for both ends, so that night stays night.
- In sunlight the sky is black and starless. Look into a large shadow or stand on the night side and the stars come out. This one behaviour sells the realism, so spend time on it.

### C · Light bounced by the ground
- Light in a shadow comes from the sunlit ground it can see. Approximate it per tile: how much of the surroundings is lit, from which side, and how open the place is.
- Compute it in the relief worker next to the horizon map, at low resolution. Update it only when the sun moves.
- It takes the colour of the ground: warm grey, never blue.
- Test: the shadowed wall of a crater facing a sunlit wall is clearly brighter than the middle of a wide shadow.

### D · The soil
- Raise the opposition surge to the measured value. Keep the phase curve that the present tests check.
- The visible result is the *heiligenschein*: a bright patch of ground around the shadow of the UFO, as around the astronauts' shadows in Apollo photographs. It must follow the shadow in flight.
- Colour gets slightly redder as the angle between sun and viewer grows. Keep it subtle: grey-brown, never orange.

### E · Shadows
- The sun is 0.53° wide. A shadow edge is about 0.9 m wide when the object is 100 m away, and 9 m at 1 km. Check that mountain, UFO and whale shadows all follow this.
- Shadow edges are sharp near the object and soft far from it. Shackleton still shows small steps: fix them.
- While the sun is half hidden by a mountain, its light fades smoothly and does not switch.

### F · The sky
- **Sun:** a hard white disc. No yellow, no sunset colours: there is no air to redden it.
- **Earth:** true position and phase, lighting the night side with a slightly blue light. Keep the **Big Earth and Sun** switch, but Real mode uses true sizes.
- **Stars and Milky Way:** reuse the existing pictures. They are procedural, not a real star map, so label them as invented. They do not twinkle. They turn with the Moon's real orientation, through `body.js`.
- **Corona and zodiacal light:** a soft white glow above the horizon just before sunrise and after sunset, stretched along the path of the planets. This is real: [LADEE photographed it](https://www.planetary.org/articles/04231055-ladee-zodiacal-light) in 2014.
- **Horizon glow and rays:** Apollo 17 astronauts sketched them, but LADEE did not see the rays and later searches [found only upper limits](https://ntrs.nasa.gov/api/citations/20190033938/downloads/20190033938.pdf). Add them as an option named "Apollo 17 horizon glow (contested)", **off** by default.

### G · The camera
- Glare, bloom and sun rays are effects of a lens. Keep them, tie them to exposure, and let the horizon cut them cleanly.
- Real mode: black stays black. No lifted blacks, no vignette that greys the sky.
- Remove the invented soft light from reflections in Real mode. Metal with a black sky, a bright ground and one hard highlight is the correct look.

### H · Dust in the light
- Keep the puffs and their motion.
- Looking towards the sun they glow. With the sun behind you they look like the ground. In shadow they are dark unless the UFO lights them.
- No dust hangs in the air. When the UFO leaves, everything has fallen within seconds.

## 5. Reuse first

| Need | Existing code |
|---|---|
| Lunar reflectance | `bench/demo-moon/reflectance.js` |
| Horizon and sun shadows per tile | `relief-math.js` (`horizon`), `relief.worker.js`, `joins.js` for matching borders |
| Openness of a place | `src/core/sky-visibility.js`: read the method, its reach is for small terrain |
| Bounced light | `src/lighting/probes.js`: same idea, decide whether it fits a whole Moon |
| Stars and Milky Way | `assets/weather/stars.png`, `assets/weather/galaxy.png`, and how `src/core/sky.js` keeps stars round |
| Reflections | `src/lighting/reflection-probe.js`, already wired |
| Film, bloom, rays | `bench/demo-flyby/post.js`, `looks.js` |
| Lamps | `src/lighting/rig.js`, already shared with the ground shader |

For each row write: used as is, adapted, or not used and why.

## 6. Budgets

| Item | Limit |
|---|---|
| Frame on the Galaxy Tab A9 | Stable 30 FPS in low hover, as now |
| Extra cost of the whole step | 10% at most, measured against `86b3a50` in the same view |
| Memory for tiles | 96 MB. The new light map has to fit in it |
| Standalone file | 40 MB. It is 33.8 MB now |
| Tile borders | Any new per-tile map must match its neighbours exactly. Add it to the border test |

The workspace has no GPU. Its timings are ratios only. Real frame rates come from Bert's tablet.

## 7. Checks

Automatic tests:

1. All present tests still pass.
2. From 4° to 0° the ground brightens by at least 40%.
3. Earthlight at full Earth is within a factor of two of the published value in Real mode, and zero on the far side.
4. A shadow edge has the right width at 10 m, 100 m and 1 km.
5. The light map is identical on both sides of tile borders and cube faces.

Pictures, before and after, same pose and date:

| View | What must be true |
|---|---|
| Tycho, sun at 14° | Shadowed wall lit by the opposite wall |
| Taurus-Littrow, Apollo 17 landing light | Comparable with a real Apollo 17 photograph, source named |
| UFO shadow, sun behind the camera | Bright patch around the shadow |
| Shackleton | Deep shadow, detail appears as the eye adapts |
| Night side under a full Earth | Soft blue-grey ground, stars visible |
| Far side at night | Almost black, Milky Way, UFO lamps are the only light |
| One minute before sunrise | Zodiacal glow and corona above a black horizon |
| Whole full Moon | Flat from centre to edge, as now |

## 8. Order and stop points

1. A and B, then C. **Stop: tablet build.** This is the largest change to the look.
2. D, E and G. **Stop: tablet build.**
3. F and H. **Stop: tablet build** with a five-minute test list.
4. Update `docs/Moon-M01-study.md`: the light table, what is real, what is lifted for Readable, what is invented or contested, and what was not checked.

State plainly what was measured, what was only seen in a software renderer, and what is a guess.

## 9. Do not

- Add fog, haze, blue sky, god rays in empty space, or a coloured sunrise.
- Light shadows with a flat ambient colour.
- Show stars and sunlit ground in the same exposure.
- Make the ground glossy, or its colour strong.
- Solve darkness by raising the exposure of everything.
