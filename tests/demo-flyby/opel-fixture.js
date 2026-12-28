import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {rigOpel} from '../../bench/demo-flyby/opel.js';

// Opt in with FLYBY_TEST_OPEL=1. The non-commercial model stays out of Git.
// No pixel decode is required for measuring the rig or driving the Jolt route.
export async function testOpel() {
  const bytes = await readFile('private-assets/flyby/opel-gt.glb');
  const oldSelf = globalThis.self,
    bitmap = globalThis.createImageBitmap;
  try {
    globalThis.self = globalThis;
    globalThis.createImageBitmap = async () => ({close() {}});
    return rigOpel(
      await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, ''),
      process.env.FLYBY_D04 !== '1',
    );
  } finally {
    if (oldSelf === undefined) delete globalThis.self;
    else globalThis.self = oldSelf;
    if (bitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = bitmap;
  }
}
