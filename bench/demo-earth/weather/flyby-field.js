import {MathUtils, Vector2, Vector3} from 'three';
import {direction, eastAt, RADIUS} from '../navigation.js';
import {localFormationGLSL} from './formations.js';

// Measured isosurfaces from Flyby 17 weather-panel.js. The UI module
// owns this calibration privately and is deliberately left unchanged.
const curve = [
  434.0, 259.36, 253.63, 249.32, 244.89, 240.96, 236.3, 230.58, 223.54, 212.56, 201.28, 189.89, 179.4, 170.41,
  161.9, 153.82, 146.12, 138.47, 130.94, 124.26, 117.61, 110.59, 103.76, 100.35, 93.53, 86.71, 83.29, 76.47,
  69.65, 66.24, 59.41, 56.0, 49.18, 42.35, 35.53, 28.71, 21.88, 15.06, 8.24, 1.41, -5.41, -15.65, -22.47,
  -29.29, -36.12, -42.94, -49.76, -56.59, -63.41, -66.82, -71.46, -75.01, -78.9, -82.45, -85.67, -89.62,
  -94.12, -97.53, -100.94, -104.84, -111.18, -114.59, -120.21, -124.82, -128.24, -132.58, -135.67, -141.26,
  -145.29, -149.43, -155.17, -158.94, -162.78, -167.02, -172.38, -176.0, -181.63, -186.49, -190.91, -196.47,
  -203.25, -209.03, -214.19, -221.15, -227.18, -234.0, -240.82, -247.65, -254.71, -262.14, -270.17, -277.92,
  -285.72, -295.41, -307.98, -322.59, -339.77, -359.26, -377.09, -403.68, -562.0,
];
export function localCut(cover) {
  const x = MathUtils.clamp(cover, 0, 1) * 100,
    i = Math.floor(x);
  return MathUtils.lerp(curve[i], curve[Math.min(100, i + 1)], x - i);
}

export const localBase = 0.52,
  localTop = 2.824,
  localLimit = localTop + 11.9;
export const localShare = [0.34, 0.37, 0.4, 0.44, 0.49, 0.56, 0.68];
export const localWeight = '(1.-smoothstep(8.,14.724,heightKm))';

const reference = direction(39, -26);
const metres = RADIUS * 1000;
// Use geodetic directions, never the rotating chase camera or the terrain
// origin. Transport the horizontal axes with the tangent plane at the poles.
export function flybyFrame() {
  const previous = new Vector3(),
    east = new Vector3(),
    south = new Vector3();
  const centre = new Vector2(),
    wind = new Vector2(),
    delta = new Vector3();
  let stamp, epoch, pendingWind;
  return {
    east,
    south,
    centre,
    wind,
    restoreWind(values) { pendingWind = values; },
    move(up, seconds, velocity, replay, marine = false) {
      delta.subVectors(up, previous);
      const reset =
        epoch !== replay || stamp === undefined || delta.length() * RADIUS > 40 || seconds < stamp;
      if (marine) {
        // This chart covers the short Lab route only. Keep the 8,960 m cache
        // origin stable through camera cuts, turn-backs and replay starts.
        const lat = Math.asin(up.z), lon = Math.atan2(up.y, up.x);
        east.copy(eastAt(up));
        south.crossVectors(east, up).normalize();
        centre.set((lon - 5.25 * Math.PI / 180) * metres * Math.cos(43 * Math.PI / 180),
                   (43 * Math.PI / 180 - lat) * metres);
        wind.set(velocity[0] * seconds, -velocity[1] * seconds);
        pendingWind = null;
        previous.copy(up);
        stamp = seconds;
        epoch = replay;
        return reset;
      }
      if (reset) {
        east.copy(eastAt(up));
        if (east.lengthSq() < 0.5) east.set(0, 1, 0);
        const anchor = up.distanceTo(reference) * RADIUS < 60 ? reference : up;
        delta.subVectors(up, anchor).multiplyScalar(metres);
        south.crossVectors(east, up).normalize();
        centre.set(delta.dot(east), delta.dot(south));
        // Keep the replay anchored. Other launches sample the chart at
        // their own coordinates instead of spawning in the same tower.
        if (anchor === up)
          centre.set(
            (Math.atan2(up.y, up.x) * Math.hypot(up.x, up.y) * metres) % 8960,
            -(Math.asin(MathUtils.clamp(up.z, -1, 1)) * metres) % 8960,
          );
        wind.set(0, 0);
      } else {
        centre.x += metres * delta.dot(east);
        centre.y += metres * delta.dot(south);
        east.addScaledVector(up, -east.dot(up)).normalize();
        south.crossVectors(east, up);
      }
      const dt = reset ? seconds : seconds - stamp;
      wind.x += velocity[0] * dt;
      wind.y -= velocity[1] * dt;
      if (pendingWind) {
        wind.fromArray(pendingWind);
        pendingWind = null;
      }
      previous.copy(up);
      stamp = seconds;
      epoch = replay;
      return reset;
    },
  };
}

// The native shader owns the actual density expression. Extract its
// lookup and curl block for the separate async probe and sun grid.
export function flybyDensity(source) {
  if (!source) return 'uniform bool fly17; float flyMass(vec3 p,float h,float t){return 0.;}';
  function block(from, to) {
    const a = source.indexOf(from),
      b = source.indexOf(to, a);
    if (a < 0 || b < a) throw Error('Missing Flyby field hook ' + from);
    return source.slice(a, b);
  }
  return `
uniform bool fly17;
uniform vec3 axis17, south17;
uniform vec2 eye17,uCloudOffset;
uniform float cut,amount,elapsed,uCloudBottom,uCloudThickness,uCloudDetail,uCloudMapScale;
uniform sampler2D tCloudWeather;
const float span=8960.;
${localFormationGLSL}
${block('vec4 lookup(vec3 p)', 'float dither(')}
float flyMass(vec3 offset,float altitude,float at){
 vec3 p=vec3(eye17.x+1000.*dot(offset,axis17)-uCloudOffset.x,altitude,eye17.y+1000.*dot(offset,south17)-uCloudOffset.y);
 if(amount<=0.||p.y<=uCloudBottom||p.y>=uCloudBottom+uCloudThickness)return 0.;
 vec3 advect=elapsed*vec3(2.7,-5.8,-.67);
 ${block('vec4 c=lookup(p);', 'float localStep=')}
 return mass;
}`;
}
