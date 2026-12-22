import {decodePage} from './format.js';
self.onmessage = async ({data: {file, start, row, token, delay}}) => {
  try {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const data = await decodePage(file, start, row);
    self.postMessage({token, data}, [
      data.photo,
      ...Object.values(data)
        .filter(ArrayBuffer.isView)
        .map((a) => a.buffer),
    ]);
  } catch (error) {
    self.postMessage({token, error: error.message});
  }
};
