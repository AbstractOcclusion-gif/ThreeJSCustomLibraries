// The fall of a water-section spill, on this page: a thin sheet along the arc the water follows, and at its foot the
// library's own effects (ripples, mist, impact splash, foam), sized by the water landing there.
// The Pond bench has a richer sheet (icicles, discharge width) of its own; this one only shows where the water goes.
import * as THREE from 'three';
import {createLaceTexture} from '../../water/foam-texture.js';

// segments along the arc. fullRate: m3/s per m of sill at which the sheet is at its thickest look. opacity at that
// rate. tiles: lace tile repeats across and along (few along: the pattern is drawn out into streaks). scroll: tiles
// per second, per m/s of the water's speed.
const SHEET = Object.freeze({segments: 18, fullRate: .12, opacity: 1, tiles: [3, .4], scroll: .12});
// At the foot: an impact every interval / max(minFlow, flow) s, flow being the landing rate over fullRate.
// Ripples take rippleShare x flow; the mist, the splash and the foam left on the pool follow the Pond bench's fall.
const FOOT = Object.freeze({interval: .16, minFlow: .25, rippleShare: .5, mistHeight: .12, mistRadius: .75,
  splashShare: .5, splashRadius: .35, splashAmount: .5, foamShare: .3, foamRadius: .9});

// spill: the water-section spill. z: [back, front] of the slab. pool: the basin view under the fall.
// spray, splash: createWaterSpray and createImpactSplash. gravity: the section's.
export function createFall({scene, spill, z: [back, front], pool, spray, splash, gravity}) {
  const tile = createLaceTexture();   // the ocean's whitecap lace: its pattern is the sheet's cover
  tile.repeat.set(...SHEET.tiles);
  const material = new THREE.MeshStandardMaterial({color: 0xdcebf0, alphaMap: tile, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, roughness: .25});
  const geometry = new THREE.PlaneGeometry(1, 1, 1, SHEET.segments), position = geometry.attributes.position;
  const sheet = new THREE.Mesh(geometry, material);
  sheet.frustumCulled = false;   // its vertices are rewritten along the arc
  sheet.visible = false;
  scene.add(sheet);
  const point = new THREE.Vector3();
  let clock = 0, next = 0;

  // The arc from the lip: thrown along x at the lip's speed, falling until the pool's level.
  function shape() {
    for (let segment = 0; segment <= SHEET.segments; segment++) {
      const t = spill.fallSeconds * segment / SHEET.segments;
      const x = spill.at + spill.direction * spill.lipSpeed * t, y = spill.sill - .5 * gravity * t * t;
      position.setXYZ(segment * 2, x, y, back);
      position.setXYZ(segment * 2 + 1, x, y, front);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  }

  return {
    sheet,
    update(dt) {
      clock += dt;
      const leaving = spill.rate / spill.width / SHEET.fullRate;
      sheet.visible = leaving > 0 && spill.fallSeconds > 0;
      if (sheet.visible) {
        shape();
        material.opacity = SHEET.opacity * Math.min(1, Math.sqrt(leaving));
        tile.offset.y += dt * SHEET.scroll * spill.impact.speed;
      }
      const flow = Math.min(1, spill.landing / spill.width / SHEET.fullRate);
      if (!(flow > 0) || clock < next) return;
      next = clock + FOOT.interval / Math.max(FOOT.minFlow, flow);
      const x = spill.impact.x, across = back + Math.random() * (front - back), level = pool.basin.level;
      if (!pool.contains(x)) return;
      pool.ripples.splash(x, across, flow * FOOT.rippleShare);
      spray?.mist(point.set(x, level + FOOT.mistHeight, across), flow, FOOT.mistRadius);
      splash?.emit(point.set(x, level, across), flow * FOOT.splashShare, FOOT.splashRadius, FOOT.splashAmount);
      pool.foamLayer.deposit(x, across, FOOT.foamRadius, flow * FOOT.foamShare);
    },
    dispose() { scene.remove(sheet); geometry.dispose(); material.dispose(); tile.dispose(); },
  };
}
