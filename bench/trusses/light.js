// The light of the bench, wired from the kit as the drive demo does: the weather's sun, sky, clouds, fog and mist, the
// cascaded sun shadows, a rig of lamps, the air lit by both, and the camera tool's post over the finished frame.
import * as T from 'three';
import {createCameraPost} from '../../src/camera/index.js';
import {createLightRig, createSunShadows, createVolumetricLight} from '../../src/lighting/index.js';
import {addSurfaceFinish} from '../../src/core/surface-finish.js';
import {createSurfaceWeather, createWeatherSurfaceMaterial} from '../../src/surface/index.js';
import {createShadowReceivers} from '../kit/shadow-receivers.js';
import {createBenchWeather} from '../kit/weather.js';
import {WORLD_LIGHT} from '../kit/world-settings.js';
import {createMount, splices} from './shapes.js';

// weather: a state of the weather tool. mist: banks over the ground.
export const SCENES = {
  'Golden hour': {weather: 'cloudy 1', hour: 17.5},
  'Noon': {weather: 'cloudy 1', hour: 12},
  'Dawn mist': {weather: 'clear', hour: 6.75, mist: true},
  'Fog': {weather: 'foggy', hour: 9, mist: true},
  'Rain': {weather: 'rainy', hour: 15},
  'Storm': {weather: 'stormy', hour: 19},
  'Night': {weather: 'clear', hour: 23, mist: true},
};
export const QUALITIES = {
  Light: {ratio: .8, ao: false, air: null, lampShadows: false, bankSteps: 16, samples: 0},
  Medium: {ratio: 1, ao: false, air: {scale: .35, steps: 14}, lampShadows: false, bankSteps: 16, samples: 4},
  Full: {ratio: 1.25, ao: true, air: {scale: .5, steps: 28}, lampShadows: true, bankSteps: 24, samples: 4},
};
const CHANGE_SECONDS = 2;                                                  // from one scene to the next
const MIST = {bankLevel: 0, bankHeight: 4.5, bankScale: 34, bankDensity: .036, bankCoverage: .68, bankAmbientTint: .8};   // the meadow's banks, a little higher
const AIR_DENSITY = .0028, AIR_SMOOTHING = .75, CLEAR_AIR = 900;                                // 1/m, thicker than a landscape's: the shafts are metres long here; share of the frames before; m of sight under which contact shadows would show through the fog
const NOON_AZIMUTH = -140, HAZE = .22;                                      // degrees: the evening sun stands behind the truss; share of the weather's sight, so that the bare yard ends in haze
const TOUCH_SHADOWS = {cascades: 2, resolution: 1024, distance: 80}, SHADOWS = {distance: WORLD_LIGHT.shadowDistance};
const LOOK = {enabled: true, aoStrength: .85, aoRadius: .7, bloom: .22, bloomThreshold: 1.1, bloomRadius: .55, exposure: 1.25, contrast: 1.06, saturation: 1.04, vignette: .22};
const GROUND = {size: 1400, color: 0x66625a, roughness: .95};
const LAMPS = {most: 4, color: 0xffc58a, candela: 38, air: .006, distance: 26, decay: 2, side: .16, down: .16, bulb: .1, shade: [.12, .2, .22], glow: 9, off: .15};
const DUSK = {day: [.15, .6], sun: [.05, .3]};                             // daylight and sunlight between which the lamps go out

export async function createTrussLight({renderer, scene, camera, touch}) {
  const focus = new T.Vector3(), weather = await createBenchWeather({scene, renderer, camera, lightTarget: focus, initial: 'cloudy 1', hour: SCENES['Golden hour'].hour}), {system, view} = weather;
  system.day.configure({noonAzimuth: NOON_AZIMUTH});
  const rig = createLightRig({shadows: {renderer}}), sunShadows = createSunShadows({renderer, ...(touch ? TOUCH_SHADOWS : SHADOWS)});
  const air = createVolumetricLight({renderer, sun: [sunShadows.sun, view.sunCover], rig, density: AIR_DENSITY}), post = createCameraPost(renderer);
  air.set('sun', WORLD_LIGHT.sunInAir);
  air.set('lightDensity', LAMPS.air);
  air.set('temporal', AIR_SMOOTHING);
  Object.assign(post.settings, LOOK);
  const wet = createSurfaceWeather(), rainAmount = {value: 0};
  const ground = new T.Mesh(new T.PlaneGeometry(GROUND.size, GROUND.size).rotateX(-Math.PI / 2), createWeatherSurfaceMaterial({color: GROUND.color, roughness: GROUND.roughness}, {weather: wet, rainAmount}));
  ground.receiveShadow = true;
  scene.add(ground);
  addSurfaceFinish(ground.material, {
    key: 'yard', vertexDeclarations: 'varying vec2 vYard;', vertex: 'vYard = position.xz;', declarations: 'varying vec2 vYard;',
    code: /* glsl */`
  // Packed gravel: stones near by, patches far away.
  float pixel = length(fwidth(vYard)), stones = mix(0.5, valueNoise(vec3(vYard * 14.0, 0.0)), 1.0 - smoothstep(0.03, 0.12, pixel));
  float patches = valueNoise(vec3(vYard * 0.13, 3.0)) * 0.6 + valueNoise(vec3(vYard * 0.9, 5.0)) * 0.4;
  diffuseColor.rgb *= (0.55 + 0.7 * patches) * (0.72 + 0.56 * stones);
  normal = normalize(normal - finishSlope(stones, normal) * 0.035);`,
  });
  const receivers = createShadowReceivers(scene, sunShadows, view, rig);
  const bulb = new T.SphereGeometry(LAMPS.bulb, 16, 12), shade = new T.CylinderGeometry(...LAMPS.shade, 16), glass = new T.MeshBasicMaterial({color: LAMPS.color}), housing = new T.MeshStandardMaterial({color: 0x2c3033, metalness: .5, roughness: .5});
  // The scene, its depth, and the same frame with its weather, for the post.
  const drawn = new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType, depthTexture: new T.DepthTexture(1, 1, T.FloatType)}), finished = new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType, depthBuffer: false}), size = new T.Vector2();
  let lamps = [], quality = QUALITIES.Full, lit = 1;

  function lightLamps() {
    const {smoothstep} = T.MathUtils;
    lit = 1 - smoothstep(system.day.daylight, ...DUSK.day) * smoothstep(system.weather.sunlight, ...DUSK.sun);
    for (const {light} of lamps) light.intensity = LAMPS.candela * lit;
    glass.color.set(LAMPS.color).multiplyScalar(LAMPS.off + LAMPS.glow * lit);
  }
  function removeLamps() {
    for (const {light, group} of lamps) { rig.remove(light); scene.remove(light, group); light.dispose(); }
    lamps = [];
  }
  return {
    weather, rig, sunShadows, air, post, wet,
    setScene(name) {
      const {weather: state, hour, mist = false} = SCENES[name];
      system.weather.transitionTo(state, {seconds: CHANGE_SECONDS});
      system.day.configure({hour});
      view.configure({appearance: {visibilityScale: HAZE, heightFog: mist, bankSteps: quality.bankSteps, ...MIST}});
    },
    setQuality(name) {
      quality = QUALITIES[name];
      renderer.setPixelRatio(Math.min(devicePixelRatio, quality.ratio));
      for (const [setting, value] of Object.entries(quality.air ?? {})) air.set(setting, value);
      for (const {light} of lamps) rig.setShadow(light, quality.lampShadows);
      view.configure({appearance: {bankSteps: quality.bankSteps}});
      if (drawn.samples !== quality.samples) { drawn.samples = quality.samples; drawn.dispose(); }
    },
    // Lamps on the splices of this truss.
    fit(definition, centre) {
      removeLamps();
      focus.copy(centre);
      const {module: {width, height, corners}, closed} = definition.metadata.truss, rows = splices(definition), last = rows.length - 1 - (closed ? 1 : 0), many = Math.min(LAMPS.most, last + 1);
      lamps = Array.from({length: many}, (_, i) => {
        const node = rows[Math.round((i + .5) / many * last)][corners === 4 ? 1 : 0], mount = createMount(definition, node, corners === 4 ? LAMPS.side * width : 0, -LAMPS.down * height);
        const light = new T.PointLight(LAMPS.color, 0, LAMPS.distance, LAMPS.decay), group = new T.Group(), cap = new T.Mesh(shade, housing);
        cap.position.y = LAMPS.shade[2] / 2 + LAMPS.bulb * .4;
        group.add(new T.Mesh(bulb, glass), cap);
        scene.add(light, group);
        rig.add(light, {shadow: quality.lampShadows});
        return {light, group, mount, node};
      });
      receivers.update();
    },
    // The truss has begun to move: its joints carry the lamps, and new materials are in the scene.
    receive: receivers.update,
    follow(hubs) { for (const {mount, node} of lamps) mount.follow(hubs[node]); receivers.update(); },
    draw(dt) {
      system.update(dt);
      view.update(dt);
      wet.update(dt, system.weather);
      rainAmount.value = system.weather.rain;
      lightLamps();
      for (const {light, group, mount} of lamps) {
        mount.update(0);
        group.position.copy(mount.at);
        light.position.copy(mount.at);
        light.updateMatrixWorld();
      }
      const {environment} = view;
      rig.update(camera.position);
      sunShadows.render(scene, camera, environment.sun.direction);
      if (quality.lampShadows && lit > 0) rig.renderShadows(scene);
      renderer.getDrawingBufferSize(size);
      drawn.setSize(size.x, size.y);
      finished.setSize(size.x, size.y);
      renderer.setRenderTarget(drawn);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      const frame = {color: drawn.texture, depth: drawn.depthTexture}, lightOfAir = quality.air ? air.capture(scene, camera, environment, frame) : frame;
      view.render({...lightOfAir, output: finished});
      post.settings.ao = quality.ao && !view.getConfig().appearance.heightFog && system.weather.visibility * HAZE > CLEAR_AIR;
      post.render(scene, camera, dt, {color: finished.texture});
    },
    dispose() {
      removeLamps();
      receivers.dispose(); post.dispose(); air.dispose(); sunShadows.dispose(); rig.dispose(); view.dispose();
      scene.remove(ground);
      for (const item of [ground.geometry, ground.material, bulb, shade, glass, housing, drawn.depthTexture, drawn, finished]) item.dispose();
    },
  };
}
