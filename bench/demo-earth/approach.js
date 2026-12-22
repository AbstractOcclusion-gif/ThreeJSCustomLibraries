import {loadPacked} from '../demo-flyby/coast.js';
const shelfUrl = new URL('../demo-flyby/assets/surf.gz', import.meta.url);
import {DataTexture, LinearFilter, LinearMipmapLinearFilter, MathUtils} from 'three';
import {HOME, MIN_KM} from './navigation.js';

// All distances are in km. Keep the parent visible until a complete child raster
// has decoded and uploaded. This small, bounded provider works from file:// too.
export const layers = [
  ['continent', new URL('./maps/earth-5.bin', import.meta.url), 4800, 1536],
  ['pyr', new URL('./maps/earth-7.bin', import.meta.url), 1400, 1536],
  ['regionPhoto', new URL('../demo-flyby/assets/region.webp', import.meta.url), 450, 1024],
  ['bayPhoto', new URL('../demo-flyby/assets/bay.webp', import.meta.url), 150, 1536],
];
// Self-contained worker function for the offline build. Only compressed bytes
// and transferable RGBA buffers cross the boundary.
async function decode({bytes, width, tiled, shore}) {
  const canvas = new OffscreenCanvas(width, width);
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  let offset = tiled ? 36 : 0;
  const sizes = new DataView(bytes);
  const count = tiled ? 9 : 1;
  for (let i = 0; i < count; i++) {
    const length = tiled ? sizes.getUint32(i * 4, true) : bytes.byteLength;
    const blob = new Blob([new Uint8Array(bytes, offset, length)], {type: 'image/webp'});
    const edge = tiled ? 512 : width;
    const image = await createImageBitmap(blob, {resizeWidth: edge, resizeHeight: edge, resizeQuality: 'high'});
    ctx.drawImage(image, (i % 3) * edge, Math.floor(i / 3) * edge);
    image.close();
    offset += length;
  }
  const a = ctx.getImageData(0, 0, width, width).data;
  if (!tiled) {
    // Put the Flyby shore distance in alpha. The offshore photographs contain
    // white and synthetic no-data areas. Exclude them before mip filtering.
    const size = Math.sqrt(shore.length);
    for (let y = 0; y < width; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const d = shore[Math.floor(((y + 0.5) * size) / width) * size + Math.floor(((x + 0.5) * size) / width)];
        a[i + 3] = d;
        if (d > 40) {
          a[i] = 18;
          a[i + 1] = 45;
          a[i + 2] = 86;
        }
      }
  }
  return a.buffer;
}

function requestPixels(job, signal) {
  if (typeof Worker === 'undefined') return decode(job);
  const source =
    'onmessage=async e=>{try{const img=await (' +
    decode.toString() +
    ')(e.data);postMessage(img,[img])}catch(e){postMessage(null)}}';
  const url = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
  return new Promise((resolve, reject) => {
    const worker = new Worker(url);
    function done(pixels) {
      worker.terminate();
      signal.removeEventListener('abort', cancel);
      if (pixels) resolve(pixels);
      else reject(Error('Approach decode interrupted'));
    }
    const cancel = () => done(null);
    signal.addEventListener('abort', cancel, {once: true});
    worker.onmessage = (e) => done(e.data);
    worker.onerror = cancel;
    worker.postMessage(job, job.shore ? [job.bytes, job.shore.buffer] : [job.bytes]);
  }).finally(() => URL.revokeObjectURL(url));
}

export function approach(renderer, uniforms) {
  let shelf;
  let active = null,
    visible = 0,
    retry = 0;
  const pending = [],
    base = uniforms.globe.value;
  function trim() {
    const [key] = layers[--visible];
    const map = uniforms[key].value;
    uniforms[key].value = base;
    map.dispose();
  }
  function cancel() {
    active?.abort();
    active = null;
    pending.length = 0;
  }
  async function load(index) {
    const task = (active = new AbortController()),
      {signal} = task;
    const [, url, , width] = layers[index];
    try {
      const response = await fetch(url, {signal});
      if (!response.ok) throw Error('Regional data unavailable');
      const bytes = await response.arrayBuffer();
      if (signal.aborted) return;
      let shore;
      if (index >= 2) {
        shelf ??= new Uint8Array(await loadPacked(shelfUrl));
        if (signal.aborted) return;
        const cells = shelf.length / 8,
          start = (index - 2) * cells * 4;
        shore = new Uint8Array(cells);
        for (let i = 0; i < cells; i++) shore[i] = shelf[start + 4 * i];
      }
      const data = await requestPixels({bytes, width, tiled: index < 2, shore}, signal);
      if (!signal.aborted) pending.push({data, width});
    } catch (error) {
      if (!signal.aborted) {
        retry = performance.now() + 8000;
        console.warn('Keeping parent map', error);
      }
    } finally {
      if (active === task) active = null;
    }
  }
  return {
    step(state, dt) {
      const separation = state.up.angleTo(HOME);
      const forecast = state.preload || (state.guided && state.km < 750) || state.goal?.km === MIN_KM;
      const range = forecast ? 0 : Math.max(state.km, separation * 3200);
      if (active && range > layers[visible][2] * 1.8) cancel();
      if (pending.length) {
        const {data, width} = pending.pop();
        const map = new DataTexture(new Uint8Array(data), width, width);
        map.generateMipmaps = true;
        map.magFilter = LinearFilter;
        map.minFilter = LinearMipmapLinearFilter;
        map.flipY = false;
        map.needsUpdate = true;
        renderer.initTexture(map);
        uniforms[layers[visible++][0]].value = map;
      }
      while (visible && range > layers[visible - 1][2] * 1.8) {
        cancel();
        trim();
      }
      if (visible < 2) shelf = null;
      if (!active && visible < layers.length && range < layers[visible][2] && performance.now() > retry) load(visible);
      const mix = uniforms.ready.value;
      for (let i = 0; i < layers.length; i++)
        mix.setComponent(i, i < visible ? MathUtils.clamp(mix.getComponent(i) + dt * 3, 0, 1) : 0);
      return visible;
    },
    dispose() {
      cancel();
      while (visible) trim();
    },
  };
}
