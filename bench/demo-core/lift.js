// The elevator between the two worlds, as it is seen and lit: the well (well.js), the cabin (cabin.js) that comes out of it and
// closes round the craft when ride.js says so, the arcs that hold the craft, the great arcs that pull it to the middle, its
// lamps, and what the craft mirrors in it. In metres round the craft, turned the way the well is: the same in both worlds,
// so nothing shows when the page changes world.
import {Color, Group, MathUtils, PointLight, Scene, Vector3} from 'three';
import {createReflectionProbe} from '../../src/lighting/reflection-probe.js';
import {createPlasmaArcs} from '../../src/plasma/index.js';
import {ARC_LAYER, CABIN, CAR, createCabin, GLOW} from './cabin.js';
import {ARC_RING, TO_SHAFT} from './layout.js';
import {createRide, RIDE} from './ride.js';
import {createWell} from './well.js';

// On the craft, as point lights: candela, m from the axis and up. Two are the cabin's own, two the ring of the well that goes
// by, and the light of the core when that comes in from below.
const LAMP = {count: 4, own: 260, passing: 620, off: 15, high: 9, arc: 800, core: 900, under: 24};
const ARC = {capacity: 9, width: .07, jaggedness: .2, branches: 2, from: [8, 13], seconds: [.5, 1.2], perSecond: 9, hull: 5.5, hullY: -.35, flash: 5};
// From the ring of light round the pad, `from` m from its middle, to the craft or the cabin. high: m over the pad that they
// leave from; turn: rad round from one to the next, so that some always show; near: m off, from where the cabin draws them.
const GREAT = {capacity: 8, width: .35, jaggedness: .2, branches: 4, brightness: 3.5, from: ARC_RING, high: [1, 7], seconds: [.35, .8], perSecond: 9, turn: 2.4, near: 45, flash: 3, rim: CABIN.radius + 1};
const PROBE = {resolution: 64, near: 1, far: 2000};
const FADE = 7;                           // per second: how fast the flash of an arc dies out

const {clamp, lerp, smoothstep, randFloat, randInt} = MathUtils;

// Returns {ride, group, lamps(scene), face(east, aside), dress(scene, texture, rotation), update(dt), prepare(), dispose()}.
export function createLift(renderer) {
  const ride = createRide(), cabin = createCabin(), well = createWell(), group = new Group(), lamps = [], bearing = new Vector3(), lean = new Vector3();
  const arcs = createPlasmaArcs({capacity: ARC.capacity, width: ARC.width, jaggedness: ARC.jaggedness, branches: ARC.branches});
  const great = createPlasmaArcs({capacity: GREAT.capacity, width: GREAT.width, jaggedness: GREAT.jaggedness, branches: GREAT.branches, brightness: GREAT.brightness});
  group.add(well.group, cabin.group);
  for (const {mesh} of [arcs, great]) {
    mesh.layers.set(ARC_LAYER);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const tip = new Vector3(), foot = new Vector3(), tone = {ring: new Color(GLOW.ring), arc: new Color(GLOW.arc)};
  let owed = 0, owedGreat = 0, turned = 0, probe = null, flash = 0, scroll = 0;   // scroll: m the well has passed
  // From the point of a claw, or from the floor while there is no claw yet, to the rim of the hull.
  function strike() {
    const angle = randInt(0, CAR.parts - 1) / CAR.parts * Math.PI * 2, [r, y] = ride.built > .7 ? CAR.claw.at(-1) : [randFloat(...ARC.from), cabin.base(ride)];
    const land = angle + randFloat(-.35, .35);
    arcs.strike(tip.set(Math.cos(angle) * r, y, Math.sin(angle) * r), foot.set(Math.cos(land) * ARC.hull, ARC.hullY, Math.sin(land) * ARC.hull), randFloat(...ARC.seconds));
    flash = 1;
  }
  // From the pad to the craft, which they pull to the middle, then to the kerb of the cabin.
  function strikeGreat() {
    const angle = (turned += GREAT.turn), pulls = ride.phase === 'pull', y = pulls ? ARC.hullY : cabin.base(ride), rim = pulls ? ARC.hull : GREAT.rim;
    const pad = ride.below ? -ride.down : ride.up, off = pad + randFloat(...GREAT.high) * (ride.below ? -1 : 1);
    // The craft may still be far to one side of the pad: its middle lies `aside` from here, the way `lean` points.
    tip.set(Math.cos(angle) * GREAT.from, off, Math.sin(angle) * GREAT.from).addScaledVector(lean, ride.aside);
    const land = Math.atan2(tip.z, tip.x);
    great.strike(tip, foot.set(Math.cos(land) * rim, y, Math.sin(land) * rim), randFloat(...GREAT.seconds));
    flash = Math.max(flash, GREAT.flash / ARC.flash);
  }
  function pose() {
    group.visible = ride.active;
    well.pose(ride, scroll, flash * ARC.flash);
    const {core} = well;
    cabin.pose(ride, scroll, flash * ARC.flash, core);
    const {share, y} = cabin.passing;
    for (const set of lamps) set.forEach((lamp, i) => {
      const passes = i >> 1, angle = (i % 2) * Math.PI + passes * Math.PI / 2 - group.rotation.y;
      lamp.position.set(Math.cos(angle) * LAMP.off, passes ? lerp(y, -LAMP.under, core) : LAMP.high, Math.sin(angle) * LAMP.off);
      lamp.color.copy(tone.ring).lerp(tone.arc, clamp(flash * .7, 0, 1));
      lamp.intensity = ride.active ? (passes ? share * (1 - core) * LAMP.passing + core * LAMP.core : LAMP.own) * ride.share + flash * LAMP.arc * (ride.phase === 'pull' ? 1 : ride.share) : 0;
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
    // Stands the way the well does. east: the craft's x axis; middle: from the craft to the axis of the well, level, any
    // length: both in the axes of the inside (layout.js).
    face(east, middle) {
      bearing.copy(east).applyQuaternion(TO_SHAFT);
      group.rotation.y = Math.atan2(bearing.z, bearing.x);
      lean.copy(middle).applyQuaternion(TO_SHAFT).setY(0).normalize();
      pose();
    },
    // What the craft mirrors: the world it is in, or the lift. One fades out before the other comes.
    dress(scene, texture, rotation) {
      const {share} = ride, own = share > .5 && probe;
      scene.environment = own ? probe.texture : texture;
      scene.environmentRotation.copy(own ? group.rotation : rotation);
      scene.environmentIntensity = probe ? Math.abs(1 - 2 * share) : 1;
      if (ride.active && group.parent !== scene) scene.add(group);
    },
    // Before the first ride: its shaders, and what a craft in it mirrors.
    prepare() {
      if (probe) return;
      const room = new Scene();
      ride.start(true, RIDE.rest, 0);
      while (!ride.sealed || ride.windows.open < 1) ride.update(.05);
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
      scroll += (ride.descending ? 1 : -1) * ride.speed * dt;
      const holds = ride.phase === 'pull' ? 0 : ride.phase === 'catch' ? smoothstep(ride.share, 0, .3) * .8 + .2 : ride.phase === 'free' ? 0 : ride.phase === 'build' ? 1 : .55;
      for (owed += dt * ARC.perSecond * holds; owed >= 1; owed--) strike();
      if (ride.phase !== 'ride' && (ride.phase === 'pull' || Math.abs(ride.away) < GREAT.near)) for (owedGreat += dt * GREAT.perSecond; owedGreat >= 1; owedGreat--) strikeGreat();
      fade(dt);
      pose();
    },
    dispose() {
      probe?.dispose();
      group.remove(arcs.mesh, great.mesh);
      arcs.dispose();
      great.dispose();
      cabin.dispose();
      well.dispose();
      group.removeFromParent();
    },
  };
}
