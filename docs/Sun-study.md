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

**Fluid:** not for the surface. Ours is a flat flame, not a ball. It stays an option for one eruption seen from near.

## Batches

1. Boiling surface, darker edge, sunspots
2. Arches in 3D on the magnets
3. Corona, flares, ripples, plasma rain
4. The UFO flies through the arches

**Tablet:** 30 FPS on the Galaxy Tab A9 at Auto. The boiling is the risk, so it is drawn once a frame into a small tile that the whole ball shares.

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
- **The boiling** (`convection.js`): one picture of 512 pixels a frame, which repeats. Each cell is born small between the others, swells, pushes and is swallowed, so nothing jumps. The green channel holds larger cells, 15 times slower.
- **The surface** (`surface.js`): that picture at three sizes (1,250, 7,000 and 31,000 km), clouds that hide the repeats, dark ribbons, a darker edge and a fringe of glowing gas. The ball is worked out for each pixel, so its edge is round from anywhere.
- **The magnets** (`regions.js`): eight regions of three charges, placed as on the real Sun: two belts, the leading spot nearer the equator, north and south turned round. They make the spots and comb the gas.
- **Not true:** the regions never move or age, and the Sun does not turn yet. The look mixes light we see (cells, spots) with ultraviolet (colours, net, ribbons).
