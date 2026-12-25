import {roadSurfaces, refreshEdges, interpolateEdges} from './road-surface.js';
import {paintBatch} from './house-paint.js';
import {canopyLab} from '../forest/canopy.js';
import {restoreIndex} from '../forest/geometry.js';
import {pageVisibility, selectTerrain, selectTrees, terrainBounds, townBounds} from './visibility.js';
import {detailWeights} from './detail.js';
import {backdrop} from './backdrop.js';
import {bindRegionalWater, regionalTexture, REGION_ZOOM} from '../coast/regional.js';
import {updateShelf} from '../coast/tile.js';
import {updateWays, stepWays, joinWays, residentWays} from './way-texture.js';
import {REGION_SIDE} from '../networks/region.js';
import {makeFrontages,rainHistory} from './finish.js';
import * as T from 'three';
import {direction, eastAt, northAt, RADIUS} from '../navigation.js';
import {townShape, crowns} from '../inland/display.js';
import {vertexShader, fragmentShader} from '../inland/material.js';
import {vertex, fragment, depthStart} from './material.js';
import {photoTones} from './photo-tone.js';
import {NODES, createHarmony} from './harmony.js';
import {unpackBake} from './colour-bake.js';
import {SEASON_ZOOM, createSeason} from './season.js';
import {loadPacked} from '../../demo-flyby/coast.js';
import {xy, id, wrapX, ll, GRID, SIDE, RAD, at} from './grid.js';
// One byte per texel, with mips for the view from far above.
function riverTexture(mask) {
  const map = new T.DataTexture(mask, REGION_SIDE, REGION_SIDE, T.RedFormat);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
export function settledPhoto({fade,edges,photoSize,photoCorners}) {
  const {x,y,z,w} = edges.value;
  const c = photoCorners?.value;
  if (c && Math.min(c.x, c.y, c.z, c.w) < 1) return false;
  return photoSize.value > 0 && fade.value === 1 && x === 1 && y === 1 && z === 1 && w === 1;
}
const earth = 1000 * RADIUS;
// Cells along the side of a drawn tile.
const cells = (z) => (z >= 14 || z === 10 ? 64 : 32);
// Height of a tile as it is drawn: straight between its mesh vertices, not the
// finer relief of its data. An edge that follows the data leaves cracks.
export function drawnHeight({z, dem, view}, u, v) {
  dem=view?.coastDEM??dem;
  const n = cells(z),
    step = GRID / n,
    i = Math.min(n - 1, Math.floor(u * n)),
    j = Math.min(n - 1, Math.floor(v * n)),
    x = u * n - i,
    y = v * n - j;
  const corner = (a, b) => {
    const k = (j + b) * step * SIDE + (i + a) * step;
    return dem.valid[k] ? dem.h[k] : NaN;
  };
  // An edge lies on a mesh line. Skip the row beside it, which may have no data.
  const row = (b) => (x ? corner(0, b) * (1 - x) + corner(1, b) * x : corner(0, b));
  return y ? row(0) * (1 - y) + row(1) * y : row(0);
}
const seatOf = (parent, grand) => (parent?.dem ? 1 : 0) + (grand?.dem ? 2 : 0);
// Heights of the ground this tile replaces: its open edges rest on them.
function seat(g, p, ancestor, grand, coastOnly=false) {
  const {uv, initialHeight} = g.attributes;
  for (let k = 0; k < uv.count; k++) {
    const u = uv.getX(k),
      v = uv.getY(k);
    const globe = initialHeight.getZ(k);
    const under = (page, n) => {
      const h = page?.dem ? drawnHeight(page, ((p.x % n) + u) / n, ((p.y % n) + v) / n) : NaN;
      return Number.isFinite(h) ? h : globe;
    };
    if(coastOnly)initialHeight.setX(k,under(ancestor,4));
    else initialHeight.setXYZ(k, under(ancestor, 4), under(grand, 16), globe);
  }
  if (g.userData.road) interpolateEdges(initialHeight,g.userData.road.pairs);
  initialHeight.needsUpdate = true;
  terrainBounds(g, cells(p.z));
  g.userData.seat = seatOf(ancestor, grand);
  g.userData.coastSeat = ancestor?.view?.coastTag;
}
function surface(p, fallback, ancestor, grand) {
  const n = cells(p.z);
  const base = backdrop(p, n, fallback);
  const g = new T.PlaneGeometry(1, 1, n + 2, n + 2);
  const {position, normal, uv} = g.attributes;
  const metres = new T.BufferAttribute(new Float32Array(position.count), 1);
  g.setAttribute('metres', metres);
  const initial = new T.BufferAttribute(new Float32Array(3 * position.count), 3);
  g.setAttribute('initialHeight', initial);
  const a = p.lat * RAD,
    sa = Math.sin(a),
    ca = Math.cos(a);
  const h = p.dem.h,
    valid = p.dem.valid,
    scale = p.span / GRID;
  const shore=new T.BufferAttribute(new Float32Array(position.count),1);
  g.setAttribute('shoreMetres',shore);
  g.setAttribute('bedDrop',new T.BufferAttribute(new Float32Array(position.count),1));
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
      initial.setZ(k, base[v * n * (n + 1) + u * n]);
      const height = valid[a] ? h[a] : fallback(direction(lat, p.lon + ((u - 0.5) * dl) / RAD));
      shore.setX(k,height<=0?512:-512);
      const r = earth + height - (edge ? (p.z <= 12 ? 1300 : p.z === 14 ? 110 : 48) : 0);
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
  seat(g, p, ancestor, grand);
  return g;
}
function make(p, scene, common, fallback, ancestor, grand) {
  const up = direction(p.lat, p.lon),
    east = eastAt(up),
    south = northAt(up).negate();
  const group = new T.Group();
  group.matrixAutoUpdate = false;
  group.matrix.makeBasis(east, up, south).scale(new T.Vector3(0.001, 0.001, 0.001));
  scene.add(group);
  const local = (v, out = new T.Vector3()) => out.set(east.dot(v), up.dot(v), south.dot(v));
  const uniforms = {
    ...common,
    localEye: {value: new T.Vector3()},
    localWet: {value:0},
    localSun: {value: new T.Vector3()},
    quality: {value: 1},
    atlasUV: {
      value: new T.Vector4(
        p.x / 2 ** p.z,
        0.5 - ll(p.x, p.y, p.z)[0] / 180,
        1 / 2 ** p.z,
        (ll(p.x, p.y, p.z)[0] - ll(p.x, p.y + 1, p.z)[0]) / 180,
      ),
    },
    shoalMap: {value:null},
    inlandUV: {value: new T.Vector3()},
    shelfTile: {value:new T.Vector2(1/p.span,0)},
    corridors: {value:null},
    riverMap: {value: null},
    riverUV: {value: new T.Vector4()},
    wayFade: {value: new Float32Array(4)},
    wayEdges: {value: new Float32Array(16)},
    wayCorners: {value: new Float32Array(16)},
    roadBlend: {value:0},
    roadUV: {value: new T.Vector4((p.x%4)/4,(p.y%4)/4,0,p.z===16?p.span*4:p.span)},
    ortho: {value: null},
    parentPhoto: {value: null},
    regionPhoto: {value: null},
    regionCover: {value: new T.Vector4()},
    regionEdges: {value: new T.Vector4()},
    regionCorners: {value: new T.Vector4()},
    regionGains: {value: Array.from({length: 4}, () => new T.Vector3(1, 1, 1))},
    offsetUV: {value: new T.Vector3()},
    photoSize: {value: 0},
    parentSize: {value: 1},
    hasParent: {value: 0},
    fade: {value: 0},
    edges: {value: new T.Vector4()},
    joined: {value: new T.Vector4()},
    corners: {value: new T.Vector4()},
    parentCorners: {value: new T.Vector4()},
    grandCorners: {value: new T.Vector4()},
    photoCorners: {value: new T.Vector4()},
    parentPhotoCorners: {value: new T.Vector4()},
    parentJoined: {value: new T.Vector4()},
    parentCorner: {value: new T.Vector2((p.x % 4) / 4, (p.y % 4) / 4)},
    parentMorph: {value: 0},
    grandJoined: {value: new T.Vector4()},
    grandCorner: {value: new T.Vector2((p.x % 16) / 16, (p.y % 16) / 16)},
    grandMorph: {value: 0},
    parentEdges: {value: new T.Vector4()},
    gains: {value: Array.from({length: NODES * NODES}, () => new T.Vector3(1, 1, 1))},
    parentGains: {value: Array.from({length: NODES * NODES}, () => new T.Vector3(1, 1, 1))},
    detailNeed: {value: new T.Vector3()},
    toneEnabled: {value: new T.Vector2()},
    childrenMask: {value: 0},
    grandMask: {value: 0},
    grandOrigin: {value: new T.Vector2()},
    tileUp: {value: up},
    morph: {value: 0},
  };
  function mesh(g, defines) {
    const mat = new T.ShaderMaterial({
      defines: defines || {},
      uniforms,
      vertexShader: defines ? vertexShader : vertex,
      fragmentShader: defines ? fragmentShader.replace('float rain=rainAt(air.x);','float rain=rainAt(air.x); c*=1.-.19*localWet;').replace('uniform vec3 localSun,localEye;', 'uniform float localWet; uniform vec3 localSun,localEye;') : fragment,
      side: T.DoubleSide,
      toneMapped: false,
    });
    if (!defines) mat.userData.depthStart = depthStart;
    const m = new T.Mesh(g, mat);
    m.renderOrder = -p.z;
    group.add(m);
    return m;
  }
  const view = {up, group, uniforms, local};
  if (p.dem) {
    if (p.z === REGION_ZOOM) view.inland = regionalTexture(p.dem);
    view.land = mesh(surface(p, fallback, ancestor, grand));
    // The local visibility test includes the moving parent and survey skirt.
    view.land.frustumCulled = false;
  }
  if (p.map) {
    const {town, trees, lights} = p.map;
    if (town.length) {
      view.town = mesh(townShape(town), {HOUSES: 1, WORLD_PAINT: 1});
      view.paint=paintBatch(p.map,view.town.geometry);
      townBounds(view.town.geometry);
    }
    if (trees.length) {
      const g = crowns(trees, 0);
      g.instanceCount = 0;
      view.trees = mesh(g, {TREES: 1});
      canopyLab.streamSources.set(view.trees, view.trees.material);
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
    if (view.trees) {
      // The original material owns the card variant and its depth material.
      view.trees.material = canopyLab.streamSources.get(view.trees);
      restoreIndex(view.trees.geometry);
      canopyLab.streamSources.delete(view.trees);
    }
    for (const m of group.children) {
      if (!m.geometry) continue;
      m.geometry.dispose();
      m.material.dispose();
    }
    view.ways?.dispose();
    view.riverMap?.dispose();
    view.inland?.dispose();
    view.shelfTexture?.dispose();
    p.texture?.dispose();
    p.texture = null;
    p.view = null;
    p.release = null;
  };
  return view;
}
// West, east, north, south.
const SIDES = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1], [1, -1], [-1, 1], [1, 1],
];
// The closest settled photograph above a tile, else the closest still arriving.
function photographed(pages, p) {
  let arriving = null;
  for (let z = p.z - 2, x = p.x >> 2, y = p.y >> 2; z >= 8; z -= 2, x >>= 2, y >>= 2) {
    const above = pages.get(id(z, x, y));
    if (!above?.texture || !above.view) continue;
    if (above.view.uniforms.fade.value === 1) return above;
    arriving ??= above;
  }
  return arriving;
}
export function liveView(scene, u, renderer, fallback, camera) {
  const visibility = pageVisibility(camera), delta = new T.Vector3();
  const shared = {
    ...u,
    viewport: {value: new T.Vector2()},
    surveyGrid: {value: false},
    time: u.valleyTime,
    routeTime: {value:0},
    waterClarity: {value:1.55},
    showBed: {value:false},
    visibleNetworks: {value:new T.Vector3()},
    weatherMode: u.valleyMode,
  };
  const updateRoads = roadSurfaces();
  const harmony = createHarmony(),season = createSeason(),frontages=makeFrontages(),rain=rainHistory();
  const tones = photoTones(harmony, season);
  // France arrives with its colours already matched. Elsewhere, and until this file
  // has loaded, the solver works from the photographs as before.
  loadPacked(new URL('../maps/colour.gz', import.meta.url))
    .then((data) => harmony.load(unpackBake(data)))
    .catch((error) => console.warn('Baked terrain colours are unavailable, matching live instead.', error));
  loadPacked(new URL('../maps/season.gz', import.meta.url))
    .then((data) => season.load(unpackBake(data, SEASON_ZOOM)))
    .catch((error) => console.warn('Seasonal colours are unavailable, the ground stays in June.', error));
  function draw(s, w, h, grid, dt,forward,level) {
    u.franceBits.value = u.midBits.value = u.farBits.value = 0;
    const stream = s.plane?.stream;
    rain.step(dt);
    if(!stream){updateRoads(null);frontages.reset();return}
    const shower=(s.sky?.rain||0)*(1-(s.sky?.weights?.snowy||0));
    let nearest=null,best=Infinity;
    stream.stats.viewMs = 0;
    stream.stats.treePages = stream.stats.treeTests = stream.stats.treeMarkedBytes = 0;
    if (s.plane.orbit > 0.1) {
      for (const p of stream.pages.values()) if (p.view) p.view.group.visible = false;
      return;
    }
    const time = performance.now(),
      eye = s.up.clone().multiplyScalar(RADIUS + s.km);
    const [x, y] = xy(Math.asin(s.up.z) / RAD, Math.atan2(s.up.y, s.up.x) / RAD, 12);
    const x0 = Math.floor(x) - 1,
      y0 = Math.floor(y) - 1;

    const grids = new Map();
    for (const [z, bits, origin] of [
      [12, u.franceBits, u.franceXY],
      [10, u.midBits, u.midXY],
      [8, u.farBits, u.farXY],
    ]) {
      const scale = 2 ** (12 - z),
        a = Math.floor(x / scale) - 1,
        b = Math.floor(y / scale) - 1;
      grids.set(z, {bits, a, b});
      origin.value.set(x / scale - a, y / scale - b);
    }
    let outer = 0;
    u.franceEast.value.copy(eastAt(s.up));
    u.franceSouth.value.copy(northAt(s.up)).negate();
    shared.viewport.value.set(w, h);
    shared.surveyGrid.value = grid;
    let eox = false,
      osm = false;
    let painted=false,upload = false,
      town = 0,
      crowns = 0,
      bytes = 0;
    const pages = stream.pages;
    const treesOn = document.getElementById('homeTrees').checked;
    const buildingsOn = document.getElementById('homeTown').checked;
    visibility.begin();
    shared.routeTime.value+=dt;
    shared.waterClarity.value=Number(document.getElementById('worldClarity').value)/100;
    shared.showBed.value=document.getElementById('worldBed').checked && u.seaLook.value.w>.5;
    let activeShelves=0,supported=0;
    const roads=document.getElementById('showRoads').checked;
    const rivers=document.getElementById('showRivers').checked;
    shared.visibleNetworks.value.set(+roads,+rivers,0);
    stream.stats.fades = 0;
    stream.stats.parentSkips = 0;
    stream.stats.uploadBytes = 0;
    stream.stats.uploadMs = 0;
    harmony.update(pages, dt);
    const seasonRevision = season.revision;
    // A descent can expose a backlog accumulated in orbit. Service one
    // pending view in demand order, keeping the coarser cover until ready.
    let built = 0;
    for (const p of pages.values()) {
      if (!p.dem && !p.map) continue;
      if (!p.view) {
        if (built) continue;
        const start = performance.now();
        p.view = make(p, scene, shared, fallback,
          pages.get(id(p.z - 2, p.x >> 2, p.y >> 2)),
          pages.get(id(p.z - 4, p.x >> 4, p.y >> 4)));
        built++;
        stream.stats.viewMs = performance.now() - start;
      }
      const view = p.view;
      const {group, uniforms: m, up} = view;
      delta.copy(up).multiplyScalar(RADIUS).sub(eye);
      group.matrix.setPosition(delta);
      group.matrixWorldNeedsUpdate = true;
      group.visible = true;
      view.local(delta, m.localEye.value).multiplyScalar(-1000);
      m.localWet.value=rain.sample(p.page,shower,dt);
      view.local(u.sun.value, m.localSun.value);
      m.morph.value = Math.min(1, m.morph.value + dt * 2);
      m.grandMask.value = 0;
      if (p.z <= 12) {
        const {bits, a, b} = grids.get(p.z);
        const i = wrapX(p.z, p.x - a),
          j = p.y - b;
        if (i < 3 && j >= 0 && j < 3) bits.value |= 1 << (i + 3 * j);
        if (p.z < 12) outer++;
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
        stream.stats.uploadBytes = p.rgb.image.width * p.rgb.image.height * 4;
        stream.stats.uploadMs = performance.now() - t;
        a.push(stream.stats.uploadMs);
      }
      if (view.land) tones.update(p, seasonRevision);
      if (view.land && p.shelf) {
        if (updateShelf(p, dt, !upload, renderer, stream.stats)) {
          upload = true;
          view.coastTag = p.shelfTag;
          refreshEdges(view.land.geometry);
          terrainBounds(view.land.geometry, cells(p.z));
        }
        if(view.shelf){
          activeShelves++;
          supported+=view.shelf.supported;
          bytes+=view.shelf.data.byteLength;
        }
      }
      if (p.rivers?.mask && view.land) {
        if (!view.riverMap && !upload) {
          upload = true;
          view.riverMap = riverTexture(p.rivers.mask);
        }
        if (view.riverMap) {
          view.riverFade = Math.min(1, (view.riverFade ?? 0) + dt * 2);
          bytes += (p.rivers.mask.byteLength * 4) / 3;
        }
      }
      if (p.texture && p.origins.rgb?.endsWith('EOX')) eox = true;
      if (p.texture) m.fade.value = Math.min(1, m.fade.value + dt * 2.7);
      if (p.texture && m.fade.value < 1) stream.stats.fades++;
      if (p.map) {
        const shift = p.z - 14;
        group.visible =
          !!pages.get(id(14, p.x >> shift, p.y >> shift))?.dem &&
          !!pages.get(id(12, p.x >> (shift + 2), p.y >> (shift + 2)))?.dem;
        if (!shift && group.visible) osm = true;
        const on = buildingsOn;
        if (view.town) {
          view.town.visible = on;
          if (on) town += p.map.count;
          if(on && shared.trueColours.value && !painted)painted=view.paint(p,pages);
          if(on&&group.visible&&p.map.records&&m.localEye.value.y<p.map.ceiling+240){
            const r=m.localEye.value.lengthSq();
            if(r<best){best=r;nearest=p}
          }
        }
        if (view.lamps) view.lamps.visible = on && m.localSun.value.y < 0.08;
        if (view.trees) {
          const count = treesOn && group.visible
            ? canopyLab.stream(view.trees, p.map.trees, visibility.page(group.matrix), stream.stats,
                p, pages.get(id(14, p.x >> shift, p.y >> shift)), selectTrees)
            : 0;
          view.trees.visible = count > 0;
          crowns += count;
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
          (view.inland?.image.data.byteLength || 0) +
          (p.map?.town.byteLength || 0) +
          (p.map?.trees.byteLength || 0);
      }
      bytes += view.bytes + (p.texture ? (p.rgb.image.width ** 2 * 16) / 3 : 0);
    }
    let wayUpload=false;
    for(const p of pages.values()){
      if(p.z!==14 || !p.view?.land)continue;
      const hadWays = !!p.view.ways;
      const changed = updateWays(pages,p,!wayUpload && !upload);
      if (changed) wayUpload = true;
      if (changed || (hadWays && !p.view.ways)) stream.shelves.changed(pages, p, 'ways');
      stepWays(p.view, dt);
      if(p.view.ways)bytes+=p.view.ways.image.data.byteLength*4/3;
    }
    for (const p of pages.values()) {
      if (p.z === 14 && p.view?.ways) joinWays(pages, p);
    }
    updateRoads(stream,roads && document.getElementById('worldGrade').checked,dt);
    // Recompute coverage from drawable cells only. A late image inherits parent colour.
    for (const p of pages.values()) {
      if (!p.view?.land) continue;
      const parent = pages.get(id(p.z - 2, p.x >> 2, p.y >> 2));
      const source=p.z===16?parent:p.z===14?p:null;
      const map = (roads || rivers || p.dem.min < 3) ? residentWays(source?.view, p.z, p.x, p.y) : null;
      if (map) {
        p.view.uniforms.wayFade.value = source.view.wayFade;
        p.view.uniforms.wayEdges.value = source.view.wayEdges;
        p.view.uniforms.wayCorners.value = source.view.wayCorners;
      }
      p.view.uniforms.corridors.value=map??null;
      p.view.uniforms.roadUV.value.z=map ? (p.z === 16 ? .25 : 1) : 0;
      const root = p.z > 12 ? pages.get(id(12, p.x >> (p.z - 12), p.y >> (p.z - 12))) : null;
      p.view.group.visible = p.z <= 12 || !!(parent?.view && root?.view);
      const wide = p.z === 12 ? p.view : root?.view;
      bindRegionalWater(p, wide);
      p.view.uniforms.riverMap.value = wide?.riverMap ?? null;
      if (rivers && wide?.riverMap) {
        const n = 2 ** (p.z - 12);
        p.view.uniforms.riverUV.value.set((p.x % n) / n, (p.y % n) / n, 1 / n, wide.riverFade);
      } else p.view.uniforms.riverUV.value.w = 0;
      if (p.z === 8) {
        // A z12 patch may arrive before the intermediate DEM.
        const m = p.view.uniforms;
        m.grandMask.value = u.franceBits.value;
        m.grandOrigin.value.set(((p.x * 16 - x0 + 6144) % 4096) - 2048, p.y * 16 - y0);
      }
      if (!p.view.group.visible) continue;
      const m = p.view.uniforms;
      const grand = pages.get(id(p.z - 4, p.x >> 4, p.y >> 4)),
        {geometry} = p.view.land;
      if (geometry.userData.seat !== seatOf(parent, grand)) seat(geometry, p, parent, grand);
      else if(geometry.userData.coastSeat!==parent?.view?.coastTag) seat(geometry,p,parent,grand,true);
      m.hasParent.value = 0;
      m.parentPhoto.value = null;
      m.regionPhoto.value = null;
      m.regionCover.value.w = 0;
      let above = null;
      if (parent?.view) {
        parent.view.uniforms.childrenMask.value |= 1 << ((p.x % 4) + 4 * (p.y % 4));
        const ancestor = photographed(pages, p);
        if (ancestor) {
          const scale = 2 ** (p.z - ancestor.z);
          tones.borrow(p, ancestor, scale);
          m.parentPhoto.value = ancestor.texture;
          m.hasParent.value = ancestor.view.uniforms.fade.value;
          // Refer to the current frame even when the child precedes its
          // ancestor in the demand list.
          m.parentEdges.value = ancestor.view.uniforms.edges.value;
          m.parentPhotoCorners.value = ancestor.view.uniforms.photoCorners.value;
          m.parentSize.value = ancestor.rgb.image.width;
          m.offsetUV.value.set((p.x % scale) / scale, (p.y % scale) / scale, 1 / scale);
          // A z16 detail page and its z14 parent can fade out at the
          // very same edge. Continue to the regional photo underneath,
          // just as the z14 mesh on the other side of the join does.
          if (p.z === 16 && ancestor === parent && grand?.texture) {
            const base = grand.view.uniforms;
            m.regionPhoto.value = grand.texture;
            m.regionCover.value.set((p.x % 16) / 16, (p.y % 16) / 16, grand.rgb.image.width, base.fade.value);
            m.regionEdges.value = base.edges.value;
            m.regionCorners.value = base.photoCorners.value;
            // Each z14 parent covers exactly one cell in the 5x5 gain grid.
            const k = parent.x % 4 + NODES * (parent.y % 4);
            for (let i = 0; i < 4; i++)
              m.regionGains.value[i] = base.gains.value[k + (i & 1) + NODES * (i >> 1)];
          }
          above = ancestor;
        }
      }
      const shown = p.texture ? p : above;
      const metres = shown ? shown.span / shown.rgb.image.width : 0;
      if (p.view.photoMetres !== metres) {
        p.view.photoMetres = metres;
        detailWeights(m.detailNeed.value, metres);
      }
    }
    // How far the photograph and the ground across each side have arrived.
    for (const p of pages.values()) {
      if (!p.view?.land) continue;
      // Coverage and physics use group visibility, independent of the camera.
      // Only remove geometry from the two render passes.
      if (p.view.group.visible) {
        const {land, group, uniforms} = p.view;
        land.visible = selectTerrain(land.geometry, cells(p.z), visibility.page(group.matrix), uniforms.childrenMask.value);
      }
      const keys = (p.view.neighbors ??= SIDES.map(([dx, dy]) => id(p.z, p.x + dx, p.y + dy)));
      const m = p.view.uniforms;
      for (let i = 0; i < keys.length; i++) {
        const next = pages.get(keys[i])?.view;
        const present = next?.land && next.group.visible;
        (i < 4 ? m.edges : m.photoCorners).value.setComponent(i & 3, present ? next.uniforms.fade.value : 0);
        (i < 4 ? m.joined : m.corners).value.setComponent(i & 3, present ? next.uniforms.morph.value : 0);
      }
      const under = p.view.uniforms;
      if (under.hasParent.value > 0 && p.texture && !p.rgb.partial && settledPhoto(under)) {
        // The child's weight is exactly one everywhere, even at grazing angles.
        // Leave height morphs, neighbour joins and the ancestor texture intact.
        under.hasParent.value = 0;
        under.regionCover.value.w = 0;
        stream.stats.parentSkips++;
      }
      // Each uniform grid contains 25 vec3 values. The linked shader
      // must ignore its previous draw's grid whenever we skip an upload.
      under.parentGains.needsUpdate = under.hasParent.value > 0 && !!p.view.parentMatched;
      under.toneEnabled.value.set(+!!under.gains.needsUpdate, +under.parentGains.needsUpdate);
      for (const [name, step] of [
        ['parent', 2],
        ['grand', 4],
      ]) {
        const above = pages.get(id(p.z - step, p.x >> step, p.y >> step))?.view;
        under[name + 'Morph'].value = above?.land ? above.uniforms.morph.value : 0;
        if (above?.land) {
          under[name + 'Joined'].value = above.uniforms.joined.value;
          under[name + 'Corners'].value = above.uniforms.corners.value;
        }
      }
    }
    frontages.update(nearest,s,forward,level);
    const cpu = stream.stats.roadBytes + [...pages.values()].reduce(
      (a, p) =>
        a +
        (p.dem ? 5 * SIDE * SIDE : 0) +
        (p.oceanSource?.byteLength||0)+(p.ocean?.byteLength||0)+(p.shoreMask?.byteLength||0)+(p.dem?.soundings?.byteLength||0)+
        (p.rgb?.shelfPixels?.byteLength||0)+(p.rgb?.roofPixels?.byteLength||0)+
        (p.view?.town?.geometry.attributes.pigment?.array.byteLength||0)+
        (p.shelf ? p.shelf.data.byteLength+p.shelf.distance.byteLength+p.shelf.surface.byteLength : 0) +
        (p.rgb ? p.rgb.image.width ** 2 * 4 : 0) +
        (p.view?.bytes || 0) + (p.view?.ways?.image.data.byteLength||0) +
        (p.map ? (p.map.ways?.byteLength||0) + (p.map.roadLines?.byteLength||0) + p.map.lights.byteLength + (p.map.outline?.byteLength||0) + (p.map.lots?.byteLength||0) + (p.map.styles?.byteLength||0) + p.map.box.byteLength + p.map.trees.byteLength : 0),
      0,
    );
    const stats = stream.stats;
    const sample = stream.sample(s.plane.lat, s.plane.lon);
    const center = sample?.p;
    stats.shelves=activeShelves;
    stats.shelfSamples=supported;
    stats.outer = outer;
    stats.eox = eox;
    stats.osm = osm;
    stats.backdrop = null;
    for (const z of [16, 14, 12]) {
      const [candidate] = stream.point(s.plane.lat, s.plane.lon, z);
      if (candidate?.texture && candidate.view.group.visible) {
        stats.backdrop = candidate.origins.rgb;
        break;
      }
    }
    stats.rendered = !!(
      center?.view?.group.visible &&
      center?.texture &&
      center.view.uniforms.fade.value > 0.5
    );
    if (stats.rendered) stats.firstVisible ??= time - stream.start;
    if (stats.rendered && center.z === 16) stats.firstFine ??= time - stream.start;

    // A cached result can also be the active result. Only charge it once.
    let retained=0;
    if(stream.shelves?.cache.size){
      const live=new Set();
      for(const row of pages.values())if(row.shelf)live.add(row.shelf);
      for(const entry of stream.shelves.cache.values())
        if(!live.has(entry))retained+=entry.data.byteLength+entry.distance.byteLength+entry.surface.byteLength;
    }
    stats.cpu = cpu+retained;
    stats.peakCPU = Math.max(stats.cpu, stats.peakCPU || 0);
    Object.assign(stats, {
      town,
      crowns,
      gpu: Math.ceil(bytes),
      peakGPU: Math.max(stats.peakGPU || 0, Math.ceil(bytes)),
      drawMs: performance.now() - time,
    });
    Object.assign(s.surveyStats, {town, crowns});
  }
  return {draw, harmony, season, rain, dispose: frontages.reset};
}
