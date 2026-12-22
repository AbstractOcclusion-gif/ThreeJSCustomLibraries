import {Vector2, Vector3, Vector4, Color, MathUtils} from 'three';
import {newClimate, updateClimate, bakeValleys, localMist} from './valley-climate.js';
import {zoneUniforms, bakeZones, zoneStrength} from './fog-zones.js';
import {addZoneMarch} from './zone-shader.js';
import {bankShader} from './bank-shader.js';
import {makeField, column} from './bank-field.js';
const {smoothstep} = MathUtils;
const settings = (bankDensity, bankLevel, bankHeight, bankCoverage, bankScale, bankPuffiness, bankDrift) => ({
  bankDensity,
  bankLevel,
  bankHeight,
  bankCoverage,
  bankScale,
  bankPuffiness,
  bankDrift,
  bankAmbientTint: 0.8,
  bankSunGlow: 1,
});
export const BANKS = {
  'Sea mist': settings(0.004, -4, 36, 0.64, 510, 0.6, 0.8),
  'Valley dawn': settings(0.003, 7, 48, 0.48, 245, 0.87, 0.7),
  'Dense harbour': settings(0.019, 8, 39, 0.88, 255, 0.55, 0.47),
  'Broken banks': settings(0.008, 12, 52, 0.45, 310, 1, 1.15),
};
export function automatic(w, dusk, day) {
  const morning = dusk * day,
    wet = w.foggy + 0.24 * w.stormy + 0.13 * w.rainy + 0.15 * w.overcast;
  return settings(
    0.0004 + 0.0026 * morning + 0.019 * wet,
    5 + 2 * morning,
    27 + 21 * morning + 38 * wet,
    Math.min(0.98, 0.26 + 0.22 * morning + 0.68 * wet),
    245,
    0.87,
    0.7,
  );
}
// Light on the banks for a sun direction, dusk 0-1 and daylight 0-1.
const cool = new Color(0.32, 0.435, 0.595),
  dawn = new Color(0.265, 0.219, 0.292),
  white = new Color(0.46, 0.51, 0.58),
  gold = new Color(1.05, 0.485, 0.205),
  moon = new Color(0.009, 0.021, 0.054);
export function tintBanks(u, {elevation, dusk, day, tint, storm, rain, flash}) {
  u.fogAmbient.value
    .copy(cool)
    .lerp(dawn, dusk)
    .lerp(white, 1 - tint)
    .lerp(moon, 1 - day)
    .multiplyScalar(1 - 0.73 * storm - 0.4 * rain + flash * 0.35);
  u.fogSun.value
    .setRGB(0.63, 0.61, 0.54)
    .lerp(gold, dusk)
    .multiplyScalar(smoothstep(elevation, 0.005, 0.14) * (1 - 0.96 * storm - 0.74 * rain));
}
export function createFog(view, volume, wind, weather) {
  const u = {
    fogProfile: {value: new Vector4()},
    fogShape: {value: new Vector4()},
    fogOffset: {value: new Vector2()},
    fogVector: {value: new Vector3()},
    fogWeights: {value: new Vector3()},
    fogShadowOffset: {value: new Vector2()},
    fogAmbient: {value: new Color()},
    fogSun: {value: new Color()},
    fogField: {value: null},
    fogLight: {value: null},
  };
  const climate = newClimate();
  const zones = {...zoneUniforms(), valleys: {value: false}, thermal: {value: climate.forcing}};
  let fixedMap, valleyMap;
  Object.assign(volume.uniforms, u, zones);
  // Only modify the demo's sky instance and its own cumulus extension.
  const sky = view.group.children.find((m) => m.material?.uniforms?.uHorizonHaze);
  const dome = sky.material,
    originalOrder = sky.renderOrder;
  Object.assign(dome.uniforms, u);
  dome.fragmentShader =
    bankShader +
    dome.fragmentShader.replace(
      '#include <tonemapping_fragment>',
      'gl_FragColor.rgb=bankColour(gl_FragColor.rgb,cameraPosition,normalize(vDir)*22000.);\n#include <tonemapping_fragment>',
    );
  volume.fragmentShader =
    bankShader +
    volume.fragmentShader.replace(
      'float dist=mix(visible,',
      `
   if(fogProfile.x>0. && trans<.999 && cameraWorld[3].y<fogProfile.y+fogProfile.z*1.55){
     float opacity=1.-trans;
     lit=opacity*bankColour(lit/opacity,cameraWorld[3].xyz,dir*(moment/opacity));
   }
   float dist=mix(visible,`,
    );
  volume.fragmentShader = addZoneMarch(volume.fragmentShader);
  let reference = '',
    previous = '';
  const lastWind = wind.clone();
  // Accumulate displacement so changing drift does not move the whole bank.
  const windDelta = new Vector2();
  const fog = {
    uniforms: u,
    zones,
    climate,
    mode: 'Auto',
    path: 'C',
    preset: 'Valley dawn',
    manual: {...BANKS['Valley dawn']},
    detail: 2,
    active: 'Off',
    near: 0,
    headroom: 0,
    adapt(slow, fast) {
      this.headroom = fast ? this.headroom + 1 : 0;
      if (slow && this.detail > 1) {
        this.detail = 1;
        this.headroom = 0;
        return true;
      }
      if (this.headroom >= 10 && this.detail === 1) {
        this.detail = 2;
        this.headroom = 0;
        return true;
      }
      return false;
    },
    prepare(w, day) {
      this.active = this.mode === 'Off' ? 'Off' : this.path;
      const d = volume.uniforms.dusk.value,
        s = volume.uniforms.flightLight.value.w;
      const procedural = this.active === 'E';
      zones.valleys.value = procedural;
      if (procedural) updateClimate(climate, weather, day);
      // The thermal model already handles coverage and evaporation.
      const p = (this.values =
        this.mode === 'Auto' ? (procedural ? BANKS['Valley dawn'] : automatic(w, d, s)) : this.manual);
      const stock = this.active === 'A';
      const key = stock ? JSON.stringify(p, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)) : '';
      if (reference !== key) {
        view.configure({appearance: stock ? {...p, heightFog: true, bankSteps: 16} : {heightFog: false}});
        reference = key;
      }
      if (previous !== this.active) {
        this.headroom = 0;
        volume.resetHistory();
        previous = this.active;
      }
      const enabled = this.active === 'C' || this.active === 'B';
      // The far-plane dome can now use early depth rejection behind terrain.
      sky.renderOrder = enabled ? 1000 : originalOrder;
      u.fogProfile.value.set(enabled ? p.bankDensity : 0, p.bankLevel, p.bankHeight * 2.5, p.bankCoverage);
      u.fogShape.value.set(
        1 / (p.bankScale * 26),
        p.bankPuffiness,
        this.active === 'C' ? this.detail : 0,
        p.bankSunGlow,
      );
      u.fogVector.value.copy(day.sunDir);
      const volumetric = this.active === 'D' || (procedural && climate.possible);
      zones.zoneSteps.value = volumetric ? (this.detail === 2 ? 20 : 12) : 0;
      zones.zoneSigma.value = volumetric ? p.bankDensity * 2.35 : 0;
      return enabled || volumetric || procedural;
    },
    update(scenery, air, eye, storm, rain, flash) {
      const p = this.values,
        v = u.fogProfile.value;
      this.near = 0;
      const procedural = this.active === 'E';
      const zone = this.active === 'D' || procedural;
      if (procedural && !climate.possible) return;
      if ((!v.x && !zone) || !v.w) return;
      if (zone)
        zones.zoneMap.value = procedural
          ? (valleyMap ??= bakeValleys(scenery.ground))
          : (fixedMap ??= bakeZones(scenery.ground));
      if (this.active === 'C' && !u.fogField.value) {
        // Undo the cloud drift in region() to keep the initial bake independent of first use.
        u.fogField.value = makeField(scenery.ground, (x, z) => air.region(x + wind.x * 0.6, z + wind.y * 0.6));
      }
      const d = volume.uniforms.dusk.value,
        f = volume.uniforms.flightLight.value;
      const dir = u.fogVector.value;
      windDelta.subVectors(wind, lastWind);
      u.fogOffset.value.addScaledVector(windDelta, p.bankDrift / 0.55);
      lastWind.copy(wind);
      u.fogShadowOffset.value
        .set(dir.x, dir.z)
        .multiplyScalar((520 - v.y - v.z * 0.3) / Math.max(0.08, dir.y))
        .sub(wind);
      u.fogWeights.value.copy(f);
      tintBanks(u, {elevation: dir.y, dusk: d, day: f.w, tint: p.bankAmbientTint, storm, rain, flash});
      // Match the near FogExp2 attenuation at chase distance without touching HUD or lens.
      const sigma = procedural
        ? zones.zoneSigma.value * localMist(valleyMap, eye, climate.forcing, p.bankLevel, p.bankHeight) * v.w
        : zone
          ? zones.zoneSigma.value *
            zoneStrength(zones.zoneMap.value, eye, zones.zoneMask.value, p.bankLevel, p.bankHeight) *
            v.w
          : v.x * v.w * column(eye.y, eye.y, 1, v.y, v.z);
      this.near = Math.sqrt(sigma / 24);
    },
    dispose() {
      u.fogField.value?.dispose();
      fixedMap?.dispose();
      valleyMap?.dispose();
    },
  };
  return fog;
}
