import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {build} from 'esbuild';

const require = createRequire(import.meta.url);
const dir = 'bench/rocks/study';
const entry = '<script type="module" src="./main.js"></script>';
const html = await readFile(dir + '/index.html', 'utf8');
if (!html.includes(entry)) throw Error('Missing study entry point');
const result = await build({entryPoints: [dir + '/main.js'], bundle: true, minify: true, format: 'esm', write: false});
const code = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const notices = await Promise.all(['LICENSE', resolve(require.resolve('three'), '../../LICENSE')].map(path => readFile(path, 'utf8')));
const page = html.replace(entry, () => '<script type="module">' + code + '</script>');
await mkdir('dist', {recursive: true});
await writeFile('dist/Stone-R01.html', page + '\n<!--\n' + notices.join('\n').replaceAll('--', '—') + '\n-->\n');
