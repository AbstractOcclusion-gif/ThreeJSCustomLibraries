import {readSite} from '../inland/decode.js';
import {decodeChunk} from './decode.js';
self.onmessage = async ({data: {pack, id, token}}) => {
  try {
    const io = {downloaded: 0, reused: 0};
    const result = await decodeChunk(pack, id, io);
    if (!id && pack.m.inland) result.site = await readSite(pack, io);
    const transfer = [...Object.values(result), ...Object.values(result.site ?? {})]
      .filter(ArrayBuffer.isView)
      .map((a) => a.buffer);
    if (result.site) transfer.push(result.site.photo);
    self.postMessage({id, token, result, io}, transfer);
  } catch (e) {
    self.postMessage({id, token, error: e.message});
  }
};
