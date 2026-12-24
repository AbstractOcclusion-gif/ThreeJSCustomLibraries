// The heads of the twelve towers, and the long arcs they throw at the cage.
import {Group, MathUtils, Vector3} from 'three';
import {createPlasmaArcs} from '../../src/plasma/index.js';
import {ANCHORS, CRADLE, HULL} from './layout.js';
import {createNearModules} from './near-steel.js';
import {createPowerMaterial, createTowerPower, TOWER_SPARK} from './power-parts.js';

const FLARE = 3;                                                     // 1/s a strike fades from the head
const TIERS = [{detail: 'full', most: 3, range: 3.2}, {detail: 'plain', most: Infinity, range: Infinity}];
const ARC = {capacity: 10, width: .016, jaggedness: .16, perSecond: [.25, 1.6], seconds: [.35, .8], spread: .5};
// matrices: where the towers of the skeleton stand.
export function createTowers(light, matrices) {
  const group = new Group(), arcs = createPlasmaArcs({capacity: ARC.capacity, width: ARC.width, jaggedness: ARC.jaggedness});
  const charge = ANCHORS.map(() => 0);
  const sparks = ANCHORS.map(up => up.clone().multiplyScalar(HULL - TOWER_SPARK));
  const material = createPowerMaterial(light, {sparks, charge});
  const heads = createNearModules({matrices, material, tiers: TIERS.map(tier => ({...tier, geometry: createTowerPower(tier.detail)}))});
  group.add(...heads.meshes, arcs.mesh);
  const from = new Vector3(), to = new Vector3();
  let wait = 1;
  return {
    group, arcs, heads,
    // onStrike(direction): an arc has hit the cage there.
    update(dt, share, onStrike) {
      for (let i = 0; i < charge.length; i++) charge[i] *= Math.exp(-FLARE * dt);
      wait -= dt;
      if (wait <= 0) {
        wait = -Math.log(1 - Math.random()) / MathUtils.lerp(...ARC.perSecond, share);
        const tower = MathUtils.randInt(0, ANCHORS.length - 1);
        from.copy(sparks[tower]);
        to.copy(ANCHORS[tower]).multiplyScalar(CRADLE.radius);
        for (const axis of ['x', 'y', 'z']) to[axis] += MathUtils.randFloatSpread(ARC.spread);
        arcs.strike(from, to.setLength(CRADLE.radius), MathUtils.randFloat(...ARC.seconds));
        charge[tower] = 1;
        onStrike(to);
      }
      arcs.update(dt);
    },
    dispose() {
      heads.dispose();
      material.dispose();
      arcs.dispose();
    },
  };
}
