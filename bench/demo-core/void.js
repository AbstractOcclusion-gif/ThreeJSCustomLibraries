// The inside of the hollow Moon round its core: hull, truss, towers, strings and Tycho's light, in one scene.
import {Color, CubeCamera, Matrix4, Quaternion, Vector3, Group, HalfFloatType, LinearMipmapLinearFilter, MathUtils, WebGLCubeRenderTarget} from 'three';
import {createTychoBeam} from './beam.js';
import {createCore} from './core.js';
import {ANCHORS, createNearest, createStrands, HULL} from './layout.js';
import {createNearModules, createNearSteelMaterial, createSocketSteel} from './near-steel.js';
import {createBeams, createSkeleton, KIND, METRE} from './skeleton.js';
import {createBeamMesh, createHull, createSteelLight} from './steel.js';
import {createStrings} from './strings.js';
import {createTowers} from './towers.js';

const GLOW = {core: 0xb9ccff, sun: 0xffdca8, haze: [0x04060c, 0x070d1a]};   // haze: at night, in full sunlight
const LEVEL = {core: [.55, 1.5], flash: 1.6, fade: 4, sun: 1.4};
const FAR_PICTURE = {size: 192, near: 1.5, far: HULL * 1.2, power: .05};    // drawn again when the light has changed this much
// Modules near the eye, as real steel: {detail, most: how many, range: in units}.
const NEAR = {
  rib: [{detail: 'full', most: 3, range: .8}, {detail: 'joints', most: 14, range: 2.4}],
  tower: [{detail: 'full', most: 1, range: .8}, {detail: 'joints', most: 3, range: 2.6}],
  net: [{detail: 'joints', most: 5, range: .5}, {detail: 'plain', most: 44, range: 1.6}],
  cradle: [{detail: 'joints', most: 6, range: .6}, {detail: 'plain', most: 40, range: 2.2}],
};
const SOCKETS = [{most: 16, range: 1.3}];
const AGED = {rust: .36, wear: .8, dirt: .5}, BRIGHTER = 1.75;             // paint, dirt and rust darken a module: its own colour makes up for it, to match its far lines
const PAINT = {chord: 0x9b9894, lace: 0x7d7268, net: 0x646a76, cradle: 0x9a8d80, lamps: 1};
const NEAR_SHARE = [.55, 1];                // of those ranges, at the lowest and at the best quality
const NEAR_EVERY = 4;                      // frames between two looks at which modules are near
const NOTE_RING = 2.2, OPEN = {linne: 0, shackleton: .05, tsiolkovskiy: .5};

export function createVoid({renderer, scene}) {
  const group = new Group(), light = createSteelLight(), pixel = {value: .001};
  const skeleton = createSkeleton(), {beams, ranges} = createBeams(skeleton), strands = createStrands();
  const steel = createBeamMesh(beams, light, pixel), strings = createStrings(strands, light, pixel);
  const towers = createTowers(light, skeleton.tower.matrices), beam = createTychoBeam();
  const paint = name => new Color(PAINT[name]).multiplyScalar(BRIGHTER), fades = {net: {value: 1}, cradle: {value: 1}};
  const solid = createNearSteelMaterial(light, {base: paint('chord'), lace: paint('lace'), lamps: PAINT.lamps, finish: AGED});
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
  const core = createCore({renderer, scene, light, backdrop: {texture: picture.texture, show: on => { for (const part of structure) part.visible = on; for (const mesh of near.net.meshes) mesh.visible = on && netted; }}});
  const hull = createHull(light, core.axes);
  const structure = [steel.mesh, ...Object.entries(near).flatMap(([name, {meshes}]) => (name === 'net' ? [] : meshes)), hull.mesh, strings.mesh, towers.group, beam.mesh];
  group.add(...structure, ...near.net.meshes);
  scene.add(group);
  const haze = GLOW.haze.map(value => new Color(value));
  // With the web and without it: a pilot must not hit what is not there.
  const webbed = createNearest([...beams, ...strands]), bare = createNearest([...beams.filter(({kind}) => kind !== KIND.net), ...strands]);
  let netted = true;
  const ahead = new Vector3();
  let flash = 0, pictured = -1, frame = 0;
  return {
    core, strings, towers, beam, near, options: core.options,
    nearest: (p, out) => (netted ? webbed : bare)(p, out),
    // The fine web of girders over the faces of the skeleton.
    get web() { return netted; },
    set web(on) {
      netted = on;
      for (const mesh of near.net.meshes) mesh.visible = on;
      steel.limit(on ? beams.length : ranges.net.first);
      pictured = -1;
    },
    counts: {beams: beams.length, strings: strands.length},
    pluck(bundle) { strings.pluck(bundle); },
    // share: of the best quality, 0 to 1.
    detail(share) { for (const field of Object.values(near)) field.share = MathUtils.lerp(...NEAR_SHARE, share); },
    // half: tangent of half the lens; height: of the picture, in pixels.
    lens(half, height) { pixel.value = 2 * half / height; },
    update(dt, camera) {
      const {power} = core.options;
      if (frame++ % NEAR_EVERY === 0) {
        camera.getWorldDirection(ahead);
        for (const field of [...Object.values(near), towers.heads]) field.update(camera.position, ahead);
        for (const name in fades) fades[name].value = near[name].reach;
      }
      light.uTime.value += dt;
      flash *= Math.exp(-LEVEL.fade * dt);
      light.uCoreLight.value.set(GLOW.core).multiplyScalar(MathUtils.lerp(...LEVEL.core, power) + LEVEL.flash * flash);
      light.uSunLight.value.set(GLOW.sun).multiplyScalar(LEVEL.sun * power);
      light.uHaze.value.lerpColors(haze[0], haze[1], power);
      hull.open.set(power, OPEN.linne, OPEN.shackleton, OPEN.tsiolkovskiy);
      strings.update(dt, power, bundle => core.note(ANCHORS[bundle], NOTE_RING));
      towers.update(dt, power, () => { flash = 1; });
      beam.update(dt, power);
      core.update(dt, camera);
    },
    reflect() {
      if (Math.abs(core.options.power - pictured) > FAR_PICTURE.power) {
        pictured = core.options.power;
        core.group.visible = false;
        const wide = pixel.value;
        pixel.value = 2 / FAR_PICTURE.size;
        eye.update(renderer, scene);
        pixel.value = wide;
        core.group.visible = true;
      }
      core.reflect();
    },
    dispose() {
      core.dispose();
      for (const part of [strings, towers, beam, picture, solid, ...Object.values(slim), ...Object.values(near)]) part.dispose();
      for (const mesh of [steel.mesh, hull.mesh]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      group.removeFromParent();
    },
  };
}
