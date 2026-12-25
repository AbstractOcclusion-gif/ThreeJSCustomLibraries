import {Color, MathUtils, Vector3, Vector4} from 'three';
import {sunThrough} from '../atmosphere.js';
import {skyLight} from './sky-light.js';

// Light inside the low clouds, near and far, after Tailfin by Felix Yang (MIT licence,
// github.com/felixpy/tailfin, cloud-scattering.ts): light that met one droplet, a few or
// many leaves in its own directions, the shade fills with the colours of the real sky and
// the ground, and a low sun warms the bases more than the tops. Arithmetic only.
export const CLOUD_TWEAKS = Object.freeze({
  on: true,
  edges: 1, // glow of thin cloud in front of the sun
  back: 1, // light thrown back towards the sun
  sky: 1,
  ground: 1,
  warm: 1,
});
// Asymmetry and share of the three lobes of light that met one droplet. The first is
// limited: a real one is brighter than the screen and the bloom can take.
const ONCE = [
    [0.83, 0.38],
    [0.44, 0.36],
    [-0.33, 0.26],
  ],
  BRIGHTEST = 8,
  FEW = [0.3, 0.61],
  // Seen from the side with full sun the sum stays what it was, so exposure holds.
  SHARES = [0.45, 0.5, 0.14];
const lobe = (g, mu) => (1 - g * g) / (1 + g * g - 2 * g * mu) ** 1.5; // 1 if even all around
const ONCE_SIDE = ONCE.reduce((sum, [g, w]) => sum + w * lobe(g, 0), 0),
  FEW_SIDE = 1 - FEW[1] + FEW[1] * lobe(FEW[0], 0);
// Strength of each light in the units of the two marches.
const NEAR_SUN = [1.33, 1.36, 1.42],
  // Flyby's cached light follows two suns. Away from both it reads low at dusk.
  NEAR_DUSK_GAIN = 1.3,
  NEAR_SKY = 1.25,
  FAR_SUN = [1.25, 1.34, 1.47],
  FAR_SKY = 0.3,
  BASE_SHARE = 0.62, // of the sky that a base sees, close to the horizon
  LAND = [0.11, 0.112, 0.078],
  SEA = [0.03, 0.055, 0.08];
const TINT_BASE = [0.86, 0.66, 0.5],
  TINT_TOP = [1.1, 1.03, 0.92],
  LOW_SUN = [-0.035, 0.18],
  FOG_DUSK = [0.3, 0.5]; // by day the banks have the colours of the sky already
const SUN_KM = 3, // where the clouds receive the sun
  TOP_VIEW = 0.32, // sine of elevation of the mean sky above a top
  FADE_KM = [16, 30], // the planetary columns take over
  LOOK_EVERY = 1; // s between readings of land or sea
// The side of a tower faces the sun long after the ground has lost it.
const FACING = {lead: 0.035, power: 0.3};
const BETWEEN = 0.5, // of the cover greys the sky seen from a top
  SHADED_GROUND = 0.8, // of the cover keeps the sun from the ground below
  GROUND_GAIN = 6,
  FOG_SHARE = 0.65, // of the bank colour that follows the sky
  FOG_GAIN = 1.15;
const f = (x) => x.toFixed(4),
  v = (c) => `vec3(${c.map(f).join(',')})`;

export const cloudLightGLSL = `
#ifndef CLOUD_LIGHT
#define CLOUD_LIGHT
uniform vec4 cloudLook; // edges, back, warmth of a low sun, share of this model
uniform vec3 cloudTop,cloudBase,cloudGround,cloudBeam,cloudHaze;
float cloudLobe(float g,float mu){return (1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);}
// By the droplets met: one, a few, many. One reading for a whole ray.
vec3 cloudPhase(float mu){
 float once=${f(ONCE[0][1])}*min(cloudLobe(${f(ONCE[0][0])},mu),${f(BRIGHTEST)})*mix(1.,cloudLook.x,smoothstep(0.,.5,mu))+
   ${f(ONCE[1][1])}*cloudLobe(${f(ONCE[1][0])},mu)+${f(ONCE[2][1])}*cloudLobe(${f(ONCE[2][0])},mu)*mix(1.,cloudLook.y,smoothstep(0.,.5,-mu));
 float few=${f(1 - FEW[1])}+${f(FEW[1])}*cloudLobe(${f(FEW[0])},mu);
 return vec3(${f(SHARES[0] / ONCE_SIDE)}*once,${f(SHARES[1] / FEW_SIDE)}*few,${f(SHARES[2])});
}
// open: share of the sun that reaches the sample. h: 0 at the base, 1 at the top.
float cloudSun(vec3 phase,float open,float mass,float h){
 return phase.x*open*open*open*(1.-.3*mass)+phase.y*open*(.72+.28*h)+phase.z*sqrt(open)*(.4+.6*h);
}
vec3 cloudWarmth(float h){return mix(vec3(1.),mix(${v(TINT_BASE)},${v(TINT_TOP)},h),cloudLook.z);}
vec3 cloudShade(float h){return mix(cloudBase+cloudGround*(1.-h)*(1.-h),cloudTop,h);}
// The far march keeps one number a pixel. Its bright parts are the tops.
vec3 cloudTint(vec3 plain,float radiance){
 if(cloudLook.w<=0.)return plain;
 float h=smoothstep(.12,.95,radiance);
 return mix(plain,${f(FAR_SKY)}*cloudShade(h)+cloudBeam*radiance*${v(FAR_SUN)}*cloudWarmth(h),cloudLook.w);
}
#endif
`;

const UNIFORMS = ['cloudLook', 'cloudTop', 'cloudBase', 'cloudGround', 'cloudBeam', 'cloudHaze'];
export const cloudLightUniforms = (u) => Object.fromEntries(UNIFORMS.filter((k) => u[k]).map((k) => [k, u[k]]));

// The near march is Flyby's shader. Change its light, not its shapes.
export function lightNear(source) {
  const patch = (a, b) => {
    if (!source.includes(a)) throw Error('Missing cloud light hook: ' + a);
    source = source.replace(a, b);
  };
  patch('varying vec2 screenUV;', 'varying vec2 screenUV;' + cloudLightGLSL);
  patch(
    ' float trans=1.,moment=0.,lastStep=0.;',
    ` // At night the front keeps its own faint colours.
 float lightShare=cloudLook.w*flightLight.w;
 vec3 lobes=cloudPhase(mu);
 vec3 plainSolar=solar/(.98+forward*1.6);
 solar=mix(plainSolar,cloudBeam*${v(NEAR_SUN)}*(1.+${f(NEAR_DUSK_GAIN)}*dusk),lightShare);
 mist=mix(mist,cloudHaze,lightShare);
 float trans=1.,moment=0.,lastStep=0.;`,
  );
  patch(
    'float scatter=direct*(.43+.64*direct)*clamp(1.-noise*.014,.46,1.55);',
    `float scatter=mix(direct*(.43+.64*direct)*(.98+forward*1.6)*(.72+.28*mass),cloudSun(lobes,direct,mass,h),lightShare)*clamp(1.-noise*.014,.46,1.55);`,
  );
  patch(
    'vec3 shade=sky*(.13+.64*ambient+.25*h);',
    `vec3 shade=mix(sky,${f(NEAR_SKY)}*cloudShade(h),lightShare)*(.13+.64*ambient+.25*h);`,
  );
  patch('shade+=solar*scatter*(.72+.28*mass);', 'shade+=solar*scatter*mix(vec3(1.),cloudWarmth(h),lightShare);');
  return source;
}

// The far march, in place of its single forward lobe. Used by volume.js.
export const farSunGLSL = `cloudSun(lobes,beam,mass,h)*textureLight`;

export function createCloudLight(u, atlas) {
  const tweaks = {...CLOUD_TWEAKS},
    look = new Vector4();
  const colours = Object.fromEntries(UNIFORMS.slice(1).map((k) => [k, new Vector3()]));
  Object.assign(u, {cloudLook: {value: look}});
  for (const k in colours) u[k] = {value: colours[k]};
  const land = new Vector3(...LAND),
    sea = new Vector3(...SEA);
  let wait = 0,
    wet = null,
    grazing = 0,
    dusky = 0;
  const mist = new Color();
  return {
    tweaks,
    // Flyby tints its banks for a painted dawn. Between clouds lit by this sky they join it.
    tintFog({fogAmbient,fogSun}) {
      const {x, y, z} = colours.cloudBase;
      mist.setRGB(x, y, z).multiplyScalar(FOG_GAIN / BASE_SHARE);
      fogAmbient.value.lerp(mist, FOG_SHARE * look.w * dusky);
      if(fogSun){
        const beam=colours.cloudBeam;
        // Transfer the spectral shift of the same irradiance as cloud tops.
        const peak=Math.max(.08,beam.x,beam.y,beam.z);
        mist.setRGB(beam.x/peak,beam.y/peak,beam.z/peak).multiplyScalar(fogSun.value.r);
        fogSun.value.lerp(mist,.68*look.w);
        // Long, red paths can still illuminate a crest before the valley
        // floor clears the horizon. Keep the unlit side in skylight.
        const rim=look.w*(.94*dusky+1.24*grazing*tweaks.warm)*(1-u.skyGloom.value);
        fogSun.value.r+=rim*beam.x;
        fogSun.value.g+=rim*beam.y;
        fogSun.value.b+=rim*beam.z;
      }
    },
    update(s, dt) {
      const mu = s.up.dot(u.sun.value),
        cover = u.seaCover.value,
        gloom = u.skyGloom.value;
      grazing = 1 - MathUtils.smoothstep(mu, .025, .17);
      dusky = (1 - MathUtils.smoothstep(mu, ...FOG_DUSK)) * MathUtils.smoothstep(mu, ...LOW_SUN);
      wait -= dt;
      if (wet === null || wait <= 0) {
        wait = LOOK_EVERY;
        const target = atlas.explain(s.up).sea ? 1 : 0;
        wet = wet === null ? target : MathUtils.lerp(wet, target, 0.5);
      }
      look.set(
        tweaks.edges,
        tweaks.back,
        tweaks.warm * (1 - MathUtils.smoothstep(mu, ...LOW_SUN)),
        tweaks.on ? 1 - MathUtils.smoothstep(s.km, ...FADE_KM) : 0,
      );
      // Clouds make their own shade. The cover here only greys the sky between them.
      const between = BETWEEN * cover;
      skyLight(colours.cloudTop, TOP_VIEW, mu, between, gloom).multiplyScalar(tweaks.sky);
      skyLight(colours.cloudBase, 0, mu, cover, gloom).multiplyScalar(tweaks.sky * BASE_SHARE);
      skyLight(colours.cloudHaze, 0, mu, between, gloom);
      sunThrough(colours.cloudBeam, u.optics.value, SUN_KM, mu).multiplyScalar(Math.max(0, mu + FACING.lead) ** FACING.power);
      // Sunlit ground between the clouds.
      colours.cloudGround
        .lerpVectors(land, sea, wet)
        .multiply(colours.cloudBeam)
        .multiplyScalar(tweaks.ground * (1 - SHADED_GROUND * cover) * Math.max(0, mu) * GROUND_GAIN);
    },
  };
}
