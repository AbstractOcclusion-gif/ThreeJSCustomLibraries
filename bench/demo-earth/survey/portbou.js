// Fixed, small safety strip on the original 31.25 m grid. Shared by the
// clipmap and its clearance sampler even while the selected pack changes.
const width = 384,
  height = 128,
  step = 31.25,
  x0 = 1000,
  z0 = 9500;
export function portbou(bytes) {
  if (bytes.byteLength !== width * height * 3) throw Error('Incorrect Portbou shore strip');
  const h = new Uint16Array(bytes, 0, width * height);
  const mask = new Uint8Array(bytes, h.byteLength);
  function sample(x, z, base) {
    const u = (x - x0) / step - 0.5,
      v = (z - z0) / step - 0.5;
    if (u < 0 || u >= width - 1 || v < 0 || v >= height - 1) return base;
    const i = Math.floor(u),
      j = Math.floor(v),
      k = i + j * width;
    const row = (a) => h[a] + (h[a + 1] - h[a]) * (u - i);
    return (row(k) * (1 - v + j) + row(k + width) * (v - j)) / 32 - 64;
  }
  function attach(scene) {
    let map;
    scene.traverse(({material: m}) => {
      if (m?.uniforms?.terrainMorph) map = m.uniforms.wideShelf.value;
    });
    if (!map || map.image.width !== 1024) throw Error('Missing regional shoreline');
    const data = map.image.data;
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) data[4 * ((816 + j) * 1024 + 544 + i)] = mask[j * width + i];
    map.needsUpdate = true;
  }
  return {sample, attach};
}
