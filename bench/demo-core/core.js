// The core of the hollow Moon (docs/Hollow-Moon.md): liquid metal floating in a magnetic cage of three rings, wrapped in
// plasma, with arcs from the rings. One unit is the radius of the metal, 330 km.
import {Color, CubeCamera, Group, HalfFloatType, LinearMipmapLinearFilter, MathUtils, Mesh, MeshStandardMaterial, Object3D, PointLight, Quaternion, TorusGeometry, Vector3, WebGLCubeRenderTarget} from 'three';
import {createLiquidMetal} from '../../src/liquid-metal/index.js';
import {createPlasma, createPlasmaArcs, createPlasmaSparks} from '../../src/plasma/index.js';
import {createNearModules, createNearSteelMaterial} from './near-steel.js';
import {COIL_HEIGHT, createPowerMaterial, createRingCoil} from './power-parts.js';
import {createRunners} from './runners.js';
import {createRing, METRE, RING_HALF} from './skeleton.js';

const RINGS = [   // radius, turn (rad/s) about its own axis, first tilt
  {radius: 1.62, turn: .21, axis: [1, 0, 0], tilt: [1.2, 0, .3]},
  {radius: 1.86, turn: -.13, axis: [0, 0, 1], tilt: [.5, 0, 1.1]},
  {radius: 2.12, turn: .08, axis: [1, 0, 0], tilt: [1.57, 0, 0]},
];
const RING = {sides: 4, segments: 160, paint: 0x8d94a3, roughness: .5, cover: .35, finish: {rust: .3, wear: .8, dirt: .4}};   // roughness, cover: of the bare hoop in the metal's mirror; a ring is a lattice, this share of its outline is steel
// How a ring is drawn, module by module: rivets close by, plain far away. In the metal's mirror a bare hoop stands for it.
const RING_DETAIL = [{detail: 'full', most: 2, range: .45}, {detail: 'joints', most: 8, range: 1.4}, {detail: 'plain', most: Infinity, range: Infinity}];
const RING_EVERY = 6;                                       // frames between two choices of detail
const COIL_DETAIL = [{detail: 'full', most: 10, range: 1.2}, {detail: 'plain', most: Infinity, range: Infinity}];
const COIL = {count: 24};                                                               // round each ring, where the arcs leave
// Where an arc enters the metal it lights a pool, and that pool lights the steel round it. light: of the lamp at full
// glow, and the most of it; reach: units; lift: above the metal; cools: 1/s, as the glow of the metal does.
const POOL = {color: 0xe08cff, light: 1.2, most: 1.5, reach: 2.5, lift: .06, cools: 7};
const ARCS = {capacity: 16, width: .0052, jaggedness: .24, perSecond: [1, 5], seconds: [.25, .6], spread: .35, ring: .5, tap: 1.4};
const RUN = {many: 6, seconds: [2.5, 7], wait: [.1, .9], pace: .3, reach: .95, surface: 1, keep: .88};   // arcs that wander under the two inner rings; keep: another head takes one over when it is nearer by this share
const TOUCH = {towers: RUN.many, strikes: RUN.many + 3, many: 3};   // who lights the metal where: the runners of the rings first, then those of the towers, then strikes in turn
const CRAWL = {capacity: 14, width: .0024, jaggedness: .34, perSecond: [5, 30], seconds: [.12, .42], span: [.2, .75], surface: 1.02};   // thin arcs that crawl over the metal; span: rad
const DRIP = {perSecond: [6, 22], count: 3, speed: .12, seconds: 2.2};                                        // sparks that fall from the heads of the coils
const SPARKS = {capacity: 900, strike: 34, snap: 60, land: 9, note: 90, speed: .75, spread: .75};           // how many fly up when an arc strikes, snaps, crackles, or a note arrives
const METAL_DETAIL = [96, 64];                              // facets of the metal ball: it carries rings, no spikes
const MIRROR = {size: 64, near: 1.02, far: 40, faces: 6};   // picture of the rings and arcs: small, the metal blurs it. One of its faces is drawn again each frame
const POWER = {light: [.35, 1.15], spin: [.4, 1.3]};        // of the plasma and the rings, from the end of the night to full sunlight
const VEIL = {sharpness: 13};                               // threads of the plasma, softer than the kit's own: a veil, with less grain

const up = new Vector3(0, 1, 0);
// backdrop: {texture, show(on)}: a still cube picture of what stands far round the core, and a way to hide the real
// thing while the near things are drawn over that picture.
// light: createSteelLight().
// The core is the lamp of the Moon: `lamp`, a point light whose colour and strength are set by whoever holds the core.
export function createCore({renderer, scene, light: steelLight, backdrop = null}) {
  const group = new Group(), metal = createLiquidMetal({room: .8, detail: METAL_DETAIL}), plasma = createPlasma(VEIL), arcs = createPlasmaArcs({capacity: ARCS.capacity, width: ARCS.width, jaggedness: ARCS.jaggedness}), crawlers = createPlasmaArcs({capacity: CRAWL.capacity, width: CRAWL.width, jaggedness: CRAWL.jaggedness, glow: 1.5}), sparks = createPlasmaSparks({capacity: SPARKS.capacity, floor: 1});
  const ringMaterial = createNearSteelMaterial(steelLight, {base: new Color(RING.paint), finish: RING.finish});
  const hoopMaterial = new MeshStandardMaterial({color: new Color(RING.paint).multiplyScalar(RING.cover), metalness: 0, roughness: RING.roughness, flatShading: true});
  const coilMaterial = createPowerMaterial(steelLight);
  const placer = new Object3D(), light = new PointLight();
  const rings = RINGS.map(({radius, turn, axis, tilt}) => {
    const ring = new Group(), steel = createNearModules({...createRing(radius), material: ringMaterial, tiers: RING_DETAIL}), places = [];
    const hoop = new Mesh(new TorusGeometry(radius, RING_HALF, RING.sides, RING.segments), hoopMaterial);
    hoop.visible = false;
    const heads = Array.from({length: COIL.count}, (_, i) => {
      const angle = i / COIL.count * Math.PI * 2, inward = new Vector3(-Math.cos(angle), -Math.sin(angle), 0);
      placer.position.copy(inward).multiplyScalar(-(radius - RING_HALF));
      placer.quaternion.setFromUnitVectors(up, inward);
      placer.scale.setScalar(METRE);
      placer.updateMatrix();
      places.push(placer.matrix.clone());
      return inward.multiplyScalar(-(radius - RING_HALF - COIL_HEIGHT));
    });
    ring.rotation.set(...tilt);
    const coils = createNearModules({matrices: places, material: coilMaterial, tiers: COIL_DETAIL.map(tier => ({...tier, geometry: createRingCoil(tier.detail)}))});
    ring.add(hoop, ...coils.meshes, ...steel.meshes);
    group.add(ring);
    return {ring, steel, hoop, coils, heads, turn, axis: new Vector3(...axis)};
  });
  group.add(metal.mesh, plasma.mesh, arcs.mesh, crawlers.mesh, sparks.mesh, light);
  scene.add(group);
  const picture = new WebGLCubeRenderTarget(MIRROR.size, {type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter});
  const eye = new CubeCamera(MIRROR.near, MIRROR.far, picture);
  metal.setMirror(picture.texture, RINGS[0].radius);

  const axes = RINGS.map(() => new Vector3(0, 0, 1));         // of the rings as they turn now
  const from = new Vector3(), to = new Vector3(), eyeAt = new Vector3(), ahead = new Vector3(), still = new Quaternion(), spray = new Vector3(), reachAt = new Vector3(), crawlFrom = new Vector3(), crawlTo = new Vector3();
  let wait = 0, frame = 0, looked = 0, crawlIn = 0, dripIn = 0, strikes = 0;
  const pools = Array.from({length: TOUCH.strikes + TOUCH.many}, () => new PointLight(POOL.color, 0, POOL.reach)), glow = pools.map(() => 0);
  // index: TOUCH. point: on the metal. The metal glows there and the pool of that touch lights up.
  function touch(index, point, strength) {
    metal.touch(index, point, strength);
    pools[index].position.copy(point).setLength(RUN.surface + POOL.lift);
    glow[index] = Math.max(glow[index], strength);
  }
  const options = {power: .8, mirror: true};
  const headOf = (ring, index, out) => ring.ring.localToWorld(out.copy(ring.heads[index]));
  function showRings(real) {
    for (const {hoop, steel} of rings) { hoop.visible = !real; for (const mesh of steel.meshes) mesh.visible = real; }
  }
  // point: on the metal.
  function land(point, strength, count = SPARKS.land) {
    metal.ripple(point, strength);
    plasma.flash(strength * .3);
    sparks.burst(point, spray.copy(point).normalize(), {count, speed: SPARKS.speed, spread: SPARKS.spread});
  }
  const snap = point => land(point, .4, SPARKS.snap);
  const runners = createRunners({...RUN, arcs, onLand: (point, strength) => land(point, strength * .7), onSnap: snap, onTouch: touch, source(foot, last) {
    let best = null, least = Infinity;
    for (let r = 0; r < 2; r++) for (let i = 0; i < COIL.count; i++) {
      const id = r * COIL.count + i, distance = headOf(rings[r], i, reachAt).distanceTo(foot) * (id === last ? RUN.keep : 1);
      if (distance < least) { least = distance; best = id; }
    }
    return {at: headOf(rings[Math.floor(best / COIL.count)], best % COIL.count, reachAt), id: best};
  }});
  function crawl() {
    crawlFrom.randomDirection().multiplyScalar(CRAWL.surface);
    crawlTo.copy(crawlFrom).applyAxisAngle(spray.randomDirection().cross(crawlFrom).normalize(), MathUtils.randFloat(...CRAWL.span));
    crawlers.strike(crawlFrom, crawlTo, MathUtils.randFloat(...CRAWL.seconds), {surface: CRAWL.surface});
  }
  function drip() {
    headOf(rings[MathUtils.randInt(0, rings.length - 1)], MathUtils.randInt(0, COIL.count - 1), crawlFrom);
    sparks.burst(crawlFrom, spray.copy(crawlFrom).normalize().negate(), {...DRIP, spread: 1});
  }
  // How often things happen, by the light of the core: [night, full sunlight] a second.
  const often = (left, dt, perSecond, act) => { for (left -= dt; left <= 0; left += 1 / MathUtils.lerp(...perSecond, options.power)) act(); return left; };
  function strike(strength, seconds) {
    arcs.strike(from, to, seconds, {surface: 1});
    sparks.burst(to, spray.copy(to).normalize(), {count: SPARKS.strike, speed: SPARKS.speed, spread: SPARKS.spread});
    metal.ripple(to, strength);
    touch(TOUCH.strikes + strikes++ % TOUCH.many, to, strength);
    plasma.flash(strength * .5);
  }
  // From a head of the inner ring to the metal below it, a little to the side.
  function strikeAnywhere() {
    const ring = rings[Math.random() < ARCS.ring ? 0 : 1];
    headOf(ring, Math.floor(Math.random() * COIL.count), from);
    to.copy(from).normalize();
    for (const axis of ['x', 'y', 'z']) to[axis] += MathUtils.randFloatSpread(ARCS.spread);
    to.normalize();
    strike(ARCS.ring, MathUtils.randFloat(...ARCS.seconds));
  }
  return {
    group, metal, plasma, arcs, sparks, options, axes,
    // The turning rings as a pilot reads them (createNearest of layout.js).
    hoops: RINGS.map(({radius}, i) => ({axis: axes[i], radius, half: RING_HALF})),
    land, snap, lamp: light,
    // The pools where arcs enter the metal, as point lights: the host gives them to whatever they should light.
    pools,
    touchFromTower: (index, point, strength) => touch(TOUCH.towers + index, point, strength),
    // point on the metal, in the axes of the scene.
    strikeAt(point) {
      let nearest = Infinity;
      for (const ring of rings) ring.heads.forEach((_, i) => {
        const distance = headOf(ring, i, to).distanceToSquared(point);
        if (distance < nearest) { nearest = distance; from.copy(to); }
      });
      to.copy(point).normalize();
      strike(ARCS.tap, ARCS.seconds[1]);
    },
    // A note comes down a string: a ring runs out where it lands.
    note(direction, strength) {
      metal.ripple(direction, strength);
      sparks.burst(direction, direction, {count: SPARKS.note, speed: SPARKS.speed, spread: .5});
      plasma.flash(1);
    },
    update(dt, camera) {
      const {power} = options;
      plasma.setPower(MathUtils.lerp(...POWER.light, power));
      const pace = MathUtils.lerp(...POWER.spin, power);
      rings.forEach(({ring, turn, axis}, i) => { ring.rotateOnAxis(axis, turn * pace * dt); axes[i].set(0, 0, 1).applyQuaternion(ring.quaternion); });
      group.updateMatrixWorld();
      if (looked++ % RING_EVERY === 0) for (const {ring, steel, coils} of rings) {
        still.copy(ring.quaternion).invert();
        steel.update(ring.worldToLocal(eyeAt.copy(camera.position)), camera.getWorldDirection(ahead).applyQuaternion(still));
        coils.update(eyeAt, ahead);
      }
      wait -= dt;
      if (wait <= 0) {
        wait = -Math.log(1 - Math.random()) / MathUtils.lerp(...ARCS.perSecond, power);
        strikeAnywhere();
      }
      pools.forEach((pool, i) => { glow[i] *= Math.exp(-POOL.cools * dt); pool.intensity = POOL.light * Math.min(glow[i], POOL.most); });
      metal.update(dt);
      plasma.update(dt, camera);
      crawlIn = often(crawlIn, dt, CRAWL.perSecond, crawl);
      dripIn = often(dripIn, dt, DRIP.perSecond, drip);
      crawlers.update(dt);
      runners.update(dt, power);
      arcs.update(dt);
      sparks.update(dt);
    },
    // Before the picture: what the metal mirrors, seen from its centre.
    reflect() {
      if (!options.mirror) return;
      const shown = plasma.mesh.visible, behind = scene.background;
      if (backdrop) { backdrop.show(false); scene.background = backdrop.texture; }
      metal.mesh.visible = plasma.mesh.visible = crawlers.mesh.visible = false;
      showRings(false);
      // The whole picture once, then one face a frame: six draws of the rings and arcs cost more than the picture is worth.
      if (frame === 0) eye.update(renderer, scene);
      else {
        const target = renderer.getRenderTarget(), face = frame % MIRROR.faces;
        renderer.setRenderTarget(picture, face);
        renderer.render(scene, eye.children[face]);
        renderer.setRenderTarget(target);
      }
      frame++;
      showRings(true);
      metal.mesh.visible = true;
      plasma.mesh.visible = shown;
      if (backdrop) { backdrop.show(true); scene.background = behind; }
    },
    dispose() {
      metal.dispose();
      plasma.dispose();
      arcs.dispose();
      sparks.dispose();
      crawlers.dispose();
      for (const {steel, hoop, coils} of rings) { steel.dispose(); hoop.geometry.dispose(); coils.dispose(); }
      for (const resource of [ringMaterial, hoopMaterial, coilMaterial, picture]) resource.dispose();
      group.removeFromParent();
    },
  };
}
