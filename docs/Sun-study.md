# The Sun · study and plan

A real Sun in yellow and orange, in the style of NASA's solar pictures: it boils, it has spots, and arches of plasma stand on it. *(Bert, 25 December 2026)*

**Branch:** `feature/sun`. **Page:** `bench/demo-sun`, on its own like the Moon, built from the parts that Flyby, Earth to Space and the Moon already share.

## How the real one works

| What | Size | Lives | Look |
|---|---|---|---|
| Granules, the boiling | 1,000 km | 12 min | Bright cells, dark lanes where the gas sinks |
| Supergranules | 32,000 km | 1.8 days | A faint net over the whole disc |
| Sunspots | 10,000 km and more | Hours to months | Dark heart, 20% of the light; ring of threads, 75% |
| Arches (coronal loops, prominences) | Up to 800,000 km | Minutes to weeks | Plasma that slides along magnetic lines |

The disc is darker at its edge: there we look at higher, cooler gas.

## The key idea: buried magnets

A few magnetic charges hidden 3 to 5% of the radius under the surface make the whole field, each with one line of maths: `B = B0 (depth / r)² r̂`, added up. Two make a pair of spots, ten a complex region. The same charges place the spots, comb the surface round them, and later bend the arches: everything agrees.

## What we reuse

| Ours | For |
|---|---|
| `demo-flyby/performance.js`, `post.js` | Frame budget, grade, soft glow, FXAA |
| `demo-earth/navigation.js`, `demo-moon/flight.js` | Camera, from the whole disc down to the granules |
| `kit/flight-controls.js`, `touch-controls.js` | Fingers, keys, panels. Taken out of the Moon page, which uses it too |
| `demo-moon/style.css` | Header, panels, footer |
| `createNoiseVolume` | Everything that must not repeat |
| `createPlasmaCurrent` | The arches: plasma along curved lines (`line` hook) |
| `createPlasmaArcs`, `createPlasmaSparks` | Flashes at the feet of a flare, plasma rain |
| `createPlasma` | Base of the corona. It knows one magnet, it needs several |
| Ripples of `liquid-metal` | Shock wave of a flare |

**Fluid:** first planned without. Bert asked for it after batch 1: see batch 1b.

## Batches

1. Boiling surface, darker edge, sunspots
2. Arches in 3D on the magnets
3. Corona, flares, ripples, plasma rain
4. The UFO flies through the arches

**Tablet:** 30 FPS on the Galaxy Tab A9 at Auto. The boiling is the risk, so it runs in a small square that the whole ball shares.

## Sources

- Sizes and lives of the cells: [arXiv 1606.04041](https://arxiv.org/pdf/1606.04041)
- Brightness of sunspots: [arXiv 1008.0771](https://arxiv.org/pdf/1008.0771)
- Buried charges: Aschwanden, [arXiv 1207.2780](https://arxiv.org/pdf/1207.2780)
- Loops follow the field: [NASA, coronal loops](https://svs.gsfc.nasa.gov/3346/)
- The orange pictures, 304 Å: [NASA, SDO wavelengths](https://svs.gsfc.nasa.gov/11071)
- An open Sun for comparison, MIT, read but not used: [photosphere](https://github.com/thijs-hakkenberg/photosphere)

## Batch 1 as built

- **The page** (`main.js`, `view.js`, `controls.js`): header, panels and footer of the Moon page, its flight with the Sun's radius, Flyby's budget and post effects. True size: 6,000 km to 9 million km up, with the height in Earths.
- **Shared with the Moon now** (`kit/flight-controls.js`): fingers, mouse, keys, stick and panels, moved out of `demo-moon/controls.js`. `createFlight` takes the ball it flies round. The same gestures on the Moon before and after give the same numbers.
- **The surface** (`surface.js`): the boiling at three sizes (1,250, 7,000 and 31,000 km), clouds that hide the repeats, dark ribbons, a darker edge and a fringe of glowing gas. The ball is worked out for each pixel, so its edge is round from anywhere.
- **The magnets** (`regions.js`): eight regions of three charges, placed as on the real Sun: two belts, the leading spot nearer the equator, north and south turned round. They make the spots and comb the gas.
- **Not true:** the regions never move or age, and the Sun does not turn yet. The look mixes light we see (cells, spots) with ultraviolet (colours, net, ribbons).

## Batch 1b as built: a real fluid

*(Bert: "the voronoi cells are too defined and tiled, and their animation is not cool. Will we move to fluid advections, swirls?", "check earth clouds, we have Coriolis forces")*

- **What Earth had:** its winds are recorded maps. The Coriolis formula there only turns the comparison arrows, and fine cloud detail drifts with the wind. Both ideas are used here; the solver is that of the fire tool (`src/fire/fluid.js`), as in the desert blast.
- **The fluid** (`convection.js`): seen from above, in a square that repeats. The flow carries itself, its swirls are kept alive, and a pressure sets how much it spreads: hot gas pushes out, cool gas draws in. Nothing draws a cell. Large ones starve in the middle, cool and split, as the real "exploding granules" do.
- **Coriolis** bends every flow aside, so gas winds up where it sinks. The south is a mirror image of the north. It is far stronger than on the real Sun, where gas this small hardly feels it: *Swirls* in the Sun panel sets it, 0 for none.
- **Two of them** run: small cells, and larger ones that live 30 minutes instead of hours, on every second frame. Heat 512 pixels, flow 256, 10 pressure passes.
- **No repeats to see:** the square lies in patches turned two ways and at two sizes, with soft borders.
- **Checked** headless: heat stays at .56 to .57 over 2,000 steps, and no frame jumps.

## Batch 2 as built: arches, relief, living spots

*(Bert: "for plasma jets we have all we need inside 3js library and moon core", "can we add normal map and maybe adaptive normal and tessellation", "great spot shape is static", "real ones are more like veil and let drift leaks along, lava like, or cross between lava and plasma beam")*

- **Arches** (`regions.js` `traceArch`, `arches.js`): lines of the magnets' own field, traced from round the leading spots until they come down again. Lines that never return, or turn back too sharply for a veil, are left out.
- **Veils:** two sheets of gas hang from each line, wave, tear lower down and leak. Seen edge on they stay as a bright beam. Same colours as the ground (`TONE_GLSL`).
- **Jets** run from foot to foot and heat the veil they pass, as the current does to the strings of the Moon's core. The plasma current itself drew rings and corkscrews round the lines here, so it is not used. Flashes and rain are the library's plasma arcs and sparks.
- **Relief** (`convection.js` blue and alpha, `surface.js`): the fluid also gives the slope of its heat, a normal map that moves with it. From near, each ray is searched for where it meets the raised gas, 7 steps, faded out where a pixel is too big to show it. That does the work of adaptive tessellation, which WebGL does not have, with no extra triangles.
- **Spots** change shape: the boiling round them eats at their borders, two slow clouds move them, and the threads stream outwards. About a minute for a new shape at the page's own pace. Real ones take hours to days.
- **Not true:** nothing falls along the lines under real gravity, and the arches do not break or join. That is batch 3.

## Batch 3a as built: eruptions

*(Bert: "growing arch that pops then undulates and re-reaches the Sun then vanishes, or some that vanish before they fall back, plasma bubble explosions, search for physics, framed videos")*

**What was measured, and is used** (`eruption.js`; a second on the page is a minute there, so no speed is invented):

| Step | On the Sun | Source |
|---|---|---|
| Creeps up | 10 to 33 km/s; here 17 | [arXiv 1709.10035](https://arxiv.org/abs/1709.10035v1), [2603.10534](https://arxiv.org/abs/2603.10534) |
| Flung up, faster and faster | To 228 and 338 km/s; here 200 to 340 | [2008.08299](https://arxiv.org/pdf/2008.08299), [2603.10534](https://arxiv.org/abs/2603.10534) |
| Stopped by the field over it | At 70,000 to 250,000 km, as a shredded arch; here 70,000 to 188,000 | [2003.12988](https://arxiv.org/pdf/2003.12988) |
| Its top turns, it sways | Kinked ropes unwind; jets sway for 7 to 22 minutes | [2008.08299](https://arxiv.org/pdf/2008.08299), [2603.10534](https://arxiv.org/abs/2603.10534) |
| Its gas runs down both legs, the rest fades | Seen in failed eruptions | [2003.12988](https://arxiv.org/pdf/2003.12988) |
| Falls | Pull of 274 m/s2; the field carries part of it, here 60 % (chosen) | |

**Films gone through frame by frame:** NASA, [7 June 2011](https://svs.gsfc.nasa.gov/10801) (dark torn gas that falls back), [30 September 2014](https://svs.gsfc.nasa.gov/11797) (an arch shredded before it got away), [19 July 2012](https://svs.gsfc.nasa.gov/4026) (the flash at the foot of a flare).

- **Three ends, in turn:** it falls back and vanishes; it is torn apart up there; or it bursts in a bubble. Up to three at once, in different regions, always where the eye can see them.
- **The veil** has its own file now (`veils.js`), shared by the arches and the eruptions. An eruption is five veils wound round one line: low, that line is the traced field line; flung up, it becomes a round loop.
- **The arches over it open** and close again when it is gone.
- **The ground lights up** at the feet, where jets start and where gas lands (`surface.js` `flare`). This took the place of the library's plasma arcs, which looked like staples from near.
- **Not true:** the bubble. A real one, the front of a mass ejection, is far larger, fainter and leaves the Sun. Its size, colour and tearing are made up.

## Batch 3b as built: nothing keeps its shape

*(Bert: "make all arches rise, live and die", "big arches are always U shaped and don't move", "some should grow in arch, some in column and vanish, some in column, undulate, make an arch and fade or fall down", "all should either fade or fall back down")*

- **No fixed lines any more.** The traced field lines only say where a plume stands: its foot, its other foot, its height and which way it leans. The line itself (`plumeAt` in `arches.js`) has one even bend that changes: none is a column, half a circle an arch with both feet down.
- **Three kinds** (`arch-life.js`), picked anew each time: an arch that swells in breaths like a bubble, its top getting wider than its feet (40 %); a column that shoots up, waves and is gone (25 %); a column that waves, leans over, lands as an arch and swells on (35 %).
- **Two ends:** it fades as it tears, or falls back: a column into its foot, an arch as a whole.
- **It snakes** with the three waves of the arcs in the hollow Moon's core (`src/plasma/arcs.js`), that run up it and die out at a foot that stands. An eruption shakes those round it.
- **The gas is in knots** that run up with it and rain down later. Round a column the two veils wind.
- **The ground lights up** where a plume comes up or goes. The library's sparks are gone: from near they were pale scribbles, and the leaks already rain.
- **Chosen, not measured:** the kinds, the times (11 to 62 minutes from first light to last) and how much they wave. Real plasma follows its field far more closely, and many real arches stay for hours.

## Batch 3d as built: performance pass, and more plasma

*(Bert: "can we add more and do a performance pass")*

Milliseconds a picture in a software renderer, 607 x 379 pixels, eruptions off. They only compare one version with the other: no tablet runs like this.

| Place | Before | After the pass | With more plasma |
|---|---|---|---|
| Whole Sun | 226 | 105 | 124 |
| The great spots | 315 | 228 | 239 |
| Over the threads | 262 | 173 | 185 |
| Boiling cells | 295 | 197 | 200 |
| Across the southern belt | 202 | 134 | 146 |

- **The two fluids take turns.** Before, both ran in every second frame, which then had to pay for both. From so far that a pixel is wider than a small cell, the small one rests.
- **Noise three at a time** (`bend-noise.js`): one look gives three numbers.
- **Threads:** the two layers that stream share their looks, 10 instead of 14; what a pixel is too wide to show is left out.
- **Depth search:** a look for every 260 km of ground, none straight down; the wide cells are followed by their slope.
- **Magnets** well past the horizon are left out, and arches that cannot show over it are not worked out. Small arches have fewer pieces.
- **More:** 12 active regions instead of 8, five rings of feet instead of four, and 110 lone plumes over the quiet Sun up to the poles: 580 in all, 222 before.
- **Not true:** no Sun has ever so many plumes up at once. The new regions are as likely as the old ones, near the most active years.

## Jumps in the arches, found and gone

*(Bert: "we have some jumps in arches")*

Filmed at 30 pictures a second and compared block by block: a jump is a block that changes far more than in the pictures before and after. Under the arches, 900 pictures: 800 blocks jumped, all in the very pictures in which an eruption was flung up or stopped. Now 6, too small to see.

- What an eruption does to the arches round it, its own wave and its heat were set at a stroke. They build up over about a minute now.
- A veil that turned its edge to the eye flipped to its other side. It goes thin and over, as a ribbon does.
- The veils of a column that leaned over unwound through every turn they had ever made.
- Ground that still glowed was taken away for the next place. A small one is left out now when all are in use.
- Plumes that lean towards the eye from behind the horizon were left out too early.

## Realism study, part 1: the arches in numbers

*(Bert: "Lets check arch scale, movements, etc. The more data we have the better", 25 December 2026)*

A study only: no rendering code was changed.

- **Ours, measured:** `createArches`, `createQuietArches` and `createArchLife` were run in Node with the page's own constants, and turned into kilometres, minutes and km/s (a second on the page is a minute there). 470 arches on the regions, 110 lone ones.
- **Real, measured:** from the papers linked below.
- **Not checked:** no stills were compared yet, nothing was run on the tablet, and the rise speed of ours is a rough reading of the life numbers, not of the shader.

### Ours

Each cell: the lowest tenth, the middle one, the highest tenth.

| | On the regions (470) | Lone ones (110) |
|---|---|---|
| Height, km | 8,400 · 30,600 · 130,000 (highest 220,000) | 9,200 · 19,900 · 41,500 (highest 52,000) |
| Foot to foot, km | 38,000 · 64,000 · 118,000 | 14,700 · 27,000 · 38,800 |
| Length, km | 48,000 · 130,000 · 466,000 (longest 898,000) | 34,000 · 53,800 · 96,900 |
| Height over half the foot distance (1 is half a circle) | .37 · .84 · 2.6 | .72 · 1.55 · 3.6 |
| Veil, width at the top, km | 3,500 · 12,900 · 32,000 | 3,900 · 8,400 · 17,400 |
| Veil, width at a foot, km | 1,500 | 1,500 |
| Minutes it is there | 19 · 31 · 43 | 18 · 30 · 38 |
| Minutes of rest before the next | 4 · 9 · 16 | 4 · 9 · 14 |
| Its top comes up at, km/s (rough) | 29 · 120 · 453 | 34 · 90 · 222 |
| Sway when nothing happens, km | 630 · 2,300 · 9,800 (1.9 % of its length) | 690 · 1,500 · 3,100 (2.9 %) |
| Sway after an eruption, at most, km | 4,000 · 14,600 · 61,800 (12 % of its length) | 4,400 · 9,500 · 19,700 (18 %) |
| Period of the main wave, minutes | 4.9 · 5.7 · 9.7 | 4.9 · 5.3 · 6.2 |
| The wave runs along it at, km/s | 139 · 306 · 711 | 99 · 148 · 226 |
| Head of a jet, km/s, slowest to fastest jet | 146 to 333 · 394 to 899 · 1,413 to 3,229 | 103 to 236 · 163 to 373 · 294 to 672 |

On every arch: threads run along at 185 km/s, one way. Leaks sink at 6, 24 and 59 km/s for veils of 3,500, 12,900 and 32,000 km. The sway dies out e times in 9 minutes. Three waves run along an arch at once, 1.15, 2.4 and 3.7 wavelengths long. About four places in five are up at any moment: some 460 plumes.

### The real ones

| What | Measured | Source |
|---|---|---|
| Loops of an active region: height, length | 10,000 to 93,000 km high, 60,000 to 350,000 km long | [2407.09769](https://arxiv.org/pdf/2407.09769), after Aschwanden 2008 and Xie 2017 |
| Loops that were seen to sway: length | 77,000 to 596,000 km, most 220,000 to 260,000 | [1511.03558](https://arxiv.org/pdf/1511.03558) |
| Small loops of the quiet Sun | 200 to 13,000 km high, 4,000 on average; 1,400 to 60,000 km long, 15,000 in the middle; 4 to 5 times as long as high (half a circle: 3.1) | [2407.09769](https://arxiv.org/pdf/2407.09769) |
| Arches of new flux (arch filament systems) | 10,000 to 45,000 km long, 2,000 to 15,000 km high; one lives about 30 minutes, the system for days | [1807.00728](https://arxiv.org/pdf/1807.00728), [1803.06085](https://arxiv.org/pdf/1803.06085), [Solar Physics 1988](https://doi.org/10.1007/BF00662012) |
| Prominences | 25,000 to 500,000 km long, 10,000 to 150,000 km high; in active regions about 15,000 km high. Quiet ones last days to months, active ones hours to days | [1506.09102](https://arxiv.org/pdf/1506.09102), [1601.04792](https://arxiv.org/pdf/1601.04792), [1001.1620](https://arxiv.org/pdf/1001.1620) |
| One strand of a loop: width | Most often 270 to 550 km, 100 at least, about 1,400 in older telescopes | [Brooks 2013](https://dx.doi.org/10.1088/2041-8205/772/2/L19), [1701.01177](https://arxiv.org/abs/1701.01177), [2001.11254](https://arxiv.org/pdf/2001.11254) |
| A loop as a bundle: width | 1,500 km for a thin one, 5,900 km in the middle of one survey | [2006.02629](https://arxiv.org/pdf/2006.02629), [1911.06340](https://arxiv.org/pdf/1911.06340) |
| Threads of a prominence | About 210 km wide (350 to 650 in active regions), 3,500 to 28,000 km long, each seen for 20 minutes at most | [1011.5175](https://arxiv.org/pdf/1011.5175) |
| Width from foot to top | Nearly the same: the middle is 1.1 to 1.2 times as wide as the feet. The field itself would spread twice as much | [astro-ph/0507462](https://arxiv.org/pdf/astro-ph/0507462) |
| How long one loop is seen | 17 to 83 minutes in one ultraviolet colour; 15 minutes in the middle where new flux comes up; some 90 minutes; hot ones in X-rays 4 hours to a day | [0912.0953](https://arxiv.org/pdf/0912.0953), [1911.06340](https://arxiv.org/pdf/1911.06340), [2006.02629](https://arxiv.org/pdf/2006.02629), [astro-ph/0611338](https://arxiv.org/pdf/astro-ph/0611338) |
| How fast an arch comes up | Tops of new arches 1.5 to 20 km/s; loops after a flare 2 to 6 km/s, to 400,000 km in two days | [1807.00728](https://arxiv.org/pdf/1807.00728), [1502.00801](https://arxiv.org/abs/1502.00801v1) |
| Columns: macrospicules | 7,000 to 40,000 km high (28,000 ± 7,700), 6,100 km wide, 73 ± 26 km/s, 16.8 ± 4.5 minutes | [1612.02224](https://arxiv.org/pdf/1612.02224), [2104.14605](https://arxiv.org/pdf/2104.14605) |
| Columns: surges | 38,000 to 220,000 km, 30 to 200 km/s, 10 to 20 minutes | [1501.00867](https://arxiv.org/pdf/1501.00867) |
| Sway after a flare or eruption | Period 1.5 to 28 minutes, most 4 to 7. Size .5 to 27.6 thousand km, most 1,000 to 5,000: about 1 % of the loop's length. It dies out e times in 1.53 periods; 2 to 4 swings are seen | [1511.03558](https://arxiv.org/pdf/1511.03558), [2109.11220](https://arxiv.org/pdf/2109.11220) |
| How it sways | As a whole, like a string plucked once: half a wave, feet still, every part in step. The wave itself runs at 1,330 ± 50 km/s | [1511.03558](https://arxiv.org/pdf/1511.03558), [A&A 2013](https://www.aanda.org/articles/aa/abs/2013/12/aa22094-13/aa22094-13.html) |
| Sway when nothing happens | 170 ± 100 km, period 251 ± 133 s, never dies out | [1509.05519](https://arxiv.org/pdf/1509.05519) |
| Swing of a prominence | Period 58 ± 15 minutes, 10 to 100 km/s, mostly along its spine (27 degrees off); it dies out in 1.25 to 1.75 periods | [1804.03743](https://arxiv.org/abs/1804.03743) |
| Gas along loops | About 30 km/s on average; brightenings that run up 50 to 200 km/s; in flares 300, rarely 600 | [2607.17821](https://arxiv.org/pdf/2607.17821), [2403.07422](https://arxiv.org/html/2403.07422) |
| Gas in prominences | 5 to 20 km/s, at most 30, both ways in threads side by side; feet of new arches drain at 10 to 50 km/s | [1001.1620](https://arxiv.org/pdf/1001.1620), [1803.06085](https://arxiv.org/pdf/1803.06085) |

### What matches

- **Sizes on the regions.** Height and length sit in the real range. Only the largest tenth is longer than any measured loop.
- **How long an arch is there.** 19 to 43 minutes was chosen, and it is what one real loop or one arch of new flux does.
- **Period of the sway and how it dies out.** 5 to 10 minutes and e times in 9 minutes: both as measured.
- **Columns of middle size** are surges: height, speed and time agree.
- **Leaks** sink within the speeds of real rain, on the slow side.

### What gives us away, most visible first

1. **They snake.** A real loop swings as a whole, half a wave with its feet still. Ours carry one to four waves that run along them.
2. **They sway ten times too far.** At rest 2,300 km against 170. Shaken, 12 % of their length against 1 %. The largest real one on record moved 27,600 km, ours up to 61,800.
3. **They grow as shapes.** Tops come up at 90 to 450 km/s. A real arch rises at 20 km/s at most: it is already there and lights up as gas fills it from its feet.
4. **One thick sheet, eight times wider at the top than at a foot.** Real ones are bundles 1,500 to 6,000 km wide of strands of 300 to 550 km, as wide at the top as at the feet.
5. **Jets are timed in arch lengths, not km/s:** 400 to 900 km/s on a middle arch, over 3,000 on the largest. Real gas does 30 to 200.
6. **The lone ones are five times too high for loops** of the quiet Sun, and taller than half a circle where real ones are flatter. As columns their height is that of macrospicules.
7. **Every place goes empty, then comes back as another kind.** On the Sun the strand goes and the system stays for days.
8. **Threads all run one way at 185 km/s.** Real ones run 5 to 30 km/s, both ways side by side.
9. The note of *Under the arches* says "up to five Earths high". Ours reach 17.

### What it would take

Proposals only. None is written.

| Fix | Shows | Costs in FPS | Reuses | Less spectacular? |
|---|---|---|---|---|
| Swing as a whole, real size, with a "sway" control from real to lively | Much | None: other numbers in `WAVES`, `SNAKES` | `plumeAt` | Yes, clearly. Bert's choice |
| Arches light up from their feet instead of growing; shape rises at 20 km/s at most | Much | None | `reach`, `drained`, the jet's heat | Different: less bubbling, more running light |
| Jets and threads in km/s; threads both ways | Some | None | `JETS`, `GAS` | No |
| Lone ones as columns of macrospicule size, or lower | Some | None | `QUIET`, `KINDS` | No |
| A place keeps its kind and refills | Some | None | `createArchLife` | No |
| Bundles of thin strands, as wide at the top as at the feet | Much, from near | Not known: more veils, each smaller. To be measured on the tablet | `createVeils` | No, richer from near |

### Still to find

- How many loops stand on one region, and how many regions at once: no clean count found.
- How wide the threads inside our veils are in kilometres: it takes a still.
- All eight films, frame by frame, and the comparison sheets.

## Realism study, part 2: the arches in stills

*(Bert: "Go", 25 December 2026)*

Three sheets, real stills over ours. They were sent to Bert and are not in the repo: the real ones are NASA's. No rendering code was changed.

- **Ours:** `dist/Sun.html?sun-test` in headless Chrome with a software renderer, 960 x 540, the page's clock stepped a tenth of a minute at a time. Scripts outside the repo.
- **Real:** stills NASA publishes with each film, opened one by one.
- **Not done:** no film was played frame by frame. The film files only download, they do not play in the browser used here. The page of 30 September 2014 could not be opened, and the gallery page of 24 February 2011 was not gone through.
- **Links:** NASA moved its studio. The old addresses still lead to the files, now under `assets.science.nasa.gov`. And `svs.gsfc.nasa.gov/10610` is the eruption of 30 March 2010, not that of 24 February 2011.

### The stills

| Real | Still | Ours next to it |
|---|---|---|
| [30 March 2010](https://svs.gsfc.nasa.gov/10610), eruption from near | `AIA_red_2_00000`, `_00094`, `_00136`, `_00194`, `_00236`. Whole-disc frames of the same film run from 18:01 to 18:32 UT | *Under the arches*, every 6 minutes; the same edge from 25,000 km, every 2 minutes |
| [12 July 2011](https://svs.gsfc.nasa.gov/4277), whole disc | Frame 400, and the still of 04:00 UT | Whole Sun, every 10 minutes |
| [19 July 2012](https://svs.gsfc.nasa.gov/4026), rain along arches | Still of 20:00:07 UT, one second of film is 6 minutes | Whole Sun |
| [7 June 2011](https://svs.gsfc.nasa.gov/10801), torn gas falling back | `June_7_Still_4`, `June_7_Still_5` | *The great spots*, every 6 minutes |

### Sheet 1: an arch at the edge, from near

- **Matches:** gas that stands on the edge with both feet down, tears and hangs in sheets. Orange on black.
- **Gives us away:** ours are ribbons with bright outlines. The real one is a smoky bundle of hairs with no outline, brightest at its feet and fading with height. Ours stand by the dozen, as a fountain; the real edge carries one. After 6 minutes hardly one of ours can be recognised; the real one is the same arch, grown, through the whole half hour.
- **It would take:** no outline; far fewer, that last; strands; a haze over the edge.

### Sheet 2: the whole Sun

Screen values of the stills, not physical ones. The real colour is NASA's choice for this ultraviolet.

| | Real, 2011 and 2012 | Ours |
|---|---|---|
| Sky at 1.02, 1.05, 1.1 and 1.2 radii, against the middle of the disc | .53 to .59, .41 to .46, .27 to .32, .12 to .17 | .06, .01, 0, 0 |
| Edge of the disc (.97 radii) against its middle | 1.04 to 1.11 | .92 |
| Disc colour, average red, green, blue | 196 54 9 and 156 25 5 | 235 132 29 |
| Brightest channel in the middle of the disc | .58 to .76 | .98 |
| On the edge at once | One prominence or one fan of loops, .13 to .14 radii high, and small bumps | 8 to 10 groups, up to .35 radii high |

- **Matches:** a mottled disc with brighter regions, and gas over the edge.
- **Gives us away:** the black sky from the edge on; an edge that gets darker where this light gets brighter; a disc so bright that nothing can burn out; arches all round, three times too high.
- **It would take:** a haze that falls to half at 1.02 radii and to an eighth at 1.2; a lower exposure; fewer and lower arches.

### Sheet 3: gas in front of the disc

- **Matches:** nothing yet.
- **Gives us away:** real cool gas is dark in front of the disc and in front of the haze. Ours only adds light, on a ground that is already near white.
- **It would take:** plasma that takes light away where the disc or the haze is behind it, and adds it against black sky.

### Bert's suspicions, so far

| | Verdict | By |
|---|---|---|
| 1. Gas in front of the disc should be dark | Proved | Sheet 3 |
| 2. The edge: we mix visible light and ultraviolet | Proved for the edge: darker with us, brighter in the films | Sheet 2 |
| 3. No corona | Proved, with the fall-off to copy | Sheet 2 |
| 4. Too much waving | Proved: ten times too far, and as a snake | Part 1; sheet 1 |
| 5. One thickness and one colour | Proved by eye: hairs against ribbons | Sheet 1; widths in part 1 |
| 6. Time | Open: the surface is not gone through yet | |
| 7. The bubble | Open | |
| 8. Exposure | Half proved: no room left to burn out. Flares not looked at yet | Sheet 2 |

### What the stills add to the fixes

Proposals only. None is written.

| Fix | Shows | Costs in FPS | Reuses | Less spectacular? |
|---|---|---|---|---|
| Haze over the edge | Much, from far | Small: one more term for each pixel of sky | The fringe of `surface.js` | No: darker and more mysterious |
| Dark in front of the disc | Much | Small, to be measured: the veils blend otherwise, in the same pass | `createVeils` | No |
| Lower exposure, so that flares can burn out | Much | None | `SUN_LOOK` | Bert's choice: darker |
| Edge a little brighter, not darker | Some | None | `surface.js` | No |
| Soft gas without outlines, fading with height | Much, from near | None | `GLOW`, `GAS` | Different: smoke, not neon |
| Far fewer arches at once, with an "activity" control from quiet to as now | Much | Gains | `FEET`, `QUIET` | Yes, clearly. Bert's choice |

## Realism study, part 3: the physics table, filled

*(Bert: "Yes please", 25 December 2026)*

Ours is worked out from the page's constants, in kilometres, minutes and km/s. The real ones are from the papers linked. No rendering code was changed, and none of ours was checked in a still this time.

| Subject | Measured on the Sun | Ours | Verdict |
|---|---|---|---|
| Slow rise, then flung up | 10 to 33 km/s, then up to 338 km/s ([1709.10035](https://arxiv.org/abs/1709.10035v1), [2603.10534](https://arxiv.org/abs/2603.10534)) | 17, then 200 to 340 | Matches |
| Failed eruptions stop at | 70,000 to 250,000 km ([2003.12988](https://arxiv.org/pdf/2003.12988)) | 70,000 to 188,000 km | Matches |
| Rain drops | 310 km wide and 710 km long on average, in wider light up to tens of thousands of km long; 70 km/s on average, 10 to 200, slower than free fall; in 7 to 30 % of an active region's loops, for 5 to 20 hours ([1112.0656](https://arxiv.org/abs/1112.0656), [2305.08775](https://arxiv.org/pdf/2305.08775)) | No drops: streaks of a noise 2,000 to 8,000 km wide, 4,000 km to a whole veil long, sinking at 6 to 59 km/s | Speed on the slow side, 7 to 25 times too wide, no single drop that falls |
| Bubbles under prominences | Dark, 20,000 to 50,000 km, the largest rising at 1.3 km/s. Dark plumes leave their top: 2,000 to 6,000 km wide, 13 to 17 km/s, 10,000 to 15,000 km far, 5 to 15 minutes. Gas runs down their sides at 20 to 50 km/s ([Berger 2010](https://data.ucar.edu/dataset/0d6d1173-27b4-40d3-b01d-b03b6b52d16e), [1707.05265](https://arxiv.org/pdf/1707.05265), [1602.03821](https://arxiv.org/pdf/1602.03821)) | Bright, 56,000 to 152,000 km when it pops, grown to 90,000 to 242,000 km and gone 8 minutes later | Nothing in common. The real one is dark, small and slow |
| The front of a mass ejection, the other thing a "bubble" could be | A bright loop, a dark hollow and a bright core, 47 to 61 degrees wide, 430 km/s on average from prominences, the front 30 to 40 % faster than the core. It leaves the Sun ([1407.4258](https://arxiv.org/pdf/1407.4258), [2402.07961](https://arxiv.org/pdf/2402.07961v1), [1505.02090](https://arxiv.org/pdf/1505.02090)) | Pops and tears within 8 minutes | Ours neither leaves nor has three parts |
| How long arches stay | One loop 17 to 83 minutes, the system days (part 1) | 19 to 43 minutes, then the place is empty | Matches for one loop; no lasting system |
| How many at once | Regions: no count found. From the definition of the sunspot number, with 7 to 10 spots a group, 6 to 9 groups face us near a maximum ([NASA](https://science.nasa.gov/?p=1156221), [Solar Physics 2025](https://link.springer.com/10.1007/s11207-025-02558-1)). Loops on one region: not found | 12 regions on the whole ball, 39 arches each, 110 lone ones: some 460 up at once | Regions fit a strong maximum. Arches on the edge: 8 to 10 groups against one (sheet 2) |
| How far arches sway, and how fast | 1,000 to 5,000 km, 1 % of the length, period 4 to 7 minutes, as a whole (part 1) | 12 % of the length, 5 to 10 minutes, as a snake | Period matches, the rest does not |
| Spicules | 2,000 to 10,000 km high, 5,500 on average; 300 km wide; 15 to 110 km/s; 50 to 150 s on the quiet Sun, 150 to 400 s on regions, where they fall back; up to 40 degrees off upright; 8,000 to 20,000 km long in hotter light. At once: 60,000 to 20 million, most often given as 1 to 6 million ([1208.4404](https://arxiv.org/pdf/1208.4404), [1505.02525](https://arxiv.org/pdf/1505.02525), [1207.3956](https://arxiv.org/pdf/1207.3956), [2609.37811](https://arxiv.org/pdf/2609.37811)) | A glow that fades e times in 960 to 9,000 km, 3,200 mostly, with bumps 1,000 to 4,000 km wide that take over 100 minutes to change | Height right. No single jets, and it stands still where the real ones live 1 to 7 seconds of the page's time |
| Threads of a sunspot's ring | 145 to 580 km wide. Bright grains 220 to 360 km wide and 435 to 1,450 km long, lasting 10 to 50 minutes, move inwards at .5 to .7 km/s over the inner 60 % and outwards at .5 km/s beyond. Gas in the dark threads runs outwards at 3.6 km/s ([2205.03171](https://arxiv.org/pdf/2205.03171), [2311.16820](https://arxiv.org/pdf/2311.16820), [1107.2586](https://arxiv.org/pdf/1107.2586)) | Two layers, grains of 1,500 and 5,200 km, both streaming outwards at 7 and 14 km/s | 3 to 10 times too wide, 2 to 4 times too fast, and no bright heads creeping inwards |

- **Threads inside a veil,** left open in part 1: 470 to 1,900 km wide on a middle arch, 1,200 to 4,700 on the largest. Worked out from the noise, not seen in a still. Real strands: 300 to 550 km.
- **The sunspot film from the Inouye telescope:** [28 January 2020](https://nso.edu/telescopes/dkist/inouye-first-sunspot/), one and a half minutes squeezed into a few seconds, grains of the ring and dots of the heart moving. Not gone through frame by frame yet.

### Bert's suspicions, updated

| | Verdict | By |
|---|---|---|
| 6. Time | Partly: at a minute a second, arches, sway and eruptions keep pace. Spot threads run 2 to 4 times too fast, spicules do not move at all. Cells: with the surface sheets | Table |
| 7. The bubble is the least real thing | Proved: no real thing is a bright bubble that pops | Table |

### What the table adds to the fixes

Proposals only. None is written.

| Fix | Shows | Costs in FPS | Reuses | Less spectacular? |
|---|---|---|---|---|
| The bubble: gone, or a faint front that leaves with a dark hollow behind it | Much | Gains if gone; small if a front | `eruptions.js`, a veil | Bert's choice: he asked for bubble explosions |
| Dark bubble and plumes under a large arch | Some, from near | Not known | The veil's tearing | No: new and strange |
| Rain as drops that fall along the line, 70 km/s, from near only | Some, from near | Small | `GAS.leaks`, `drained` | No |
| Spicules: thin leaning jets on the edge that live seconds, from near only | Much, from near | Small: only the edge's pixels | `FRINGE` | No: livelier |
| Spot threads thinner and slower, bright heads creeping inwards | Some, from near | None | `THREAD` | A little calmer |

## Realism batches A and B as built

*(Bert: "I trust your calls. Time to implement", 25 December 2026)*

Two commits on `feature/sun`, not pushed. What makes the Sun more real without calming it is on. What would calm the arches is a control that stands where it stood. Nothing was taken away.

### Batch A: the sky and the gas before the disc

- **A haze over the edge** (`surface.js`, `HAZE`). Its light thins out with height, so along a ray it lies as a bell round where the ray passes nearest the middle; the eye sees what is ahead of it. So it is also right from inside, looking level, and a little of it lies before the edge of the disc. The mesh of the surface is wider for it: 1.5 radii instead of 1.035.
- **Fitted to the films:** the red on the screen is .40, .30, .20 and .08 at 1.02, 1.05, 1.1 and 1.2 radii; in NASA's stills .37, .29, .20 and .10. That is their red, not their share of the disc: our disc is brighter than theirs, so against it our haze is weaker.
- **Gas is dark before the Sun** (`veils.js`, `DARK`). Where the ball is behind a veil, it takes away up to 70 % of the light behind it and shows 15 % of its own. Against the sky nothing changed. The eruptions share it, so gas that falls back is dark before the disc, as on 7 June 2011.
- **Controls,** in the Sun panel: *Haze over the edge* (0 to 2, at 1) and *Gas dark before the Sun* (0 to 1, at 1). At 0 each is as before.
- **Chosen, not measured:** how dark the gas gets. In the films it is nearly black; with as many arches as ours the disc would be scribbled over.
- **Not done:** the edge of the disc is still darker than its middle. The haze before it adds too little to turn that round.

### Batch B: the arches as measured, for those who want them

- **Arch motion: measured to lively** (`arches.js` `SWING` and `JETS.measured`, `arch-life.js` `SWAY`). At 1, where it stands, everything is as built. At 0 an arch swings as a whole, half a wave with its feet still and a quarter for a column, .5 % of its height at rest and about 1 % of its length when an eruption shakes it; and jets run at 70 to 200 km/s, so a long arch takes them longer. The period stays: it was right.
- **How many arches** (`arches.js` `options.many`). At 1 all 580 places carry a plume. The Sun shows about one group on its edge where we show 8 to 10: that is about .15.
- **Less spectacular:** both, clearly, when moved down. That is why they do not move by themselves.
- **Checked:** with both controls where they stand, the picture is the same as after batch A, pixel for pixel (same view, same chances). One test more in `tests/demo-sun`: the measured sway of a middle arch.

### What it costs

Milliseconds a picture in a software renderer, 607 x 379, eruptions off, as in batch 3d. They only compare one version with another, and move by about 7 % from one run to the next. No tablet has run this yet.

| Place | Before | Batch A | Batch B as it stands | B: measured motion, .15 of the arches |
|---|---|---|---|---|
| Whole Sun | 174 | 159 | 163 | 126 |
| The great spots | 299 | 280 | 282 | 253 |
| Under the arches | 145 | 155 | 150 | 125 |
| Over the threads | 228 | 228 | 227 | 199 |
| Boiling cells | 258 | 250 | 232 | 228 |
| Across the southern belt | 185 | 181 | 175 | 143 |

Under the arches the sky is drawn now where nothing was drawn before: that is the one place that may cost on the tablet.

### Left for Bert

The bubble, the exposure, the brightness of the edge, strands instead of sheets, gas without outlines, spicules, rain as drops, spot threads, and arches that light up instead of growing. Each is in the tables of parts 1 to 3.

## The post effects on the page

*(Bert: "Do we use our post fx, is there tweaks?", "check flyby volumetric lighting. Can you add missing tweaks", 25 December 2026)*

- **Ours all through:** `createFlightPost` of Flyby (`demo-flyby/post.js`), with `SUN_LOOK` in `view.js`: film tone map, contrast, saturation, vignette, bloom, the soft glow and FXAA.
- **Added to Options:** *Tone mapping*, *Exposure*, *Contrast*, *Saturation* and *Vignette*. They are the kit's own controls (`src/camera/panel.js`), picked out of its post panel as Flyby does, in this page's rows. Bloom, its threshold and its spread already had *Glow*, *Glow only above* and *Glow spread*. With nothing moved the picture is the same, pixel for pixel.
- **Two exposures:** the one in the Sun panel is the gas's own light, before the glow; the one in Options is the film's, after it.
- **Flyby's volumetric light** is the kit's gather of sun rays (`src/weather/three/sun-ray-shader.js`), run in `post.js`: it collects what is brighter than .86 and lies at the far end of the depth, along the way to the sun on the screen. Tried here from the middle of the Sun, in stills: with the arches as its only source it gives faint dotted streaks; with the whole disc counted as a source, hardly more, in blocks. It is built for a small lamp many times brighter than the picture, behind clouds. It is not on the page, and no control was added for it.
- **What rays round the Sun would take:** a lower threshold and a finer buffer for this page. The threshold is a constant in `post.js`, which Flyby, the Moon, the Core and Earth share: Bert's call.

## The fur: a surface in 3D

*(Bert, with two pictures of the Sun in the red light of hydrogen: "lets try to create a boiling firy hell 3d surface. Our deformation are cool but we lack 3d effect", 25 December 2026)*

What the pictures have and ours lacked: the whole surface is a carpet of thin jets that lean over and lie combed in swirls, each with a lit side and a dark gap behind it; on the edge the same carpet is seen from the side, as a ragged fringe of spikes; and towards the edge it gets brighter, as the eye looks along the tips. Our relief was 400 to 1,500 km high and showed only from very near.

- **The fur** (`surface.js`, `FUR`): strands up to 8,000 km high all over the Sun, taller in tufts. Measured ones are 2,000 to 10,000 km high and 300 km wide (part 3); ours are 275 to 1,100 km wide, as a pixel is.
- **From above** each ray is followed down through the layer until it is inside a strand, 5 looks straight down to 8 at a slant, with the same kind of search as the relief. The ground between strands is dark, tips are bright. A strand leans, so from above it shows as a thread 2.2 times as long as it is high.
- **Combed** along the field round the spots and along the slow swirls of the clouds elsewhere.
- **On the edge** it stands in three rows one behind the other, nearly upright, as measured jets do. It is read at the edge itself for each ray: where the ray passes nearest the middle slides towards the eye as the ray rises, and from low down that gave a fog of smears. The old glowing fringe is read there too now, and comes in softly for an eye that is low in it: from far nothing changed, from low it stands as a curtain instead of lying as smears.
- **Alive:** strands come and go in a few minutes of the Sun, seconds on the page.
- **Brighter towards the edge** where the fur shows: it undoes 85 % of the darkening.
- **Shows** when a pixel is 60 to 500 km wide, fading out to 1,400 km and to 25 km: from the whole Sun there is none, and from very near the noise has no more to give and the relief takes over.
- **Control:** *Fur* in the Sun panel, 0 to 1, at 1. At 0 the picture from above is the same as before, pixel for pixel.
- **Chosen, not measured:** how dark the gaps are and how bright the tips; the tufts; that strands seen from above lie flat and those on the edge stand up, which the two pictures show but one strand cannot do.
- **Not done:** strands do not move with the boiling under them; the fur over an active region on the edge is combed by the swirls, not by the field; from under 25 km a pixel there is none.

### What it costs

The same build with the fur off and on, in one run, milliseconds a picture in the software renderer as before. No tablet has run it.

| Place | Fur off | Fur on |
|---|---|---|
| Whole Sun | 224 | 225 |
| The great spots | 326 | 390 |
| Under the arches | 177 | 203 |
| Over the threads | 282 | 308 |
| Boiling cells | 295 | 320 |
| Across the southern belt | 222 | 234 |

Against the build before it, with the fur off, the whole Sun measured the same within the noise of four runs each (155 to 186).

## Arches as blasts, and the fur switched off

Bert, from the tablet: the arches "look like dancing string, not like heavy blasts that fight gravity", the growing is missing, and the fur
took the page from 30 pictures a second to 23 without being worth it.

- **Fur**: off as the page starts (`uFur` 0, the slider at 0). The code stays behind the slider until Bert says to delete it. Timed
  against the build from before the fur, in turn, twice: 169/243 and 160/237 ms before, 168/239 and 167/246 ms now (Whole Sun, Boiling
  cells; software renderer). No difference.
- **Gas thrown along an arch** (`BLAST` in `arch-life.js` and `arches.js`): while an arch comes up, its gas leaves one foot (either, by
  chance), and only the part behind its head shows. The head goes fast at the feet and slowly over the top:
  `front = done + .7 sin(2π done) / 2π`, so 1.7 times the mean speed at a foot and .3 times at the top. Chosen for the look of a throw
  against the Sun's pull; not measured. The head is hotter (`heat` .55) and its veil hangs further (`swells` 1.2), over the last 22 %
  of the length behind it. A column has its head at its tip. Once the arch stands the head runs on and is gone.
- **No dancing on the way up**: the sway of a plume now grows with the square of how far its rise has got, so gas under way is thrown
  straight and only sways once it stands.
- **The ground answers**: half of the arches light the ground where their gas leaves (was 12 %), and a third where it lands at the
  other foot (new event `lands`).
- **"Arch motion" starts at .35** instead of 1 (`LIVELY` in `arches.js`): closer to the measured sway. The slider still goes to 1,
  which is the dance as first built.
- Cost: two more numbers a plume in the texture already read; no new lookup in the picture. Tests: 10 pass.
- Not checked: the tablet. Seen only in stills a minute apart from the software renderer, not in motion.

## The UFO over the Sun

Bert: "Reuse what we have, don't create a new controller." Nothing new flies it:

- **Flown and seen** by `demo-moon/saucer.js` and Flyby's hover pilot, steered by the kit's stick, keys and buttons
  (`kit/flight-controls.js`, its `craft` option), with the Moon page's UFO button and the same widening lens.
- **The model** comes from `demo-moon/craft-model.js`: the private `bob_lazar_ufo.glb` where it is on hand
  (`private-assets/flyby/`, git-ignored; `build-sun.mjs` embeds it as `build-moon.mjs` does), the stand-in saucer otherwise.
- **`bench/demo-sun/craft.js`** is only what binds these to the Sun, after `demo-core/craft.js`: a scene of its own in metres, the
  Sun as its lamp straight below, and the kit's reflection probe (`src/lighting/reflection-probe.js`) on the Sun's own scene, so
  the hull mirrors the real surface and arches.
- **Pace** (`PACE`): the page's own, .85 of its height a second along the Sun, .9 up and down, between 6,000 km and the page's
  ceiling. Chosen to match the eye's flight, not physical: at 62,000 km up that is 52,700 km/s.
- **Cost**: the craft's own picture, and a 64-pixel cube of the Sun every 2.5 s. Software renderer, 90 pictures each, in turn:
  161 and 146 ms without, 169 and 145 ms with. Not measured: the one picture in which the cube is taken, and the tablet.
- Checked headless with the real model: boarding, flying ahead, looking round, going down, zooming in, choosing a place (it is
  boarded again there), leaving. Not checked: the stick and the two-finger zoom on a touch screen.
- It flies through arches untouched, and nothing of the Sun acts on it.

## The streaks on the edge, removed

Bert took the upright streaks along the edge for light shafts and asked for them to go. They were the fringe of glowing gas, whose
height followed a noise (`FRINGE.uneven`). The fringe now has one height all round, and its two noise lookups a pixel of the edge are
gone. Plainer than before: an even glowing rim. No light shafts were ever on (`SUN_LOOK.shafts` is false).

## Arches that stood as straight lines

Bert, from 150,000 km up: "tangent rays that move when the camera moves", "some arc that goes in straight lines". Two kinds found
by counting the 580 arches and by stills of the same moment before and after:

- **Hairpins**: 132 arches were more than twice as high as a round arch on the same feet, up to 220,000 km high on feet 98,000 km
  apart. Their two sides stood side by side as straight lines. `PLUME.tall` 3.5 → 1.4: an arch is at most 1.4 times as high as a
  round one, so those are now lower and rounder.
- **Arches from one region to a far one**: 35 had their feet more than 200,000 km apart (up to 890,000 km; nine in ten are under
  110,000 km). They left their spot nearly flat, and from near a foot they crossed the picture as straight lines. `LONGEST`: an
  arch whose feet are more than .3 radians apart, 209,000 km, is not made. 545 arches are left.
- Tried and taken back: shorter, more bent columns. In the same still it changed next to nothing.
- What still can look straight: a column (straight by design, up to 139,000 km), and any arch seen exactly edge on.
- Duller in one way: the tallest things over the Sun are gone, and the great arcs from region to region with them.

## Heat shimmer near the Sun

Bert: "Lets add heat distortion effect when close to surface." The kit has no such pass, so it is one on this page
(`bench/demo-sun/heat.js`), with no change to shared code.

- **Chosen for the look, not real**: gas that thin bends no light. No camera has seen it.
- One pass over the picture of the Sun and its arches, before the UFO (drawn over it, unbent) and the post effects. It reads the
  page's own noise volume four times a pixel, in two sizes of waves that rise up the picture.
- `HEAT`: none above 60,000 km, whole at 8,000 km and below; at most 2 % of the picture's height, about 5 pixels on a
  540-pixel picture. Slider "Heat shimmer near the Sun" in the Sun panel, 0 to 2.
- Cost: above 60,000 km, or with the slider at 0, the pass is not drawn. Low down, software renderer, 60 pictures each in turn:
  153 and 153 ms without, 146 and 158 ms with. Not measured: the tablet, where one more full-screen buffer may cost more.
- Checked in stills: the same low view off and on (arches turn wavy), and the UFO low over the Sun with it on. Not checked: how
  it moves.

## The straight streaks: torn veil pieces, a bug of the blast change

Bert kept seeing straight lines near the surface, looking at the Sun's edge, that moved as the camera moved and went away with
"Arches and jets" at 0. Found by rendering the same moment with each earlier build: none before the blast change, 168 lit pixels
far outside the Sun with it.

- **Cause**: a veil throws a corner without gas off the screen (`veils.js`), which is right when a whole plume has none. The blast
  change hid the gas ahead of an arch's head, so one piece of a veil could have gas on one corner and none on the next, and was
  drawn as a long thin streak from the arch to the top right of the screen. That is why they moved with the camera.
- **Fix** (`BLAST.ahead`): ahead of the head there is a ten-thousandth of the gas, not none. Too little to see; no corner is thrown.
- **Checked**: whole Sun at two moments, lit pixels beyond 1.56 radii: 8 and 108 before, 0 and 0 after. Tests: 12 pass.
- **Wrong turns on the way**: the hairpin and far-reaching arches removed in the section above were real straight-looking arches,
  but not what Bert was seeing. They can come back (`PLUME.tall` 3.5, no `LONGEST`) if he wants them.

## The shimmer kept off the Sun's edge

Bert, driving the UFO low: "Vertical distant fur streaks at edge moves weirdly ... almost like they were distorted by a lens."
Six stills of the same approach with the shimmer off and on showed it: the shimmer bent the Sun's edge into bumps and the far
arches standing on it (the "fur") into wavy lines, and since it is fixed to the screen it moved over them with the eye.

- **Fix** (`HEAT.edge`, `dipAt()`): the bending begins 1 degree below the Sun's edge and is whole from 12 degrees below it. The
  edge, the sky and what stands on the edge are not bent; the ground under the craft shimmers as before.
- Cost: one more normalize and dot a pixel of the pass. Not timed again.
- Checked in stills of the UFO approach: the edge is a smooth line again, the far arches are straight, the ground still moves.
  Not checked: in motion, on the tablet.

## The fur on the edge, read from a skyline

Bert: with Fur up, low and tilted, the vertical fur on the far edge "deforms weirdly" as he moves. It was not the shimmer (now
off as the page starts, `options.shimmer` 0, until he has looked). Reproduced with six stills half a second apart, flying the UFO
at 8,000 km: the fur on the edge was other fur in every still.

- **Cause**: it was read at the edge itself, the place where each ray passes nearest the Sun. That place runs over the ground as
  fast as the eye flies, 6,800 km/s there, a dozen strands in half a second.
- **Fix** (`skylineFor()` in `surface.js`): the fur on the edge is read from the edge turned a quarter round the line from the
  Sun's middle to the eye. It does not change as the eye flies straight at it, as a real skyline hardly does (it is the tallest of
  all the fur along the ray), and is as wide on the screen as before. Flying sideways it slides, slower from near than the ground
  does. Chosen, not physical.
- Not changed: the fur seen from above, on the disc, which was always fixed to the ground. The two no longer meet strand for strand
  at the edge.
- Cost: one cross product a pixel of the edge. Fur itself still costs what it did (30 to 23 pictures a second on the tablet).
- Measured on a quiet horizon, six stills half a second apart at 6,800 km/s, likeness of the fur from one still to the next
  (1 is the same, letting it slide sideways): ahead .56 before and .88 after, to the left .49 and .71, to the right .57 and .63.
  Straight ahead the same strands now stay; to the sides they still change faster than they slide. Not checked: the tablet.
- **Up and down** (Bert: "horizontal moves are fixed but fur still moves when I go up down"): the skyline lay as far from the
  eye's line to the middle as the edge does, which grows with height, so the fur slid as the eye climbed. It now lies at one
  distance whatever the height (`FUR.skyline`, .18 radii, where the edge is from 11,500 km up). From lower the strands on the edge
  are a little thinner than true, from higher wider. Measured climbing from 9,100 to 12,300 km, six stills .15 s apart: likeness
  from one still to the next .54 before, .69 after; in the stills the same strands stay. Not checked: the tablet.

## The halo on the edge, and the relief that travels with the camera

- **The halo** Bert could not find a slider for is the fringe of glowing gas on the edge (`FRINGE`), not the haze and not the post
  glow: with Haze and Glow both at 0 the band over the edge was still there (stills at 8,000 km). From low down it fills the sky
  from the edge up to eye level, where it ends. Two sliders in the Sun panel: "Glow on the edge" (`uFringe`, 0 to 2) and "Glow on
  the edge: height" (`uFringeHigh`, .25 to 2). At 1 and 1 the picture is the same to the pixel.
- **"The boiling surface effect moves around the camera"**, not changed yet. Measured: the ground pattern itself is fixed to the
  ground (two stills 3,160 km apart at the same moment: it moves 100 to 130 pixels down the picture, with the relief on or off).
  What travels with the camera is where the relief works: its shift is scaled by `search`, which goes from whole to none between 28
  and 90 km a pixel (7,400 to 23,700 km from the eye on the tablet with the UFO's lens), and is held back within about 22 degrees
  of straight down. So ground coming nearer is pushed sideways as it comes: 6 to 8 pixels of those 100. Letting the relief reach
  much further (150 to 450 km a pixel) costs 10 % at a tilt of 55 degrees and 15 to 18 % at 84 (software renderer, 8,000 km up).
  Bert's call, once he has seen whether "Relief" at 0 makes it go away.

## Circles in front of the camera: the relief's steps

Bert: "sort of circles in front of camera ... the print of a distance lod", "or print of steps", "moving make them visible". Two
were found in the relief search of `heatAt()`, both circles round the place under the eye, so fixed to the camera:

- **The number of looks along a ray** is a whole number that grows with the slant (1 to 7). The looks were spread evenly, so where
  the number changed they all moved at once. Now they stand one stride apart from the top down, with the last on the ground: as
  the slant grows one more comes in at the bottom and the rest keep their places.
- **Where the wide cells are read anew** (a slant of more than 7 strides) instead of from their slope: a jump of up to 93 of 255 in
  the still, right on that circle. Now a share of each between 5 and 7 strides.
- Cost: none measured (160 and 161 ms a picture before and after, looking down at 35 degrees from 8,000 km, software renderer).
  Tests: 12 pass.
- Tried and dropped: starting each pixel's looks at its own height (it printed a hatch over the ground), and 12 looks instead of 7
  (the terraces far off changed shape, they did not go).
- **Still there**: far off, where the slant is long, 7 looks are far apart and the ground shows fine terraces that follow the
  camera. Not in motion checked, nor on the tablet.

## Gas that leaks falls

Bert, from the tablet: the ribbon effect of the veils is cool, but all arches bank and roll too much; "the leak moves rotate where
they should stay vertical", "once it leaks it should fall".

- **Cause** (`veils.js`): a veil hung across its line all the way down, not towards the Sun. On a leg or a column that is sideways,
  and as the veil wound round a column or swung as a curtain, its leaks turned with it.
- **Fix** (`FALLS`, `uFalls`): off its line a veil still hangs as a ribbon; further down it turns straight down, wholly so at its
  lower edge when the value is 1. It starts at .7. Slider "Leaks fall straight" in the Sun panel, 0 to 1; at 0 as before. The
  eruptions share it.
- Also damped by it: the curtain swing of the lower edge, by as much. A column's veils are a little narrower.
- Checked in stills of one moment with only the value changed (Under the arches, Across the southern belt; 0, .7 and 1): under
  leaning arches the drips hang straight down as a comb, no streaks. Tests: 12 pass. Not checked: in motion, the tablet, the cost
  (one mix and one normalize a corner of a veil; not timed).
- Not changed: how the veils wind round a column and unwind as it leans over, and the veil that turns over when seen edge on.

## Arches spat out: clot, burp, landing

Bert: "a more spit and land like effect with a lighting burp". Only the plumes of the kind `arch` (4 in 10); columns and those
that lean over are as they were. What the Sun does, from the papers (25 and 26 December): surges shoot out at up to 200 km/s for
10 to 20 minutes and begin with a bright point that lasts a minute; flare loops fill from their feet at 139 km/s on average, 400 at
most; what fell back on 7 June 2011 hit at 300 to 450 km/s and flashed for 1 to 5 minutes; rain that lands throws hot gas back up.

- **The line stands from the start** (`arch-life.js`): an arch no longer grows from its middle while its gas runs along it. Its
  line is on both feet at once (`reach` 1), and it is wholly there after 3 % of its rise (`BLAST.out`), not a quarter. Speeds are
  unchanged: fast at the feet, slow over the top (`BLAST.slows`), 150 to 310 km/s on average for a middle arch.
- **A clot, not a hose** (`arches.js`, `BLAST.tail`, `nose`): behind the head 30 % of the gas is left, and the veil hangs whole
  only a little behind the head, so it flies as a drop.
- **The burp** (`BURP`): the launch foot flashes, and a thin thread flickers along the whole line ahead of the gas until the head
  has come 15 % of the way. Chosen for the look, as lightning; what is real in it is that the heat runs down the field far faster
  than the gas.
- **The landing** (`IMPACT`, `BLAST.splash`): the other foot flashes as the head comes down, then a splash runs back and fills the
  arch, which then stands as before.
- **The ground** (`BURSTS`): lights up for 8 in 10 launches (was 5) and 7 in 10 landings (was 3.5), where one of its 8 places is free.
- Cost: none measured. Six stills each of the same moments, software renderer: 151 to 161 ms a picture before, 155 to 163 after.
  No new texel and no new lookup: all from `front` and `back`, which were already there.
- Checked: one throw followed in 12 stills from the side (thread, clot leaving, over the top, landing flash, splash back), with
  "Gas dark before the Sun" at 0 and the other plumes hidden. Tests: 12 pass; the one for coming and going softly now lets an
  arch be there within a few pictures.
- Not checked: in motion, the tablet, many at once. Before the disc, with "Gas dark before the Sun" at 1, the flashes lose 85 % of
  their light as all gas does. The old arch that swelled from its middle is gone, not behind a slider.
- Left out for now: the long arches from region to region (`LONGEST`), to test one thing at a time.

## No two throws alike, and lava drops in the leaks

Bert: "Very cool. We should maybe randomize them more", and before that "leak drift can look more lava like".

- **Each throw has its own force** (`arch-life.js` `BLAST.force`, .15 to 1, drawn as it is born; `arches.js` `BLAST.clot`, `hard`,
  `BURP.bolt.from`): a weak one is a short clot (13 % of the arch) with dim flashes and no lightning, a hard one a long clot
  (32 %) with bright flashes and lightning. About 3 throws in 10 have no lightning.
- **Its own height and pace**: from the same feet a throw goes .75 to 1.3 times as high as the arch stands (`SWELLS.varies`), and
  slows over its top by .5 to .85 (`BLAST.slows`, was .7 for all). How long it takes and from which foot were already drawn.
- The force goes to the shader in the number that said "this is an arch" (0 for other plumes): no new texel.
- Taken out: the line that let an arch swell from its middle, which nothing reaches any more.
- **Lava drops** (`veils.js` `DRIP`, `DROPS`, `uDrops`): down the middle of each strand that leaks, drops run: more gas and more
  heat, slow at first and then drawn out, as the square root of how far down they are. Neighbouring strands are out of step. The
  strands themselves sink as before. Slider "Lava drops in the leaks", 0 to 1.5, at .7; at 0 the leaks are as before. The
  eruptions share it. Real rain: a dense head that falls fastest and a long warm tail, .2 to 2 thousand km wide (part 3).
- Tried and dropped: thinning the strand between drops (it cut the long drips to stubs), and drops as wide as the strand
  (blocks with zigzag edges).
- Cost: no new lookup. Timed with the first version of the drops: 160 to 170 ms a picture against 155 to 163 before, within the
  7 % from one run to the next. The last version was not timed again.
- Checked: one standing arch from near at the same moment without and with drops (at 1): bright beads at the lower ends of the
  strands, which change from still to still. Tests: 12 pass, with one more check: no two throws have the same force.
- Not checked: in motion, the tablet, how different many throws look side by side.

## Leaks that are not all alike

Bert, from the tablet: "leaks are too equally distributed", "they are all same size also and disappear at same time".

- **Causes** (`veils.js`): the strands came from one noise of one grain, so they stood at even gaps; one rule cut them all, so
  they ended at one length; and what put the drops of two strands out of step was the strand's own gas, which is about the same
  in the middle of every strand, so they fell in step and ended together.
- **Fix** (`UNEVEN`, `GAS.wanders`): the noise of the knots along the line, which was already read, now says how much leaks under
  it. Under a knot strands hang far and carry few, long, fast drops; between knots they are stubs with many small ones; and it
  puts strands up to 6 drops out of step. The folding gas pushes the strands 2.5 times as far along the line (`wanders` .05, was
  .02), so their gaps are uneven. No new lookup.
- With "Lava drops in the leaks" at 0 the strands are no longer exactly as before: their lengths and gaps are uneven there too.
- Cost: none measured (175 to 177 ms a picture before, 175 to 180 after, three stills each, software renderer).
- Checked in stills of the same moments before and after (Under the arches): the comb under the leaning arches has long strands,
  stubs and bare stretches where it was even. Tests: 12 pass. Not checked: in motion, the tablet, whether drops still end together.

## Arches off their grid, and thrown anew each time

Bert: "Are the arches and jets evenly distributed on the Sun with defined zones? If so we should add randomness", then "even in
active regions randomize them more ... some that are beautiful but very repetitive".

- **What was even** (read in `arches.js`, `regions.js`): 12 regions from a table, the same on every load; round each leading spot
  5 rings of 11 feet at even angles; 110 lone arches on an even spiral over the ball; a jet on every second arch, each on its own
  fixed period. And each place gave the same line again every 30 to 60 minutes of the Sun: only its kind, force and height changed.
- **Feet** (`FEET.strays`): each is off its place by up to half the gap to the next on its ring and a quarter of its ring's
  distance. 423 arches came of it in one load, where there were 435: the count changes a little from load to load.
- **Lone arches** (`QUIET.strays`): each up to .25 radians off the spiral either way, where they are .34 apart.
- **Jets** (`JETS.picks`, `fires`, `GOLDEN`): on half of the arches, chosen by their seed and no longer every second one, and each
  fires in 6 of 10 of its turns, in an order that never repeats.
- **Thrown anew** (`arch-life.js` `THROWS`; `arches.js` `lineAt`, `farFoot`): each time a plume comes up, its way to its other foot
  is turned by up to .7 radians either way, that foot is .65 to 1.35 times as far, and it leans aside by up to half its height.
  One more texel a plume in the table of lives (7 instead of 6); no lookup more in the picture. The ground lights up where the
  foot now is. Chosen for variety, not real: a turned arch no longer runs along the field it was traced on.
- Not changed: where the 12 regions are. The page's named places and the tests point at them: Bert's call.
- Checked in stills, before and after: the great spots from above, and Under the arches (arcs of other sizes and ways, the largest
  1.35 times as wide and higher than before). Tests: 12 pass, three runs in a row, with one more check on where the other foot is.
  Cost: none measured (160 ms a picture against 175 to 180; 290 against 329 over the spots; one still each, software renderer).
- Not checked: in motion, the tablet, whether the larger arcs bring back arches that read as straight lines from near a foot.
