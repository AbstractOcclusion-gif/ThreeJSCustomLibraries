// The race car: a sports car model rigged into what the vehicle page's SUV loader returns (a body that follows the
// chassis, four wheels posed by the physics, the wheel layout measured on the model), with physically based
// materials in place of the file's flat ones: clear-coated metallic paint, chrome, brushed alloy, rubber, tinted glass,
// and lamps that glow (the tail lamps brighter under braking, for the bloom to catch).
// The model is private: "Ferrari 458 Italia" by vicent091036, the car of three.js's own examples
// (examples/models/gltf/ferrari.glb), prepared by scripts/prepare-sportscar.mjs (simplified for a tablet, no Draco)
// into private-assets/race/sportscar.glb. Without that file the loader gives the kit's free SUV instead.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js';
import {loadSuv} from '../vehicle/suv.js';

// The dev server serves private-assets/ at the root; an offline build puts the file itself in place of this address.
const MODEL = import.meta.env.BASE_URL + 'race/sportscar.glb';
// In the vehicle module's wheel order. The model faces -Z: it is turned to face +Z, its left then on +X.
const WHEEL_NODES = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
const BADGES = ['blue', 'yellow_trim'];   // the maker's badge: left off
const CREASE = .6;                        // rad: edges sharper than this stay edges when the normals are built
const LAMPS = {tail: 0xff1408, tailIdle: .5, tailBraking: 5, head: 0xfff1d6, headGlow: 1.6};   // colours and emissive strengths
// What each of the file's materials becomes. paint is made per car.
const FINISHES = {
 metal_chrome: () => new THREE.MeshStandardMaterial({color: 0xe6e8ea, metalness: 1, roughness: .07}),
 metal_gray: () => new THREE.MeshStandardMaterial({color: 0x8d9299, metalness: 1, roughness: .3}),
 Tires: () => new THREE.MeshStandardMaterial({color: 0x0c0c0d, roughness: .86}),
 plastic_gray: () => new THREE.MeshStandardMaterial({color: 0x17181a, roughness: .5}),
 Glass_Gray: () => new THREE.MeshPhysicalMaterial({color: 0x0b1116, metalness: .3, roughness: .02, transparent: true, opacity: .86, clearcoat: 1, clearcoatRoughness: 0}),
 Taillight_Glass: () => new THREE.MeshStandardMaterial({color: 0x5a0503, roughness: .25, emissive: LAMPS.tail, emissiveIntensity: LAMPS.tailIdle}),
 Interior_dark: () => new THREE.MeshStandardMaterial({color: 0x121213, roughness: .72}),
 Interior_light: () => new THREE.MeshStandardMaterial({color: 0x2b2c2f, roughness: .6}),
 Leather: () => new THREE.MeshStandardMaterial({color: 0x161413, roughness: .55}),
 Leather_red: () => new THREE.MeshStandardMaterial({color: 0x4d1010, roughness: .5}),
 Carpet: () => new THREE.MeshStandardMaterial({color: 0x0c0c0c, roughness: 1}),
 Projector_Glass: () => new THREE.MeshStandardMaterial({color: 0xdfe6ea, roughness: .1, metalness: .4, emissive: LAMPS.head, emissiveIntensity: LAMPS.headGlow}),
};
const createPaint = color => new THREE.MeshPhysicalMaterial({color, metalness: .85, roughness: .42, clearcoat: 1, clearcoatRoughness: .04});
const fallback = () => new THREE.MeshStandardMaterial({color: 0x1b1c1e, roughness: .6});

// paint: the colour of the body. Returns loadSuv()'s shape, plus brake(on) for the tail lamps.
export async function loadSportsCar(paint = 0xb5121b) {
 let file;
 try { file = await new GLTFLoader().loadAsync(MODEL); }
 catch { return {...await loadSuv(), brake() {}}; }
 const model = file.scene, body = new THREE.Group(), resources = new Set(), made = new Map();
 model.rotation.y = Math.PI;
 body.add(model);
 for (const name of BADGES) model.getObjectByName(name)?.removeFromParent();
 body.updateMatrixWorld(true);
 const coat = createPaint(paint);
 resources.add(coat);
 model.traverse(node => {
  if (!node.isMesh) return;
  const smooth = toCreasedNormals(node.geometry, CREASE), name = node.material.name;
  node.geometry.dispose(); node.material.dispose();
  node.geometry = smooth;
  if (!made.has(name)) made.set(name, name === 'Body_Color' ? coat : (FINISHES[name] ?? fallback)());
  node.material = made.get(name);
  node.castShadow = true;   // it casts on the road; it takes no shadow itself: on paint this glossy the weather's cloud shadows would show their grain
  resources.add(smooth); resources.add(node.material);
 });
 const centres = [], sizes = [];
 const wheels = WHEEL_NODES.map(name => {
  const node = model.getObjectByName(name);
  if (!node) throw Error('Sports car model lacks ' + name);
  const box = new THREE.Box3().setFromObject(node), middle = box.getCenter(new THREE.Vector3());
  centres.push(middle); sizes.push(box.getSize(new THREE.Vector3()));
  // The vehicle module poses a wheel by its centre, its axle along the holder's X.
  const holder = new THREE.Group();
  holder.position.copy(middle);
  body.add(holder);
  holder.updateMatrixWorld(true);
  holder.attach(node);
  body.remove(holder);
  return holder;
 });
 const bounds = new THREE.Box3().setFromObject(model), size = bounds.getSize(new THREE.Vector3()), centre = bounds.getCenter(new THREE.Vector3());
 const tail = made.get('Taillight_Glass');
 return {
  body, wheels,
  size,                 // m, of the body
  centreZ: centre.z,    // m, its middle ahead of the model origin: where the chassis centre goes
  // Options for createVehicle, relative to the chassis centre.
  layout: {
   halfTrack: (Math.abs(centres[0].x) + Math.abs(centres[1].x)) / 2,
   frontAxle: (centres[0].z + centres[1].z) / 2 - centre.z,
   rearAxle: (centres[2].z + centres[3].z) / 2 - centre.z,
   wheelRadius: sizes[0].y / 2,
   wheelWidth: sizes[0].x,
  },
  // The tail lamps: brighter while the driver brakes.
  brake(on) { if (tail) tail.emissiveIntensity = on ? LAMPS.tailBraking : LAMPS.tailIdle; },
  dispose() { for (const resource of resources) resource.dispose(); },
 };
}
