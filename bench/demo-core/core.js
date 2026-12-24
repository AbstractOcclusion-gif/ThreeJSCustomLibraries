// The core of the hollow Moon (docs/Hollow-Moon.md): liquid metal floating in a magnetic cage of three rings, wrapped in
// plasma, with arcs from the rings. One unit is the radius of the metal, 330 km.
import {Color, CubeCamera, CylinderGeometry, Group, HalfFloatType, InstancedMesh, LinearMipmapLinearFilter, MathUtils, Mesh, MeshStandardMaterial, Object3D, PointLight, TorusGeometry, Vector3, WebGLCubeRenderTarget} from 'three';
import {createLiquidMetal} from '../../src/liquid-metal/index.js';
import {createPlasma, createPlasmaArcs} from '../../src/plasma/index.js';

const RINGS = [   // radius, turn (rad/s) about its own axis, first tilt
  {radius: 1.62, turn: .21, axis: [1, 0, 0], tilt: [1.2, 0, .3]},
  {radius: 1.86, turn: -.13, axis: [0, 0, 1], tilt: [.5, 0, 1.1]},
  {radius: 2.12, turn: .08, axis: [1, 0, 0], tilt: [1.57, 0, 0]},
];
const RING = {tube: .045, sides: 4, segments: 160, color: 0x8c93a3, metalness: .35, roughness: .45};
const COIL = {count: 24, radius: .035, height: .12, color: 0xb36a3a, glow: 0xff8a4a};   // copper heads that throw the arcs
const LIGHT = {color: 0xa9c2ff, intensity: 6, flash: 14, fade: 5, distance: 9};          // of the plasma, on the rings
const ARCS = {capacity: 20, perSecond: [2, 11], seconds: [.25, .6], spread: .35, ring: .5, tap: 1.4};
const POLES = {strength: .92, breath: .14, rate: .5};       // the field stands strongest at the poles: spikes that breathe
const NORTH = 0, SOUTH = 1, FINGER = 2, NOTE = 3;           // the magnets of the metal
const NOTE_SECONDS = 2.2;                                   // spikes stand where a note arrives for this long
const MIRROR = {size: 128, near: 1.02, far: 40, every: 2};  // picture of the rings and arcs, drawn again every so many frames
const POWER = {light: [.35, 1.15], spin: [.4, 1.3]};        // of the plasma and the rings, from the end of the night to full sunlight

const up = new Vector3(0, 1, 0);
// backdrop: {texture, show(on)}: a still cube picture of what stands far round the core, and a way to hide the real
// thing while the near things are drawn over that picture.
export function createCore({renderer, scene, backdrop = null}) {
  const group = new Group(), metal = createLiquidMetal({room: .8}), plasma = createPlasma(), arcs = createPlasmaArcs({capacity: ARCS.capacity});
  const ringMaterial = new MeshStandardMaterial({color: RING.color, metalness: RING.metalness, roughness: RING.roughness, flatShading: true});
  const coilMaterial = new MeshStandardMaterial({color: COIL.color, metalness: .4, roughness: .4, emissive: new Color(COIL.glow), emissiveIntensity: .12});
  const coilGeometry = new CylinderGeometry(COIL.radius * .55, COIL.radius, COIL.height, 10);
  const placer = new Object3D(), light = new PointLight(LIGHT.color, LIGHT.intensity, LIGHT.distance);
  const rings = RINGS.map(({radius, turn, axis, tilt}) => {
    const ring = new Group(), coils = new InstancedMesh(coilGeometry, coilMaterial, COIL.count);
    const hoop = new Mesh(new TorusGeometry(radius, RING.tube, RING.sides, RING.segments), ringMaterial);
    const heads = Array.from({length: COIL.count}, (_, i) => {
      const angle = i / COIL.count * Math.PI * 2, inward = new Vector3(-Math.cos(angle), -Math.sin(angle), 0);
      placer.position.copy(inward).multiplyScalar(-(radius - RING.tube - COIL.height / 2));
      placer.quaternion.setFromUnitVectors(up, inward);
      placer.updateMatrix();
      coils.setMatrixAt(i, placer.matrix);
      return inward.multiplyScalar(-(radius - RING.tube - COIL.height));
    });
    ring.rotation.set(...tilt);
    ring.add(hoop, coils);
    group.add(ring);
    return {ring, hoop, coils, heads, turn, axis: new Vector3(...axis)};
  });
  group.add(metal.mesh, plasma.mesh, arcs.mesh, light);
  scene.add(group);
  const picture = new WebGLCubeRenderTarget(MIRROR.size, {type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter});
  const eye = new CubeCamera(MIRROR.near, MIRROR.far, picture);
  metal.setMirror(picture.texture, RINGS[0].radius);

  const from = new Vector3(), to = new Vector3(), finger = new Vector3(0, 0, 1), noteAt = new Vector3(0, 1, 0);
  let time = 0, wait = 0, flash = 0, frame = 0, note = 0;
  const options = {power: .8, spikes: true, mirror: true};
  const headOf = (ring, index, out) => ring.ring.localToWorld(out.copy(ring.heads[index]));
  function strike(strength, seconds) {
    arcs.strike(from, to, seconds);
    metal.ripple(to, strength);
    plasma.flash(strength * .5);
    flash = Math.max(flash, strength);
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
    group, metal, plasma, arcs, options,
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
    // A note comes down a string: a ring runs out and spikes stand up where it lands.
    note(direction, strength) {
      metal.ripple(direction, strength);
      metal.setMagnet(NOTE, noteAt.copy(direction), 1);
      plasma.flash(1);
      note = NOTE_SECONDS;
    },
    hold(point) {
      if (point) finger.copy(point);
      metal.setMagnet(FINGER, finger, point ? 1 : 0);
    },
    update(dt, camera) {
      time += dt;
      const {power} = options, pole = options.spikes ? POLES.strength - POLES.breath * (.5 + .5 * Math.sin(time * POLES.rate)) : 0;
      metal.setMagnet(NORTH, up, pole);
      metal.setMagnet(SOUTH, to.set(0, -1, 0), pole);
      plasma.setPower(MathUtils.lerp(...POWER.light, power));
      const pace = MathUtils.lerp(...POWER.spin, power);
      for (const {ring, turn, axis} of rings) ring.rotateOnAxis(axis, turn * pace * dt);
      group.updateMatrixWorld();
      wait -= dt;
      if (wait <= 0) {
        wait = -Math.log(1 - Math.random()) / MathUtils.lerp(...ARCS.perSecond, power);
        strikeAnywhere();
      }
      flash *= Math.exp(-LIGHT.fade * dt);
      if (note > 0 && (note -= dt) <= 0) metal.setMagnet(NOTE, noteAt, 0);
      light.intensity = LIGHT.intensity * MathUtils.lerp(...POWER.light, power) + LIGHT.flash * flash;
      metal.update(dt);
      plasma.update(dt, camera);
      arcs.update(dt);
    },
    // Before the picture: what the metal mirrors, seen from its centre.
    reflect() {
      if (!options.mirror || frame++ % MIRROR.every) return;
      const shown = plasma.mesh.visible, behind = scene.background;
      if (backdrop) { backdrop.show(false); scene.background = backdrop.texture; }
      metal.mesh.visible = plasma.mesh.visible = false;
      eye.update(renderer, scene);
      metal.mesh.visible = true;
      plasma.mesh.visible = shown;
      if (backdrop) { backdrop.show(true); scene.background = behind; }
    },
    dispose() {
      metal.dispose();
      plasma.dispose();
      arcs.dispose();
      for (const {hoop, coils} of rings) { hoop.geometry.dispose(); coils.dispose(); }
      for (const resource of [ringMaterial, coilMaterial, coilGeometry, picture]) resource.dispose();
      group.removeFromParent();
    },
  };
}
