// Reads the baked file: one download from the repository, or segments embedded by scripts/build-moon.mjs.
const HEAD = 8;
async function decodeBase64(text) {
  return new Uint8Array(await (await fetch('data:application/octet-stream;base64,' + text)).arrayBuffer());
}
function directoryOf(bytes) {
  if (new TextDecoder().decode(bytes.subarray(0, 4)) !== 'MOON') throw Error('This is not a Moon data file');
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  return {length: HEAD + length, directory: JSON.parse(new TextDecoder().decode(bytes.subarray(HEAD, HEAD + length)))};
}
export async function openPack(url) {
  const scripts = document.querySelectorAll('script[data-moon]');
  if (!scripts.length) {
    const response = await fetch(url);
    if (!response.ok) throw Error('Cannot read the Moon data (' + response.status + ')');
    const bytes = new Uint8Array(await response.arrayBuffer()),
      {length, directory} = directoryOf(bytes);
    return {directory, total: bytes.length, read: async ([at, size]) => bytes.slice(length + at, length + at + size)};
  }
  const segments = new Map(Array.from(scripts, (s) => [s.dataset.moon, s]));
  const {directory} = directoryOf(await decodeBase64(segments.get('head').textContent));
  let total = 0;
  for (const s of scripts) total += s.textContent.length * 0.75;
  return {directory, total, read: ([at]) => decodeBase64(segments.get(String(at)).textContent)};
}
