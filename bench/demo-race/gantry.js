// The start line: a steel gantry over the road with a row of red lamps, lit one by one through the countdown and all
// out at the start. Its steel is the road look's; its lamps glow for the frame's bloom.
import * as THREE from 'three';

const GANTRY = {height: 6.2, beam: .5, post: .4, aside: .8, lamps: 5, lamp: .32, spacing: 1.1, glow: 7, off: 0x2a0503, on: 0xff1a0a};   // m; glow: emissive strength of a lit lamp

// route, sections: the road's. steel: the material of its rails.
export function createGantry({scene, route, sections, steel}) {
 const {position: p, tangent: t, left: l} = route.frame(0), group = new THREE.Group(), half = sections.outer + GANTRY.aside;
 // The gantry's own frame: X across the road (its left), Y up, Z along it.
 group.position.set(p.x, p.y, p.z);
 group.rotation.y = Math.atan2(t.x, t.z);
 const geometries = [new THREE.BoxGeometry(GANTRY.post, GANTRY.height, GANTRY.post), new THREE.BoxGeometry(half * 2 + GANTRY.post, GANTRY.beam, GANTRY.beam), new THREE.SphereGeometry(GANTRY.lamp, 20, 14)];
 for (const side of [1, -1]) {
  const post = new THREE.Mesh(geometries[0], steel);
  post.position.set(side * half, GANTRY.height / 2 + l.y * side * half, 0);
  post.castShadow = true;
  group.add(post);
 }
 const beam = new THREE.Mesh(geometries[1], steel);
 beam.position.y = GANTRY.height;
 beam.castShadow = true;
 group.add(beam);
 const lamps = Array.from({length: GANTRY.lamps}, (_, index) => {
  const material = new THREE.MeshStandardMaterial({color: GANTRY.off, roughness: .3, emissive: GANTRY.on, emissiveIntensity: 0});
  const lamp = new THREE.Mesh(geometries[2], material);
  lamp.position.set((index - (GANTRY.lamps - 1) / 2) * GANTRY.spacing, GANTRY.height - GANTRY.beam / 2 - GANTRY.lamp, 0);
  group.add(lamp);
  return material;
 });
 scene.add(group);
 return {
  // share: 0 (all out) .. 1 (all lit) of the lamps, lit from one end.
  light(share) { lamps.forEach((lamp, index) => { lamp.emissiveIntensity = index < Math.round(share * lamps.length) ? GANTRY.glow : 0; }); },
  dispose() { scene.remove(group); for (const geometry of geometries) geometry.dispose(); for (const lamp of lamps) lamp.dispose(); },
 };
}
