import {address} from './projection.js';
import {surface} from './elevations.js';
import {buildPatch} from './patch.js';
import {surfacePack} from '../survey/format.js';
let sample, pack;
const height = (n) => (pack ? pack.sample(n, sample(n)) : sample(n));
self.onmessage = ({data}) => {
  if (data.init) {
    sample = surface(data.init);
    self.postMessage({ready: true});
    return;
  }
  if ('survey' in data) {
    pack = data.survey ? surfacePack(data.survey.m, data.survey.h, data.survey.core) : null;
    return;
  }
  const {id, f, z, x, y, epoch} = data;
  const start = performance.now();
  const buffer = buildPatch(address(f, z, x, y), height);
  self.postMessage({id, epoch, buffer, work: performance.now() - start}, [buffer.buffer]);
};
