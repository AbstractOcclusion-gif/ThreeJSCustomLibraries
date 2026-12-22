// Packs are already gzip-compressed internally. The tablet ZIP uses STORE so
// that every child remains independently readable through Blob.slice.
const MAX_FILES = 8;
const nameOf = (bytes) => new TextDecoder().decode(bytes);
function valid(ok) {
  if (!ok) throw Error('Expected a stored survey ZIP');
}
async function view(file, start, length) {
  valid(start >= 0 && start + length <= file.size);
  return new DataView(await file.slice(start, start + length).arrayBuffer());
}

export async function expand(file) {
  if (!file || file.url) return [file];
  const signature = (await view(file, 0, 4)).getUint32(0, true);
  if (signature !== 0x04034b50) return [file];
  const end = await view(file, file.size - 22, 22);
  const count = end.getUint16(10, true);
  const size = end.getUint32(12, true);
  const offset = end.getUint32(16, true);
  valid(end.getUint32(0, true) === 0x06054b50 && !end.getUint32(4, true) && !end.getUint16(20, true));
  valid(count && count <= MAX_FILES && count === end.getUint16(8, true));
  valid(size <= 16384 && offset + size === file.size - 22);
  const dir = await view(file, offset, size);
  const parts = [];
  let at = 0,
    next = 0;
  for (let i = 0; i < count; i++) {
    const u16 = (n) => dir.getUint16(at + n, true);
    const u32 = (n) => dir.getUint32(at + n, true);
    const bytes = u32(20),
      len = u16(28);
    valid(u32(0) === 0x02014b50 && !(u16(8) & ~2048) && !u16(10) && !u16(34));
    valid(bytes === u32(24) && bytes >= 12 && bytes <= 80000000 && u32(42) === next);
    const name = nameOf(new Uint8Array(dir.buffer, at + 46, len));
    valid(/^[\w-]+\.earthpack$/i.test(name));
    const local = await view(file, next, 30 + len);
    valid(
      local.getUint32(0, true) === 0x04034b50 && local.getUint16(6, true) === u16(8) && !local.getUint16(8, true),
    );
    valid(
      local.getUint32(14, true) === u32(16) &&
        local.getUint32(18, true) === bytes &&
        local.getUint32(22, true) === bytes,
    );
    valid(local.getUint16(26, true) === len && nameOf(new Uint8Array(local.buffer, 30)) === name);
    const start = next + 30 + len + local.getUint16(28, true);
    next = start + bytes;
    valid(next <= offset);
    parts.push(file.slice(start, next));
    at += 46 + len + u16(30) + u16(32);
  }
  valid(next === offset && at === size);
  return parts;
}
