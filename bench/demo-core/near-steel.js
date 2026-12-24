// Real steel near the eye: the modules closest to the camera are drawn as they are built, the rest stays lines.
import {InstancedMesh, ShaderMaterial, Sphere, Vector3} from 'three';
import {createTrussGeometry} from '../../src/destruction/three/truss.js';
import {LIGHT_GLSL} from './steel.js';

const BEHIND = 1.8;            // a module behind the eye counts as this much further away
// Picks the modules nearest to the eye. tiers: [{detail, most, range}], the finest first; a module takes the first
// tier with room, within its range. onChange(index, shown): it entered or left the tiers.
export function createNearModules({definition, matrices, material, tiers, onChange = null}) {
  const sphere = new Sphere(), centre = new Vector3(), eye = new Vector3(), look = new Vector3();
  const meshes = tiers.map(({detail, most}) => {
    const mesh = new InstancedMesh(createTrussGeometry(definition, {detail}), material, Math.min(most, matrices.length));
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
// base, lace: colours of the chords and of what laces them. fade: {value}, distance at which the lacing is gone.
export function createNearSteelMaterial(light, {base, lace = base, fade = {value: 1e3}, lamps = 0}) {
  return new ShaderMaterial({
    uniforms: {...light, uBase: {value: base}, uLace: {value: lace}, uFade: fade, uLamps: {value: lamps}},
    vertexShader: /* glsl */`
      attribute vec3 color;
      varying vec3 vAt, vNormal;
      varying vec2 vUv;
      varying float vTone, vSeed;
      void main() {
        vec4 at = instanceMatrix * vec4(position, 1.0);
        vAt = at.xyz; vNormal = mat3(instanceMatrix) * normal; vUv = uv; vTone = color.r;
        vSeed = dot(instanceMatrix[0].xyz + instanceMatrix[1].xyz, vec3(700.0, 1300.0, 500.0));
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      ${LIGHT_GLSL}
      uniform vec3 uBase, uLace;
      uniform float uFade, uLamps;
      varying vec3 vAt, vNormal;
      varying vec2 vUv;
      varying float vTone, vSeed;
      void main() {
        float chord = step(0.95, vTone), away = distance(vAt, cameraPosition);
        // Lacing dissolves before its module goes back to three lines.
        if (chord < 0.5 && cell(vec3(gl_FragCoord.xy, 1.0)) < smoothstep(uFade * 0.7, uFade, away)) discard;
        vec3 n = normalize(vNormal), base = mix(uLace, uBase, chord) * vTone;
        // Mill scale in patches along each piece, worn paler at a few places.
        vec2 patch_ = vUv * vec2(0.9, 5.0);
        base *= 0.82 + 0.3 * cell(vec3(floor(patch_), floor(vSeed)));
        vec3 color = lit(vAt, n, base);
        // Steel shines where it is turned half way between the core and the eye.
        vec3 middle = normalize(normalize(-vAt) + normalize(cameraPosition - vAt));
        color += uCoreLight * pow(max(dot(n, middle), 0.0), 28.0) * 0.35 * 9.0 / (4.0 + dot(vAt, vAt)) * vTone;
        vec2 lampAt = vec2(vUv.x / 1.86, vUv.y * 4.0), plate = floor(lampAt), off = abs(fract(lampAt) - 0.5) * vec2(1.86, 0.25);
        float lamp = uLamps * step(0.995, vTone) * step(vTone, 1.005) * step(0.9, cell(vec3(plate, vSeed))) * (1.0 - smoothstep(0.03, 0.06, max(off.x, off.y)));
        color += lamp * mix(vec3(1.0, 0.55, 0.2), vec3(0.3, 0.8, 1.0), step(0.5, fract(vSeed))) * (0.9 + 0.6 * sin(uTime * 0.7 + vSeed + plate.x));
        gl_FragColor = vec4(hazed(color, vAt), 1.0);
      }`,
  });
}
