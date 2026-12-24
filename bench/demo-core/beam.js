// Tycho's light: a beam from the mouth of the crater's shaft to the core, made visible by what little floats in its way.
import {AdditiveBlending, Color, CylinderGeometry, DoubleSide, MathUtils, Mesh, ShaderMaterial, Vector3} from 'three';
import {createNoiseVolume} from '../../src/core/volume-noise.js';
import {CRATERS, HULL, MOUTH} from './layout.js';

const END = {radius: .62, at: .7};   // it opens on its way and ends inside the metal
const INSIDE = .12;                  // share of its strength from inside it
const FILLS = .95;                   // of the opening in the hull: it never touches the wall of the shaft above
export function createTychoBeam() {
  const {direction, radius} = CRATERS.tycho, length = MOUTH - END.at, inShaft = (MOUTH - HULL) / length, top = (radius * FILLS - END.radius * inShaft) / (1 - inShaft), noise = createNoiseVolume({size: 32, period: 4, octaves: 3, seed: 41});
  const strength = {value: 1}, time = {value: 0};
  const material = new ShaderMaterial({
    uniforms: {uNoise: {value: noise}, uStrength: strength, uTime: time, uColor: {value: new Color(0xffe2b4)}, uAxis: {value: direction}},
    transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vAt, vNormal;
      varying float vDown;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0);
        vAt = at.xyz; vNormal = mat3(modelMatrix) * normal; vDown = uv.y;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      precision highp sampler3D;
      uniform sampler3D uNoise;
      uniform vec3 uColor, uAxis;
      uniform float uStrength, uTime;
      varying vec3 vAt, vNormal;
      varying float vDown;
      void main() {
        // Soft where the ray only grazes the shaft. Looking along it, there is no side left to see.
        vec3 view = normalize(cameraPosition - vAt), n = normalize(vNormal);
        float across = abs(dot(n, normalize(view - uAxis * dot(view, uAxis))));
        float dust = texture(uNoise, vAt * 0.35 - uAxis * uTime * 0.006).r * texture(uNoise, vAt * 1.1 + uTime * 0.004).r;
        gl_FragColor = vec4(uColor * uStrength * across * across * across * (0.10 + 0.55 * dust) * mix(0.45, 1.0, vDown), 1.0);
      }`,
  });
  const mesh = new Mesh(new CylinderGeometry(top, END.radius, length, 48, 1, true), material);
  mesh.position.copy(direction).multiplyScalar(END.at + length / 2);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction);
  return {
    mesh,
    // eye: from inside the beam its sides are all round: it is mostly seen through there.
    update(dt, share, eye) {
      time.value += dt;
      const high = eye.dot(direction), wide = MathUtils.lerp(END.radius, top, MathUtils.clamp((high - END.at) / length, 0, 1)), off = Math.sqrt(Math.max(0, eye.lengthSq() - high * high)) / wide;
      strength.value = share * (high < END.at ? 1 : MathUtils.lerp(INSIDE, 1, MathUtils.smoothstep(off, .7, 1.6)));
    },
    dispose() { mesh.geometry.dispose(); material.dispose(); noise.dispose(); },
  };
}
