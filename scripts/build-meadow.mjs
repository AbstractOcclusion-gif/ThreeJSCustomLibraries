// Bundle the production bench entries for file:// playtests, including their original licence notices.
import {buildScatter} from './build-scatter.mjs';
import {build} from 'vite';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const destination = resolve(root, 'dist/meadow-offline');
const entry = '<script type="module" src="./main.js"></script>';
const license = (name, filename = 'LICENSE') => resolve(require.resolve(name), '../../', filename);
const notices = [resolve(root, 'LICENSE'), resolve(root, 'src/vegetation/weedsjs/LICENSE'), license('three')];

async function bundle(page, name, credits) {
  const folder = resolve(root, 'bench', page);
  const html = await readFile(resolve(folder, 'index.html'), 'utf8');
  if (html.split(entry).length !== 2) throw Error('Expected one main script in ' + page);
  const {output} = await build({
    root, configFile: false, publicDir: false, base: './', mode: 'turf-offline',
    // The tablet landscapes never request an authored comparison tree.
    plugins: [{name: 'skip-tree-comparisons', enforce: 'pre', load(id) {
      if (id === resolve(root, 'bench/vegetation/conifers.js'))
        return "export function loadTreeModels() { throw Error('Authored trees are unavailable offline'); }";
    }}],
    build: {write: false, target: 'esnext', cssCodeSplit: false,
      rollupOptions: {input: resolve(folder, 'main.js'), output: {inlineDynamicImports: true}}},
  });
  const chunks = output.filter(file => file.type === 'chunk');
  const assets = output.filter(file => file.type === 'asset');
  if (chunks.length !== 1 || chunks[0].imports.length || chunks[0].dynamicImports.length ||
      assets.some(file => !file.fileName.endsWith('.css'))) throw Error('External files remain for ' + page);
  const style = assets.map(asset => asset.source).join('\n');
  const script = chunks[0].code.replace(/<\/script/gi, '<\\/script');
  const licenses = await Promise.all(credits.map(file => readFile(file, 'utf8')));
  const result = html.replace(entry, () => '<style>' + style + '</style><script type="module">' + script + '</script>');
  await writeFile(resolve(destination, name), result + '\n<!--\n' + licenses.join('\n').replaceAll('--', '—') + '\n-->\n');
}

await mkdir(destination, {recursive: true});
if(process.argv.includes('--hedgerow')){
  await buildScatter(resolve(destination,'Hedgerow-B01.html'),'hedges');
}else{
  await buildScatter(resolve(destination,'Meadow-P03.html'),'plants');
  await bundle('vegetation', 'Turf-T02.html', [...notices, license('cannon-es'), license('lil-gui', 'LICENSE.md')]);
}
