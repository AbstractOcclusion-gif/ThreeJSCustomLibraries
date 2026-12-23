import {surveyFrontages} from './frontages.js';
import {valleyView} from '../horizon/display.js';
import * as T from 'three';
import {RADIUS} from '../navigation.js';
import {vertexShader, fragmentShader} from './material.js';

// Attribute uploads can be skipped when a camera move keeps the same cells.
// Only the count changes when the visible tail shrinks.
export function setCell(g, at, x, z) {
  const {cell} = g.attributes;
  if (cell.getX(at) === x && cell.getY(at) === z) return;
  cell.setXY(at, x, z);
  cell.needsUpdate = true;
}

export function land(res) {
  const g = new T.InstancedBufferGeometry(),
    pos = [],
    indices = [];
  // One duplicated perimeter per tile, lowered below its coarser neighbours.
  const side = res + 3;
  for (let j = -1; j <= res + 1; j++)
    for (let i = -1; i <= res + 1; i++) {
      const y = i < 0 || i > res || j < 0 || j > res ? -7 : 0;
      pos.push(T.MathUtils.clamp(i / res, 0, 1) * 128, y, T.MathUtils.clamp(j / res, 0, 1) * 128);
      if (i <= res && j <= res) {
        const a = (j + 1) * side + i + 1;
        indices.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
      }
    }
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute(
    'cell',
    new T.InstancedBufferAttribute(new Float32Array(128), 2).setUsage(T.DynamicDrawUsage),
  );
  g.setIndex(indices);
  return g;
}
export function crowns(values, detail) {
  const crown = new T.IcosahedronGeometry(1, detail),
    trunk = new T.CylinderGeometry(1, 1.3, 2, 4, 1, true).toNonIndexed();
  trunk.translate(0, -3, 0);
  const g = new T.InstancedBufferGeometry();
  for (const key of ['position', 'normal']) {
    const a = crown.attributes[key].array,
      b = trunk.attributes[key].array;
    const both = new Float32Array(a.length + (detail ? b.length : 0));
    both.set(a);
    if (detail) both.set(b, a.length);
    g.setAttribute(key, new T.BufferAttribute(both, 3));
  }
  const batch = new T.InstancedInterleavedBuffer(new Float32Array(values.length), 6).setUsage(
    T.DynamicDrawUsage,
  );
  g.setAttribute('tree', new T.InterleavedBufferAttribute(batch, 4, 0));
  g.setAttribute('form', new T.InterleavedBufferAttribute(batch, 2, 4));
  crown.dispose();
  trunk.dispose();
  return g;
}
export function townShape(data) {
  const g = new T.BufferGeometry(),
    b = new T.InterleavedBuffer(data, 9);
  for (const [name, n, k] of [
    ['position', 3, 0],
    ['uv', 2, 3],
    ['ink', 3, 5],
    ['typeId', 1, 8],
  ])
    g.setAttribute(name, new T.InterleavedBufferAttribute(b, n, k));
  return g;
}

function assemble(scene, core, data, shared, renderer) {
  const group = new T.Group();
  group.matrixAutoUpdate = false;
  scene.add(group);
  const ortho = new T.Texture(data.photo);
  ortho.flipY = false;
  ortho.needsUpdate = true;
  ortho.anisotropy = 2;
  const topo = new T.DataTexture(data.topo, 1025, 1025),
    mask = new T.DataTexture(data.mask, 1024, 1024);
  for (const tex of [topo, mask]) {
    tex.magFilter = tex.minFilter = T.LinearFilter;
    tex.needsUpdate = true;
  }
  const u = {
    ...shared,
    ortho: {value: ortho},
    topo: {value: topo},
    groundMask: {value: mask},
    localSun: {value: new T.Vector3()},
    localEye: {value: new T.Vector3()},
    viewport: {value: new T.Vector2()},
    weatherMode: {value: 1},
    time: {value: 0},
    useWater: {value: true},
    showWays: {value: true},
    quality: {value: 1},
  };
  const materials = new Map();
  function add(shape, key) {
    if (!materials.has(key))
      materials.set(
        key,
        new T.ShaderMaterial({
          defines: {[key]: 1},
          vertexShader,
          fragmentShader,
          uniforms: u,
          side: T.DoubleSide,
          toneMapped: false,
        }),
      );
    const mesh = new T.Mesh(shape, materials.get(key));
    mesh.frustumCulled = false;
    mesh.renderOrder = -2;
    group.add(mesh);
    return mesh;
  }
  const soils = [16, 32, 64, 128].map((n) => add(land(n), 'LAND'));
  const houses = add(townShape(data.town), 'HOUSES');
  const finish = surveyFrontages(group, u, false);
  const trees = [0, 1].map((n) => add(crowns(data.trees, n), 'TREES'));
  const wires = new T.LineSegments(
    new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(data.cables, 3)),
    new T.ShaderMaterial({
      defines: {WIRES: 1},
      vertexShader,
      fragmentShader,
      uniforms: {...u, wireOpacity: {value: 1}},
      toneMapped: false,
    }),
  );
  wires.frustumCulled = false;
  group.add(wires);
  const matrix = new T.Matrix4()
    .makeBasis(core.east, core.up, core.south)
    .scale(new T.Vector3(0.001, 0.001, 0.001));
  const delta = new T.Vector3(),
    forward = new T.Vector3();
  const attr = (k) => document.getElementById(k).checked;
  const records = data.trees;
  const built = performance.now();
  const uploads = [ortho, topo, mask];
  const eyeRight = new T.Vector3(),
    eyeTop = new T.Vector3();
  const local = (out, v) => out.set(core.east.dot(v), core.up.dot(v), core.south.dot(v));
  return {
    core,
    draw(s, frame, sky, width, height, level, testing, weather) {
      const start = performance.now();
      if (uploads.length) {
        const texture = uploads.pop();
        renderer.initTexture(texture);
        s.surveyStats.uploadMs = performance.now() - start;
        s.surveyStats.uploadBytes = texture === ortho ? 16777216 : texture.image.data.byteLength;
        data.ready = !uploads.length;
        group.visible = false;
        return;
      }
      const pos = core.point(s.up);
      const near =
        !testing &&
        s.km < 9 &&
        s.up.dot(core.up) > 0.999999 &&
        Math.max(Math.abs(pos.x), Math.abs(pos.z)) < 3400;
      group.visible = near && s.km < 1.78;
      shared.coreOn.value = +group.visible;
      if (!near) return;
      shared.bayPhoto.value = ortho;
      shared.corePhoto.value = 1 - T.MathUtils.smoothstep(s.km, 3, 9);
      delta
        .copy(core.up)
        .multiplyScalar(RADIUS)
        .addScaledVector(s.up, -RADIUS - s.km);
      group.matrix.copy(matrix).setPosition(delta);
      group.matrixWorldNeedsUpdate = true;
      shared.coreOrigin.value.copy(delta);
      shared.coreEast.value.copy(core.u).multiplyScalar(1 / RADIUS);
      shared.coreSouth.value.copy(core.v).multiplyScalar(1 / RADIUS);
      if (!group.visible) return;
      const {x, z} = pos,
        alt = s.km * 1000;
      u.localEye.value.set(x, alt, z);
      u.localSun.value.set(core.east.dot(sky.sun), core.up.dot(sky.sun), core.south.dot(sky.sun)).normalize();
      u.viewport.value.set(width, height);
      u.weatherMode.value = weather.mode;
      u.time.value = weather.seconds;
      u.useWater.value = attr('showRivers');
      u.showWays.value = attr('showRoads');
      houses.visible = attr('homeTown') && s.km < 3.6;
      wires.visible = houses.visible && s.km < 1.6;
      const low = level <= 1;
      const agl = alt - core.level(x, z);
      const cells = [0, 0, 0, 0],
        counts = [0, 0];
      local(eyeRight, frame.right);
      local(eyeTop, frame.top);
      const fy = frame.half,
        fx = (fy * width) / height;
      function outside(dx, dy, dz, r) {
        const length = forward.x * dx + forward.y * dy + forward.z * dz;
        return (
          length < -r ||
          Math.abs(dx * eyeRight.x + dy * eyeRight.y + dz * eyeRight.z) > fx * length + (1 + fx) * r ||
          Math.abs(dx * eyeTop.x + dy * eyeTop.y + dz * eyeTop.z) > fy * length + (1 + fy) * r
        );
      }
      forward.set(core.east.dot(frame.forward), core.up.dot(frame.forward), core.south.dot(frame.forward));
      finish.update(agl < 280 ? data : null, houses, s, forward, level);
      for (let j = 0; j < 8; j++)
        for (let i = 0; i < 8; i++) {
          const a = i * 250 - 875,
            b = j * 250 - 875;
          const vertical = alt - core.level(a, b);
          if (outside(a - x, -vertical, b - z, 208)) continue;
          const d = Math.hypot(a - x, b - z, vertical);
          const k = d < (low ? 214 : 280) ? 3 : d < (low ? 428 : 555) ? 2 : d < (low ? 745 : 920) ? 1 : 0;
          setCell(soils[k].geometry, cells[k]++, i * 128, j * 128);
        }
      for (let k = 0; k < 4; k++) {
        const g = soils[k].geometry;
        g.instanceCount = cells[k];
        soils[k].visible = cells[k] > 0;
      }
      if (attr('homeTrees') && agl < 1750) {
        for (let i = 0; i < records.length; i += 6) {
          const dx = records[i] / 32 - x,
            dz = records[i + 2] / 32 - z,
            dy = records[i + 1] / 32 - alt;
          const d = dx * dx + dz * dz + dy * dy;
          if (d > (low ? 1150 : 1680) ** 2 || outside(dx, dy, dz, 38)) continue;
          const k = +(d < (low ? 165 : 252) ** 2),
            t = trees[k].geometry.attributes.tree.data.array;
          const at = counts[k]++ * 6;
          for (let j = 0; j < 6; j++) t[at + j] = records[i + j] / 32;
          t[at + 3] *= T.MathUtils.smoothstep((low ? 1150 : 1680) - Math.sqrt(d), 0, 240);
        }
      }
      for (let k = 0; k < 2; k++) {
        const g = trees[k].geometry;
        g.instanceCount = counts[k];
        g.attributes.tree.data.needsUpdate = true;
      }
      Object.assign(s.surveyStats, {
        town: houses.visible ? core.meta.buildings : 0,
        crowns: counts[0] + counts[1],
        cells,
        coreMs: performance.now() - start,
        readySince: built,
      });
    },
    dispose() {
      scene.remove(group);
      finish.dispose();
      for (const m of group.children) m.geometry.dispose();
      for (const m of materials.values()) m.dispose();
      wires.material.dispose();
      for (const t of [ortho, mask, topo]) t.dispose();
    },
  };
}

export function inlandView(scene, survey, uniforms, renderer, camera) {
  let current = null;
  return {
    releaseStale() {
      if (current && current.core !== survey.field?.core) {
        current.dispose();
        current = null;
      }
    },
    update(...args) {
      this.releaseStale();
      const core = survey.field?.core;
      uniforms.coreOn.value = uniforms.corePhoto.value = 0;
      if (core && !current)
        current = core.horizon
          ? valleyView(scene, core, uniforms, camera)
          : assemble(scene, core, survey.site, uniforms, renderer);
      current?.draw(...args);
    },
    dispose() {
      current?.dispose();
    },
  };
}
