import {horizonField} from '../horizon/field.js';
import {checkDirectory} from '../horizon/format.js';
import {checkSite} from '../inland/decode.js';
import {localField} from '../inland/field.js';
import {readRange} from './ranges.js';
import {direction, eastAt, northAt} from '../navigation.js';
export const SIZE = 256,
  TILE = 130,
  CHILD_BYTES = TILE * TILE * 4,
  ROOT_BYTES = SIZE * SIZE * 7;
const crcTable = Uint32Array.from({length: 256}, (_, c) => {
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
export function crc(bytes) {
  let c = -1;
  for (const v of bytes) c = crcTable[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function check(ok) {
  if (!ok) throw Error('Invalid E13 survey');
}
const tuple = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
export const sideCount = (m) => (m.version === 2 ? 3 : 1);
export const cells = (m) => sideCount(m) * SIZE;
export const edgeWidth = (m) => 0.1 / sideCount(m);
export async function indexPack(file, reference = null) {
  const pre = new DataView(await (await readRange(file, 0, 12)).arrayBuffer());
  check(pre.byteLength === 12);
  const magic = pre.getUint32(0);
  check(magic === 0x45545331 || magic === 0x45545332);
  const size = pre.getUint32(4, true);
  check(size > 0 && size <= 65536);
  const header = new Uint8Array(await (await readRange(file, 12, 12 + size)).arrayBuffer());
  check(header.length === size && crc(header) === pre.getUint32(8, true));
  const m = JSON.parse(new TextDecoder().decode(header));
  check(
    m.version === magic - 0x45545330 &&
      m.projection === 'tangent-east-south' &&
      m.horizontal === 'm' &&
      m.vertical === 'm' &&
      Number.isFinite(m.scale) &&
      m.scale > 0 &&
      m.scale <= 1 &&
      Number.isFinite(m.offset) &&
      Math.abs(m.offset) < 13000 &&
      m.nodata === 65535 &&
      typeof m.datum === 'string' &&
      typeof m.name === 'string' &&
      m.name.length > 0 &&
      m.name.length <= 48 &&
      Array.isArray(m.credits) &&
      m.credits.length,
  );
  check(
    tuple(m.origin, 2) &&
      Math.abs(m.origin[0]) <= 90 &&
      Math.abs(m.origin[1]) <= 180 &&
      tuple(m.radii, 2) &&
      m.radii.every((r) => r >= 6e6 && r <= 7e6) &&
      tuple(m.rect, 3) &&
      Math.max(...m.rect.map(Math.abs)) <= 50000 &&
      m.rect[2] >= 500 &&
      tuple(m.wgs84, 4) &&
      Math.abs(m.wgs84[0]) <= 180 &&
      Math.abs(m.wgs84[2]) <= 180 &&
      m.wgs84[1] >= -90 &&
      m.wgs84[3] <= 90 &&
      m.wgs84[0] !== m.wgs84[2] &&
      m.wgs84[1] < m.wgs84[3] &&
      tuple(m.levels, 2) &&
      m.levels[0] === m.rect[2] / cells(m) &&
      m.levels[1] === m.rect[2] / (2 * cells(m)) &&
      [m.sourceDEM, m.sourceRGB].every((v) => Number.isFinite(v) && v > 0 && v < 5000),
  );
  const count = sideCount(m) ** 2;
  check(Array.isArray(m.chunks) && m.chunks.length === 17 * count);
  let at = 0;
  for (const [i, row] of m.chunks.entries()) {
    const limit = i < count ? ROOT_BYTES : CHILD_BYTES;
    check(
      tuple(row, 3) &&
        row[0] === at &&
        (m.version === 1
          ? row[1] === limit
          : Number.isSafeInteger(row[1]) && row[1] > 0 && row[1] <= limit + 1024) &&
        Number.isInteger(row[2]) &&
        row[2] >>> 0 === row[2],
    );
    at += row[1];
  }
  const copy = m.inland && reference ? await reference() : null;
  at = await checkDirectory(header, m, at);
  at = await checkSite(header, m, at, copy);
  check(at + 12 + size === file.size);
  return {m, file, start: 12 + size, copy};
}
export function localSurvey(m) {
  // Only the matching Flyby bake can extend the low-altitude envelope.
  return (
    m.scale === 1 / 32 &&
    m.offset === -64 &&
    ((m.version === 1 && m.chunks[0][2] === 1132895844 && m.rect.join() === '1000,2000,8000') ||
      (m.version === 2 &&
        m.rect.join() === '1000,4000,24000' &&
        [
          3538210856, 3926911588, 2021643301, 3698572962, 3701216953, 2469024355, 2130057898, 2881653812, 434127549,
        ].every((sum, i) => m.chunks[i][2] === sum))) &&
    m.origin.join() === '42.53075413376,3.08508081656' &&
    m.radii.join() === '6387900,6364200'
  );
}
export const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
export function frameFor(m) {
  const up = direction(...m.origin),
    east = eastAt(up),
    north = northAt(up);
  const [x, z, width] = m.rect;
  const u = (n) => (n.dot(east) * m.radii[0] - x) / width;
  const v = (n) => (-n.dot(north) * m.radii[1] - z) / width;
  return {up, east, north, u, v, width};
}
export function surfacePack(m, h, siteData) {
  const core = m.horizon ? horizonField(m.horizon) : siteData ? localField(m.inland, siteData) : null;
  const frame = frameFor(m),
    local = localSurvey(m);
  const n = cells(m),
    edgeFade = edgeWidth(m);
  function apply(u, v, base) {
    const edge = Math.min(u, v, 1 - u, 1 - v);
    if (edge <= 0) return base;
    const x = Math.max(0, Math.min(n - 1.000001, u * n - 0.5)),
      y = Math.max(0, Math.min(n - 1.000001, v * n - 0.5));
    const a = Math.floor(x),
      b = Math.floor(y),
      k = a + n * b;
    const row = (i) => h[i] + (h[i + 1] - h[i]) * (x - a);
    const land = (row(k) * (1 - y + b) + row(k + n) * (y - b)) * m.scale + m.offset;
    const keepBay = local
      ? smooth(
          (Math.max(Math.abs(u * m.rect[2] + m.rect[0]), Math.abs(v * m.rect[2] + m.rect[1] - 1000)) - 4000) / 360,
        )
      : 1;
    return base + (land - base) * smooth(edge / edgeFade) * keepBay;
  }
  function sample(n, km) {
    if (n.dot(frame.up) < 0.9998) return km;
    const parent = Math.max(0, apply(frame.u(n), frame.v(n), km * 1000)) * 0.001;
    return core ? core.sample(n, parent) : parent;
  }
  return {m, h, core, local, frame, sample, apply};
}
