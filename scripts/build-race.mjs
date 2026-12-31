// Build the race demo into one offline HTML file per level, to open on a tablet without a server:
//   node scripts/build-race.mjs [clouds] [valley]      (no level named: both)
// It follows the World Creator's offline build: the pinned Vite toolchain, the normal page entry, every asset inlined,
// no new dependency. A file holds one level; the other level and the cross-bench launcher are left out of it.
import {build} from 'vite';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), bench = resolve(root, 'bench/demo-race');
const launcher = resolve(root, 'bench/ui-demo.js'), LEVELS = ['clouds', 'valley'];
const ENTRY = '<script type="module" src="./main.js"></script>';
// A file opened from storage has no console to read: what goes wrong is written on the page.
const GUARD = `<script>(function(){
 function report(message){var el=document.getElementById('error');if(el){el.hidden=false;el.textContent=message;}}
 window.addEventListener('error',function(e){if(e.message)report(e.message);});
 window.addEventListener('unhandledrejection',function(e){report(e.reason&&e.reason.message||String(e.reason));});
})();</script>`;

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : LEVELS;
for (const id of wanted) {
 if (!LEVELS.includes(id)) throw Error('Unknown race level: ' + id);
 const others = LEVELS.filter(other => other !== id).map(other => resolve(bench, 'levels', other + '.js'));
 const oneLevel = {name: 'race-offline-one-level', enforce: 'pre', transform(code, module) {
  if (module === launcher) return {code: 'export {};', map: null};
  if (others.includes(module)) return {code: 'export const level = null;', map: null};
 }};
 const result = await build({root, configFile: false, publicDir: false, logLevel: 'warn', plugins: [oneLevel],
  // The Jolt build that carries its WebAssembly inside its script: a file has nowhere to fetch it from.
  resolve: {alias: [{find: /^jolt-physics$/, replacement: 'jolt-physics/wasm-compat'}]},
  build: {write: false, target: 'es2022', minify: true, cssCodeSplit: false, modulePreload: false, assetsInlineLimit: () => true,
   lib: {entry: resolve(bench, 'main.js'), name: 'RaceDemo', formats: ['iife'], fileName: () => 'race.js'},
   rollupOptions: {output: {inlineDynamicImports: true}}}});
 const output = (Array.isArray(result) ? result : [result]).flatMap(part => part.output ?? []);
 const chunks = output.filter(part => part.type === 'chunk'), assets = output.filter(part => part.type === 'asset');
 if (chunks.length !== 1) throw Error('The race page did not bundle into one script');
 const loose = assets.filter(asset => !asset.fileName.endsWith('.css'));
 if (loose.length) throw Error('Assets left outside the file: ' + loose.map(asset => asset.fileName).join(', '));
 const css = assets.map(asset => typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source)).join('\n');
 const page = await readFile(resolve(bench, 'index.html'), 'utf8');
 if (page.split(ENTRY).length !== 2 || page.split('</head>').length !== 2) throw Error('Unexpected race page entry');
 const html = page.replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(ENTRY, () => GUARD + '<script>' + chunks[0].code.replace(/<\/script/gi, '<\\/script') + '</script>');
 const destination = resolve(root, 'dist/race-offline', 'Race-' + id + '.html');
 await mkdir(resolve(root, 'dist/race-offline'), {recursive: true});
 await writeFile(destination, html);
 console.log('Offline race, ' + id + ': ' + destination + ' (' + (Buffer.byteLength(html) / 1e6).toFixed(1) + ' MB)');
}
