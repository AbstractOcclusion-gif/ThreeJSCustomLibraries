import * as T from 'three';
import {createPuffs} from '../../../src/particles/puffs.js';
import {PREFAB_SHEETS} from '../../../src/particles/prefabs.js';
import {createChips} from '../../../src/particles/chips.js';
import {makeBlast} from './blast.js';

export async function makeEffects(group, scenery, renderer, volumeEnabled) {
  const puffs = await createPuffs(group, {pool: 96, sheets: PREFAB_SHEETS});
  const blast = makeBlast(group, renderer, volumeEnabled);
  const chips = createChips(group, {pool: 128, baseSize: [0.04, 0.135], life: [2.2, 4]});
  const geometry = new T.BoxGeometry(1.7, 0.095, 0.81);
  // Shear the skin panels into irregular slivers.
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > 0) pos.setX(i, pos.getX(i) * 0.56 + 0.51);
  geometry.computeVertexNormals();
  const material = new T.MeshStandardMaterial({roughness: 0.43, metalness: 0.32});
  const plates = createChips(group, {
    geometry,
    material,
    groundOffset: 0.05,
    pool: 40,
    baseSize: [0.13, 0.37],
    life: [3, 6],
  });
  for (const pool of [chips, plates]) pool.setGround(scenery.clearance);
  const gold = 0xffa43a,
    cool = 0xe6fcff,
    source = new T.Vector3();
  let nextTrail = 0,
    burning = false,
    radius = 1;
  function ignite(p, v, id) {
    burning = true;
    const volume = blast?.ignite(p, v, radius);
    const flash = id === 'ufo' ? 0x71ffff : 0xffcb71;
    source.copy(p);
    source.y += 1.35 * radius;
    puffs.emit('dust', source, [0, 4, 0], 6 * radius, 0.135, flash, 0, {blending: T.AdditiveBlending, opacity: 0.76});
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        r = (1 + Math.random() * 5) * radius;
      const x = Math.sin(a) * r + 0.34 * v.x,
        z = Math.cos(a) * r + 0.34 * v.z;
      const rise = (3 + Math.random() * 5) * radius;
      puffs.emit('flame', p, [x, rise, z], (volume ? 1.95 : 4.7) * radius, 0.66 + Math.random() * 0.32, 0xff9638, 0, {
        drag: 1,
        grow: 0.63,
        rotation: a * 0.16,
        opacity: volume ? 0.72 : 0.98,
        gravity: -0.8,
      });
      puffs.emit('plume', p, [x * 0.8, rise * 0.89, z * 0.8], 3.4 * radius, 2.4, 0x443c36, 0, {
        drag: 0.76,
        grow: 1.26,
        opacity: 0.73,
        swirl: 0.5,
        fadeIn: 0.37,
        gravity: -1.2,
      });
    }
  }
  function hit({point: p, wet, closing}, broken, v, soft, id) {
    const scale = T.MathUtils.clamp(closing / 26, 0.35, 1.4);
    if (soft) {
      puffs.dust(p, 0.75);
      return;
    }
    const small = id === 'drone';
    if (!wet) {
      const big = broken.length >= 2 || closing > 19;
      const metal = id === 'ufo' ? 0x89bacc : 0xbac7cd;
      const size = small ? 0.12 : 1;
      chips.emit(p, {color: metal, size, chips: big ? 78 : broken.length ? 29 : 7}, 218 * scale, v);
      plates.emit(p, {color: metal, size, chips: big ? 21 : broken.length ? 8 : 2}, 172 * scale, v);
      plates.emit(p, {color: 0x283039, size, chips: big ? 11 : 3}, 246 * scale, v);
      puffs.emit('impact', p, [0.15 * v.x, 0.8, 0.15 * v.z], 5 * scale * size, 1.63, 0xc3a17e, 0, {
        grow: 1.8,
        opacity: 0.74,
      });
      if (big && !burning) {
        radius = (small ? 0.15 : id === 'ufo' ? 1.12 : 1) * T.MathUtils.clamp(scale, 0.78, 1.18);
        ignite(p, v, id);
      }
    }
    const count = wet ? 40 : broken.length ? 26 : 6;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4,
        r = (3 + Math.random() * 12) * scale;
      const velocity = [Math.sin(a) * r + 0.16 * v.x, 3 + Math.random() * 13 * scale, Math.cos(a) * r + 0.16 * v.z];
      const mist = wet && i % 5 === 0;
      const size = mist ? 1.8 + Math.random() : 0.14 + Math.random() * 0.3;
      puffs.emit('dust', p, velocity, size, wet ? 1.45 : 0.73, wet ? cool : id === 'ufo' ? 0x75edff : gold, 0, {
        gravity: wet ? 15 : 10,
        grow: mist ? 1.5 : wet ? 0.35 : -0.5,
        drag: 0.6,
        aspect: mist ? 1 : wet ? 0.46 : 0.31,
        opacity: mist ? 0.48 : 1,
        blending: wet ? T.NormalBlending : T.AdditiveBlending,
      });
    }
  }
  return {
    hit,
    advance(dt, sim, wreck, wet, camera) {
      puffs.update(dt);
      chips.update(dt);
      plates.update(dt);
      blast?.advance(dt, camera);
      if (!dt || wreck.age < nextTrail) return;
      const v = sim.speed;
      if (wet && v > 3) {
        nextTrail = wreck.age + 0.055;
        puffs.emit('dust', sim.pos, [0, 1.3, 0], 1.7, 0.72, cool, 0, {opacity: 0.55, grow: 1.35});
      } else if (!wet && (wreck.free.size || burning)) {
        nextTrail = wreck.age + 0.113;
        const engine = wreck.free.get('engine');
        source.copy(engine?.position ?? sim.pos);
        if (burning && wreck.age < 14) {
          puffs.emit('plume', source, [0.63, 2.1, 0], 1.8 * radius, 2.95, 0x414044, 0, {
            opacity: 0.68,
            grow: 2.6,
            swirl: 0.5,
            fadeIn: 0.15,
            gravity: -0.85,
          });
          if (wreck.age < 5.2)
            puffs.emit('flame', source, [0, 1.95, 0], 2.35 * radius, 0.56, 0xff932d, 0, {
              opacity: 0.95,
              grow: -0.17,
              aspect: 0.78,
              rotation: 0,
            });
        }
        if (v > 6 && sim.pos.y - scenery.ground(sim.pos.x, sim.pos.z) < 1.9)
          puffs.emit('impact', sim.pos, [0, 1, 0], 2 * radius, 1.2, 0xc39c73, 0, {opacity: 0.4, grow: 1.6});
      }
    },
    clear() {
      puffs.clear();
      chips.clear();
      plates.clear();
      blast?.clear();
      nextTrail = 0;
      burning = false;
      radius = 1;
    },
    dispose() {
      puffs.dispose();
      chips.dispose();
      plates.dispose();
      geometry.dispose();
      material.dispose();
      blast?.dispose();
    },
  };
}
// A short low thump and a faster metallic decay. Feed Flyby's existing
// effects bus so the master switch and mixer also govern impacts.
export function defineImpacts(sound) {
  const ctx = sound.context;
  for (const name of ['metal', 'splash']) {
    const wet = name === 'splash';
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.25), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / ctx.sampleRate,
        noise = Math.random() * 2 - 1;
      low += 0.11 * (noise - low);
      const thud = Math.sin(6.283 * t * (95 - 64 * t)) * Math.exp(-t * 11);
      const ring = Math.sin(t * 4100) + Math.sin(t * 2320) + Math.sin(t * 6070);
      samples[i] = wet
        ? (1.8 * low + 0.13 * noise + 0.29 * thud) * Math.exp(-t * 2.9)
        : 0.6 * thud +
          1.1 * low * Math.exp(-t * 3.2) +
          0.32 * Math.sin(6.283 * (46 * t + 2.7 * (1 - Math.exp(-11 * t)))) * Math.exp(-t * 5) +
          0.44 * noise * Math.exp(-t * 16) +
          0.085 * ring * Math.exp(-t * 7);
    }
    sound.define(name, {bus: 'sfx', buffer});
  }
}
