// The inside of the hollow Moon round its core: hull, truss, towers, strings and the plate of the lift, in one scene.
import {Color, CubeCamera, Matrix4, Quaternion, Vector3, Group, HalfFloatType, HemisphereLight, LinearMipmapLinearFilter, MathUtils, WebGLCubeRenderTarget} from 'three';
import {syncLighting} from '../../src/core/lighting.js';
import {createLightRig} from '../../src/lighting/rig.js';
import {createTychoBeam} from './beam.js';
import {createCeiling, plateGap} from './ceiling.js';
import {createCore} from './core.js';
import {ANCHORS, createNearest, createStrands, HIT, HULL, sideways} from './layout.js';
import {TOWER_HEAD} from './power-parts.js';
import {createNearModules, createNearSteelMaterial, createSocketSteel} from './near-steel.js';
import {createBeams, createSkeleton, METRE} from './skeleton.js';
import {createBeamMesh, createHull, createSteelLight, LAMPS, PAINT, RINGS, SHADOWS, SMOOTH_SHADOW} from './steel.js';
import {createStrings} from './strings.js';
import {createTowers} from './towers.js';

const GLOW = {sun: 0xffdca8, haze: [0x04060c, 0x070d1a]};   // haze: at night, in full sunlight
// The core as a lamp: the plasma, a ball of this radius (units) that shows this radiance at level 1, so its strength as a point
// light follows: pi x radius2 x radiance. level: from the end of the night to full sunlight. It holds what every
// strike once added to the lamp for the whole Moon, a third more on average: the arcs now light only what is near them.
const LAMP = {color: 0xb9ccff, radiance: 1.6, radius: 1.6, level: [.75, 2]};
// Arcs and the pools they light on the metal are lamps too: how many of them the steel reads at once, those that
// count most at the eye. best: at the quality steps above the share `from`.
const ARC_LIGHTS = {auto: 4, best: 8, from: .4};
const HULL_RETURNS = .45;   // share of the light that the hull sends back, bare plates and rust together
const BOUNCE = HULL_RETURNS / (1 - HULL_RETURNS);   // a closed sphere: light sent back, over and over, per light that reaches the hull
const SUN_LEVEL = 1.4;
// The shadow of the lamp, in the kit's light shadows. The lamp is wide: only what stands close to a wall leaves a shadow
// on it, and a soft one. So its tiles are small and their texels as wide as that softness. For the same reason one
// girder of a truss hardly darkens the next: depthBias is large, the steel within some 3 texels behind the first is lit.
// strength: a rib is a lattice, about half of it is steel.
const SHADOW = {casters: SHADOWS, smooth: SMOOTH_SHADOW, resolution: 128, range: HULL * 1.2, softness: 1, strength: .5, normalOffset: .5, depthBias: 3};
const FAR_PICTURE = {size: 192, near: 1.5, far: HULL * 1.2, power: .05};    // drawn again when the light has changed this much
const ROOM_PICTURE = {size: 96};            // the same view for the steel to mirror: only light that looks the same from everywhere
// Modules near the eye, as real steel: {detail, most: how many, range: in units}.
const NEAR = {
  rib: [{detail: 'full', most: 3, range: .8}, {detail: 'joints', most: 14, range: 2.4}],
  tower: [{detail: 'full', most: 1, range: .8}, {detail: 'joints', most: 3, range: 2.6}],
  cradle: [{detail: 'joints', most: 6, range: .6}, {detail: 'plain', most: 40, range: 2.2}],
};
const SOCKETS = [{most: 16, range: 1.3}];
const AGED = {rust: .36, wear: .8, dirt: .5};
const NEAR_SHARE = [.55, 1];                // of those ranges, at the lowest and at the best quality
const NEAR_EVERY = 4;                      // frames between two looks at which modules are near
const CAGE_SPARKS = 90;                    // that rain down when a tower strikes the cage
const NOTE_RING = 2.2, OPEN = {linne: 0, shackleton: .05, tsiolkovskiy: .5};

export function createVoid({renderer, scene}) {
  const group = new Group(), rig = createLightRig({capacity: LAMPS, shadows: {renderer, ...SHADOW}}), light = createSteelLight(rig), pixel = {value: .001};
  const skeleton = createSkeleton(), {beams, ranges} = createBeams(skeleton), strands = createStrands();
  const steel = createBeamMesh(beams, light, pixel, 2 / SHADOW.resolution), strings = createStrings(strands, light, pixel);
  const beam = createTychoBeam();
  let beamOn = false;
  beam.mesh.visible = false;
  const paint = name => new Color(PAINT[name]), fades = {cradle: {value: 1}};
  const solid = createNearSteelMaterial(light, {base: paint('chord'), lace: paint('lace'), lamps: 1, finish: AGED});
  const slim = Object.fromEntries(Object.entries(fades).map(([name, fade]) => [name, createNearSteelMaterial(light, {base: paint(name), fade, finish: AGED})]));
  const near = Object.fromEntries(Object.entries(NEAR).map(([name, tiers]) => {
    const {first, count} = ranges[name];
    return [name, createNearModules({...skeleton[name], tiers, material: slim[name] ?? solid, onChange: slim[name] ? null : (index, shown) => steel.show(first + index * count, count, !shown)})];
  }));
  // A socket at both ends of every string, its pin on the steel.
  const ways = new Vector3(1, 0, 0), metres = new Vector3().setScalar(METRE);
  near.sockets = createNearModules({
    geometry: createSocketSteel(strands[0].radius / METRE), material: solid, tiers: SOCKETS,
    matrices: strands.flatMap(({a, b}) => [[a, b], [b, a]].map(([end, other]) => new Matrix4().compose(end, new Quaternion().setFromUnitVectors(ways, end.clone().sub(other).normalize()), metres))),
  });
  // What the metal mirrors of the far structure is one still picture. Only the rings and arcs are drawn anew.
  const picture = new WebGLCubeRenderTarget(FAR_PICTURE.size, {type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter});
  const eye = new CubeCamera(FAR_PICTURE.near, FAR_PICTURE.far, picture);
  // A plate that shines toward the centre does not shine toward a tower. So the steel mirrors a second picture, taken
  // with the core's own mirror image off: paint, rust, lamps and glows, which look the same from any place.
  const room = new WebGLCubeRenderTarget(ROOM_PICTURE.size, {type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter});
  const roomEye = new CubeCamera(FAR_PICTURE.near, FAR_PICTURE.far, room), shine = new Color();
  const core = createCore({renderer, scene, light, backdrop: {texture: picture.texture, show: on => { for (const part of structure) part.visible = on && (part !== beam.mesh || beamOn); }}});
  if (core.axes.length !== RINGS) throw new RangeError(`The steel takes the shadow of ${RINGS} rings, the core turns ${core.axes.length}`);
  light.uRings.value = core.axes;
  const hull = createHull(light), ceiling = createCeiling(light);
  // One lamp for everything: the kit's rig gives it to the steel shaders, Three to its own materials.
  const lamp = core.lamp, bounce = new HemisphereLight();
  rig.add(lamp, {shadow: true, keep: true});
  lamp.color.set(LAMP.color);
  bounce.color.set(LAMP.color);
  bounce.groundColor.set(LAMP.color);
  const towers = createTowers(light, skeleton.tower.matrices, {onLand: core.land, onSnap: core.snap, onTouch: core.touchFromTower});
  for (const arc of [...core.pools, ...towers.lights]) rig.add(arc, {air: 0});
  // Drawn with the core, so that the metal mirrors them as they move.
  core.group.add(towers.arcs.mesh);
  const structure = [steel.mesh, ...Object.values(near).flatMap(({meshes}) => meshes), hull.mesh, ceiling.group, strings.mesh, strings.current.mesh, towers.group, towers.streamers.mesh, beam.mesh];
  const flickering = [towers.group, towers.streamers.mesh, strings.current.mesh];
  group.add(...structure, bounce);
  scene.add(group);
  // The lamp never moves and what stands between it and the walls stands still: its shadow is drawn once, now, while
  // every beam is still a line.
  rig.update();
  rig.renderShadows(scene);
  const haze = GLOW.haze.map(value => new Color(value));
  // The heads of the towers, for a pilot.
  const heads = ANCHORS.flatMap(up => {
    const [one, two] = sideways(up), at = ([off, turn, down]) => up.clone().multiplyScalar(HULL - down).addScaledVector(one, off * Math.cos(turn)).addScaledVector(two, off * Math.sin(turn));
    return TOWER_HEAD.map(([a, b, radius]) => ({a: at(a), b: at(b), radius}));
  });
  const nearest = createNearest([...strands, ...beams, ...heads], plateGap, core.hoops);
  const ahead = new Vector3(), falling = new Vector3();
  const focus = new Vector3();
  let pictured = -1, frame = 0, arcLights = ARC_LIGHTS.auto;
  return {
    core, strings, towers, beam, near, ceiling, options: core.options,
    // The beam that shone through Tycho while it was open, and its light on the steel. Off: the core lights this place.
    get beamOn() { return beamOn; },
    set beamOn(on) { beamOn = beam.mesh.visible = on; },
    nearest,
    counts: {beams: beams.length, strings: strands.length},
    pluck(bundle) { strings.pluck(bundle); },
    // A craft ran into something: hit: nearest.hit; point: where; strength: 0 to 1. A string sounds, the metal rings.
    struck(hit, point, strength) {
      if (hit >= 0 && hit < strands.length) strings.pluck(strands[hit].bundle);
      else if (hit === HIT.metal) core.land(point, strength);
    },
    // share: of the best quality, 0 to 1.
    detail(share) {
      for (const field of Object.values(near)) field.share = MathUtils.lerp(...NEAR_SHARE, share);
      arcLights = share > ARC_LIGHTS.from ? ARC_LIGHTS.best : ARC_LIGHTS.auto;
    },
    // half: tangent of half the lens; height: of the picture, in pixels.
    lens(half, height) { pixel.value = 2 * half / height; },
    // craft: where one flies, or null.
    update(dt, camera, craft = null) {
      const {power} = core.options;
      if (frame++ % NEAR_EVERY === 0) {
        camera.getWorldDirection(ahead);
        for (const field of [...Object.values(near), towers.heads]) field.update(camera.position, ahead);
        for (const name in fades) fades[name].value = near[name].reach;
      }
      light.uTime.value += dt;
      const radiance = LAMP.radiance * MathUtils.lerp(...LAMP.level, power);
      light.uCoreLight.value.set(LAMP.color).multiplyScalar(radiance);
      lamp.intensity = Math.PI * LAMP.radius ** 2 * radiance;
      // What reaches the hull comes back from all of it at once: the same light everywhere, from every side.
      bounce.intensity = lamp.intensity / HULL ** 2 * BOUNCE;
      syncLighting(light, {hemi: bounce});
      rig.update(focus.copy(camera.position), 1 + arcLights);
      light.uSunLight.value.set(GLOW.sun).multiplyScalar(beamOn ? SUN_LEVEL * power : 0);
      light.uHaze.value.lerpColors(haze[0], haze[1], power);
      hull.open.set(power, OPEN.linne, OPEN.shackleton, OPEN.tsiolkovskiy);
      strings.update(dt, power, bundle => core.note(ANCHORS[bundle], NOTE_RING));
      towers.update(dt, power, camera.position, point => { core.sparks.burst(point, falling.copy(point).normalize().negate(), {count: CAGE_SPARKS, speed: .35, spread: 1, seconds: 2.6}); });
      if (beamOn) beam.update(dt, power, camera.position);
      core.update(dt, camera);
    },
    reflect() {
      if (Math.abs(core.options.power - pictured) > FAR_PICTURE.power) {
        pictured = core.options.power;
        core.group.visible = false;
        const wide = pixel.value;
        pixel.value = 2 / FAR_PICTURE.size;
        // An arc caught in a still picture would shine on for ever: the lamp alone lights these two.
        rig.update(focus, 1);
        // The steel cannot read its picture while it is drawn.
        light.uRoom.value = null;
        eye.update(renderer, scene);
        shine.copy(light.uCoreLight.value);
        light.uCoreLight.value.setScalar(0);
        pixel.value = 2 / ROOM_PICTURE.size;
        // What flickers stays out: a corona caught in a still picture would shine on for ever.
        for (const part of flickering) part.visible = false;
        roomEye.update(renderer, scene);
        for (const part of flickering) part.visible = true;
        light.uCoreLight.value.copy(shine);
        light.uRoom.value = room.texture;
        pixel.value = wide;
        core.group.visible = true;
        rig.update(focus, 1 + arcLights);
      }
      core.reflect();
    },
    dispose() {
      core.dispose();
      rig.dispose();
      for (const part of [strings, towers, beam, ceiling, picture, room, solid, ...Object.values(slim), ...Object.values(near)]) part.dispose();
      for (const mesh of [steel.mesh, hull.mesh]) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.customDepthMaterial?.dispose(); }
      group.removeFromParent();
    },
  };
}
