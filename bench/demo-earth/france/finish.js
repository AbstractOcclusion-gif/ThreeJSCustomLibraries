import {Vector3} from 'three';
import {createArchitecture} from '../../demo-flyby/architecture.js';

// Keep one set of four detail draws at most. Only isolated rectangles can use
// the Flyby wall frames directly. All other outlines retain the surveyed mesh.
export function frontageLots(data, keepClear) {
  const lots = [],
    indices = [];
  if (!data.records) return {lots, indices};
  // Survey polygons commonly reuse the endpoints of a party wall. A shared
  // corner is enough to omit close-up fixtures on both units conservatively.
  const corners = new Map(),
    joined = new Set();
  for (let i = 0; i < data.records.length; i++) {
    const [start, end] = data.records[i];
    for (let k = start; k < end; k += 2) {
      const key = Math.round(data.outline[k] * 4) * 65536 + Math.round(data.outline[k + 1] * 4);
      const old = corners.get(key);
      if (old !== undefined && old !== i) {
        joined.add(i);
        joined.add(old);
      } else corners.set(key, i);
    }
  }
  for (let i = 0; i < data.records.length; i++) {
    const [start, end, flags] = data.records[i];
    if (joined.has(i) || flags & 6 || end - start !== 8) continue;
    const lot = data.lots.subarray(i * 8, i * 8 + 8);
    const [x, , z, a, w, d] = lot;
    if (Math.min(w, d) < 1.9 || Math.max(w, d) > 45) continue;
    if (keepClear && Math.hypot(x - keepClear.x, z - keepClear.z) < Math.hypot(w, d) + 7) continue;
    let valid = true;
    for (let k = start; k < end; k += 2) {
      const dx = data.outline[k] - x,
        dz = data.outline[k + 1] - z,
        c = Math.cos(a),
        s = Math.sin(a);
      if (Math.abs(Math.abs(dx * c - dz * s) - w) > 0.15 || Math.abs(Math.abs(dx * s + dz * c) - d) > 0.15)
        valid = false;
    }
    if (!valid) continue;
    lots.push(...lot);
    indices.push(i);
  }
  return {lots, indices};
}
const light = `
uniform vec3 localSun;
uniform float localWet;
vec3 illuminate(vec3 p,vec3 n,vec3 c,vec3 glow){
 float day=smoothstep(-.05,.24,localSun.y);
 vec3 light=vec3(.025,.034,.063)+day*(vec3(.27,.29,.315)+1.55*max(0.,dot(localSun,n)));
 return c*light*(1.-localWet*.23)+glow*(1.-day);
}`;
export function makeFrontages() {
  const direction = new Vector3(),
    options = {enabled: true, budget: {level: 0}};
  let owner, details, exclusion;
  function reset() {
    details?.dispose();
    details = owner = exclusion = null;
  }
  function update(p, s, forward, level) {
    if (owner && !owner.view) reset();
    if (!p || !p.view?.town?.visible || p.view.uniforms.localEye.value.y > p.map.ceiling + 240) {
      if (details) details.group.visible = false;
      return;
    }
    if (owner !== p || exclusion !== s.roofTarget) {
      reset();
      owner = p;
      exclusion = s.roofTarget;
      const {lots, indices} = frontageLots(p.map, exclusion);
      if (lots.length) {
        details = createArchitecture(
          new Float32Array(lots),
          lots.length,
          indices,
          {data: p.map.styles, architecture: options},
          p.view.uniforms,
          light,
        );
        for (const m of new Set(details.group.children.map((o) => o.material)))
          m.vertexShader = m.vertexShader.replace('viewMatrix*vec4(site',
            p.view.curved ? 'modelViewMatrix*vec4(site-vec3(0.,dot(site.xz,site.xz)/12742000.,0.)' : 'modelViewMatrix*vec4(site');
        p.view.group.add(details.group);
      }
    }
    if (!details) return;
    options.budget.level = level;
    options.enabled = s.trimEnabled !== false;
    details.update(p.view.uniforms.localEye.value, direction.copy(p.view.local(forward)), 0.42);
  }
  return {update, reset};
}

// Small geographic history. Rain is sampled only while a page is resident.
// Drying uses simulated time, independent of movement and number of frames.
export function rainHistory(capacity = 192) {
  const pages = new Map();
  let time = 0;
  return {
    step(dt) {
      time += dt;
    },
    snapshot() {
      return Array.from(pages, ([key,p]) => [key, p.wet, time-p.time]);
    },
    restore(rows) {
      pages.clear();
      for (const [key,wet,age] of rows) pages.set(key, {wet, time: time-age});
    },
    sample(key, rain, dt) {
      const old = pages.get(key);
      if (!old && !rain) return 0;
      const wet = (old?.wet ?? 0) * Math.exp(-Math.max(0, time - (old?.time ?? time) - dt) / 42);
      const value = rain > 0 ? 1 - (1 - wet) * Math.exp((-rain * dt) / 8) : wet * Math.exp(-dt / 42);
      pages.delete(key);
      if (value > 0.0001) pages.set(key, {time, wet: value});
      if (pages.size > capacity) pages.delete(pages.keys().next().value);
      return value;
    },
  };
}
