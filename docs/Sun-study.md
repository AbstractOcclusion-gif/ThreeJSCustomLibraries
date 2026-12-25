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
