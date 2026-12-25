import {Color, LinearFilter, MathUtils, RepeatWrapping, Vector2, Vector3, Vector4} from 'three';
import {basinField, bankClimate} from './basin.js';
import {valleyMarch} from './basin-shader.js';
import {bankShader} from '../../demo-flyby/bank-shader.js';
import {makeField, SIZE} from '../../demo-flyby/bank-field.js';
import {BANKS, automatic, tintBanks} from '../../demo-flyby/fog.js';
import {eastAt, northAt, RADIUS} from '../navigation.js';

// Flyby 17's fog banks for the whole planet. Flyby owns the profile, the noise
// and the colours. Earth supplies the ground level, the frame and the shadows.
export const FOG_LAYER = 75;
// Flyby bakes where its valleys lie. Here the ground at the end of the ray tells:
// mist gathers on the floor and thins out on the slopes.
const BASIN = 'vec2 basin=vec2(.54+fogPool,.5);';
const OPEN_SHADE = 'shade=.68;';

function swap(source, from, to) {
  if (!source.includes(from)) throw Error('Missing Flyby fog hook: ' + from);
  return source.replaceAll(from, to);
}
const SHADE = 'shade=dot(textureLod(fogLight,(mid.xz+fogShadowOffset)/8960.+.5,0.).rgb,fogWeights);';
// The near cloud march keeps Flyby's own shader, minus the Collioure light map.
export const localFog = (source) => valleyMarch(swap(source, SHADE, OPEN_SHADE)
  .replace('uniform vec4 fogProfile;', 'uniform float volumeMist;uniform vec4 fogProfile;')
  .replace('dist*tau*fogProfile.x','dist*tau*fogProfile.x*(1.-volumeMist)'));

// The globe has no free sampler, so the noise lives in the weather array.
const planetBank = [
  [
    'uniform sampler2D fogField, fogLight;',
    'vec4 fogTap(vec2 uv);float airLight(vec3 offset,float km);uniform vec3 fogAxis,fogSouth;float fogPool=0.;',
  ],
  ['vec4 fixedCell=textureLod(fogField,site+.5,lod);', ''],
  ['vec2 basin=mix(fixedCell.ra,vec2(.54,.5),edge);', BASIN],
  ['textureLod(fogField,flow+.5,lod)', 'fogTap(flow+.5)'],
  ['textureLod(fogField,flow+.5-span*fogShape.x*.29,lod)', 'fogTap(flow+.5-span*fogShape.x*.29)'],
  [
    'textureLod(fogField,mat2(1.43,1.18,-1.18,1.43)*flow+mass.bg*.033,lod+.35)',
    'fogTap(mat2(1.43,1.18,-1.18,1.43)*flow+mass.bg*.033)',
  ],
  [SHADE, 'shade=airLight(.001*((mid.x-origin.x)*fogAxis+(mid.z-origin.z)*fogSouth),mid.y*.001);'],
].reduce((s, [from, to]) => swap(s, from, to), bankShader);

export const planetFogGLSL = `
${planetBank}
uniform vec2 fogEye;uniform float volumeMist;
// Eye to surface in km, kept by airPoint. Tiles and home sites number their metres differently.
vec3 fogRay=vec3(0.);
vec3 heightFog(vec3 rgb,vec3 p){
 if(fogProfile.x<=0.||volumeMist>=1.)return rgb;
 float eye=heightKm*1000.;
 vec2 side=1000.*vec2(dot(fogRay,fogAxis),dot(fogRay,fogSouth));
 float slope=(p.y-fogProfile.y)/fogProfile.z;
 fogPool=slope<3.?.3*(1.-smoothstep(0.,.6,slope))-.25*smoothstep(.6,1.6,slope):0.;
 return mix(bankColour(rgb,vec3(fogEye.x,eye,fogEye.y),vec3(side.x,p.y-eye,side.y)),rgb,volumeMist);
}
`;
export const fogTapGLSL = `vec4 fogTap(vec2 uv){return textureLod(weatherCube,vec3(uv,${FOG_LAYER}.),0.);}`;

const flat = () =>
  makeField(
    () => 0,
    () => [0.5],
  );
// Resample the periodic noise to the side of the weather array.
export function fogLayer(size) {
  const map = flat(),
    source = map.image.data,
    out = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) * SIZE) / size - 0.5,
        y = ((j + 0.5) * SIZE) / size - 0.5,
        a = Math.floor(x),
        b = Math.floor(y);
      const at = (dx, dy) => 4 * (((b + dy + SIZE) % SIZE) * SIZE + ((a + dx + SIZE) % SIZE));
      for (let k = 0; k < 4; k++)
        out[4 * (j * size + i) + k] = Math.round(
          MathUtils.lerp(
            MathUtils.lerp(source[at(0, 0) + k], source[at(1, 0) + k], x - a),
            MathUtils.lerp(source[at(0, 1) + k], source[at(1, 1) + k], x - a),
            y - b,
          ),
        );
    }
  map.dispose();
  return out;
}

export const FOG_TWEAKS = Object.freeze({
  mode: 'Auto', // Off, Auto or Manual
  amount: 1, // multiplies the automatic density
  lift: 0, // metres above the valley floor
  haze: 1, // the thin blue haze under the banks
  ...BANKS['Valley dawn'],
});
const RING_KM = 4,
  FLOOR_SECONDS = 4;

export function createHeightFog(u, frame, ground) {
  const basin = basinField(ground,frame);
  const uniforms = {
    ...basin.uniforms, mistShadows:{value:false}, mistShift:u.columnShift, mistZoom:u.columnZoom,
    fogLight:u.gulf,
    fogProfile: {value: new Vector4()},
    fogShape: {value: new Vector4()},
    fogOffset: {value: new Vector2()},
    fogShadowOffset: {value: new Vector2()},
    fogWeights: {value: new Vector3()},
    fogVector: {value: new Vector3()},
    fogAmbient: {value: new Color()},
    fogSun: {value: new Color()},
    fogAxis: {value: frame.east},
    fogSouth: {value: frame.south},
    fogEye: {value: frame.centre},
    hazeAmount: {value: 1},
  };
  Object.assign(u, uniforms);
  const near = flat(),
    point = new Vector3(),
    east = new Vector3(),
    north = new Vector3(),
    lastWind = new Vector2(),
    moved = new Vector2();
  near.magFilter = LinearFilter;
  near.wrapS = near.wrapT = RepeatWrapping;
  const tweaks = {...FOG_TWEAKS};
  let floor = 0,
    previous = null;
  // The second lowest of nine points: the valley floor, never a lone pit.
  function valleyFloor(up) {
    east.copy(eastAt(up));
    north.copy(northAt(up));
    const heights = [ground(up)];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      point
        .copy(up)
        .addScaledVector(east, (Math.cos(a) * RING_KM) / RADIUS)
        .addScaledVector(north, (Math.sin(a) * RING_KM) / RADIUS)
        .normalize();
      heights.push(ground(point));
    }
    return Math.max(0, heights.sort((a, b) => a - b)[1]);
  }
  return {
    uniforms,
    near,
    tweaks,
    restoreOffset(offset) {
      uniforms.fogOffset.value.fromArray(offset);
      previous = null; // Ignore the old frame's wind delta on the next sample.
    },
    get floor() {
      return floor;
    },
    // Sample once before the air march. Wind is advanced by the bridge
    // during the march setup, so its delta still belongs to update below.
    sampleFloor(s, dt) {
      const target = valleyFloor(s.up);
      const jump = !previous || previous.distanceTo(s.up) * RADIUS > RING_KM;
      previous = (previous ?? new Vector3()).copy(s.up);
      floor = jump ? target : MathUtils.damp(floor, target, 1 / FLOOR_SECONDS, dt);
      return jump;
    },
    update(s, jump, {weights, dusk, day, sun, storm, rain, dt, sky, level, wind}) {
      const p = tweaks.mode === 'Manual' ? tweaks : automatic(weights, dusk, day);
      uniforms.hazeAmount.value = tweaks.haze;
      const amount = tweaks.mode === 'Off' ? 0 : tweaks.mode === 'Auto' ? tweaks.amount : 1;
      uniforms.fogProfile.value.set(
        p.bankDensity * amount * (1 - MathUtils.smoothstep(s.km, 6, 14)),
        floor + p.bankLevel + tweaks.lift,
        p.bankHeight * 2.5,
        p.bankCoverage,
      );
      uniforms.fogShape.value.set(1 / (p.bankScale * 26), p.bankPuffiness, 2, p.bankSunGlow);
      uniforms.fogVector.value.copy(sun);
      // Accumulate the drift, so that changing it does not move the whole bank.
      moved.subVectors(frame.wind, lastWind);
      if (!jump) uniforms.fogOffset.value.addScaledVector(moved, p.bankDrift);
      lastWind.copy(frame.wind);
      const manual=tweaks.mode==='Manual';
      const climate=bankClimate(sky?.dewSpreadC,Math.max(p.bankCoverage,rain),wind,sun.y);
      // Only the deferred pass has both this frame's relief and the new depth.
      const volume=!!(u.fly17?.value && u.cloudsAfter?.value && !s.flybyPass && !s.marine57);
      if(volume && !manual && climate<.09){
        // Skip the grid when the air dries out. Fade both integrals together.
        uniforms.fogProfile.value.x*=MathUtils.smoothstep(climate,.025,.09);
      }
      basin.update(s,jump,dt,volume,
        sun,climate,uniforms.fogProfile.value,manual,level);
      uniforms.mistClimate.value.w=p.bankLevel+tweaks.lift;
      uniforms.mistShadows.value=Boolean(u.projected?.value && u.castShadows?.value && sun.y>.06);
      tintBanks(uniforms, {elevation: sun.y, dusk, day, tint: p.bankAmbientTint, storm, rain, flash: sky?.pulse??0});
    },
    dispose() {
      basin.dispose();
      near.dispose();
    },
  };
}
