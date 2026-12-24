import fs from 'node:fs';
import {inflateSync} from 'node:zlib';
const a = fs.readFileSync('atlas.png'),
  n = a.readUInt32BE(16),
  idat = [];
for (let i = 8; i < a.length;) {
  let len = a.readUInt32BE(i);
  if (a.toString('ascii', i + 4, i + 8) === 'IDAT') idat.push(a.subarray(i + 8, i + 8 + len));
  i += 12 + len;
}
const rows = inflateSync(Buffer.concat(idat));
const cells = Array.from({length: 196}, () => [112, 112, 0, 0]);
const paeth = (a, b, c) => {
  let p = a + b - c,
    x = Math.abs(p - a),
    y = Math.abs(p - b),
    z = Math.abs(p - c);
  return x <= y && x <= z ? a : y <= z ? b : c;
};
if (a[25] != 6 || a[24] !== 8 || n !== 1568) throw Error('Requires RGBA 8-bit atlas');
for (let y = 0; y < n; y++) {
  let pos = y * (n * 4 + 1),
    f = rows[pos];
  for (let x = 0; x < n; x++) {
    const k = pos + 4 * (x + 1),
      l = x ? rows[k - 4] : 0,
      b = y ? rows[k - n * 4 - 1] : 0,
      c = x && y ? rows[k - n * 4 - 5] : 0;
    rows[k] += [0, l, b, (l + b) >> 1, paeth(l, b, c)][f];
    if (rows[k] > 0) {
      const j = n - 1 - y,
        t = cells[14 * Math.floor(j / 112) + Math.floor(x / 112)],
        u = x % 112,
        v = j % 112;
      t[0] = Math.min(t[0], u);
      t[1] = Math.min(t[1], v);
      t[2] = Math.max(t[2], u + 1);
      t[3] = Math.max(t[3], v + 1);
    }
  }
}
fs.writeFileSync('bounds.json', JSON.stringify(cells));
