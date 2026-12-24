// Real steel near the eye: the modules closest to the camera are drawn as they are built, the rest stays lines.
import {Float32BufferAttribute, InstancedMesh, ShaderMaterial, Sphere, Vector3} from 'three';
import {createSocketGeometry} from '../../src/cable/socket.js';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {steelFinish} from '../../src/destruction/three/steel-finish.js';
import {createTrussGeometry} from '../../src/destruction/three/truss.js';
import {METRE} from './skeleton.js';
import {LIGHT_GLSL} from './steel.js';

const BEHIND = 1.8;            // a module behind the eye counts as this much further away
// Picks the modules nearest to the eye. tiers: [{detail, most, range}], the finest first; a module takes the first
// tier with room, within its range. geometry, here or in a tier: in place of a definition. onChange(index, shown): it entered or left the tiers.
export function createNearModules({definition, geometry, matrices, material, tiers, onChange = null}) {
  const sphere = new Sphere(), centre = new Vector3(), eye = new Vector3(), look = new Vector3();
  const meshes = tiers.map(({detail, most, geometry: own}) => {
    const mesh = new InstancedMesh(own ?? geometry ?? createTrussGeometry(definition, {detail}), material, Math.min(most, matrices.length));
    mesh.count = 0;
    mesh.frustumCulled = false;
    return mesh;
  });
  meshes[0].geometry.computeBoundingSphere();
  sphere.copy(meshes[0].geometry.boundingSphere);
  const centres = matrices.map(matrix => sphere.center.clone().applyMatrix4(matrix)), size = sphere.radius * matrices[0].getMaxScaleOnAxis();
  const room = tiers.reduce((sum, {most}) => sum + Math.min(most, matrices.length), 0), picked = new Int32Array(room), distances = new Float32Array(room), shown = new Uint8Array(matrices.length), wanted = new Uint8Array(matrices.length);
  return {
    meshes,
    // Share of the ranges in use, for a slower machine.
    share: 1,
    // How far the last tier reaches just now: less than its range where modules crowd.
    reach: tiers.at(-1).range,
    // at, forward: the eye and where it looks, in the axes of the matrices.
    update(at, forward) {
      eye.copy(at);
      look.copy(forward);
      const {share} = this, far = tiers.at(-1).range * share;
      let count = 0, left = far;
      for (let i = 0; i < centres.length; i++) {
        centre.subVectors(centres[i], eye);
        const gap = Math.max(0, centre.length() - size), distance = centre.dot(look) < -size ? gap * BEHIND : gap;
        if (distance > far) continue;
        if (count === room && distance >= distances[room - 1]) { left = Math.min(left, distance); continue; }
        if (count === room) left = Math.min(left, distances[room - 1]);
        let k = count < room ? count++ : room - 1;
        for (; k > 0 && distances[k - 1] > distance; k--) { distances[k] = distances[k - 1]; picked[k] = picked[k - 1]; }
        distances[k] = distance;
        picked[k] = i;
      }
      this.reach = left;
      for (const mesh of meshes) mesh.count = 0;
      wanted.fill(0);
      for (let k = 0; k < count; k++) {
        const tier = tiers.findIndex(({range, most}, t) => distances[k] <= range * share && meshes[t].count < most);
        if (tier < 0) continue;
        meshes[tier].setMatrixAt(meshes[tier].count++, matrices[picked[k]]);
        wanted[picked[k]] = 1;
      }
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
      if (onChange) for (let i = 0; i < wanted.length; i++) if (wanted[i] !== shown[i]) onChange(i, !!wanted[i]);
      shown.set(wanted);
    },
    dispose() { for (const mesh of meshes) { mesh.geometry.dispose(); mesh.dispose(); } },
  };
}
// The steel finish of the library in the light of the Moon. base, lace: colours of the chords and of what laces them.
// fade: {value}, distance at which the lacing is gone; without it nothing is dissolved, and the shader throws no pixel
// away: a tablet can then skip the steel that is hidden. finish: levels of steelFinish.
export function createNearSteelMaterial(light, {base, lace = base, fade = null, lamps = 0, finish = {}}) {
  const steel = steelFinish({...finish, paint: 0xffffff});
  return new ShaderMaterial({
    defines: fade ? {FADES: 1} : {},
    uniforms: {...light, ...steel.uniforms, uBase: {value: base}, uLace: {value: lace}, uFade: fade ?? {value: 0}, uLamps: {value: lamps}},
    vertexShader: /* glsl */`
      ${steel.vertexDeclarations}
      varying vec3 vAt, vFacing, vViewPosition;
      varying float vSeed;
      void main() {
        // modelMatrix: the rings of the core turn.
        vec4 at = modelMatrix * instanceMatrix * vec4(position, 1.0), seen = viewMatrix * at;
        ${steel.vertex}
        vAt = at.xyz; vFacing = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        vViewPosition = -seen.xyz / ${METRE.toFixed(4)};
        vSeed = dot(instanceMatrix[0].xyz + instanceMatrix[1].xyz, vec3(700.0, 1300.0, 500.0));
        // Each module has weathered in its own way.
        vSteelAt += 40.0 * fract(vSeed * vec3(0.37, 0.73, 0.19));
        gl_Position = projectionMatrix * seen;
      }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      varying vec3 vAt, vFacing, vViewPosition;
      varying float vSeed;
      ${FINISH_GLSL}
      ${steel.declarations}
      uniform vec3 uBase, uLace;
      uniform float uFade, uLamps;
      void main() {
        float chord = step(0.95, vSteelTone);
        #ifdef FADES
        // Lacing dissolves before its module goes back to three lines.
        if (chord < 0.5 && cell(vec3(gl_FragCoord.xy, 1.0)) < smoothstep(uFade * 0.7, uFade, distance(vAt, cameraPosition))) discard;
        #endif
        vec4 diffuseColor = vec4(1.0);
        float roughnessFactor = 0.5, metalnessFactor = 0.0;
        vec3 normal = normalize(mat3(viewMatrix) * vFacing);
        {
          ${steel.code}
        }
        // The paint colours what is painted; steel worn bare keeps its own.
        vec3 n = normalize(transpose(mat3(viewMatrix)) * normal), base = diffuseColor.rgb * mix(mix(uLace, uBase, chord), vec3(1.0), metalnessFactor);
        vec3 color = finished(vAt, n, base, metalnessFactor, roughnessFactor);
        vec2 lampAt = vec2(vSteelUv.x / 1.86, vSteelUv.y * 4.0), plate = floor(lampAt), off = abs(fract(lampAt) - 0.5) * vec2(1.86, 0.25);
        float lamp = uLamps * step(0.995, vSteelTone) * step(vSteelTone, 1.005) * step(0.9, cell(vec3(plate, vSeed))) * (1.0 - smoothstep(0.03, 0.06, max(off.x, off.y)));
        color += lamp * mix(vec3(1.0, 0.55, 0.2), vec3(0.3, 0.8, 1.0), step(0.5, fract(vSeed))) * (0.9 + 0.6 * sin(uTime * 0.7 + vSeed + plate.x));
        gl_FragColor = vec4(hazed(color, vAt), 1.0);
      }`,
  });
}
// The sockets that close the strings: the cable library's, given what the steel shader reads.
export function createSocketSteel(radius) {
  const geometry = createSocketGeometry(radius), {count} = geometry.getAttribute('position'), fill = (...values) => new Float32BufferAttribute(Array.from({length: count}, () => values).flat(), values.length);
  geometry.setAttribute('color', fill(1.12, 1.12, 1.12));
  geometry.setAttribute('edge', fill(0, 9));
  geometry.setAttribute('rest', geometry.getAttribute('position'));
  return geometry;
}
