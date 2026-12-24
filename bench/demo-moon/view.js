import {CubeTexture, DepthTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, NoColorSpace, PerspectiveCamera, RedFormat, RepeatWrapping, RGBAFormat, RGBFormat, Scene, SRGBColorSpace, Texture, UnsignedInt101111Type, Vector3, WebGLRenderTarget} from 'three';
import {cameraFrame} from '../demo-earth/navigation.js';
import {createLightRig} from '../../src/lighting/rig.js';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {LOOKS} from '../demo-flyby/looks.js';
import {MOON, moonSky} from './body.js';
import {LAMPS} from './craft-light.js';
import {createRelief, LAYERS, TILE_BYTES} from './relief.js';
import {createFades} from './fades.js';
import {createHole, HOLE, irisDaylight, irisLid, onSteel, pilotGround, shutGround} from './hole.js';
import {LOOK as INSIDE_LOOK} from '../demo-core/part.js';
import {createSky, STAR_PICTURES} from './sky.js';
import {createEye} from './eye.js';
import {DAYLIGHT, EARTHLIGHT, earthOnGround, earthPhase, EYE, FAINTEST, fillShare, GALAXY, MODES, SOIL, starBrightness, STARLIGHT, wantedExposure} from './light.js';
import {createUfo} from './ufo.js';
import {ALBEDO_FACE, createSurface, TINT_FACE, TRIANGLES} from './surface.js';
import {APPROACH_KM, createFootprint} from './footprint.js';
import {selector} from './tiles.js';
import {relative} from './reflectance.js';

const CUBE_BYTES = 6 * 1.33 * (ALBEDO_FACE ** 2 + 4 * TINT_FACE ** 2);
// Close to the ground one depth buffer cannot hold both the soil and the horizon: far tiles are drawn first, on their own.
const SPLIT = {below: 0.3, at: 2};
export const GPU_MB = (LAYERS * TILE_BYTES + CUBE_BYTES) / 2 ** 20;
// Before the eye has measured the picture, the height of the sun gives the brightness of the ground.
// least: the sun is taken no lower than this (sine). dark: the ground no darker than this share of the reference.
// orbit: km above the ground between which that guess takes over again as the darkest the ground may be.
const GUESS = {least: 0.16, dark: 0.12, orbit: [200, 1500]};

// Flyby's film pass with settings for a world without air: hard contrast, little colour, a strong glow around the sun.
export const MOON_LOOKS = {Moon: {...LOOKS.Original, contrast: 1.18, saturation: 0.95, vignette: 0.3, bloom: 0.34, threshold: 1.25, radius: 1.3, rayGain: 1.1}, ...LOOKS};
// Low over the ground the soil texture carries the detail, so the tiles can be a little coarser. clearance in km.
const LOW = {detail: 0.8, from: 0.3, to: 3};
// Quality steps above this share light the dust in the air and draw smooth edges by multisampling, the dearest part of
// the picture. Those below leave the first out and soften edges in the post pass.
const RICH = 0.32;
const SAMPLES = 4,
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
// The post effects of one look on its way to another's: every number slides, the rest stays.
function blend(settings, from, to, share) {
  Object.assign(settings, from);
  if (share > 0) for (const name in from) if (typeof from[name] === 'number') settings[name] = MathUtils.lerp(from[name], to[name], share);
}
// post: the page's post effects (createFlightPost of demo-flyby/post.js), which another world of the page may share.
// lift: createLift() of demo-core/lift.js, that takes the craft there.
export async function createView(renderer, pack, makeWorker, ms, post, lift) {
  const [albedo, tint, earthPicture] = await Promise.all([
    cubeMap(pack, pack.directory.albedo, 'image/avif', RedFormat),
    cubeMap(pack, pack.directory.tint, 'image/webp', RGBAFormat),
    pack.read(pack.directory.earth).then((b) => bitmap(b, 'image/webp')),
  ]);
  const [stars, galaxy] = await Promise.all(
    [STAR_PICTURES.stars, STAR_PICTURES.galaxy].map(async (url) => {
      const t = new Texture(await createImageBitmap(await (await fetch(url)).blob(), {premultiplyAlpha: 'none'}));
      return Object.assign(t, {flipY: false, wrapS: RepeatWrapping, colorSpace: SRGBColorSpace, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true});
    }),
  );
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
    footprint = createFootprint(tiles.tileAt),
    approach = createFootprint(tiles.tileAt),
    destination = new Vector3(),
    rig = createLightRig({capacity: LAMPS}),
    surface = createSurface(relief, {albedo, tint, soil, rubble}, rig.lights),
    backdrop = createSky(earthMap, {stars, galaxy}),
    hole = createHole(surface.uniforms, rig.lights.glsl),
    // What the pilots fly over: the relief, and Tycho's opening in it.
    ground = (up) => (hole.door.open < 1 ? shutGround : pilotGround)(up, relief.ground),
    flown = Object.create(relief, {
      ground: {value: (up) => pilotGround(up, relief.ground)},
      soil: {value: (up) => !onSteel(up)},
      lid: {value: (up, from, to) => irisLid(up, hole.door.open, from, to)},
      daylight: {value: (up, km) => irisDaylight(up, hole.door.open, km)},
    }),
    pupil = createEye(renderer),
    options = {exposure: 1, autoExposure: true, earthshine: 1, shadows: 1, detail: 1, bigSky: true, look: 'Moon', mode: 'Readable', stars: true};
  const gl = renderer.getContext(),
    target = new WebGLRenderTarget(1, 1, {type: UnsignedInt101111Type, format: RGBFormat, depthTexture: new DepthTexture(1, 1, FloatType)}),
    probe = createReflectionProbe({renderer, scene, position: new Vector3(), resolution: PROBE.resolution, near: PROBE.near, far: PROBE.far}),
    probed = new Vector3(),
    stand = new Vector3(),
    probedSun = new Vector3(),
    probeFades = createFades();
  let targetPlace, landing = [];
  function destinationTiles(place) {
    if (place !== targetPlace) {
      targetPlace = place;
      destination.copy(place.up).setLength(MOON.radius + MOON.highest + place.km);
      landing = approach(destination, place.km, tiles.horizonAt(destination));
    }
    return landing;
  }
  let stale = true,
    probedExposure = 1,
    wait = 0;
  scene.add(surface.mesh, backdrop.mesh, hole.group);
  let exposure = null,
    ufo = null,
    drawn = [];
  // The share of the sun that Tycho's rim lets onto its floor, for the steel round the hole.
  const holeLit = () => relief.sunlit(HOLE.axis, sky.sun.dot(HOLE.axis));
  // How far the camera is from the ground, 0 to 1 at one Moon radius.
  const far = (state) => Math.min(1, state.clearance / MOON.radius);
  // Brightness of the ground on the light scale, from the height of the sun alone.
  function guess(state, forward) {
    const height = state.up.dot(sky.sun),
      phase = (Math.acos(Math.max(-1, Math.min(1, -forward.dot(sky.sun)))) * 180) / Math.PI;
    // From far away the lit part of the disc sets the exposure, close by the ground below.
    const high = far(state);
    const sun = Math.max(GUESS.least, height * (1 - high) + Math.max(height, 0.75) * high);
    return SOIL * Math.max(GUESS.dark, relative(surface.uniforms.model.value, sun, Math.max(0.5, Math.cos(state.tilt)), Math.min(phase, 110)));
  }
  // The exposure of this frame. The eye measures the picture; without it the guess stands.
  function opening(state, forward, dt) {
    if (!options.autoExposure) return DAYLIGHT * options.exposure;
    const limits = MODES[options.mode].eye,
      level = guess(state, forward);
    // Near the ground the eye opens for what it sees. From orbit the lit part of the disc keeps it closed,
    // or a crescent would burn out for the sake of the night beside it.
    if (pupil) return pupil.open(dt, level, limits, level * MathUtils.smoothstep(state.clearance, ...GUESS.orbit)) * options.exposure;
    const wanted = wantedExposure(level, limits);
    exposure = exposure === null ? wanted : exposure + (wanted - exposure) * Math.min(1, dt / EYE.toBright);
    return exposure * options.exposure;
  }
  const depthRange = (near, far) => {
    camera.near = near;
    camera.far = far;
    camera.updateProjectionMatrix();
  };
  // What the craft mirrors: the real ground, sky and light around it, drawn into a small cube now and then.
  function surroundings(e, dt, softbox) {
    ufo.position(stand);
    const height = ufo.height / 1000;
    if (stand.distanceTo(probed) > Math.max(PROBE.moved[0], height * PROBE.moved[1]) || probedSun.dot(sky.sun) < 0.9999) stale = true;
    // The picture of the surroundings holds the exposure it was taken with.
    if (Math.abs(Math.log(e / probedExposure)) > EYE.probe) stale = true;
    wait = Math.max(0, wait - dt);
    if (!stale || wait > 0) return;
    stale = false;
    wait = PROBE.cooldown;
    probed.copy(stand);
    probedSun.copy(sky.sun);
    probedExposure = e;
    const level = (surface.uniforms.groundLevel.value = stand.length() - MOON.radius - height),
      around = tiles.select(null, stand, PROBE.resolution / 2, 1, level);
    surface.update(around, stand, performance.now(), probeFades);
    surface.show(around);
    ufo.mark(surface.uniforms, stand);
    backdrop.set(sky, e, PROBE.sunless, softbox, stand);
    hole.update(stand, holeLit(), 0);
    ufo.surround(probe.capture());
  }
  return {
    options,
    coverage: (place) => relief.coverage(destinationTiles(place)),
    // Loaded on first use.
    async ufo(flight) {
      return (ufo ??= await createUfo(renderer, flight, flown, rig, lift));
    },
    uniforms: surface.uniforms,
    relief,
    ground,
    // The iris over Tycho's chamber: `want` opens or shuts it.
    door: hole.door,
    // After a lost context.
    async reset() {
      pupil?.reset();
      await relief.reset();
    },
    get sky() {
      return sky;
    },
    setDate(value) {
      sky = moonSky(value);
      relief.setSun(sky.sun);
    },
    // share: how much of the frame the tablet can spend on glow and rays, from the page's budget.
    draw(state, now, dt, share = 0.4) {
      const rich = share > RICH,
        // In the lift, between the worlds, nothing of this one is in sight.
        riding = ufo?.active && lift.ride.active,
        sealed = riding && lift.ride.sealed;
      hole.door.update(dt);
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
      const mode = MODES[options.mode],
        e = opening(state, frame.forward, dt);
      surface.uniforms.sun.value.copy(sky.sun);
      surface.uniforms.earth.value.copy(sky.earth);
      surface.uniforms.exposure.value = e;
      const earthLift = mode.earth * options.earthshine;
      surface.uniforms.earthLight.value = EARTHLIGHT * earthPhase(sky.sun.dot(sky.earth)) * earthLift;
      surface.uniforms.shadowLight.value = mode.fill * options.shadows;
      surface.uniforms.bounceLight.value = mode.bounce * options.shadows;
      if (ufo?.active) {
        // What reaches the craft and its dust without the sun, as a share of sunlight.
        const ambient = (mode.fill * options.shadows * fillShare(state.up.dot(sky.sun)) + earthOnGround(sky, state.up) * earthLift) * irisDaylight(state.up, hole.door.open, state.km) * (riding ? 1 - lift.ride.share : 1);
        ufo.prepare(e, aspect, frame, rich, ambient);
        if (!riding) surroundings(e, dt, mode.softbox);
      }
      surface.uniforms.groundLevel.value = level;
      if (!sealed) {
        drawn = tiles.select(camera, eye, height / (2 * frame.half), options.detail * MathUtils.lerp(LOW.detail, 1, MathUtils.smoothstep(state.clearance, LOW.from, LOW.to)), level);
        // Start work on landing terrain as soon as the trip starts. Protect
        // the same data after arrival, even when looking away from the site.
        const place = state.destination;
        const support = place && place.km <= APPROACH_KM
          ? destinationTiles(place)
          : footprint(eye, state.clearance, tiles.horizonAt(eye));
        surface.update(drawn, eye, now, undefined, support);
        hole.update(eye, holeLit(), riding ? lift.ride.share : 0);
        // Stars are drawn only once the eye is open enough to show them.
        const starLight = options.stars ? starBrightness(mode, e) : 0,
          seen = starLight > FAINTEST;
        backdrop.set(sky, e, mode.bigSky && options.bigSky ? BIG_SKY : 1, 0, sky.sun, seen ? starLight : 0, seen ? (starLight * GALAXY) / STARLIGHT : 0);
        ufo?.mark(surface.uniforms, eye);
      }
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
      if (sealed) {
        // Only the craft and the lift, drawn above.
      } else if (state.clearance < SPLIT.below && drawn.some(isFar)) {
        // The hole is drawn with the ground round it, in that ground's share of the depth.
        const holeFar = hole.apart(eye) > SPLIT.at;
        surface.show(drawn, (t) => !isFar(t));
        backdrop.mesh.visible = false;
        hole.group.visible = !holeFar;
        gl.depthRange(1 / 3, 2 / 3);
        renderer.render(scene, camera);
        backdrop.mesh.visible = true;
        hole.group.visible = holeFar;
        surface.show(drawn, isFar);
        gl.depthRange(2 / 3, 1);
        depthRange(SPLIT.at * 0.9, far);
        renderer.render(scene, camera);
        depthRange(near, far);
        hole.group.visible = true;
      } else {
        surface.show(drawn);
        gl.depthRange(1 / 3, 1);
        renderer.render(scene, camera);
      }
      gl.depthRange(0, 1 / 3);
      if (ufo?.active && !sealed) ufo.drawDust();
      gl.depthRange(0, 1);
      const picture = {color: target.texture, depth: target.depthTexture},
        lit = ufo?.active && rich && !riding ? ufo.addAir(picture) : picture;
      renderer.autoClear = true;
      // The eye keeps its opening in the lift: it needs it again on the way out.
      if (pupil && options.autoExposure && !riding) pupil.measure(lit, e);
      blend(post.settings, MOON_LOOKS[options.look], INSIDE_LOOK, riding ? lift.ride.share : 0);
      post.draw(lit, camera, sky.sun, 0, share, riding ? 1 - lift.ride.share : 1, 0, !rich);
      return {tiles: drawn.length, triangles: drawn.length * TRIANGLES, resident: relief.resident, queue: relief.stats.queue};
    },
    levels: () => drawn.map((t) => t.z),
    dispose() {
      surface.dispose();
      backdrop.dispose();
      hole.dispose();
      ufo?.dispose();
      relief.dispose();
      pupil?.dispose();
      probe.dispose();
      target.depthTexture.dispose();
      target.dispose();
      for (const t of [albedo, tint, earthMap, soil, rubble, stars, galaxy]) t.dispose();
    },
  };
}
