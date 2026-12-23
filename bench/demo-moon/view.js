import {CubeTexture, DepthTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, NoColorSpace, PerspectiveCamera, RedFormat, RepeatWrapping, RGBAFormat, RGBFormat, Scene, Texture, UnsignedInt101111Type, Vector3, WebGLRenderTarget} from 'three';
import {cameraFrame} from '../demo-earth/navigation.js';
import {createLightRig} from '../../src/lighting/rig.js';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {createFlightPost} from '../demo-flyby/post.js';
import {LOOKS} from '../demo-flyby/looks.js';
import {MOON, moonSky} from './body.js';
import {LAMPS} from './craft-light.js';
import {createRelief, LAYERS, TILE_BYTES} from './relief.js';
import {createFades} from './fades.js';
import {createSky} from './sky.js';
import {createUfo} from './ufo.js';
import {ALBEDO_FACE, createSurface, TINT_FACE, TRIANGLES} from './surface.js';
import {selector} from './tiles.js';
import {relative} from './reflectance.js';

const CUBE_BYTES = 6 * 1.33 * (ALBEDO_FACE ** 2 + 4 * TINT_FACE ** 2);
// Close to the ground one depth buffer cannot hold both the soil and the horizon: far tiles are drawn first, on their own.
const SPLIT = {below: 0.3, at: 2};
export const GPU_MB = (LAYERS * TILE_BYTES + CUBE_BYTES) / 2 ** 20;
// The camera adapts to the light like an eye, but not fully: a full Moon still looks brighter than a crescent.
const EYE = {target: 0.27, albedo: 0.12, adapt: 0.72, least: 0.16, seconds: 0.7};

// Flyby's film pass with settings for a world without air: hard contrast, little colour, a strong glow around the sun.
export const MOON_LOOKS = {Moon: {...LOOKS.Original, contrast: 1.18, saturation: 0.95, vignette: 0.3, bloom: 0.34, threshold: 1.25, radius: 1.3, rayGain: 1.1}, ...LOOKS};
// Low over the ground the soil texture carries the detail, so the tiles can be a little coarser. clearance in km.
const LOW = {detail: 0.8, from: 0.3, to: 3};
// Quality steps above this share light the dust in the air and draw smooth edges by multisampling, the dearest part of
// the picture. Those below leave the first out and soften edges in the post pass.
const RICH = 0.32;
const SAMPLES = 4,
  SHADOW_LIGHT = 0.28, // share of full sunlight that reaches a shadow. On the Moon it is a few thousandths
  SOFTBOX = 0.5, // light of the sky in the reflections: a black sky would leave metal black
  PROBE = {resolution: 64, near: 0.0006, far: 400, cooldown: 2.5, moved: [0.03, 0.3], sunless: 0.001}, // moved: km, and share of the height
  BIG_SKY = 2.6; // stand-in size of Earth and sun
async function bitmap(bytes, type) {
  return createImageBitmap(new Blob([bytes], {type}), {colorSpaceConversion: 'none', premultiplyAlpha: 'none'});
}
async function cubeMap(pack, ranges, type, format) {
  const faces = await Promise.all(ranges.map(async (r) => bitmap(await pack.read(r), type)));
  const t = new CubeTexture(faces);
  Object.assign(t, {format, colorSpace: NoColorSpace, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true});
  return t;
}
export async function createView(renderer, pack, makeWorker, ms) {
  const [albedo, tint, earthPicture] = await Promise.all([
    cubeMap(pack, pack.directory.albedo, 'image/avif', RedFormat),
    cubeMap(pack, pack.directory.tint, 'image/webp', RGBAFormat),
    pack.read(pack.directory.earth).then((b) => bitmap(b, 'image/webp')),
  ]);
  const [soil, rubble] = await Promise.all(
    ['soil', 'rubble'].map(async (name) => {
      const t = new Texture(await bitmap(await pack.read(pack.directory[name]), 'image/avif'));
      return Object.assign(t, {flipY: false, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 2, needsUpdate: true});
    }),
  );
  const earthMap = new Texture(earthPicture);
  Object.assign(earthMap, {flipY: false, needsUpdate: true});
  const relief = createRelief(renderer, pack, makeWorker);
  let sky = moonSky(ms);
  relief.setSun(sky.sun);
  await relief.start();
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    eye = new Vector3(),
    tiles = selector(),
    rig = createLightRig({capacity: LAMPS}),
    surface = createSurface(relief, {albedo, tint, soil, rubble}, rig.lights),
    backdrop = createSky(earthMap),
    options = {exposure: 1, autoExposure: true, earthshine: 1, shadows: 1, detail: 1, bigSky: true, look: 'Moon'};
  const gl = renderer.getContext(),
    target = new WebGLRenderTarget(1, 1, {type: UnsignedInt101111Type, format: RGBFormat, depthTexture: new DepthTexture(1, 1, FloatType)}),
    post = createFlightPost(renderer),
    probe = createReflectionProbe({renderer, scene, position: new Vector3(), resolution: PROBE.resolution, near: PROBE.near, far: PROBE.far}),
    probed = new Vector3(),
    stand = new Vector3(),
    probedSun = new Vector3(),
    probeFades = createFades();
  let stale = true,
    wait = 0;
  scene.add(surface.mesh, backdrop.mesh);
  let exposure = null,
    ufo = null,
    drawn = [];
  function meter(state, forward, dt) {
    const height = state.up.dot(sky.sun),
      phase = (Math.acos(Math.max(-1, Math.min(1, -forward.dot(sky.sun)))) * 180) / Math.PI;
    // From far away the lit part of the disc sets the exposure, close by the ground below.
    const high = Math.min(1, state.clearance / MOON.radius);
    const sun = Math.max(EYE.least, height * (1 - high) + Math.max(height, 0.75) * high);
    const level = relative(surface.uniforms.model.value, sun, Math.max(0.5, Math.cos(state.tilt)), Math.min(phase, 110));
    const wanted = (EYE.target / EYE.albedo) * Math.pow(Math.max(0.12, level), -EYE.adapt);
    exposure = exposure === null ? wanted : exposure + (wanted - exposure) * Math.min(1, dt / EYE.seconds);
    return (options.autoExposure ? exposure : EYE.target / EYE.albedo) * options.exposure;
  }
  const depthRange = (near, far) => {
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
  };
  // What the craft mirrors: the real ground, sky and light around it, drawn into a small cube now and then.
  function surroundings(e, dt) {
    ufo.position(stand);
    const height = ufo.height / 1000;
    if (stand.distanceTo(probed) > Math.max(PROBE.moved[0], height * PROBE.moved[1]) || probedSun.dot(sky.sun) < 0.9999) stale = true;
    wait = Math.max(0, wait - dt);
    if (!stale || wait > 0) return;
    stale = false;
    wait = PROBE.cooldown;
    probed.copy(stand);
    probedSun.copy(sky.sun);
    const level = (surface.uniforms.groundLevel.value = stand.length() - MOON.radius - height),
      around = tiles.select(null, stand, PROBE.resolution / 2, 1, level);
    surface.update(around, stand, performance.now(), probeFades);
    surface.show(around);
    ufo.mark(surface.uniforms, stand);
    backdrop.set(sky, e, PROBE.sunless, SOFTBOX, stand);
    ufo.surround(probe.capture());
  }
  return {
    options,
    // Loaded on first use.
    async ufo(flight) {
      return (ufo ??= await createUfo(renderer, flight, relief, rig));
    },
    uniforms: surface.uniforms,
    relief,
    get sky() {
      return sky;
    },
    setDate(value) {
      sky = moonSky(value);
      relief.setSun(sky.sun);
    },
    // share: how much of the frame the tablet can spend on glow and rays, from the page's budget.
    draw(state, now, dt, share = 0.4) {
      const rich = share > RICH;
      relief.settle(now);
      const {width, height} = renderer.domElement,
        aspect = width / height,
        frame = cameraFrame(state, aspect);
      eye.copy(state.up).multiplyScalar(MOON.radius + state.km);
      camera.fov = (Math.atan(frame.half) * 360) / Math.PI;
      camera.aspect = aspect;
      const near = Math.max(0.0004, state.clearance * 0.18),
        far = Math.sqrt(Math.max(0, eye.lengthSq() - (MOON.radius + MOON.lowest) ** 2)) + 320;
      camera.up.copy(frame.top);
      camera.lookAt(frame.forward);
      depthRange(near, far);
      camera.updateMatrixWorld();
      const level = (surface.uniforms.groundLevel.value = state.km - state.clearance);
      const e = meter(state, frame.forward, dt);
      surface.uniforms.sun.value.copy(sky.sun);
      surface.uniforms.earth.value.copy(sky.earth);
      surface.uniforms.exposure.value = e;
      // Real earthshine is about 1/10,000 of sunlight. It is brightened here so that the night side can be read.
      surface.uniforms.earthLight.value = 0.009 * options.earthshine * ((1 - sky.sun.dot(sky.earth)) / 2);
      surface.uniforms.shadowLight.value = SHADOW_LIGHT * options.shadows;
      if (ufo?.active) {
        ufo.prepare(e, aspect, frame, rich);
        surroundings(e, dt);
      }
      surface.uniforms.groundLevel.value = level;
      drawn = tiles.select(camera, eye, height / (2 * frame.half), options.detail * MathUtils.lerp(LOW.detail, 1, MathUtils.smoothstep(state.clearance, LOW.from, LOW.to)), level);
      surface.update(drawn, eye, now);
      backdrop.set(sky, e, options.bigSky ? BIG_SKY : 1);
      ufo?.mark(surface.uniforms, eye);
      if (target.samples !== (rich ? SAMPLES : 0)) {
        target.samples = rich ? SAMPLES : 0;
        target.dispose();
      }
      target.setSize(width, height);
      renderer.setRenderTarget(target);
      renderer.autoClear = false;
      renderer.clear();
      // From near to far, so that nothing hidden is shaded. Each range has its own third of the depth buffer: nearer
      // things win, and only the sky keeps depth 1.
      gl.depthRange(0, 1 / 3);
      if (ufo?.active) ufo.drawSolid();
      const isFar = (t) => t.apart > SPLIT.at;
      if (state.clearance < SPLIT.below && drawn.some(isFar)) {
        surface.show(drawn, (t) => !isFar(t));
        backdrop.mesh.visible = false;
        gl.depthRange(1 / 3, 2 / 3);
        renderer.render(scene, camera);
        backdrop.mesh.visible = true;
        surface.show(drawn, isFar);
        gl.depthRange(2 / 3, 1);
        depthRange(SPLIT.at * 0.9, far);
        renderer.render(scene, camera);
        depthRange(near, far);
      } else {
        surface.show(drawn);
        gl.depthRange(1 / 3, 1);
        renderer.render(scene, camera);
      }
      gl.depthRange(0, 1 / 3);
      if (ufo?.active) ufo.drawDust();
      gl.depthRange(0, 1);
      const picture = {color: target.texture, depth: target.depthTexture},
        lit = ufo?.active && rich ? ufo.addAir(picture) : picture;
      renderer.autoClear = true;
      Object.assign(post.settings, MOON_LOOKS[options.look]);
      post.draw(lit, camera, sky.sun, 0, share, 1, 0, !rich);
      return {tiles: drawn.length, triangles: drawn.length * TRIANGLES, resident: relief.resident, queue: relief.stats.queue};
    },
    levels: () => drawn.map((t) => t.z),
    dispose() {
      surface.dispose();
      backdrop.dispose();
      ufo?.dispose();
      relief.dispose();
      post.dispose();
      probe.dispose();
      target.depthTexture.dispose();
      target.dispose();
      for (const t of [albedo, tint, earthMap, soil, rubble]) t.dispose();
    },
  };
}
