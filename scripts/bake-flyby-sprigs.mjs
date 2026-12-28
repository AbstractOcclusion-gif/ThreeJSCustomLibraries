// Original procedural wind-bent grass, garrigue, leafy hedges and vine stocks.
// Bake once with Playwright, using the same workflow as bake-flyby-plants.
import {createRequire} from 'node:module';
import {writeFileSync} from 'node:fs';
const {chromium} = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({executablePath: process.env.CHROMIUM, args: ['--no-sandbox']});
try {
  const page = await browser.newPage();
  const data = await page.evaluate(() => {
    let seed = 17107;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const between = (a, b) => a + (b - a) * random();
    const canvas = Object.assign(document.createElement('canvas'), {width: 1536, height: 768});
    const c = canvas.getContext('2d');
    const ink = (r, g, b, v = 1) => 'rgb(' + [r, g, b].map((n) => Math.round(n * v)).join(',') + ')';
    function twig(x, y, u, v, size, color) {
      c.strokeStyle = color;
      c.lineWidth = size;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.stroke();
    }
    function leaf(x, y, r, w, a, color) {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x, y, r, w, a, 0, Math.PI * 2);
      c.fill();
    }
    function tuft(style) {
      const dry = style === 7,
        fine = style % 3 === 0;
      const wind = between(-21, 21);
      const n = fine ? 104 : 82;
      for (let k = 0; k < n; k++) {
        const s = between(-1, 1);
        const x = 96 + s * between(34, 80);
        const y = 188 - between(0, 12);
        const stalk = k % 53 === 0 && style % 3 !== 0;
        const h = stalk ? between(129, 175) : between(47, 162) * (1 - 0.13 * Math.abs(s));
        const lean = wind + s * between(3, 34) + between(-17, 17);
        const u = x + lean,
          v = y - h;
        const w = stalk ? 0.68 : between(0.47, fine ? 1.07 : 1.55);
        const l = between(0.56, 1.23) * (1 - (0.23 * k) / n);
        const straw = dry || random() < 0.11;
        c.fillStyle = straw ? ink(178, 165, 99, l) : ink(147, 176, 84, l);
        c.beginPath();
        c.moveTo(x - w, y);
        c.quadraticCurveTo(x - w, y - 0.73 * h, u, v);
        c.quadraticCurveTo(x + w, y - 0.73 * h, x + w, y);
        c.fill();
        if (stalk) {
          for (let j = 0; j < 9; j++) {
            const t = j / 9;
            leaf(
              u + lean * t * 0.15 + (j % 2 ? 1 : -1),
              v - t * 13,
              2.3,
              0.74,
              -1.57 + 0.39 * (j % 2 ? 1 : -1) + 0.012 * lean,
              ink(179, 174, 103, l),
            );
          }
        }
      }
    }
    function shrub(style, row) {
      const vine = row === 3,
        hedge = row === 2,
        silvery = !vine && !hedge && style % 2 === 0;
      const palette = vine ? [111, 135, 71] : hedge ? [87, 119, 63] : silvery ? [148, 155, 113] : [125, 137, 69];
      const y0 = vine ? 131 : 178;
      const x0 = 96 + between(-12, 12);
      if (vine) {
        twig(96, 192, 89, 158, 9, '#533f2c');
        twig(89, 159, x0, y0, 7, '#6f5438');
      }
      const n = vine ? 12 : hedge ? 26 : 18,
        skew = between(-18, 18);
      for (let i = 0; i < n; i++) {
        const s = between(-1, 1),
          x = 96 + s * 68;
        const y = between(25, vine ? 95 : 125) + (hedge ? 5 : 34) * s * s + skew * s;
        const bx = vine ? x0 : 96 + s * (hedge ? 56 : 27);
        const by = vine ? y0 : 191;
        const mx = (bx + x) * 0.5 + between(-14, 14),
          my = (by + y) * 0.5;
        twig(bx, by, mx, my, vine ? 4 : 2.6, '#60492c');
        twig(mx, my, x, y, 1.9, '#756244');
        const shade = between(0.64, 1.13);
        for (let j = 0; j < (hedge ? 14 : 10); j++) {
          const t = between(vine ? 0.32 : 0.08, 1.02);
          const ax = mx + (x - mx) * t,
            ay = my + (y - my) * t;
          const u = ax + between(-20, 20),
            v = ay - between(1, 21);
          twig(ax, ay, u, v, 0.91, '#82774d');
          for (let k = 0; k < 16; k++) {
            const r = between(0, 11),
              a = random() * Math.PI * 2;
            const size = between(2.4, vine ? 7 : 5.7);
            const l = between(0.73, 1.31) * shade * (1.22 - v / 310);
            const blossom = silvery && style === 4 && j % 4 === 0 && k < 2;
            leaf(
              u + r * Math.cos(a),
              v + r * Math.sin(a),
              size,
              size * (vine ? 0.79 : silvery ? 0.34 : 0.57),
              a,
              blossom ? ink(188, 152, 188, l) : ink(...palette, l),
            );
          }
        }
      }
    }
    for (let row = 0; row < 4; row++)
      for (let i = 0; i < 8; i++) {
        c.save();
        c.translate(i * 192, row * 192);
        c.beginPath();
        c.rect(3, 4, 186, 188);
        c.clip();
        row ? shrub(i, row) : tuft(i);
        c.restore();
      }
    return canvas.toDataURL('image/webp', 0.94).split(',')[1];
  });
  writeFileSync('bench/demo-flyby/assets/sprigs.webp', Buffer.from(data, 'base64'));
} finally {
  await browser.close();
}
