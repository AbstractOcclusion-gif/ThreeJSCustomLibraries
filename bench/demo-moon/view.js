import {CubeTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, PerspectiveCamera, RedFormat, RGBAFormat, Scene, Texture, Vector3} from 'three';
import {cameraFrame} from '../demo-earth/navigation.js';
import {MOON, moonSky} from './body.js';
import {createRelief, LAYERS, TILE_BYTES} from './relief.js';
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
const EYE = {target: 0.64, albedo: 0.12, adapt: 0.72, least: 0.16, seconds: 0.7, reference: 7};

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
    surface = createSurface(relief, {albedo, tint}),
    backdrop = createSky(earthMap),
    options = {exposure: 1, autoExposure: true, earthshine: 1, detail: 1};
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
  return {
    options,
    // Loaded on first use.
    async ufo(flight) {
      return (ufo ??= await createUfo(renderer, flight, relief));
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
    draw(state, now, dt) {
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
      drawn = tiles.select(camera, eye, height / (2 * frame.half), options.detail, level);
      surface.update(drawn, eye, now);
      const e = meter(state, frame.forward, dt);
      surface.uniforms.sun.value.copy(sky.sun);
      surface.uniforms.earth.value.copy(sky.earth);
      surface.uniforms.exposure.value = e;
      // Real earthshine is about 1/10,000 of sunlight. It is brightened here so that the night side can be read.
      surface.uniforms.earthLight.value = 0.009 * options.earthshine * ((1 - sky.sun.dot(sky.earth)) / 2);
      backdrop.set(frame, aspect, sky, e);
      ufo?.mark(surface.uniforms, eye);
      const isFar = (t) => t.apart > SPLIT.at,
        split = state.clearance < SPLIT.below && drawn.some(isFar);
      if (split) {
        surface.show(drawn, isFar);
        depthRange(SPLIT.at * 0.9, far);
        renderer.render(scene, camera);
        renderer.autoClear = backdrop.mesh.visible = false;
        renderer.clearDepth();
        depthRange(near, far);
        surface.show(drawn, (t) => !isFar(t));
      } else surface.show(drawn);
      renderer.render(scene, camera);
      renderer.autoClear = backdrop.mesh.visible = true;
      if (ufo?.active) ufo.draw(Math.min(1.25, e / EYE.reference), aspect, frame);
      return {tiles: drawn.length, triangles: drawn.length * TRIANGLES, resident: relief.resident, queue: relief.stats.queue};
    },
    levels: () => drawn.map((t) => t.z),
    dispose() {
      surface.dispose();
      backdrop.dispose();
      ufo?.dispose();
      relief.dispose();
      for (const t of [albedo, tint, earthMap]) t.dispose();
    },
  };
}
