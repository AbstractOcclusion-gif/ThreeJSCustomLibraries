import * as T from 'three';
import {directLightGLSL} from './direct-light.js';
import {FoamTrail} from '../../src/water/ocean/foam-trail.js';
import {createOceanSheets} from '../../src/particles/water/ocean-sheets.js';

// A seamless strip with a central prop wash and two torn shoulders. The
// FoamTrail sheet moves in distance coordinates, a second layer of the kit's
// lace breaks it up in world space. Shared by both launches.
function wakeStrip() {
  const w = 256,
    h = 128,
    bytes = new Uint8Array(w * h * 4);
  const peak = (x, scale) => Math.exp(-((x / scale) ** 2));
  for (let x = 0; x < w; x++) {
    const t = (x / w) * Math.PI * 2;
    for (let y = 0; y < h; y++) {
      const v = (2 * (y + 0.5)) / h - 1;
      const chop = Math.sin(9 * t + v * 22) * 0.022 + Math.sin(21 * t - 29 * v) * 0.014;
      const d = Math.abs(v + 0.035 * Math.sin(t * 5) + chop);
      const stripe = peak(d - 0.723 - 0.06 * Math.sin(3 * t + v * 4), 0.088) + 0.57 * peak(d - 0.517, 0.123);
      const jet = peak(d, 0.249) * (0.75 + 0.19 * Math.sin(t * 7 - v * 4));
      const flecks =
        0.12 * Math.sin(36 * v + 6 * t) * Math.sin(13 * t - 52 * v) + 0.075 * Math.sin(69 * t + 90 * v);
      const k = 4 * (y * w + x);
      bytes[k] =
        bytes[k + 1] =
        bytes[k + 2] =
          Math.round(
            255 *
              T.MathUtils.clamp(0.08 + 0.83 * stripe + jet + flecks + 0.088 * Math.sin(16 * t + v * 7), 0, 1),
          );
      bytes[k + 3] = 255;
    }
  }
  const tex = new T.DataTexture(bytes, w, h);
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Share the kit's node buffers across four narrow strips. Extra vertices
// across the stern let the widened wake ride troughs instead of bridging them.
function drape(trail) {
  const {mesh, geo} = trail,
    material = mesh.material;
  const strips = 4;
  const grid = new T.InstancedBufferGeometry();
  grid.setIndex(geo.index);
  for (const [name, attr] of Object.entries(geo.attributes)) grid.setAttribute(name, attr);
  grid.instanceCount = strips;
  mesh.geometry = grid;
  const shader = material.vertexShader;
  const header = /void\s+main\s*\(\s*\)\s*\{/;
  const main = shader.search(header);
  if (main < 0 || !shader.includes('aSide')) throw Error('FoamTrail layout changed');
  material.vertexShader =
    shader.slice(0, main) +
    shader
      .slice(main)
      .replaceAll('aSide', 'sideOnStrip')
      .replace(
        header,
        `void main() {
      float sideOnStrip=(2.*float(gl_InstanceID)+aSide+1.)/${strips}.-1.;`,
      );
  material.forceSinglePass = true;
}

export const wakeLife = 11;
const sampleStep = 0.125;
export function makeWakes(renderer, scene, water, field, boats) {
  const sheets = createOceanSheets({
    THREE: T,
    sheets: {propeller: {src: 'procedural', cols: 1, rows: 1}},
    loadTexture: wakeStrip,
  });
  const sun = {value: new T.Vector3()},
    ambient = {value: new T.Vector3()};
  const trails = boats.map((boat) => {
    const trail = new FoamTrail({
      renderer,
      scene,
      sheets,
      surface: field.trailSurface,
      // Render directly into the flight scene and use its ordinary depth test.
      depth: {
        uniforms: {},
        glsl: `
         bool fxHidden(vec3 p){return false;}
         uniform vec3 uSkySun,uMoonDir;
         uniform vec4 flightLight;
         uniform vec2 flightWind;
         uniform sampler2D seaLight;
         ${directLightGLSL}
         vec3 fxFog(vec3 c,vec3 p){
           vec3 source=flightLight.w>.5?uSkySun:uMoonDir;
           vec2 drift=source.xz*((520.-p.y)/max(.08,source.y));
           float lit=earthClouds?cloudBeam((p.xz+drift-flightWind)/8960.+.5,flightLight.xyz):1.;
           return c*(.44+.56*castLight(p,vec3(0.,1.,0.))*lit);
         }`,
      },
      skyUniforms: {uSunCol: sun, uFxAmbient: ambient},
      sunDir: water.uSkySun.value,
      foamTexture: water.lace.value,
      settings: {
        display: 'ribbon',
        sheet: 'propeller',
        spacing: 0.48,
        life: wakeLife,
        spread: Math.min(2, boat.speed * 0.32),
        width: boat.length * 0.273,
        edgeSoftness: 0.18,
        lift: 0.098,
        tileLength: 15.7,
        foamTexGain: 0.69,
        foamTexTile: 5.7,
        maskLow: 0.13,
        maskHigh: 0.93,
        sternOffset: 0.36,
        opacity: 0.93,
      },
    });
    drape(trail);
    trail.mesh.name = 'Stern wake';
    trail.mesh.visible = false;
    return trail;
  });
  return {
    trails,
    update(clock, dt, camera, active, opacity) {
      const day = water.flightLight.value.w;
      const shade = 1 - 0.7 * (water.stormFront?.value.x ?? 0);
      sun.value.set(0.57, 0.68, 0.72).multiplyScalar(day * shade);
      ambient.value.set(0.046, 0.078, 0.115).lerp(daylight, day * shade);
      for (let i = 0; i < boats.length; i++) {
        const boat = boats[i],
          trail = trails[i],
          mesh = trail.mesh;
        const range = camera.position.distanceTo(boat.body.position);
        if (!active || range > 870 || opacity <= 0) {
          if (mesh.visible) trail.clear();
          mesh.visible = false;
          continue;
        }
        if (!mesh.visible || dt > 0.45) {
          // Recreate just the last few seconds after a teleport or toggle.
          // No streak between disconnected sightings. No distant updates.
          trail.clear();
          for (let j = wakeLife / sampleStep; j >= 0; j--)
            trail.update(sampleStep, boat.at(clock - j * sampleStep));
        } else trail.update(dt, boat);
        mesh.material.uniforms.uOpacity.value = opacity * (1 - T.MathUtils.smoothstep(range, 600, 870));
        mesh.geometry.setDrawRange(0, Math.max(0, trail.count - 1) * 6);
      }
    },
    dispose() {
      for (const trail of trails) {
        trail.mesh.geometry.dispose();
        trail.dispose();
      }
      sheets.dispose();
    },
  };
}
const daylight = new T.Vector3(0.34, 0.42, 0.49);
