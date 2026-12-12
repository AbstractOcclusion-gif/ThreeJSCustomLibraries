// The flood of a water section on this page: the dug ground its basins fill, drawn as water just behind the cut, and
// the page's fall sheet (fall.js) wherever a basin pours out of the ground into another.
import * as THREE from 'three';
import {createFall} from './fall.js';

const LOOK = Object.freeze({color: 0x5fb0ab, opacity: .72, roughness: .3});
const BEHIND_CUT = .02;   // m between the cut and the flooded cells' sheet: the soil's face covers its soft edge

// flood: section.flood. soil: its soil. basins: what the flood runs between (basins, then seas), and their views
// in the same order. z: [back, front] of the slab.
// spray, splash, gravity: as createFall takes them. Returns {update(dt) (once per frame), dispose()}.
export function createFloodView({scene, flood, soil, basins, views, z, spray, splash, gravity}) {
  const [columns, rows] = soil.size, {cell} = soil;
  // A texel per soil cell: where one is flooded the sheet shows.
  const texels = new Uint8Array(columns * rows * 4), map = new THREE.DataTexture(texels, columns, rows);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  const material = new THREE.MeshStandardMaterial({color: LOOK.color, roughness: LOOK.roughness, alphaMap: map, alphaTest: .5, transparent: true, opacity: LOOK.opacity, depthWrite: false});
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(columns * cell, rows * cell), material);
  sheet.position.set(soil.origin[0] + columns * cell / 2, soil.origin[1] + rows * cell / 2, z[1] - BEHIND_CUT);
  scene.add(sheet);
  // A pour lands in whichever basin it found: the fall's foot follows it.
  const falls = flood.pours.map(pour => {
    const view = () => views[basins.indexOf(pour.to)];
    const pool = {get basin() { return pour.to; }, contains: x => view()?.contains(x) ?? false, get ripples() { return view().ripples; }, get foamLayer() { return view().foamLayer; }};
    return createFall({scene, spill: pour, z, pool, spray, splash, gravity});
  });
  let drawn = -1;
  return {
    update(dt) {
      if (flood.version !== drawn) {
        drawn = flood.version;
        for (let at = 0; at < flood.wet.length; at++) texels.fill(flood.wet[at] ? 255 : 0, at * 4, at * 4 + 4);
        map.needsUpdate = true;
      }
      for (const fall of falls) fall.update(dt);
    },
    dispose() { for (const fall of falls) fall.dispose(); scene.remove(sheet); sheet.geometry.dispose(); material.dispose(); map.dispose(); },
  };
}
