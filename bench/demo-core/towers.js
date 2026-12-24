// The heads of the twelve towers and what they throw: long arcs that wander over the metal, strikes at the cage, and a
// crown of small streamers that die in the void.
import {Group, MathUtils, PointLight, Vector3} from 'three';
import {createPlasmaArcs} from '../../src/plasma/index.js';
import {ANCHORS, CRADLE, HULL, sideways} from './layout.js';
import {createNearModules} from './near-steel.js';
import {createPowerMaterial, createTowerPower, TOWER_SPARK, TOWER_TOROID} from './power-parts.js';
import {createRunners} from './runners.js';

const FLARE = 3;                                                     // 1/s a strike fades from the head
// An arc lights what stands round it: where it leaves a head, by the charge of that head, and where a strike hits the
// cage. light: of the lamp at full charge; reach: units.
const HEAD_LIGHT = {color: 0x6f8cff, light: 1.5, reach: 2.5}, STRIKE_LIGHT = {color: 0xbfd0ff, light: .5, reach: 2.5};
const TIERS = [{detail: 'full', most: 3, range: 3.2}, {detail: 'plain', most: Infinity, range: Infinity}];
const ARC = {capacity: 6, width: .0095, jaggedness: .2, perSecond: [.1, .7], seconds: [.35, .8], spread: .5};
const RUN = {many: 3, seconds: [4, 8], wait: [.3, 1.6], pace: .13, reach: 3.2, surface: 1, keep: .04};   // keep: how much nearer (cosine) another tower must be to take an arc over
const STREAMER = {capacity: 20, width: .0034, jaggedness: .42, tries: 4, perSecond: [10, 60], seconds: [.1, .3], length: [.14, .5]};
// matrices: where the towers of the skeleton stand. onLand(foot, strength), onSnap(foot): an arc touches the metal, lets go;
// onTouch: runners.js.
// The arcs are the host's to add: the metal mirrors them live.
export function createTowers(light, matrices, {onLand, onSnap, onTouch}) {
  const group = new Group(), arcs = createPlasmaArcs({capacity: ARC.capacity, width: ARC.width, jaggedness: ARC.jaggedness}), streamers = createPlasmaArcs({capacity: STREAMER.capacity, width: STREAMER.width, jaggedness: STREAMER.jaggedness, glow: 1.6});
  const charge = ANCHORS.map(() => 0);
  const sparks = ANCHORS.map(up => up.clone().multiplyScalar(HULL - TOWER_SPARK));
  const lamps = sparks.map(at => { const lamp = new PointLight(HEAD_LIGHT.color, 0, HEAD_LIGHT.reach); lamp.position.copy(at); return lamp; });
  const struck = new PointLight(STRIKE_LIGHT.color, 0, STRIKE_LIGHT.reach);
  const material = createPowerMaterial(light, {sparks, charge});
  const heads = createNearModules({matrices, material, tiers: TIERS.map(tier => ({...tier, geometry: createTowerPower(tier.detail)}))});
  group.add(...heads.meshes);
  const from = new Vector3(), to = new Vector3(), way = new Vector3(), across = ANCHORS.map(sideways);
  const runners = createRunners({...RUN, arcs, onLand, onSnap, onTouch, source(foot, last) {
    const near = i => ANCHORS[i].dot(foot);
    let best = 0;
    for (let i = 1; i < ANCHORS.length; i++) if (near(i) > near(best)) best = i;
    if (last !== null && near(best) < near(last) + RUN.keep) best = last;
    charge[best] = Math.max(charge[best], .55);
    return {at: sparks[best], id: best};
  }});
  let wait = 1, waitStreamer = 0, hit = 0;
  // From the rim of the large toroid outwards, more often on towers near the eye.
  function streamer(eye) {
    let tower = MathUtils.randInt(0, ANCHORS.length - 1);
    for (let i = 0; i < STREAMER.tries; i++) { const other = MathUtils.randInt(0, ANCHORS.length - 1); if (sparks[other].distanceToSquared(eye) < sparks[tower].distanceToSquared(eye)) tower = other; }
    const angle = Math.random() * Math.PI * 2, tilt = MathUtils.randFloat(-.4, 1.3), [one, two] = across[tower], {y, ring, tube} = TOWER_TOROID;
    way.copy(one).multiplyScalar(Math.cos(angle)).addScaledVector(two, Math.sin(angle));
    from.copy(ANCHORS[tower]).multiplyScalar(HULL - y - tube * Math.sin(tilt)).addScaledVector(way, ring + tube * Math.cos(tilt));
    way.multiplyScalar(Math.cos(tilt)).addScaledVector(ANCHORS[tower], -Math.sin(tilt));
    streamers.strike(from, to.copy(from).addScaledVector(way, MathUtils.randFloat(...STREAMER.length)), MathUtils.randFloat(...STREAMER.seconds), {free: true});
  }
  return {
    group, arcs, streamers, heads,
    // The arcs as point lights, one a head and one for the last strike at the cage: the host gives them to whatever they should light.
    lights: [...lamps, struck],
    // onStrike(direction): an arc has hit the cage there.
    update(dt, share, eye, onStrike) {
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
        struck.position.copy(to);
        hit = 1;
        onStrike(to);
      }
      for (waitStreamer -= dt; waitStreamer <= 0; waitStreamer += 1 / MathUtils.lerp(...STREAMER.perSecond, share)) streamer(eye);
      runners.update(dt, share);
      arcs.update(dt);
      streamers.update(dt);
      hit *= Math.exp(-FLARE * dt);
      struck.intensity = STRIKE_LIGHT.light * hit;
      lamps.forEach((lamp, i) => { lamp.intensity = HEAD_LIGHT.light * charge[i]; });
    },
    dispose() {
      heads.dispose();
      material.dispose();
      arcs.dispose();
      streamers.dispose();
    },
  };
}
