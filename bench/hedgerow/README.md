# Hedgerow B01

This study now opens in [Scatter Studio](../scatter/README.md). The measurements below describe the original study.

Open /bench/hedgerow/ with the kit dev server or run `node scripts/build-meadow.mjs --hedgerow` to make dist/meadow-offline/Hedgerow-B01.html. The single file works offline with WebGL 2.

## Inspection

Start with Dog rose and select Sprig. Try Hawthorn under Backlight, then Firethorn. Switch to Boxwood for a clipped hedge. Corner wraps the plants around a turn. Save and Load keep the species, form, seed, view and the kit boundary layout in a JSON preset. Only import files produced by this study. These are deterministic recipes. The scene regenerates the plants on load.

Auto uses projected height in CSS pixels. Fine gives the highest priority bush full leaves and spends the closest detail around the inspection sprig. Field uses folded sprays. Far uses coarse lobes with small coloured accents. A maximum of ten visible shrubs receive upgrades, including at most one Fine. The other shrubs keep Far geometry. The PBR switch is available with Fine. The first request for a new level generates geometry and may briefly stall on mobile. Transitions are discrete.

## Ownership

The study consumes the Trees hawthorn profile and its leavedTreeGeometry. It keeps the skeleton and uses the kit card centres as shoot anchors. The clipped form redistributes those anchors over the exposed surfaces. Boundaries owns the route schema, dimensions and spacing. Botany owns the mesh preparation, tissue material, WeedsJS transmission, light presets and shared studio CSS. No plant image, external model or new dependency is required.

For a scene test, call createStand from stand.js with kind, seed, clipped, plan and an optional sampleGround(x,z). Pass a kit boundary layout containing hedge runs, or an empty layout for a specimen at the origin. Add the returned group to the scene and keep its transform at identity. Call setDetail(true) for the Fine optics, setWind(environment.wind, elapsedSeconds) for motion and update(camera, viewportHeightCSS, 'auto') on camera changes. A true return from update indicates changed batches. Call dispose on tile removal. Use one stand per local tile. This bench does not replace production hedges or supply collision.

## Tablet check

Select ×100, Auto and Breeze to measure continuous frame rate. Compare with Hedge and Sprig, then orbit and pinch to cross the quality thresholds. With Breeze off the studio redraws on demand. Shadows are cached while the breeze moves. The FPS readout is a one-second average. The 30 FPS Galaxy Tab A9 target awaits a device run.

At 980 × 590 in Chromium software WebGL with seed 041 the single Dog rose used 39,211 triangles and one plant colour draw. A Firethorn hedge used 84,365 triangles and two draws for ten plants. The 100-plant Boxwood view used 65,300 triangles and two draws. The counters exclude the shadow pass and ground. The two variants share geometry within each level, with position-based variation in tint and wild form.

Run `node --test tests/vegetation/hedgerow.test.js tests/vegetation/botany.test.js tests/trees/*.test.js tests/boundaries/*.test.js tests/isolation/*.test.js` from the kit root.
