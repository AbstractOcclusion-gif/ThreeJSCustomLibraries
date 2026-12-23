import {Group, MathUtils, Vector3} from 'three';
import {createPuffs} from '../../src/particles/puffs.js';

export const DUST_LAYER = 1; // drawn on its own, after the ground
export const GRAVITY = 1.62; // m/s², a sixth of Earth's
// The library's dust puffs, thrown outwards. Nothing slows them: each one rises, slows and falls back in a wide arc.
const DUST = {
  from: 48, // m: height at which the ground starts to stir
  pool: 110, // also the limit of what they cost to draw
  perSecond: 42,
  ring: [2, 6.5], // m from the centre, plus a share of the height
  spread: 0.3,
  out: [4, 11], // m/s along the ground
  up: [0.8, 3.6], // m/s: the fastest rise 4 m and stay up for 4.4 s
  size: [1.3, 3],
  grow: 2,
  opacity: 0.6,
  colour: 0x999895,
};
const SETTLE = 2.4;
const pick = ([a, b]) => a + Math.random() * (b - a);
export const dustPower = (height, thrust) => Math.max(0, 1 - height / DUST.from) ** 1.6 * (0.45 + 0.55 * thrust);

export async function createLunarDust(scene, environment) {
  // The group stays with the ground while the craft, the origin of the scene, moves on.
  const group = new Group(),
    at = new Vector3(),
    place = new Vector3(), // the craft in ground metres
    splash = new Vector3();
  scene.add(group);
  const puffs = await createPuffs(group, {pool: DUST.pool, windResponse: 0, environment});
  group.traverse((o) => o.layers.set(DUST_LAYER));
  let owed = 0,
    power = 0;
  return {
    group,
    get power() {
      return power;
    },
    get active() {
      return puffs.active;
    },
    // origin: the craft in ground metres. floor: height of the ground under it.
    update(dt, {origin, floor, height, thrust, resting, drift}) {
      // Engines idle on the ground: the last dust falls within two seconds.
      power = MathUtils.damp(power, resting ? 0 : dustPower(height, thrust), SETTLE, dt);
      group.position.copy(place.copy(origin)).negate();
      owed = Math.min(8, owed + dt * DUST.perSecond * power);
      for (; owed >= 1; owed--) {
        const angle = Math.random() * Math.PI * 2,
          cos = Math.cos(angle),
          sin = Math.sin(angle),
          r = pick(DUST.ring) + height * DUST.spread * Math.random(),
          out = pick(DUST.out) * (0.4 + 0.6 * power),
          up = pick(DUST.up) * (0.5 + 0.5 * power);
        at.set(origin.x + cos * r, floor + 0.3, origin.z + sin * r);
        puffs.emit('dust', at, [cos * out + drift.x * 0.2, up, sin * out + drift.z * 0.2], pick(DUST.size), (2 * up) / GRAVITY, DUST.colour, 0, {
          gravity: GRAVITY,
          grow: DUST.grow,
          opacity: DUST.opacity * (0.35 + 0.65 * power),
          fadeIn: 0.15,
          hold: 0.55,
        });
      }
      puffs.update(dt);
    },
    // Something heavy hits the ground. at: from the craft, m. speed: m/s. share: 0 to 1 of the full amount.
    burst(at, speed, share) {
      const count = Math.min(14, Math.round(speed * 3.2 * share));
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2,
          out = speed * (0.35 + 0.8 * Math.random()),
          up = 0.35 + speed * 0.3 * Math.random();
        splash.copy(at).add(place);
        puffs.emit('dust', splash, [Math.cos(angle) * out, up, Math.sin(angle) * out], pick(DUST.size), (2 * up) / GRAVITY, DUST.colour, 0, {gravity: GRAVITY, grow: DUST.grow * 0.6, opacity: DUST.opacity, fadeIn: 0.06, hold: 0.3});
      }
    },
    clear() {
      puffs.clear();
      power = owed = 0;
    },
    dispose: () => puffs.dispose(),
  };
}
