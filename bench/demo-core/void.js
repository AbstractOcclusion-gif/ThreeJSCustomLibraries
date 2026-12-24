// The inside of the hollow Moon round its core: hull, truss, towers, strings and Tycho's light, in one scene.
import {Color, CubeCamera, Group, HalfFloatType, LinearMipmapLinearFilter, MathUtils, WebGLCubeRenderTarget} from 'three';
import {createTychoBeam} from './beam.js';
import {createCore} from './core.js';
import {ANCHORS, createBeams, createNearest, createStrands, HULL} from './layout.js';
import {createBeamMesh, createHull, createSteelLight} from './steel.js';
import {createStrings} from './strings.js';
import {createTowers} from './towers.js';

const GLOW = {core: 0xb9ccff, sun: 0xffdca8, haze: [0x04060c, 0x070d1a]};   // haze: at night, in full sunlight
const LEVEL = {core: [.55, 1.5], flash: 1.6, fade: 4, sun: 1.4};
const FAR_PICTURE = {size: 192, near: 1.5, far: HULL * 1.2, power: .05};    // drawn again when the light has changed this much
const NOTE_RING = 2.2, OPEN = {linne: 0, shackleton: .05, tsiolkovskiy: .5};

export function createVoid({renderer, scene}) {
  const group = new Group(), light = createSteelLight(), pixel = {value: .001};
  const beams = createBeams(), strands = createStrands();
  const steel = createBeamMesh(beams, light, pixel), hull = createHull(light), strings = createStrings(strands, light, pixel);
  const towers = createTowers(light), beam = createTychoBeam();
  const structure = [steel, hull.mesh, strings.mesh, towers.group, beam.mesh];
  group.add(...structure);
  scene.add(group);
  // What the metal mirrors of the far structure is one still picture. Only the rings and arcs are drawn anew.
  const picture = new WebGLCubeRenderTarget(FAR_PICTURE.size, {type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter});
  const eye = new CubeCamera(FAR_PICTURE.near, FAR_PICTURE.far, picture);
  const core = createCore({renderer, scene, backdrop: {texture: picture.texture, show: on => { for (const part of structure) part.visible = on; }}});
  const haze = GLOW.haze.map(value => new Color(value)), nearest = createNearest([...beams, ...strands]);
  let flash = 0, pictured = -1;
  return {
    core, strings, towers, beam, nearest, options: core.options,
    counts: {beams: beams.length, strings: strands.length},
    pluck(bundle) { strings.pluck(bundle); },
    // half: tangent of half the lens; height: of the picture, in pixels.
    lens(half, height) { pixel.value = 2 * half / height; },
    update(dt, camera) {
      const {power} = core.options;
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
      for (const part of [strings, towers, beam, picture]) part.dispose();
      for (const mesh of [steel, hull.mesh]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      group.removeFromParent();
    },
  };
}
