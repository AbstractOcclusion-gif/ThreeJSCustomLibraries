import * as T from 'three';
import {direction, eastAt, northAt, RADIUS} from '../navigation.js';
import {townShape, crowns} from '../inland/display.js';
import {vertexShader, fragmentShader} from '../inland/material.js';
import {vertex, fragment} from './material.js';
import {xy, id, ll, GRID, SIDE, RAD, at} from './grid.js';
const earth = 1000 * RADIUS;
function surface(p, fallback) {
  const n = p.z === 16 ? 64 : p.z === 14 ? 64 : 32;
  const g = new T.PlaneGeometry(1, 1, n + 2, n + 2);
  const {position, normal, uv} = g.attributes;
  const metres = new T.BufferAttribute(new Float32Array(position.count), 1);
  g.setAttribute('metres', metres);
  const a = p.lat * RAD,
    sa = Math.sin(a),
    ca = Math.cos(a);
  const h = p.dem.h,
    valid = p.dem.valid,
    scale = p.span / GRID;
  const dl = (2 * Math.PI) / 2 ** p.z;
  for (let j = -1; j <= n + 1; j++) {
    const v = Math.max(0, Math.min(1, j / n)),
      lat = ll(p.x, p.y + v, p.z)[0],
      phi = lat * RAD;
    const s = Math.sin(phi),
      c = Math.cos(phi);
    for (let i = -1; i <= n + 1; i++) {
      const u = Math.max(0, Math.min(1, i / n)),
        k = (j + 1) * (n + 3) + i + 1;
      const ix = Math.round(u * GRID),
        iy = Math.round(v * GRID),
        a = iy * SIDE + ix;
      const edge = i < 0 || j < 0 || i > n || j > n;
      const height = valid[a] ? h[a] : fallback(direction(lat, p.lon + ((u - 0.5) * dl) / RAD));
      const r = earth + height - (edge ? (p.z === 12 ? 1300 : p.z === 14 ? 110 : 48) : 0);
      const theta = (u - 0.5) * dl,
        b = c * Math.cos(theta);
      position.setXYZ(k, r * c * Math.sin(theta), r * (s * sa + b * ca) - earth, r * (b * sa - s * ca));
      metres.setX(k, height);
      uv.setXY(k, u, v);
      const left = ix ? a - 1 : a,
        right = ix < GRID ? a + 1 : a,
        top = iy ? a - SIDE : a,
        down = iy < GRID ? a + SIDE : a;
      if (!(valid[left] && valid[top] && valid[right] && valid[down])) normal.setXYZ(k, 0, 1, 0);
      else
        normal.setXYZ(
          k,
          (h[left] - h[right]) / (scale * (right - left)),
          1,
          (h[top] - h[down]) / ((scale * (down - top)) / SIDE),
        );
    }
  }
  return g;
}
function make(p, scene, common, fallback) {
  const up = direction(p.lat, p.lon),
    east = eastAt(up),
    south = northAt(up).negate();
  const group = new T.Group();
  group.matrixAutoUpdate = false;
  group.matrix.makeBasis(east, up, south).scale(new T.Vector3(0.001, 0.001, 0.001));
  scene.add(group);
  const local = (v) => new T.Vector3(east.dot(v), up.dot(v), south.dot(v));
  const uniforms = {
    ...common,
    localEye: {value: new T.Vector3()},
    localSun: {value: new T.Vector3()},
    quality: {value: 1},
    ortho: {value: null},
    parentPhoto: {value: null},
    offsetUV: {value: new T.Vector3()},
    photoSize: {value: 0},
    parentSize: {value: 1},
    hasParent: {value: 0},
    fade: {value: 0},
    childrenMask: {value: 0},
  };
  function mesh(g, defines) {
    const mat = new T.ShaderMaterial({
      defines: defines || {},
      uniforms,
      vertexShader: defines ? vertexShader : vertex,
      fragmentShader: defines ? fragmentShader : fragment,
      side: T.DoubleSide,
      toneMapped: false,
    });
    const m = new T.Mesh(g, mat);
    m.renderOrder = -p.z;
    group.add(m);
    return m;
  }
  const view = {up, group, uniforms, local};
  if (p.dem) view.land = mesh(surface(p, fallback));
  if (p.map) {
    const {town, trees, lights} = p.map;
    if (town.length) view.town = mesh(townShape(town), {HOUSES: 1});
    if (trees.length) {
      const g = crowns(trees, 0);
      g.attributes.tree.data.array.set(trees);
      g.instanceCount = trees.length / 6;
      view.trees = mesh(g, {TREES: 1});
      view.trees.frustumCulled = false;
    }
    if (lights.length) {
      const positions = [];
      for (let i = 0; i < town.length; i += 9) {
        if (town[i + 8] === 2) positions.push(town[i] / 32, town[i + 1] / 32 + 1, town[i + 2] / 32);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      const mat = new T.ShaderMaterial({
        uniforms,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        vertexShader: `uniform vec3 localSun;varying float a;void main(){vec4 v=modelViewMatrix*vec4(position,1.);float d=length(v.xyz);gl_Position=projectionMatrix*v;gl_PointSize=clamp(2.6/max(.1,d),1.6,4.);a=(1.-smoothstep(-.06,.08,localSun.y))*.21*smoothstep(.15,.55,d)*(1.-smoothstep(1.2,2.1,d));}`,
        fragmentShader: `varying float a;void main(){gl_FragColor=vec4(1.,.56,.19,a*(1.-smoothstep(.05,.5,length(gl_PointCoord-.5))));}`,
      });
      view.lamps = new T.Points(g, mat);
      group.add(view.lamps);
    }
  }
  p.release = () => {
    group.removeFromParent();
    for (const m of group.children) {
      m.geometry.dispose();
      m.material.dispose();
    }
    p.texture?.dispose();
    p.texture = null;
    p.view = null;
    p.release = null;
  };
  return view;
}
export function liveView(scene, u, renderer, fallback) {
  const shared = {
    ...u,
    viewport: {value: new T.Vector2()},
    surveyGrid: {value: false},
    time: u.valleyTime,
    weatherMode: u.valleyMode,
  };
  return function draw(s, w, h, grid, dt) {
    u.franceBits.value = 0;
    const stream = s.plane?.stream;
    if (!stream) return;
    if (s.plane.orbit > 0.1) {
      for (const p of stream.pages.values()) if (p.view) p.view.group.visible = false;
      return;
    }
    const time = performance.now(),
      eye = s.up.clone().multiplyScalar(RADIUS + s.km);
    const [x, y] = xy(Math.asin(s.up.z) / RAD, Math.atan2(s.up.y, s.up.x) / RAD, 12);
    const x0 = Math.floor(x) - 1,
      y0 = Math.floor(y) - 1;
    u.franceXY.value.set(x - x0, y - y0);
    u.franceEast.value.copy(eastAt(s.up));
    u.franceSouth.value.copy(northAt(s.up)).negate();
    shared.viewport.value.set(w, h);
    shared.surveyGrid.value = grid;
    let upload = false,
      town = 0,
      crowns = 0,
      bytes = 0;
    const pages = stream.pages;
    for (const p of pages.values()) {
      if (!p.dem && !p.map) continue;
      const view = (p.view ??= make(p, scene, shared, fallback));
      const {group, uniforms: m, up} = view;
      const delta = up.clone().multiplyScalar(RADIUS).sub(eye);
      group.matrix.setPosition(delta);
      group.matrixWorldNeedsUpdate = true;
      group.visible = true;
      m.localEye.value.copy(view.local(delta)).multiplyScalar(-1000);
      m.localSun.value.copy(view.local(u.sun.value));
      if (p.z === 12) {
        const i = p.x - x0,
          j = p.y - y0;
        if (i >= 0 && i < 3 && j >= 0 && j < 3) u.franceBits.value |= 1 << (i + 3 * j);
      }
      m.childrenMask.value = 0;
      if (p.rgb && !p.texture && !upload) {
        const t = performance.now();
        upload = true;
        const tex = (p.texture = new T.Texture(p.rgb.image));
        tex.flipY = false;
        tex.anisotropy = 2;
        tex.needsUpdate = true;
        renderer.initTexture(tex);
        m.ortho.value = tex;
        m.photoSize.value = p.rgb.image.width;
        const a = stream.stats.upload;
        if (a.length === 256) a.shift();
        a.push(performance.now() - t);
      }
      if (p.texture) m.fade.value = Math.min(1, m.fade.value + dt * 2.7);
      if (p.map) {
        group.visible =
          !!pages.get(id(14, p.x >> 1, p.y >> 1))?.dem && !!pages.get(id(12, p.x >> 3, p.y >> 3))?.dem;
        const on = document.getElementById('homeTown').checked;
        if (view.town) {
          view.town.visible = on;
          if (on) town += p.map.count;
        }
        if (view.lamps) view.lamps.visible = on && m.localSun.value.y < 0.08;
        if (view.trees) {
          view.trees.visible = document.getElementById('homeTrees').checked;
          if (view.trees.visible) crowns += p.map.trees.length / 6;
        }
      }
      if (!view.bytes) {
        view.bytes =
          group.children.reduce(
            (sum, o) =>
              sum +
              Object.values(o.geometry.attributes).reduce(
                (a, b) => a + (b.isInterleavedBufferAttribute ? 0 : b.array.byteLength),
                o.geometry.index?.array.byteLength || 0,
              ),
            0,
          ) +
          (p.map?.town.byteLength || 0) +
          (p.map?.trees.byteLength || 0);
      }
      bytes += view.bytes + (p.texture ? (p.rgb.image.width ** 2 * 16) / 3 : 0);
    }
    // Recompute coverage from drawable cells only. A late image inherits parent colour.
    for (const p of pages.values()) {
      if (!p.view?.land || p.z === 12) continue;
      const parent = pages.get(id(p.z - 2, p.x >> 2, p.y >> 2));
      const root = pages.get(id(12, p.x >> (p.z - 12), p.y >> (p.z - 12)));
      p.view.group.visible = !!(parent?.view && root?.view);
      if (!p.view.group.visible) continue;
      const m = p.view.uniforms;
      m.hasParent.value = 0;
      m.parentPhoto.value = null;
      if (parent?.view) {
        parent.view.uniforms.childrenMask.value |= 1 << ((p.x % 4) + 4 * (p.y % 4));
        if (parent.texture) {
          m.parentPhoto.value = parent.texture;
          m.hasParent.value = 1;
          m.parentSize.value = parent.rgb.image.width;
          m.offsetUV.value.set((p.x % 4) / 4, (p.y % 4) / 4, 0.25);
        }
      }
    }
    const cpu = [...pages.values()].reduce(
      (a, p) =>
        a +
        (p.dem ? 5 * SIDE * SIDE : 0) +
        (p.rgb ? p.rgb.image.width ** 2 * 4 : 0) +
        (p.view?.bytes || 0) +
        (p.map ? p.map.lights.byteLength + p.map.box.byteLength + p.map.trees.byteLength : 0),
      0,
    );
    const stats = stream.stats;
    const sample = stream.sample(s.plane.lat, s.plane.lon);
    const center = sample?.p;
    stats.rendered = !!(
      center?.view?.group.visible &&
      center?.texture &&
      center.view.uniforms.fade.value > 0.5
    );
    if (stats.rendered) stats.firstVisible ??= time - stream.start;
    if (stats.rendered && center.z === 16) stats.firstFine ??= time - stream.start;

    stats.cpu = cpu;
    stats.peakCPU = Math.max(cpu, stats.peakCPU || 0);
    Object.assign(stats, {
      town,
      crowns,
      gpu: Math.ceil(bytes),
      peakGPU: Math.max(stats.peakGPU || 0, Math.ceil(bytes)),
      drawMs: performance.now() - time,
    });
    Object.assign(s.surveyStats, {town, crowns});
  };
}
