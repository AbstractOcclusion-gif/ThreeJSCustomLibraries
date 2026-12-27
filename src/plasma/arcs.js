// Electric arcs between two points: a jagged path, drawn anew every few hundredths of a second while the arc lives.
// The path is LightningArcs of Bert's ParallaxWallpaper; here each one is a ribbon that faces the camera, in one draw.
import {AdditiveBlending, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3} from 'three';
import {assertFrameTime} from '../core/validate.js';
import {checkFields} from '../core/fields.js';

export const PLASMA_ARC_FIELDS = Object.freeze({
  width: {label: 'Arc width', min: .001, max: 1, step: .001},          // units of the scene
  brightness: {label: 'Arc brightness', min: 0, max: 10, step: .05},
  jaggedness: {label: 'Jaggedness', min: 0, max: 1, step: .01},        // share of the arc's length
  flicker: {label: 'Redrawn every (s)', min: .01, max: .5, step: .01},
});
export const PLASMA_ARC_DEFAULTS = Object.freeze({width: .035, brightness: 2.5, jaggedness: .35, flicker: .05});
const POINTS = 18;                // along one arc
const LEAST_WIDTH = .0022;        // share of the distance: a far arc stays about this wide on screen, and does not break up
const COLOR = 0x8fb4ff;
const VERTEX = /* glsl */`
attribute vec3 along;
attribute vec2 ribbon;   // side -1 or 1, strength
uniform float uWidth;
varying vec2 vRibbon;
void main() {
  vRibbon = ribbon;
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  vec3 side = cross((modelViewMatrix * vec4(along, 0.0)).xyz, at.xyz);
  at.xyz += side / max(length(side), 0.000001) * ribbon.x * max(uWidth, ${LEAST_WIDTH.toFixed(4)} * -at.z);
  gl_Position = projectionMatrix * at;
}`;
const FRAGMENT = /* glsl */`
uniform vec3 uColor;
uniform float uBrightness;
varying vec2 vRibbon;
void main() {
  float off = vRibbon.x * vRibbon.x;
  vec3 light = vec3(1.0) * exp(-off * 40.0) + uColor * exp(-off * 5.0) * 0.6;
  gl_FragColor = vec4(light * (1.0 - off) * vRibbon.y * uBrightness, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// capacity: arcs alive at once; one more takes the place of the oldest. Returns {mesh, look, color, active,
// strike(start, end, seconds), update(dt), dispose()}; points are in the axes of the mesh.
export function createPlasmaArcs({capacity = 16, random = Math.random, ...overrides} = {}) {
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 128) throw new RangeError('Plasma arcs take a capacity of 1 to 128');
  checkFields(PLASMA_ARC_FIELDS, overrides, 'plasma arc');
  const look = Object.fromEntries(Object.entries({...PLASMA_ARC_DEFAULTS, ...overrides}).map(([key, value]) => [key, {value}]));
  const arcs = Array.from({length: capacity}, () => ({start: new Vector3(), end: new Vector3(), left: 0, seconds: 1, wait: 0}));
  const vertices = capacity * POINTS * 2, geometry = new BufferGeometry();
  const attribute = (name, size) => geometry.setAttribute(name, new Float32BufferAttribute(new Float32Array(vertices * size), size).setUsage(DynamicDrawUsage)).getAttribute(name);
  const position = attribute('position', 3), along = attribute('along', 3), ribbon = attribute('ribbon', 2);
  const index = [];
  for (let a = 0; a < capacity; a++) for (let k = 0; k < POINTS - 1; k++) {
    const v = (a * POINTS + k) * 2;
    index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
  }
  geometry.setIndex(index);
  const color = new Color(COLOR);
  const material = new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: {uWidth: look.width, uBrightness: look.brightness, uColor: {value: color}},
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  const path = Array.from({length: POINTS}, () => new Vector3()), line = new Vector3(), one = new Vector3(), two = new Vector3();
  let next = 0;
  // A random walk to either side of the straight line, held to it at both ends.
  function redraw(a) {
    const {start, end} = arcs[a], length = line.subVectors(end, start).length();
    one.set(-line.y, line.x, 0);
    if (one.lengthSq() < 1e-12) one.set(1, 0, 0);
    one.normalize();
    two.crossVectors(line, one).normalize();
    let walkOne = 0, walkTwo = 0;
    path.forEach((p, k) => {
      const t = k / (POINTS - 1), reach = look.jaggedness.value * length * Math.sin(Math.PI * t) / Math.sqrt(POINTS);
      walkOne += random() * 2 - 1;
      walkTwo += random() * 2 - 1;
      p.copy(start).addScaledVector(line, t).addScaledVector(one, walkOne * reach).addScaledVector(two, walkTwo * reach);
    });
    path.forEach((p, k) => {
      const v = (a * POINTS + k) * 2, before = path[Math.max(0, k - 1)], after = path[Math.min(POINTS - 1, k + 1)];
      for (const side of [0, 1]) {
        position.setXYZ(v + side, p.x, p.y, p.z);
        along.setXYZ(v + side, after.x - before.x, after.y - before.y, after.z - before.z);
      }
    });
    position.needsUpdate = along.needsUpdate = true;
  }
  function fade(a) {
    const strength = Math.max(0, arcs[a].left / arcs[a].seconds);
    for (let v = a * POINTS * 2, last = v + POINTS * 2; v < last; v += 2) {
      ribbon.setXY(v, -1, strength);
      ribbon.setXY(v + 1, 1, strength);
    }
    ribbon.needsUpdate = true;
  }
  return {
    mesh, look, color,
    get active() { return arcs.filter(arc => arc.left > 0).length; },
    strike(start, end, seconds = .5) {
      if (!(seconds > 0)) throw new RangeError('An arc lives for more than 0 seconds');
      const arc = arcs[next];
      arc.start.copy(start);
      arc.end.copy(end);
      arc.left = arc.seconds = seconds;
      arc.wait = 0;
      redraw(next);
      fade(next);
      mesh.visible = true;
      next = (next + 1) % capacity;
    },
    update(dt) {
      assertFrameTime(dt, 'Plasma arcs');
      let alive = false;
      for (let a = 0; a < capacity; a++) {
        const arc = arcs[a];
        if (arc.left <= 0) continue;
        arc.left -= dt;
        arc.wait += dt;
        alive ||= arc.left > 0;
        if (arc.left > 0 && arc.wait >= look.flicker.value) { arc.wait = 0; redraw(a); }
        fade(a);
      }
      mesh.visible = alive;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
