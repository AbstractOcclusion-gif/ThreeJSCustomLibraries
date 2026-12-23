import {surveyFrontages} from '../inland/frontages.js';
import * as T from 'three';
import {pageVisibility} from '../france/visibility.js';
import {land, crowns, townShape, setCell} from '../inland/display.js';
import {vertexShader, fragmentShader} from '../inland/material.js';
import {key} from './format.js';
import {RADIUS} from '../navigation.js';

const enabled = (id) => document.getElementById(id).checked;
// One fixed frame for the whole river. The shader removes the spherical sag
// before projection so a metre of elevation stays a metre at the western end.
export function valleyView(scene, core, u, camera) {
  const visibility = pageVisibility(camera), bounds = new T.Box3();
  const group = new T.Group();
  scene.add(group);
  group.matrixAutoUpdate = false;
  const matrix = new T.Matrix4()
    .makeBasis(core.east, core.up, core.south)
    .scale(new T.Vector3(0.001, 0.001, 0.001));
  const delta = new T.Vector3(),
    forward = new T.Vector3();
  const shared = {
    ...u,
    localSun: {value: new T.Vector3()},
    localEye: {value: new T.Vector3()},
    viewport: {value: new T.Vector2()},
    weatherMode: {value: 1},
    time: {value: 0},
    useWater: {value: true},
    showWays: {value: true},
    quality: {value: 1},
    surveyGrid: {value: false},
  };
  const finish = surveyFrontages(group, shared, true);
  function create(p) {
    const [topo, mask, ortho] = p.textures;
    const uniforms = {
      ...shared,
      topo: {value: topo},
      groundMask: {value: mask},
      ortho: {value: ortho},
      pageOffset: {value: new T.Vector2(500 * p.x, 500 * p.z)},
      edgeBlend: {value: new T.Vector4()},
      pageFade: {value: 0},
    };
    const meshes = [],
      materials = new Map();
    function add(g, k) {
      if (!materials.has(k))
        materials.set(
          k,
          new T.ShaderMaterial({
            defines: {[k]: 1, HORIZON: 1},
            uniforms,
            vertexShader,
            fragmentShader,
            side: T.DoubleSide,
            toneMapped: false,
          }),
        );
      const m = new T.Mesh(g, materials.get(k));
      group.add(m);
      meshes.push(m);
      m.frustumCulled = false;
      m.renderOrder = -2;
      return m;
    }
    const soils = [16, 32, 64, 128].map((n) => add(land(n), 'LAND'));
    const houses = p.town.length ? add(townShape(p.town), 'HOUSES') : null;
    const trees = p.trees.length ? [0, 1].map((n) => add(crowns(p.trees, n), 'TREES')) : [];
    const wires = p.cables.length
      ? new T.LineSegments(
          new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(p.cables.slice(), 3)),
          new T.ShaderMaterial({
            defines: {WIRES: 1, HORIZON: 1},
            uniforms: {...uniforms, wireOpacity: {value: 0}},
            vertexShader,
            fragmentShader,
            transparent: true,
            depthWrite: false,
            toneMapped: false,
          }),
        )
      : null;
    if (wires) {
      wires.frustumCulled = false;
      group.add(wires);
      meshes.push(wires);
    }
    p.remove = () => {
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry.dispose();
      }
      for (const m of materials.values()) m.dispose();
      wires?.material.dispose();
      p.remove = p.view = null;
    };
    return {soils, houses, trees, wires, uniforms, meshes};
  }
  return {
    core,
    draw(s, frame, sky, width, height, level, testing, weather) {
      const start = performance.now(),
        {x, z} = core.point(s.up),
        alt = s.km * 1000;
      group.visible = !testing && s.km < 1.78 && s.up.dot(core.up) > 0.99998 && core.pages.size > 0;
      // Keep the survey frame valid while the parent terrain carries the
      // lighting through an altitude change or an empty page cache.
      if (!group.visible && !u.valleyWeight.value) return;
      delta
        .copy(core.up)
        .multiplyScalar(RADIUS)
        .addScaledVector(s.up, -RADIUS - s.km);
      group.matrix.copy(matrix).setPosition(delta);
      group.matrixWorldNeedsUpdate = true;
      u.coreOrigin.value.copy(delta);
      u.coreEast.value.copy(core.u).multiplyScalar(1 / RADIUS);
      u.coreSouth.value.copy(core.v).multiplyScalar(1 / RADIUS);
      if (!group.visible) return;
      visibility.begin();
      const frustum = visibility.page(group.matrix);
      // The vertex shader blends packed local heights and the parent raster.
      // Bound both, including the seven-metre skirt and spherical sag.
      const {x: scale, y: offset} = u.packHeight.value;
      const bottom = Math.min(0, offset, offset + 65535 * scale) - 8;
      const top = Math.max(2048, offset, offset + 65535 * scale) + 1;
      u.coreOn.value = 2;
      const local = (out, v) => out.set(core.east.dot(v), core.up.dot(v), core.south.dot(v));
      local(shared.localSun.value, sky.sun).normalize();
      local(forward, frame.forward);
      shared.localEye.value.set(x, alt, z);
      shared.viewport.value.set(width, height);
      shared.weatherMode.value = weather.mode;
      shared.time.value = weather.seconds;
      shared.showWays.value = enabled('showRoads');
      shared.useWater.value = enabled('showRivers');
      shared.surveyGrid.value = document.getElementById('gridToggle').classList.contains('active');
      const low = level <= 1,
        treesOn = enabled('homeTrees'),
        townOn = enabled('homeTown');
      const cells = [0, 0, 0, 0],
        bits = u.valleyTiles.value;
      bits.fill(0);
      let nearest = null,
        best = Infinity;
      let count = 0,
        town = 0;
      const limit = low ? 940 : 1250;
      const cone = Math.sin(Math.atan(frame.half * Math.hypot(1, width / height)));
      const opacity = (a, b) => core.pages.get(key(a, b))?.fade ?? 0;
      for (const p of core.pages.values()) {
        const a = p.x * 500,
          b = p.z * 500,
          dx = a + 250 - x,
          dz = b + 250 - z,
          dy = p.ground[33024] / 32 - alt;
        const off = dx * forward.x + dz * forward.z + dy * forward.y < -480;
        if (off) {
          if (p.view) for (const m of p.view.meshes) m.visible = false;
          continue;
        }
        const v = (p.view ??= create(p));
        const {soils, houses, trees, wires, uniforms} = v;
        const index = 2 * (p.z + 12) + Math.floor((p.x + 40) / 24);
        bits[index] |= 1 << ((p.x + 40) % 24);
        uniforms.edgeBlend.value.set(
          opacity(p.x - 1, p.z),
          opacity(p.x + 1, p.z),
          opacity(p.x, p.z - 1),
          opacity(p.x, p.z + 1),
        );
        uniforms.pageFade.value = p.fade;
        const nums = [0, 0, 0, 0];
        const sag = ((Math.abs(a + 250) + 250) ** 2 + (Math.abs(b + 250) + 250) ** 2) / 12742000;
        for (let j = 0; j < 2; j++)
          for (let i = 0; i < 2; i++) {
            const left = a + 250 * i, north = b + 250 * j;
            bounds.min.set(left - 1, bottom - sag, north - 1);
            bounds.max.set(left + 251, top, north + 251);
            if (!frustum.intersectsBox(bounds)) continue;
            const d = Math.hypot(dx + 250 * i - 125, dz + 250 * j - 125, dy);
            const k = d < (low ? 210 : 286) ? 3 : d < (low ? 390 : 530) ? 2 : d < (low ? 655 : 810) ? 1 : 0;
            setCell(soils[k].geometry, nums[k]++, i * 128, j * 128);
            cells[k]++;
          }
        for (let k = 0; k < 4; k++) {
          const g = soils[k].geometry;
          soils[k].visible = nums[k] > 0;
          g.instanceCount = nums[k];
        }
        if (houses) {
          houses.visible = townOn && Math.hypot(dx, dz) < 1480;
          if (houses.visible) town += p.parts;
          const range = dx * dx + dz * dz;
          if (houses.visible && p.fade === 1 && range < best && Math.abs(dy) < 280) {
            best = range;
            nearest = p;
          }
        }
        if (wires) {
          wires.material.uniforms.wireOpacity.value =
            0.58 * p.fade * (1 - T.MathUtils.smoothstep(Math.hypot(dx, dz), 600, 1100));
          // A pass over the finished frame finds the wires by their depth.
          wires.material.depthWrite = u.cloudsAfter.value;
          wires.visible = townOn && wires.material.uniforms.wireOpacity.value > 0;
        }
        const n = [0, 0],
          r = p.trees;
        if (treesOn && Math.hypot(dx, dz) < limit + 360) {
          for (let i = 0; i < r.length; i += 6) {
            const tx = r[i] / 32 + a,
              tz = r[i + 2] / 32 + b,
              ty = r[i + 1] / 32;
            const distance = Math.hypot(tx - x, tz - z, ty - alt);
            if (
              distance > limit ||
              forward.x * (tx - x) + forward.z * (tz - z) + forward.y * (ty - alt) <
                distance * Math.sqrt(1 - cone * cone) - 55
            )
              continue;
            const k = +(distance < (low ? 153 : 245)),
              t = trees[k].geometry.attributes.tree.data.array,
              at = n[k]++ * 6;
            t[at] = tx;
            t[at + 1] = ty;
            t[at + 2] = tz;
            t[at + 3] = (r[i + 3] / 32) * T.MathUtils.smoothstep(limit - distance, 0, 230);
            t[at + 4] = r[i + 4] / 32;
            t[at + 5] = r[i + 5] / 32;
            count++;
          }
        }
        trees.forEach((m, k) => {
          m.visible = n[k] > 0;
          m.geometry.instanceCount = n[k];
          if (n[k]) m.geometry.attributes.tree.data.needsUpdate = true;
        });
      }
      finish.update(nearest, nearest?.view?.houses, s, forward, level);
      Object.assign(s.surveyStats, {cells, crowns: count, town, coreMs: performance.now() - start});
    },
    dispose() {
      finish.dispose();
      for (const p of core.pages.values()) p.remove?.();
      group.removeFromParent();
    },
  };
}
