// The elevator between the two worlds, as it is seen and lit: the cabin (cabin.js) that comes along Tycho's wide tube and
// builds itself round the craft when ride.js says so, the arcs that hold the craft, the great arcs that jump to the cabin from
// the wall of the tube, its lamps, and what the craft mirrors in it. In the craft's own space, in metres: the same in both
// worlds, so nothing shows when the page changes world.
import {Color, Euler, MathUtils, PointLight, Scene, Vector3} from 'three';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {createPlasmaArcs} from '../../src/plasma/index.js';
import {CABIN, CAR, createCabin, GLOW} from './cabin.js';
import {createRide, RIDE} from './ride.js';

// On the craft, as point lights: candela, m from the axis and up. Two are the cabin's own, two the ring of the tube that goes by.
const LAMP = {count: 4, own: 260, passing: 620, off: 15, high: 9, arc: 800};
const ARC = {capacity: 9, width: .07, jaggedness: .2, branches: 2, from: [8, 13], seconds: [.5, 1.2], perSecond: 9, hull: 5.5, hullY: -.35, flash: 5};
// From the wall of the tube to the cabin. The wall is 15 km off, too far to draw to in short steps: an arc starts this many
// m away, on the line to it, and from there it looks the same. high: m up or down of where it leaves;
// turn: rad round from one to the next, so that some always show; rim: m from the axis where it lands.
const GREAT = {capacity: 8, width: .35, jaggedness: .2, branches: 4, brightness: 3.5, from: 300, high: 60, seconds: [.35, .8], perSecond: 9, turn: 2.4, near: 60, flash: 3, rim: CABIN.radius + 1};
export const ARC_LAYER = 3;               // arcs write no depth: a page that draws the craft before the world draws this layer again, after it
const PROBE = {resolution: 64, near: 1, far: 2000};
const FADE = 7;                           // per second: how fast the flash of an arc dies out

const {clamp, smoothstep, randFloat, randInt} = MathUtils;

// Returns {ride, group, lamps(scene), dress(scene, texture, rotation), update(dt), prepare(), dispose()}.
export function createLift(renderer) {
  const ride = createRide(), cabin = createCabin(), {group} = cabin, lamps = [], none = new Euler();
  const arcs = createPlasmaArcs({capacity: ARC.capacity, width: ARC.width, jaggedness: ARC.jaggedness, branches: ARC.branches});
  const great = createPlasmaArcs({capacity: GREAT.capacity, width: GREAT.width, jaggedness: GREAT.jaggedness, branches: GREAT.branches, brightness: GREAT.brightness});
  for (const {mesh} of [arcs, great]) {
    mesh.layers.set(ARC_LAYER);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const tip = new Vector3(), foot = new Vector3(), tone = {ring: new Color(GLOW.ring), arc: new Color(GLOW.arc)};
  let owed = 0, owedGreat = 0, turned = 0, probe = null, flash = 0, scroll = 0;   // scroll: km of tube that have gone by, upwards
  // From the point of a claw, or from the floor while there is no claw yet, to the rim of the hull.
  function strike() {
    const angle = randInt(0, CAR.parts - 1) / CAR.parts * Math.PI * 2, [r, y] = ride.built > .7 ? CAR.claw.at(-1) : [randFloat(...ARC.from), cabin.base(ride)];
    const land = angle + randFloat(-.35, .35);
    arcs.strike(tip.set(Math.cos(angle) * r, y, Math.sin(angle) * r), foot.set(Math.cos(land) * ARC.hull, ARC.hullY, Math.sin(land) * ARC.hull), randFloat(...ARC.seconds));
    flash = 1;
  }
  // From the wall of the tube to the craft, which they pull to the middle, then to the kerb of the cabin.
  function strikeGreat() {
    const angle = (turned += GREAT.turn), pulls = ride.phase === 'pull', high = pulls ? ARC.hullY : cabin.base(ride), {from} = GREAT, rim = pulls ? ARC.hull : GREAT.rim;
    great.strike(tip.set(Math.cos(angle) * from, high + randFloat(-GREAT.high, GREAT.high), Math.sin(angle) * from), foot.set(Math.cos(angle) * rim, high, Math.sin(angle) * rim), randFloat(...GREAT.seconds));
    flash = Math.max(flash, GREAT.flash / ARC.flash);
  }
  function pose() {
    cabin.pose(ride, scroll, flash * ARC.flash);
    const {share, y} = cabin.passing;
    for (const set of lamps) set.forEach((lamp, i) => {
      const passes = i >> 1, side = i % 2 ? -1 : 1;
      lamp.position.set(passes ? 0 : side * LAMP.off, passes ? y : LAMP.high, passes ? side * LAMP.off : 0);
      lamp.color.copy(tone.ring).lerp(tone.arc, clamp(flash * .7, 0, 1));
      lamp.intensity = ride.active ? (passes ? share * LAMP.passing : LAMP.own) * ride.share + flash * LAMP.arc * (ride.phase === 'pull' ? 1 : ride.share) : 0;
    });
  }
  function fade(dt) {
    flash *= Math.exp(-FADE * dt);
    arcs.update(dt);
    great.update(dt);
  }
  return {
    ride, group,
    // Its lights on what else stands in the craft's scene. A scene keeps them for good, dark: their number is part of every shader there.
    lamps(scene) {
      const set = Array.from({length: LAMP.count}, () => new PointLight(GLOW.ring, 0));
      lamps.push(set);
      scene.add(...set);
    },
    // What the craft mirrors: the world it is in, or the lift. One fades out before the other comes.
    dress(scene, texture, rotation) {
      const {share} = ride, own = share > .5 && probe;
      scene.environment = own ? probe.texture : texture;
      scene.environmentRotation.copy(own ? none : rotation);
      scene.environmentIntensity = probe ? Math.abs(1 - 2 * share) : 1;
      if (ride.active && group.parent !== scene) scene.add(group);
    },
    // Before the first ride: its shaders, and what a craft in it mirrors.
    prepare() {
      if (probe) return;
      const room = new Scene();
      ride.start(true, RIDE.rest, 0);
      while (ride.windows.open < 1) ride.update(.05);
      strike();
      pose();
      room.add(group);
      const made = createReflectionProbe({renderer, scene: room, position: new Vector3(), ...PROBE, hide: [cabin.car]});
      made.capture();
      probe = made;
      ride.stop();
      fade(ARC.seconds[1]);
      flash = 0;
      room.remove(group);
      pose();
    },
    update(dt) {
      if (!ride.active) { if (group.visible) { fade(ARC.seconds[1]); pose(); } return; }
      ride.update(dt);
      scroll += (ride.descending ? 1 : -1) * ride.speed * dt / 1000;
      const holds = ride.phase === 'pull' ? 0 : ride.phase === 'catch' ? smoothstep(ride.share, 0, .3) * .8 + .2 : ride.phase === 'free' ? 0 : ride.phase === 'build' ? 1 : .55;
      for (owed += dt * ARC.perSecond * holds; owed >= 1; owed--) strike();
      // While they pull, while the cabin stands in the tube, and through its windows.
      if ((ride.phase === 'pull' || ride.away < GREAT.near) && (!ride.sealed || ride.windows.open > 0)) for (owedGreat += dt * GREAT.perSecond; owedGreat >= 1; owedGreat--) strikeGreat();
      fade(dt);
      pose();
    },
    dispose() {
      probe?.dispose();
      group.remove(arcs.mesh, great.mesh);
      arcs.dispose();
      great.dispose();
      cabin.dispose();
      group.removeFromParent();
    },
  };
}
