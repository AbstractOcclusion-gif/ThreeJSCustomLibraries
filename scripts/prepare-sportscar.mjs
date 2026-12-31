// Prepares the three.js example sports car for a tablet: Draco decoded, what is too small to see from a
// chase camera's distance: the steering wheel and the dash LEDs) removed, meshes welded and simplified, positions quantized.
// Normals are left out: the loader builds them. Not part of the kit's build: run it in a scratch folder beside ferrari.glb,
// after `npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions draco3dgltf meshoptimizer`:
//   node prepare-sportscar.mjs sportscar.glb .2 .006      then copy the result to private-assets/race/sportscar.glb
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, KHRDracoMeshCompression} from '@gltf-transform/extensions';
import {dedup, prune, weld, quantize, simplify} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import draco3d from 'draco3dgltf';
const [out, ratio, error] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])];
const CABIN = ['steering_wheel', 'leds'];   // the smallest parts of the cabin: the seats and the tub stay, seen through the open top
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder': await draco3d.createDecoderModule()});
const doc = await io.read('ferrari.glb');
for (const ext of doc.getRoot().listExtensionsUsed()) if (ext instanceof KHRDracoMeshCompression) ext.dispose();
for (const node of doc.getRoot().listNodes()) if (CABIN.includes(node.getName())) node.dispose();
for (const mesh of doc.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) primitive.setAttribute('NORMAL', null);
await MeshoptSimplifier.ready;
await doc.transform(dedup(), prune(), weld(), simplify({simplifier: MeshoptSimplifier, ratio, error}), prune(), quantize());
await io.write(out, doc);
let tris = 0; for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) tris += (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;
console.log(out, 'triangles', Math.round(tris));
