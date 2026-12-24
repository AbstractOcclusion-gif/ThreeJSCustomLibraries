// The heads of the twelve towers, and the long arcs they throw at the cage.
import {Color, Group, InstancedMesh, MathUtils, Object3D, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3} from 'three';
import {createPlasmaArcs} from '../../src/plasma/index.js';
import {ANCHORS, CRADLE, TOWER_TIP} from './layout.js';

const HEAD = {ring: .13, tube: .034, ball: .06, flare: 3};           // flare: 1/s a strike fades from the head
const ARC = {capacity: 10, width: .016, jaggedness: .16, perSecond: [.25, 1.6], seconds: [.35, .8], spread: .5};
const alongY = new Vector3(0, 0, 1);
export function createTowers(light) {
  const group = new Group(), arcs = createPlasmaArcs({capacity: ARC.capacity, width: ARC.width, jaggedness: ARC.jaggedness});
  const charge = ANCHORS.map(() => 0), power = {value: 1};
  const material = new ShaderMaterial({
    uniforms: {uCoreLight: light.uCoreLight, uCharge: {value: charge}, uPower: power, uGlow: {value: new Color(0x5aa8ff)}},
    vertexShader: /* glsl */`
      uniform float uCharge[${ANCHORS.length}];
      varying vec3 vAt, vNormal;
      varying float vCharge;
      void main() {
        vec4 at = instanceMatrix * vec4(position, 1.0);
        vAt = at.xyz; vNormal = mat3(instanceMatrix) * normal; vCharge = uCharge[gl_InstanceID];
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCoreLight, uGlow;
      uniform float uPower;
      varying vec3 vAt, vNormal;
      varying float vCharge;
      void main() {
        vec3 n = normalize(vNormal), view = normalize(cameraPosition - vAt);
        float r = length(vAt), rim = pow(1.0 - abs(dot(n, view)), 1.5);
        vec3 color = vec3(0.45, 0.27, 0.16) * (0.15 + uCoreLight * (max(dot(n, -vAt / r), 0.0) + 0.1) * 9.0 / (4.0 + r * r));
        gl_FragColor = vec4(color + uGlow * (0.08 + 0.8 * rim) * (0.3 + 0.7 * uPower) + vec3(0.8, 0.9, 1.0) * vCharge * 3.0, 1.0);
      }`,
  });
  const placer = new Object3D(), parts = [new TorusGeometry(HEAD.ring, HEAD.tube, 10, 28), new SphereGeometry(HEAD.ball, 16, 12)].map(geometry => {
    const mesh = new InstancedMesh(geometry, material, ANCHORS.length);
    mesh.frustumCulled = false;
    ANCHORS.forEach((up, i) => {
      placer.position.copy(up).multiplyScalar(TOWER_TIP);
      placer.quaternion.setFromUnitVectors(alongY, up);
      placer.updateMatrix();
      mesh.setMatrixAt(i, placer.matrix);
    });
    return mesh;
  });
  group.add(...parts, arcs.mesh);
  const from = new Vector3(), to = new Vector3();
  let wait = 1;
  return {
    group, arcs,
    // onStrike(direction): an arc has hit the cage there.
    update(dt, share, onStrike) {
      power.value = share;
      for (let i = 0; i < charge.length; i++) charge[i] *= Math.exp(-HEAD.flare * dt);
      wait -= dt;
      if (wait <= 0) {
        wait = -Math.log(1 - Math.random()) / MathUtils.lerp(...ARC.perSecond, share);
        const tower = MathUtils.randInt(0, ANCHORS.length - 1);
        from.copy(ANCHORS[tower]).multiplyScalar(TOWER_TIP - HEAD.ball);
        to.copy(ANCHORS[tower]).multiplyScalar(CRADLE.radius);
        for (const axis of ['x', 'y', 'z']) to[axis] += MathUtils.randFloatSpread(ARC.spread);
        arcs.strike(from, to.setLength(CRADLE.radius), MathUtils.randFloat(...ARC.seconds));
        charge[tower] = 1;
        onStrike(to);
      }
      arcs.update(dt);
    },
    dispose() {
      for (const mesh of parts) { mesh.geometry.dispose(); mesh.dispose(); }
      material.dispose();
      arcs.dispose();
    },
  };
}
