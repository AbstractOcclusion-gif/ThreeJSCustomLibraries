# Scatter Studio S01

Open Scatter Studio from the bench, or visit `/bench/scatter/?family=diorama`. Run
`node scripts/build-scatter.mjs` to build `dist/Scatter-S01.html` for offline WebGL 2.
The offline showcase starts at Rose bank in Field. Try Berry bank, Flowers and Stones,
then use Backlight and Breeze to examine the leaves. Turntable gives a continuous FPS sample.

## Shared ownership

- `main.js`, `stage.js` and `panel.js` own the frame loop, renderer, camera, shared light rig and controls. Switching families disposes the previous object and keeps each family's recipe. An idle view stops requesting frames.
- `library.js` registers the families and validates version 1 of `three-kit/scatter`. Save writes the current recipe and look. Load also accepts the existing hedgerow and rock-group files. Settled poses load without a physics worker. Drop requests a new simulation.
- Botany, Hedgerow and Stone supply generators and family controls. Their old URLs open the corresponding Studio section. The diorama combines kit turf, the botanical library, a shrub stand and the saved basalt group. Production terrain and vegetation are unchanged.

## Shrub visibility

In Shrubs choose Boxwood, ×100, Auto and Turntable. Zoom into the row and orbit through it.
The stand uses a conservative frustum test for drawing. Detail ranking estimates the nearest
crowns on a 9 × 5 screen grid, weights the centre and retains a small preference for the
current tier. In a group a rear centre cannot take an upgrade. Up to ten shrubs get upgrades,
including one Fine in the ×100 view. Crown bounds approximate coverage and individual leaves
can still overlap. No depth readback is needed.

## Checks

Run from the kit root in Bash.

```sh
node --test bench/{scatter,rocks/study}/check.mjs tests/vegetation/*.test.js tests/{boundaries,trees,isolation}/*.test.js
```

At 1050 × 670 CSS pixels the Rose bank test in software Chromium reported eight colour
draws with 101,558 triangles in Field and 198,762 in Fine. These are submitted geometry
counts, including turf blades before shader rejection and excluding the shadow pass.
Check the 30 FPS target on the Galaxy Tab A9 with motion enabled.
