// Dense grass that follows the camera. The blades stand in repeated tiles, one draw call per ring, and read the ground
// (height, blade length, cover, dryness) from two small textures that travel with the viewer: WeedsJS turf (./weedsjs/).
// This file gives it the kit's lifecycle: the shared environment's wind, a density share and the usual update(dt).
import * as THREE from 'three';
import {createTurf, turfRings} from './weedsjs/turf.js';
import {addLightSlot} from '../core/light-slots.js';
import {grassBacklight, GRASS_VIEW_DEFAULTS} from './grass.js';
import {groundScatterLayer} from './ground-scatter.js';
import {createGrassContact, GRASS_CONTACT_GLSL, FLATTEN_FULL, FLATTEN_ANGLE} from './grass-contact.js';

const BREEZE_PER_WIND = .085;   // lean of the turf per m/s of wind: the bench's 6 m/s gives its own default breeze
const MAX_BREEZE = 1.2;         // past this the blades would fold under the ground
const NEAR_HOLD = .35;          // a density under 1 thins the farthest ring by its full share, the nearest by the share to this power
// The clump grass's light through the blade, on the turf's own blade normal turned toward the viewer.
const BACKLIGHT = {key: 'grass-backlight', declarations: 'uniform float grassTransmission;',
  directionalLit: grassBacklight('faceforward(normalize(vTurfFace), -geometryViewDir, vTurfFace)', 'vTurfTip')};
// The clump grass's contact, as the angle (rad) a blade of the turf is pressed down and the way it lies.
const PRESS = `${GRASS_CONTACT_GLSL}
float turfPress(vec2 root,out vec2 lean){return ${FLATTEN_ANGLE}*smoothstep(0.,${FLATTEN_FULL},grassContactAt(root,lean));}`;
const TINT = `uniform vec3 grassFresh,grassDry;
vec3 turfColour(vec2 p,float dry){return mix(grassFresh,grassDry,dry);}`;

// density: share of the blades drawn, 0 to 1, far rings thinned first (a host's quality level, see turf-quality.js). horizonCulling: leave out the tiles behind a rise of the ground.
export const GRASS_TURF_DEFAULTS = Object.freeze({density: 1, horizonCulling: true});

// sample(x, z, out) fills out.y (ground height, m), out.grow (blade length, 0 to 1), out.cover (share of blades that stand)
// and out.dry; all but the height default to a lush lawn. color / dryColor tint the lush and the dry blades; a host whose
// ground has its own colours passes `colour` (GLSL `vec3 turfColour(vec2 p, float dry)`, linear) and its `uniforms` instead.
// Contact: contactTracks is a host's track mask (core/track-mask.js), which it paints itself with followTracks; without one,
// addSweep lays the blades on a mask of the turf's own over contactArea = {origin: [x, z], size: [w, d]} (m).
// quality: optional createGrassTurfQuality() kept by the host across rebuilds. Pass the animation timestamp to update.
// scatter: {layers, reach, tile, seed, lod} strews plants, litter and stones on the same ground (ground-scatter.js); the sample
// then also fills out.scatter, the four shares those layers grow by.
// clumping (0 to 1) gathers the blades into clumps clumpSize m apart. The other options are the turf's own: height, width (m),
// rings, windows, ceiling (m), seed, ear, castShadow, receiveShadow.
export function createGrassTurf({scene, quality, color, dryColor, contactTracks, followTracks = false, contactArea, scatter, ...turf}) {
  const tinted = color !== undefined || dryColor !== undefined;
  if (tinted && turf.colour) throw Error('Grass turf takes color and dryColor, or a colour function, not both');
  const rings = turf.rings ?? turfRings;
  const contact = createGrassContact({contactTracks, followTracks, area: () => contactArea});
  const source = createTurf({
    ...turf,
    ...(tinted && {colour: TINT}),
    uniforms: {...turf.uniforms, ...contact.uniforms, ...(tinted && {
      grassFresh: {value: new THREE.Color(color ?? dryColor)}, grassDry: {value: new THREE.Color(dryColor ?? color)}})},
    press: PRESS,
    ...(scatter && {layers: [groundScatterLayer(scatter)]}),
    // The turf's own light through the blade rewrites the light loop, which the kit's light slots own (core/light-slots.js):
    // the blade hands over its normal instead (facing) and the light comes through a slot.
    translucency: 0,
    facing: true,
  });
  const transmission = {value: 0};
  for (const mesh of source.rings) addLightSlot(mesh.material, {...BACKLIGHT, uniforms: {grassTransmission: transmission}});
  scene.add(source.group);
  // Before the ground (render order 0), nearest ring first: the blades then hide the ground under them and the rings behind
  // them from the fragment shaders, and a ground material costs more than a blade.
  source.rings.forEach((mesh, ring) => { mesh.renderOrder = ring - rings.length; });
  // Adding a separate outer band must leave the inner rings unchanged at every quality level.
  const baseRings = rings.filter(ring => ring.from === undefined).length;
  const bladeIndices = rings.map(ring => (2 * ring.parts - 1) * 3);
  const whole = source.rings.map(mesh => mesh.geometry.index.count);
  const drawn = whole.map((count, ring) => count / bladeIndices[ring]);   // blades of one tile
  // tiles, blades: drawn at the last update. hidden: tiles left out behind a rise of the ground. activeSweeps: still fading.
  const wind = new THREE.Vector2(), breeze = {x: 0, z: 0}, stats = {tiles: 0, blades: 0, hidden: 0, activeSweeps: 0};
  let seconds = 0, share = 1, heldEnvironment = null;

  function setDensity(next) {
    share = next;
    source.rings.forEach((mesh, ring) => {
      // Thin blades are missed least far away, where they are under a pixel wide.
      const hold = baseRings > 1 ? THREE.MathUtils.lerp(NEAR_HOLD, 1, Math.min(1, ring / (baseRings - 1))) : 1;
      drawn[ring] = Math.round(whole[ring] / bladeIndices[ring] * share ** hold);
      mesh.geometry.setDrawRange(0, drawn[ring] * bladeIndices[ring]);
    });
  }

  return {
    group: source.group,
    stats,
    // Optional shared environment (core/environment.js), held by reference; an `environment` passed to update() wins.
    setEnvironment(next) { heldEnvironment = next ?? null; },
    // The ground changed (height, cover): sample it again on the next update.
    refresh() { source.refresh(); },
    // Something passed through the turf from (fromX, fromZ) to (toX, toZ), radius m wide: the blades lie down and recover.
    addSweep(sweep) {
      if (!followTracks && !contactTracks && !contactArea) throw Error('Grass turf needs contactArea or contactTracks to take a sweep');
      contact.addSweep(sweep);
    },
    clear() { contact.clear(); },
    // Only `camera` is required. Wind comes from windX/windZ, else from the environment (update's, else the held one), else calm.
    // transmission: the light through the blades, recoverySeconds: of a sweep, both as for the clump grass.
    update(dt, {camera, now, environment = heldEnvironment, windX = environment?.wind.x ?? 0, windZ = environment?.wind.z ?? 0,
      transmission: through = GRASS_VIEW_DEFAULTS.transmission * (environment?.daylight ?? 1),
      density = GRASS_TURF_DEFAULTS.density, horizonCulling = GRASS_TURF_DEFAULTS.horizonCulling, recoverySeconds}) {
      if (!(density >= 0 && density <= 1)) throw RangeError(`Grass turf density must be 0 to 1, got ${density}`);
      // Share a single measured level between blade rings and ground scatter. Presets and manual density are ceilings.
      if (quality) {
        if (Number.isFinite(now)) quality.tick(now);
        density = Math.min(density, quality.density);
      }
      if (density !== share) setDensity(density);
      seconds += dt;
      contact.update(dt, recoverySeconds);
      stats.activeSweeps = contact.activeSweeps;
      transmission.value = through;
      wind.set(windX, windZ).multiplyScalar(BREEZE_PER_WIND).clampLength(0, MAX_BREEZE);
      breeze.x = wind.x;
      breeze.z = wind.y;
      source.horizon = horizonCulling;
      source.update(camera, seconds, breeze, density);
      stats.tiles = stats.blades = stats.hidden = 0;
      if (!source.group.visible) return;
      stats.hidden = source.hidden;
      for (let ring = 0; ring < source.rings.length; ring++) {
        stats.tiles += source.rings[ring].count;
        stats.blades += source.rings[ring].count * drawn[ring];
      }
    },
    dispose() { contact.dispose(); source.dispose(); },
  };
}
