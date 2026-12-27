import * as T from 'three';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';

// A single filtered sky shared by the two alloy models. Capturing the
// volumetric world six times per frame would compete with flight rendering.
export function makeAlloy(renderer, hangar) {
  const materials = new Map();
  for (const id of ['jet', 'ufo']) {
    const set = new Set();
    hangar[id]?.model.traverse((m) => {
      if (!m.isMesh || !m.material.isMeshStandardMaterial || m.name === 'wheels') return;
      const mat = m.material;
      mat.metalness = id === 'ufo' ? 0.87 : 0.81;
      mat.roughness = id === 'ufo' ? 0.215 : 0.238;
      mat.color.set(id === 'ufo' ? 0xe9eff5 : 0xced8e2);
      set.add(mat);
    });
    if (set.size) materials.set(id, set);
  }
  let probe;
  function capture() {
    if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float'))
      return;
    const sky = new T.Scene();
    const shell = new T.Mesh(
      new T.SphereGeometry(8, 24, 16),
      new T.ShaderMaterial({
        side: T.BackSide,
        vertexShader:
          'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `varying vec3 v;
     void main(){
       vec3 d=normalize(v);
       vec3 sky=mix(vec3(2.4,2.52,2.6),vec3(.15,.295,.5),smoothstep(.0,.68,d.y));
       float bank=.23+.09*sin(d.x*8.)+.048*sin(16.*d.z);
       sky+=vec3(1.3,1.26,1.17)*smoothstep(.0,.09,bank-abs(d.y-.31));
       sky+=vec3(6.,4.7,3.8)*pow(max(0.,dot(d,normalize(vec3(.64,.42,.68)))),48.);
       vec3 sea=mix(vec3(.018,.035,.067),vec3(.22,.31,.38),smoothstep(-.86,-.07,d.y));
       gl_FragColor=vec4(mix(sea,sky,smoothstep(-.055,.055,d.y)),1.);
     }`,
      }),
    );
    sky.add(shell);
    probe = createReflectionProbe({renderer, scene: sky, position: new T.Vector3(), resolution: 64});
    const texture = probe.capture();
    for (const set of materials.values())
      for (const mat of set) {
        mat.envMap = texture;
        mat.needsUpdate = true;
      }
    shell.geometry.dispose();
    shell.material.dispose();
  }
  let ready = false;
  return {
    update(id, daylight) {
      const set = materials.get(id);
      if (!set) return;
      if (!ready) {
        capture();
        ready = true;
      }
      for (const m of set) {
        if (!probe) m.metalness = 0.42;
        m.envMapIntensity = (id === 'ufo' ? 1.56 : 1.13) * (0.15 + 0.85 * daylight);
      }
    },
    dispose() {
      for (const set of materials.values()) for (const mat of set) mat.envMap = null;
      probe?.dispose();
    },
  };
}

// The uploaded airframe is gear-up. Extend tricycle legs on final approach.
export function addGear(model) {
  const leg = new T.MeshStandardMaterial({color: 0xbac8d0, metalness: 0.4, roughness: 0.36});
  const rubber = new T.MeshStandardMaterial({color: 0x1b2025, roughness: 0.9});
  const rig = new T.Group();
  rig.position.y = -0.76;
  model.add(rig);
  for (const [x, z, r] of [
    [-2.25, 1.26, 0.39],
    [2.25, 1.26, 0.39],
    [0, -5.22, 0.31],
  ]) {
    const strut = new T.Mesh(new T.CylinderGeometry(0.076, 0.11, 1.5, 8), leg);
    strut.position.set(x, -0.44, z);
    const wheel = new T.Mesh(new T.CylinderGeometry(r, r, 0.31, 18).rotateZ(Math.PI / 2), rubber);
    wheel.position.set(x, r - 1.45, z);
    for (const m of [wheel, strut]) {
      m.name = 'wheels';
      rig.add(m);
    }
  }
  return rig;
}
