// Sparks: hot drops thrown from where an arc lands, that fall to a centre and cool from white to red on the way. Each
// flies its whole life in the vertex shader; a burst only writes how it starts. One draw.
import {AdditiveBlending, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3} from 'three';
import {assertFrameTime} from '../core/validate.js';
import {checkFields} from '../core/fields.js';

export const PLASMA_SPARK_FIELDS = Object.freeze({
  size: {label: 'Spark size', min: .0005, max: .2, step: .0005},       // units of the scene
  brightness: {label: 'Spark brightness', min: 0, max: 20, step: .1},
  pull: {label: 'Fall', min: 0, max: 20, step: .05},                   // units/s2, to the centre
  trail: {label: 'Trail (s)', min: 0, max: .5, step: .005},            // each spark is drawn as long as it flies in this time
});
export const PLASMA_SPARK_DEFAULTS = Object.freeze({size: .0045, brightness: 7, pull: .55, trail: .1});
const BURST = {count: 16, speed: .6, spread: .8, seconds: 1.8};
const LEAST_SIZE = .0013;                                              // share of the distance, as an arc's
const FLOATS = 4, NEVER = -1e6;

// centre: the origin of the mesh. floor: the distance from it at which a spark goes out. capacity: sparks alive at once;
// more take the place of the oldest. Returns {mesh, look, burst(at, way, {count, speed, spread, seconds}), update(dt), dispose()}.
export function createPlasmaSparks({capacity = 512, floor = 0, random = Math.random, ...overrides} = {}) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 8192) throw new RangeError('Plasma sparks take a capacity of 1 to 8192');
  checkFields(PLASMA_SPARK_FIELDS, overrides, 'plasma spark');
  const look = Object.fromEntries(Object.entries({...PLASMA_SPARK_DEFAULTS, ...overrides}).map(([key, value]) => [key, {value}])), time = {value: 0};
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const born = new InstancedBufferAttribute(new Float32Array(capacity * FLOATS).fill(NEVER), FLOATS).setUsage(DynamicDrawUsage), thrown = new InstancedBufferAttribute(new Float32Array(capacity * FLOATS).fill(1), FLOATS).setUsage(DynamicDrawUsage);
  geometry.setAttribute('born', born);      // where, when
  geometry.setAttribute('thrown', thrown);  // speed, seconds to live
  geometry.instanceCount = capacity;
  const material = new ShaderMaterial({
    uniforms: {uTime: time, uSize: look.size, uBrightness: look.brightness, uPull: look.pull, uTrail: look.trail, uFloor: {value: floor}},
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,   // the strips turn to the eye with their back
    vertexShader: /* glsl */`
      attribute vec4 born, thrown;
      uniform float uTime, uSize, uPull, uTrail, uFloor;
      varying vec3 vSpark;   // across, along, age 0 to 1
      vec3 flown(float t) { return born.xyz + thrown.xyz * t - normalize(born.xyz) * 0.5 * uPull * t * t; }
      void main() {
        float t = uTime - born.w, age = t / thrown.w;
        vec3 head = flown(t), tail = flown(max(t - uTrail, 0.0));
        vSpark = vec3(position.xy, age);
        vec4 a = modelViewMatrix * vec4(head, 1.0), b = modelViewMatrix * vec4(tail, 1.0);
        vec3 way = a.xyz - b.xyz, side = cross(way, a.xyz);
        side = length(side) > 1e-9 ? normalize(side) : vec3(1.0, 0.0, 0.0);
        float size = max(uSize, ${LEAST_SIZE.toFixed(4)} * -a.z) * (1.0 - 0.6 * age);
        vec4 at = mix(b, a, position.y);
        at.xyz += side * position.x * size + (length(way) > 1e-9 ? normalize(way) : vec3(0.0)) * (position.y - 0.5) * 2.0 * size;
        gl_Position = t < 0.0 || age >= 1.0 || length(head) < uFloor ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      uniform float uBrightness;
      varying vec3 vSpark;
      void main() {
        float across = 1.0 - vSpark.x * vSpark.x, along = vSpark.y * vSpark.y * (1.0 - smoothstep(0.85, 1.0, vSpark.y)), age = vSpark.z;
        // Iron as it cools: white, yellow, orange, a dull red.
        vec3 heat = mix(mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.62, 0.18), smoothstep(0.0, 0.3, age)), vec3(0.9, 0.16, 0.02), smoothstep(0.35, 0.95, age));
        gl_FragColor = vec4(heat * across * across * along * uBrightness * pow(1.0 - age, 0.8), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material), speed = new Vector3();
  mesh.frustumCulled = false;
  mesh.visible = false;
  let next = 0, until = 0;
  return {
    mesh, look,
    // at: where; way: the direction they leave in, of length 1. spread: 0 one jet, 1 to all sides.
    burst(at, way, options = {}) {
      const {count, speed: pace, spread, seconds} = {...BURST, ...options};
      if (!(seconds > 0) || !(count >= 0)) throw new RangeError('A burst of sparks needs a count and seconds above 0');
      for (let i = 0; i < count; i++) {
        speed.set(random() - .5, random() - .5, random() - .5).normalize().multiplyScalar(spread).add(way).multiplyScalar(pace * (.3 + random()));
        born.setXYZW(next, at.x, at.y, at.z, time.value);
        thrown.setXYZW(next, speed.x, speed.y, speed.z, seconds * (.45 + .55 * random()));
        next = (next + 1) % capacity;
      }
      born.needsUpdate = thrown.needsUpdate = true;
      until = Math.max(until, time.value + seconds);
      mesh.visible = true;
    },
    update(dt) {
      assertFrameTime(dt, 'Plasma sparks');
      time.value += dt;
      mesh.visible = time.value < until;
    },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
