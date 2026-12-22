// The two largest local surveys travel in two parts each. Keep the original
// ETS2 bytes (including the verified page directory) intact for all consumers.
import {createHash} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync, linkSync, unlinkSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const directory = fileURLToPath(new URL('../../bench/demo-earth/maps/', import.meta.url));
const checksums = {
  Horizon: '5bd60a633e1ebc6d9d85dfb6090657e0209d7f2f80be0b7477c2b620bd846914',
  Lacabarede: 'fd06c61dac702fd018898e60192206267b9f86b6025149712f009e198b2a5277',
};
const digest = data => createHash('sha256').update(data).digest('hex');

export function readSurvey(name) {
  if (!Object.hasOwn(checksums, name)) throw Error('Unknown Earth survey');
  const path = resolve(directory, name + '.earthpack');
  const data = Buffer.concat([readFileSync(path + '.1'), readFileSync(path + '.2')]);
  if (digest(data) !== checksums[name]) throw Error('Corrupt survey parts for ' + name);
  return data;
}

// Vite and the Python inspection tools expect a single file. Do not replace
// an existing local bake. Concurrent starts can only see complete files.
export function assembleSurvey(name) {
  if (!Object.hasOwn(checksums, name)) throw Error('Unknown Earth survey');
  const path = resolve(directory, name + '.earthpack');
  if (!existsSync(path)) {
    const tmp = path + '.' + process.pid + '.tmp';
    const data = readSurvey(name);
    writeFileSync(tmp, data, {flag: 'wx'});
    try {
      linkSync(tmp, path);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    } finally {
      unlinkSync(tmp);
    }
  }
  if (digest(readFileSync(path)) !== checksums[name])
    throw Error('Local survey differs. Move it aside before reassembling ' + path);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const name of Object.keys(checksums)) assembleSurvey(name);
}
