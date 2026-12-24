import {DepthTexture, DirectionalLight, Euler, Group, Matrix4, MeshBasicMaterial, NearestFilter, SpotLight, UnsignedIntType, Vector2, Vector4, WebGLRenderTarget} from 'three';
import {createEnvironment} from '../../src/core/environment.js';
import {createSunShadows, createVolumetricLight} from '../../src/lighting/index.js';
import {createShadowReceivers} from '../kit/shadow-receivers.js';

// How bright a white surface facing the sun is, against the lunar shader's reference ground.
const SUN = {colour: 0xfff6ea, intensity: 3.1},
  // Lamps brighten with their distance to the ground, up to `most` m, so that they light it from any height.
  LAMP = {decay: 1.2, past: 1.8, daylight: 0.5, most: 260},
  BEAM = {colour: 0x8fe4ff, strength: 9, angle: 0.95, penumbra: 0.95, air: 1, at: [0, -0.9, 0], to: [0, -1, 0], least: 3},
  HEADLIGHTS = [-1, 1].map((side) => ({colour: 0xfff0d8, strength: 13, angle: 0.4, penumbra: 0.85, air: 0.12, at: [side * 2.4, -0.6, -3.6], to: [side * 0.2, -0.5, -1], least: 8})),
  SHADOW = {cascades: 1, resolution: 1024, distance: 110, reach: 60, every: [1]},
  DUST_AIR = {density: 0.012, lowest: -1000, fall: 2.6, beam: 0.16, distance: 90, steps: 20, lightSteps: 8, scale: 0.4, sun: 0.25, anisotropy: 0.3},
  GROUND_LIGHT = 0.12; // reflectance of the dust in flight

// The light around the craft, from the library: sun shadows, a rig with the beam, and lit air where dust gives it something to light.
export const LAMPS = 1 + HEADLIGHTS.length;
// rig: the page's light rig. The ground shader reads the same lamps from it.
export function createCraftLight(renderer, scene, rig) {
  const sun = new DirectionalLight(SUN.colour),
    mount = new Group(),
    lamps = [BEAM, ...HEADLIGHTS].map((set) => {
      const light = new SpotLight(set.colour, 0, 1, set.angle, set.penumbra, LAMP.decay);
      light.position.fromArray(set.at);
      light.target.position.fromArray(set.to).add(light.position);
      mount.add(light, light.target);
      rig.add(light, {air: set.air});
      // Metres of ray for one metre of height.
      return {...set, light, slant: Math.hypot(...set.to) / -set.to[1]};
    }),
    shadows = createSunShadows({renderer, ...SHADOW}),
    air = createVolumetricLight({renderer, sun: shadows.sun, rig, density: 0, ...pick(DUST_AIR, ['distance', 'steps', 'lightSteps', 'scale', 'anisotropy'])}),
    receivers = createShadowReceivers(scene, shadows, null, null),
    environment = createEnvironment();
  scene.add(sun, sun.target, mount);
  air.set('sun', DUST_AIR.sun);
  // Depth of the solid parts alone: dust must not stop the light.
  const depth = new WebGLRenderTarget(1, 1, {depthTexture: new DepthTexture(1, 1, UnsignedIntType), minFilter: NearestFilter, magFilter: NearestFilter}),
    plain = new MeshBasicMaterial({colorWrite: false}),
    size = new Vector2(),
    ground = new Vector4(0, 1, 0, 0),
    turn = new Matrix4(),
    euler = new Euler();
  environment.ambient.sky.setScalar(0);
  const around = {texture: null, rotation: new Euler()};
  return {
    environment,
    // What the craft mirrors of the world round it, for whoever draws it.
    around,
    // own: the share of the light on the craft that comes from this world and its own lamps: none in the lift.
    // direction: towards the sun. lit: its open share. level: exposure of the lunar shader. ambient: light without the sun, as a share
    // of sunlight (light.js). floor: height of the ground, m from the craft.
    update({direction, lit, level, ambient, floor, height, dust, thrust, attitude, own = 1}) {
      const shine = lit * level;
      sun.position.copy(direction).multiplyScalar(50);
      sun.intensity = SUN.intensity * shine * own;
      environment.sun.direction.copy(direction);
      environment.sun.color.copy(sun.color).multiplyScalar(sun.intensity);
      environment.light.copy(sun.color).multiplyScalar(GROUND_LIGHT * (ambient * level + shine) * 2);
      mount.quaternion.copy(attitude);
      mount.updateMatrixWorld();
      for (const {light, slant, strength, least} of lamps) {
        const ray = Math.min(LAMP.most, Math.max(least, height * slant));
        light.distance = Math.max(ray, height * slant) * LAMP.past + least;
        light.intensity = strength * ray ** LAMP.decay * (0.6 + 0.4 * thrust) * (1 - LAMP.daylight * lit) * own;
      }
      rig.update();
      ground.w = -floor;
      air.set('density', DUST_AIR.density * dust);
      // The library refuses a ground more than 10 km below. That high there is no dust to light.
      air.set('heightBase', Math.max(DUST_AIR.lowest, floor));
      air.set('heightFalloff', DUST_AIR.fall);
      air.set('lightDensity', DUST_AIR.beam * dust);
    },
    // probe: the filtered surroundings, taken in Moon axes. frame: craft axes to Moon axes.
    surround(texture, frame) {
      around.texture = texture;
      // three.js reads this rotation with its signs turned.
      euler.setFromRotationMatrix(turn.copy(frame));
      around.rotation.set(-euler.x, -euler.y, -euler.z, euler.order);
    },
    shadow(camera) {
      receivers.update();
      shadows.render(scene, camera, environment.sun.direction);
    },
    // The picture with lit dust over it, as {color, depth}. In clear space the picture itself.
    addAir(camera, picture) {
      if (air.settings.density < 1e-4) return picture;
      renderer.getDrawingBufferSize(size);
      depth.setSize(size.x, size.y);
      scene.overrideMaterial = plain;
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(depth);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(before);
      scene.overrideMaterial = null;
      return {color: air.capture(scene, camera, environment, {color: picture.color, depth: depth.depthTexture, waterPlane: ground}).color, depth: picture.depth};
    },
    dispose() {
      receivers.dispose();
      air.dispose();
      shadows.dispose();
      for (const {light} of lamps) rig.remove(light);
      depth.depthTexture.dispose();
      depth.dispose();
      plain.dispose();
    },
  };
}
function pick(from, names) {
  return Object.fromEntries(names.map((n) => [n, from[n]]));
}
