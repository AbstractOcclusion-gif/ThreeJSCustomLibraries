import * as THREE from 'three';
import {sectionGroundTint} from './section-look.js';
const FIELD_TEXEL = Object.freeze({ground: 128, perCell: 64});   // the soil field as bytes: the outline's value, and a cell's worth of depth
const COLORS = Object.freeze({grass: [.2, .3, .11], bed: [.36, .3, .2], soil: [.2, .14, .09], deepSoil: [.1, .07, .05]});
const HOLLOW_FROM = .05;   // m under the land from which the ground is a bed, not grass

// A band of quads along x between two edges: edge(x) -> [y, z, colour].
function band(near, far, section) {
  const positions = [], colors = [], indices = [], [from, to] = section.x;
  for (let column = 0; column <= section.columns; column++) {
    const x = from + (to - from) * column / section.columns;
    for (const [y, z, color] of [near(x), far(x)]) { positions.push(x, y, z); colors.push(...color); }
    if (column < section.columns) { const a = column * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// The soil's outline carried across the slab: a quad per stretch, the ground's side down. Also the ground's collider.
function outlineBand(soil, section, land, palette = COLORS, surfaceColorAt=null, trackSurfaceAt=null) {
  const [back, front] = section.z, positions = [], normals = [], colors = [], indices = [], trackWeights=[], out = {x: 0, y: 0};
  soil.outline((x0, y0, x1, y1) => {
    const a = positions.length / 3;
    for (const [x, y] of [[x0, y0], [x1, y1]]) {
      soil.outward(x, y, out);
      const base = land(x) - y > HOLLOW_FROM ? palette.bed : palette.grass;
      const color = surfaceColorAt?.(x,y,out)??base;
      for (const z of [front, back]) { positions.push(x, y, z); normals.push(out.x, out.y, 0); colors.push(...color);if(trackSurfaceAt)trackWeights.push(trackSurfaceAt(x,y,out)?1:0); }
    }
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  if(trackSurfaceAt)geometry.setAttribute('wkTrackSurface',new THREE.Float32BufferAttribute(trackWeights,1));
  return geometry;
}

// soil: createSectionSoil(). Returns {group, surface (the ground's triangles, for a collider), refresh() (after a
// dig), dispose()}.
export function createSectionGround(scene, soil, {section, land, palette = COLORS, maps = null, surfaceColorAt=null, tracks=null, trackSurfaceAt=null} = {}) {
  if(!section||typeof land!=='function')throw Error('Section ground needs layout and land profile');
  const [back, front] = section.z, [columns, rows] = soil.size, {cell} = soil;
  // The cut face over the soil: one quad, shown where the soil's field says ground (a texel per node).
  const texels = new Uint8Array((columns + 1) * (rows + 1) * 4), fieldMap = new THREE.DataTexture(texels, columns + 1, rows + 1);
  fieldMap.magFilter = fieldMap.minFilter = THREE.LinearFilter;
  function readField() {
    for (let node = 0; node < soil.field.length; node++) texels.fill(Math.min(255, Math.max(0, FIELD_TEXEL.ground + soil.field[node] / cell * FIELD_TEXEL.perCell)), node * 4, node * 4 + 4);
    fieldMap.needsUpdate = true;
  }
  readField();
  const faceMaterial = new THREE.MeshStandardMaterial({color: new THREE.Color(...sectionGroundTint(palette.soil,!!maps?.soil?.map)), roughness: .95, alphaMap: fieldMap, alphaTest: FIELD_TEXEL.ground / 255});
  if(maps?.soil){faceMaterial.map=maps.soil.map;faceMaterial.normalMap=maps.soil.normalMap;faceMaterial.roughnessMap=maps.soil.roughnessMap;}
  const face = new THREE.Mesh(new THREE.PlaneGeometry((columns + 1) * cell, (rows + 1) * cell), faceMaterial);
  face.position.set(soil.origin[0] + columns * cell / 2, soil.origin[1] + rows * cell / 2, front);
  const geometries = [
    band(x => [section.bottom, front, palette.deepSoil], x => [soil.origin[1], front, palette.soil], section),          // the cut face under the soil
    band(x => [section.bottom, back, palette.deepSoil], x => [land(x), back, palette.soil], section),            // the wall behind
    band(x => [land(x), back, palette.grass], x => [land(x), section.far, palette.grass], section),            // the land behind
  ];
  // Both faces: each band is seen from one side only, whichever way its triangles wind.
  const material = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .95, side: THREE.DoubleSide});
  // Metric UVs are derived from geometry, never from collider coordinates or field texture UVs.
  const applyUV = geometry => {const p=geometry.attributes.position,uv=[];for(let i=0;i<p.count;i++)uv.push(p.getX(i),p.getZ(i)+p.getY(i));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return geometry;};
  if(maps?.top){material.map=maps.top.map;material.normalMap=maps.top.normalMap;material.roughnessMap=maps.top.roughnessMap;for(const geometry of geometries)applyUV(geometry);}
  const group = new THREE.Group();
  for (const geometry of geometries) group.add(new THREE.Mesh(geometry, material));
  // Keep the original palette for geometry classification, then calibrate the actual vertex tint.
  const brighten=geometry=>{const attr=geometry.getAttribute('color');for(let i=0;i<attr.count;i++){const c=sectionGroundTint([attr.getX(i),attr.getY(i),attr.getZ(i)],!!maps?.top?.map);attr.setXYZ(i,...c);}return geometry;};
  for(const geometry of geometries)brighten(geometry);
  const makeTop=()=>{const g=brighten(outlineBand(soil, section, land, palette,surfaceColorAt,tracks?trackSurfaceAt:null));return maps?.top?applyUV(g):g;};
  const topMaterial=tracks?material.clone():material;if(tracks)tracks.apply(topMaterial);
  const top = new THREE.Mesh(makeTop(), topMaterial);
  group.add(top, face);
  scene.add(group);
  return {
    group,
    get surface() { return top.geometry; },
    refresh() { top.geometry.dispose(); top.geometry = makeTop(); readField(); },
    dispose() { group.removeFromParent(); for (const geometry of [...geometries, top.geometry, face.geometry]) geometry.dispose(); material.dispose(); if(topMaterial!==material)topMaterial.dispose(); faceMaterial.dispose(); fieldMap.dispose(); },
  };
}
