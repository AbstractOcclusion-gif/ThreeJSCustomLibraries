// Populate a single layer of the weather array at startup. Two independent
// fields share RGBA. Each pair holds the parent envelope and embedded crowns.
// Centres are in texels. Wrap the footprint itself across every atlas edge.
export const BANK_LAYER = 73;
export const BANK_SPAN_KM = 367;

export function makeBanks(size, seed = 134) {
  const data = new Uint8Array(size * size * 4);
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function dome(channel, x, y, a, b, angle, peak) {
    const c = Math.cos(angle),
      s = Math.sin(angle),
      reach = Math.max(a, b);
    for (let j = Math.ceil(y - reach); j <= y + reach; j++) {
      for (let i = Math.ceil(x - reach); i <= x + reach; i++) {
        const along = ((i - x) * c + (j - y) * s) / a,
          cross = ((j - y) * c - (i - x) * s) / b;
        const h = 1 - along * along - cross * cross;
        if (h <= 0) continue;
        const index = 4 * (((j + size * 2) % size) * size + ((i + size * 2) % size)) + channel;
        data[index] = Math.max(data[index], Math.round(255 * peak * h * (2 - h)));
      }
    }
  }
  const scale = size / BANK_SPAN_KM;
  for (const channel of [0, 2]) {
    for (let k = 0; k < 110; k++) {
      const x = random() * size,
        y = random() * size,
        angle = random() * Math.PI;
      const radius = scale * (10 + 20 * random()),
        width = radius * (0.37 + 0.53 * random());
      const power = 0.62 + 0.38 * random(),
        bend = (random() - 0.5) * width;
      dome(channel, x, y, radius, width, angle, power);
      const count = 6 + Math.floor(random() * 10);
      for (let l = 0; l < count; l++) {
        const t = 2 * random() - 1;
        const across = (random() - 0.5) * width * 1.35 + bend * t * t;
        const u = x + Math.cos(angle) * radius * t - Math.sin(angle) * across;
        const v = y + Math.sin(angle) * radius * t + Math.cos(angle) * across;
        const r = scale * (3.4 + 6.9 * random());
        dome(channel + 1, u, v, r, r * (0.63 + 0.55 * random()), angle + random(), power * (0.57 + 0.43 * random()));
      }
    }
  }
  return data;
}
