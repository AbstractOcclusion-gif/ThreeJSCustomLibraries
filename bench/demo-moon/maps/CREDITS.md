# Moon data

`moon.moonpack` is baked by `scripts/moon/relief.py`, `colour.py` and `pack.py`.

| Data | Source | Used copy | Terms |
|---|---|---|---|
| Relief, 64 pixels per degree (474 m at the equator), metres above 1,737.4 km | LROC WAC GLD100, NASA/GSFC/Arizona State University | 16-bit PNG tiles in [jaanga/moon](https://github.com/jaanga/moon) `heightmaps/64p`, converted by Jaanga from the LROC archive | LROC archive products are public domain with credit. Jaanga publishes its work under MIT. |
| Colour, 8192 × 4096 | LROC WAC colour, NASA/GSFC/Arizona State University, prepared by NASA's Scientific Visualization Studio | `moon_8k_color_brim16.jpg` in [jaanga/moon](https://github.com/jaanga/moon) `images` | NASA imagery, credit requested |
| Earth in the sky | `bench/demo-earth/maps` day map and clouds, reduced to 1024 × 512 | See `bench/demo-earth/maps/CREDITS.md` | As listed there |
| Soil and stones | [Gravelly Sand](https://polyhaven.com/a/gravelly_sand), [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02), Poly Haven | `assets/terrain`, packed by `scripts/moon/ground.py` | CC0 |
| Whale | [Killer Whale](https://sketchfab.com/3d-models/killer-whale-63b680d7e58f463a9868ed7bf163094a) by Abner Wu | `assets/killer-whale.glb`, file unchanged. Shown 1.8 times larger and moved by an added ragdoll. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| UFO, private builds only | [Bob Lazar UFO](https://sketchfab.com/3d-models/bob-lazar-ufo-75f488cec00e4dc88b7d6bc5867cdaef) by Batuhan13 | `private-assets/flyby/bob_lazar_ufo.glb`, not in the repository | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

NASA's own servers were not reachable from the workspace, so both lunar files come from a public copy. The relief was checked against known landing sites and crater positions, not against the original files.

Changes: relief is resampled to a cube sphere and stored with loss, typically 6 to 8 m. In the colour map the stretched contrast is reduced, and beyond about 50° of latitude it is replaced by its own local average, because the source contains sunlight and shadows there.
