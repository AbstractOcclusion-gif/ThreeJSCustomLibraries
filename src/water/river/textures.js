// The stones, ripples and rock skin of a river, in assets/water (scripts/make-riverbed.py). Load once, share, dispose once.
import {DataArrayTexture, RepeatWrapping, SRGBColorSpace, TextureLoader} from 'three';
import {configureTexture} from '../../core/data-texture.js';

const SIDE = 512, SLICES = 2, ANISOTROPY = 4;
const RIVER_ASSETS = Object.freeze({
  bed: new URL('../../../assets/water/riverbed.webp', import.meta.url).href,
  surfaces: new URL('../../../assets/water/riverbed.gz', import.meta.url).href,
  rock: new URL('../../../assets/water/river-rock.webp', import.meta.url).href,
});

async function unpack(url) {
  const reply = await fetch(url);
  if (!reply.ok) throw Error(`River surfaces: ${reply.status} for ${url}`);
  const bytes = new Uint8Array(await reply.arrayBuffer());
  if (bytes[0] !== 31 || bytes[1] !== 139) return bytes; // a server may have unpacked it already
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export async function loadRiverTextures(assets = {}) {
  const urls = {...RIVER_ASSETS, ...assets}, loader = new TextureLoader();
  const [bed, rock, data] = await Promise.all([loader.loadAsync(urls.bed), loader.loadAsync(urls.rock), unpack(urls.surfaces)]);
  if (data.length !== SIDE * SIDE * 4 * SLICES) throw Error('River surfaces have the wrong size');
  const surfaces = new DataArrayTexture(data, SIDE, SIDE, SLICES);
  for (const texture of [bed, rock]) configureTexture(texture, {wrap: RepeatWrapping, filter: 'mipmap', colorSpace: SRGBColorSpace, anisotropy: ANISOTROPY});
  configureTexture(surfaces, {wrap: RepeatWrapping, filter: 'mipmap', anisotropy: ANISOTROPY});
  surfaces.needsUpdate = true;
  return {bed, rock, surfaces, dispose() { for (const texture of [bed, rock, surfaces]) texture.dispose(); }};
}
