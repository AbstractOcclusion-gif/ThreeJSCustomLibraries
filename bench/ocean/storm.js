import * as THREE from 'three';
import {createParticleDepthBinding, createSurfSpray, STORM_SPRAY} from '../../src/particles/water/index.js';

// A storm on the open sea, with what it changes on this page: the sea state, the wind and where the camera stands.
const STORM = {
  sea: {significantWaveHeight: 6, swellHeight: 9.4, peakWavelength: 120, swellWavelength: 160, windSpeed: 20, referenceWindSpeed: 20},
  wind: 20, // m/s
  eye: [0, 34, 0],
  look: [120, 8, -60],
};
const EMITTERS = 14000;
const SPRAY_LIGHT = {sun: [0.25, 0.25, 0.25], ambient: [0.6, 0.68, 0.74]};
const SPOUT = {ahead: 260, radius: 34, seconds: 6}; // m from the camera, m of its strongest wind, s to grow

// spectrum, applySpectrum: of oceanControls. setWind(m/s): the page's.
export function createStorm(gui, {renderer, camera, controls, ocean, spectrum, applySpectrum, setWind}) {
  const scene = new THREE.Scene();
  const depth = createParticleDepthBinding({THREE, camera, depthTexture: ocean.depthTexture, waterDistanceTexture: ocean.waterDistanceTexture, viewport: ocean.viewport});
  const spray = createSurfSpray({
    THREE,
    scene,
    surface: ocean.shoreBinding,
    depth,
    lighting: {uSunCol: {value: new THREE.Vector3(...SPRAY_LIGHT.sun)}, uFxAmbient: {value: new THREE.Vector3(...SPRAY_LIGHT.ambient)}},
    count: EMITTERS,
    open: true,
    settings: STORM_SPRAY,
  });
  const {waterspout, uSurfActive} = ocean.uniforms;
  const state = {on: false, waterspout: false};
  let before;
  function toggle(on) {
    if (on) before = {sea: {...spectrum}, eye: camera.position.clone(), look: controls.target.clone()};
    Object.assign(spectrum, on ? STORM.sea : before.sea);
    applySpectrum();
    const wind = setWind(on ? STORM.wind : before.wind);
    if (on) before.wind = wind;
    camera.position.copy(on ? new THREE.Vector3(...STORM.eye) : before.eye);
    controls.target.copy(on ? new THREE.Vector3(...STORM.look) : before.look);
  }
  const folder = gui.addFolder('Storm');
  folder.add(state, 'on').name('Breaking waves').onChange(toggle);
  folder.add(spray.settings, 'amount', 0, 1, 0.05).name('Spray').onChange(() => spray.apply());
  folder.add(state, 'waterspout').name('Foot of a tornado').onChange((on) => {
    if (!on) return;
    const ahead = controls.target.clone().sub(camera.position).setY(0).setLength(SPOUT.ahead);
    waterspout.value.set(camera.position.x + ahead.x, camera.position.z + ahead.z, SPOUT.radius, waterspout.value.w);
  });
  return {
    update(dt) {
      waterspout.value.w = THREE.MathUtils.clamp(waterspout.value.w + ((state.waterspout ? 1 : -1) * dt) / SPOUT.seconds, 0, 1);
    },
    // Over the finished picture.
    draw() {
      if (!uSurfActive.value) return;
      depth.update();
      const {autoClear} = renderer;
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = autoClear;
    },
    dispose: () => spray.dispose(),
  };
}
