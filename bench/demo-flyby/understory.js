import * as T from 'three';
import {createGrassClumpGeometries, createFreeVegetation} from '../../src/vegetation/free-assets.js';
import {TILE, keyFor, growTile} from './cover.js';
import {viewCone} from './visibility.js';

// One instanced batch for blades and one for the three woody forms.
// Stable positions, distance fade in the vertex shader, no alpha sorting.
const REFRESH = 4;
const GRASS = {count: 4600, range: 32, eco: 24},
  WOODY = {count: 3600, range: 78, eco: 54};
const forms = {grass: 0, scrub: 1, hedgesOn: 2, vines: 3};
const vertex = `
attribute vec4 root;
attribute vec2 variant;
attribute float bendWeight;
uniform float span,clock,chop,heading;
varying vec3 site,tint;
varying vec2 tex;
void main(){
 float h=root.w,seed=variant.x;
 float fade=1.-smoothstep(.59*span,span,distance(cameraPosition,root.xyz));
 float angle=seed*6.283185;
 mat2 rot=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
 vec2 local=rot*position.xz;
 tex=uv;
 #ifdef GRASS
 tint=mix(vec3(.085,.123,.032),vec3(.23,.20,.085),seed*seed);
 float bend=.12;
 #else
 tex.x=(floor(seed*4.)+uv.x)/4.;
 tint=mix(vec3(.038,.076,.022),vec3(.112,.133,.043),seed);
 if(variant.y>2.5)tint*=vec3(1.16,1.35,.96);
 local*=variant.y>2.5?.82:(variant.y>1.5?.92:1.08);
 float bend=.055;
 #endif
 float wind=sin(1.8*clock+dot(root.xz,vec2(.45,.32)))+.34*sin(clock*3.1+angle);
 local+=bend*bendWeight*min(1.5,chop)*wind*vec2(cos(heading),sin(heading));
 site=root.xyz+vec3(local.x*(.52+.48*fade),position.y*fade-.065,local.y*(.52+.48*fade))*h;
 tint*=.39+.74*bendWeight;
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;
function batch(grass, map, shared, water, lighting, insets) {
  const cfg = grass ? GRASS : WOODY;
  const [template, spare] = grass
    ? map.grassGeometries
    : createGrassClumpGeometries({rect: [0, 0, 1, 1], height: 1, width: 1.48, cards: 2});
  if (grass) {
    // Simplify each eight-vertex kit blade to a bent strip and pointed tip.
    const indices = [];
    for (let i = 0; i < template.attributes.position.count; i += 8)
      indices.push(i, i + 1, i + 4, i + 1, i + 5, i + 4, i + 4, i + 5, i + 6);
    template.setIndex(indices);
    template.scale(1.7, 1.88, 1.7);
  }
  spare.dispose();
  const g = new T.InstancedBufferGeometry();
  if (template.index) g.setIndex(template.index);
  for (const [name, attr] of Object.entries(template.attributes)) g.setAttribute(name, attr);
  const buffer = (name, n) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(cfg.count * n), n).setUsage(T.DynamicDrawUsage);
    g.setAttribute(name, a);
    return a;
  };
  const root = buffer('root', 4),
    variant = buffer('variant', 2),
    span = {value: cfg.range};
  const m = new T.ShaderMaterial({
    side: T.DoubleSide,
    defines: grass ? {GRASS: 1} : {},
    uniforms: {
      ...shared,
      clock: water.clock,
      chop: water.chop,
      heading: water.heading,
      span,
      sprig: {value: grass ? map.atlas : map},
    },
    vertexShader: vertex,
    fragmentShader: `
    varying vec3 site,tint;
    varying vec2 tex;
    uniform sampler2D sprig;
    ${lighting}
    void main(){
      vec4 c=texture2D(sprig,tex);
      if(c.a<.36)discard;
      #ifdef GRASS
      float grain=.8+.7*c.g;
      #else
      float grain=.42+.81*c.g;
      #endif
      gl_FragColor=vec4(illuminate(site,vec3(0.,1.,0.),tint*grain,vec3(0.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new T.Mesh(g, m);
  mesh.name = grass ? 'Grass' : 'Scrub, vines and hedges';
  mesh.frustumCulled = false;
  mesh.visible = false;
  let count = 0,
    limit;
  return {
    mesh,
    span,
    begin(eco) {
      count = 0;
      limit = eco ? cfg.count * 0.6 : cfg.count;
      span.value = eco ? cfg.eco : cfg.range;
    },
    add(p, lidar) {
      if (count >= limit) return;
      let h = p.h;
      if (lidar && p.measured >= 0) {
        if (p.kind === 'hedgesOn') h = T.MathUtils.clamp(p.measured, 1.05, 4.4);
        if (p.kind === 'scrub') h = T.MathUtils.clamp(0.5 * p.h + 0.5 * p.measured, 0.46, 1.65);
      }
      insets?.stamp(p, h, span.value);
      root.setXYZW(count, p.x, p.y, p.z, h);
      variant.setXY(count++, p.seed, forms[p.kind]);
    },
    upload() {
      mesh.visible = count > 0;
      g.instanceCount = count;
      if (count)
        for (const a of [root, variant]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, count * a.itemSize);
          a.needsUpdate = true;
        }
    },
    dispose() {
      g.dispose();
      template.dispose();
      m.dispose();
    },
  };
}
export function createUnderstory(
  scene,
  world,
  buildings,
  roadAt,
  field,
  shared,
  water,
  lighting,
  cell,
  budget,
  insets,
) {
  const atlas = createFreeVegetation({meadowBlades: true});
  const grass = batch(true, atlas, shared, water, lighting),
    woody = batch(false, field.bush, shared, water, lighting, insets);
  const cache = new Map(),
    prev = new T.Vector3(Infinity, 0, 0),
    look = new T.Vector3(),
    forward = new T.Vector3();
  scene.add(grass.mesh, woody.mesh);
  let flags, matched;
  // Cache clipmap lattice heights within each tile, including road grading.
  function populate(tile, blades) {
    const heights = new Map();
    const grid = {
      heightAt(x, z, step) {
        const k = x * 65536 + z;
        if (!heights.has(k)) heights.set(k, world.heightAt(x, z, step));
        return heights.get(k);
      },
    };
    return growTile(tile.x, tile.z, field, grid, buildings, roadAt, cell, blades);
  }
  return {
    update(camera, roots = []) {
      const p = camera.position,
        cone = viewCone(camera),
        eco = budget?.level < 2;
      if (matched !== field.photoRows) {
        cache.clear();
        matched = field.photoRows;
      }
      const state = [
        matched,
        field.grass,
        field.scrub,
        field.hedgesOn,
        field.vines,
        field.lidar,
        field.peaks,
        eco,
        cone,
      ].join('/');
      camera.getWorldDirection(forward);
      if (flags === state && prev.distanceToSquared(p) < REFRESH ** 2 && look.dot(forward) > 0.994) return;
      flags = state;
      prev.copy(p);
      look.copy(forward);
      insets?.clear(p);
      for (const root of roots) insets?.stamp(root, root.h * 0.35, 78);
      grass.begin(eco);
      woody.begin(eco);
      const ox = Math.floor(p.x / TILE),
        oz = Math.floor(p.z / TILE),
        reach = woody.span.value + REFRESH;
      const radius = Math.ceil(reach / TILE);
      for (const [k, t] of cache) if (Math.abs(t.x - ox) > radius || Math.abs(t.z - oz) > radius) cache.delete(k);
      const shrubs = field.scrub || field.hedgesOn || field.vines;
      if ((field.grass || shrubs) && Math.abs(p.y - world.heightAt(p.x, p.z)) < reach * 2) {
        const tiles = [];
        for (let x = ox - radius; x <= ox + radius; x++)
          for (let z = oz - radius; z <= oz + radius; z++) {
            const dx = (x + 0.5) * TILE - p.x,
              dz = (z + 0.5) * TILE - p.z,
              dist = dx * dx + dz * dz;
            if (dist > (reach + TILE) ** 2) continue;
            const k = keyFor(x, z);
            let tile = cache.get(k);
            if (!tile) {
              tile = {x, z, y: world.heightAt((x + 0.5) * TILE, (z + 0.5) * TILE)};
              cache.set(k, tile);
            }
            const dy = tile.y - p.y,
              d = Math.sqrt(dist + dy * dy);
            if (d > reach + 2 * TILE || forward.x * dx + forward.z * dz + forward.y * dy < d * cone - 2 * TILE)
              continue;
            tile.distance = d;
            tiles.push(tile);
          }
        // Fill the visible near field first when the instance budget binds.
        tiles.sort((a, b) => a.distance - b.distance);
        function collect(items, dst) {
          for (const pt of items) {
            if (!field[pt.kind]) continue;
            const x = pt.x - p.x,
              y = pt.y - p.y,
              z = pt.z - p.z,
              d2 = x * x + y * y + z * z;
            if (
              d2 > (dst.span.value + REFRESH) ** 2 ||
              x * forward.x + y * forward.y + z * forward.z < Math.sqrt(d2) * cone - 9
            )
              continue;
            dst.add(pt, field.lidar);
          }
        }
        for (const t of tiles) {
          if (shrubs) collect((t.woody ??= populate(t, false)), woody);
          if (field.grass && t.distance < grass.span.value + 2 * TILE) collect((t.grass ??= populate(t, true)), grass);
        }
      }
      grass.upload();
      woody.upload();
    },
    dispose() {
      scene.remove(grass.mesh, woody.mesh);
      grass.dispose();
      woody.dispose();
      atlas.dispose();
      cache.clear();
    },
  };
}
