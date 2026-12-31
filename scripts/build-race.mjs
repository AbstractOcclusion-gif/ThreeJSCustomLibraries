// Build the race demo into one offline HTML file per level, to open on a tablet without a server:
//   node scripts/build-race.mjs [clouds] [valley]      (no level named: both)
// It follows the World Creator's offline build: the pinned Vite toolchain, the normal page entry, every asset inlined,
// no new dependency. A file holds one level; the other level and the cross-bench launcher are left out of it.
import {build} from 'vite';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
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

// Assets a level's pages name but never show: left out of its file, which would otherwise carry every terrain
// texture set and every tree of the bench. The valley is one biome: its six texture sets and its three kinds of tree.
const UNUSED = {
 clouds: /assets\/(terrain|trees|character|structures|island|diorama|fish)\//,
 valley: /assets\/terrain\/(?!leafy_grass|rock_wall_02|snow_02|brown_mud\/|mud_forest|dry_ground_rocks)|assets\/trees\/(pine|spruce|ez-spruce)|assets\/(character|structures|island|diorama|fish)\//,
};
// Assets swapped for a lighter one in a level's file: the valley's trees stand off the road, so the file carries only
// the far model of each kind and shows it at every distance.
const LIGHTER = {clouds: [], valley: [[/assets\/trees\/(ez-(?:oak|birch|bush))\.glb$/, 'assets/trees/$1-lod2.glb']]};
const ASSET_URL = /new URL\((['"])([^'"]+)\1,\s*import\.meta\.url\)(\.href)?/g;
const INLINED = '"data:', SHARED_FROM = 4096;   // how an asset inlined in the script starts, and the length (characters) from which a repeat is worth sharing
// The same asset named twice is inlined twice: every repeat becomes a reference to one copy.
function shareRepeats(code) {
 const seen = new Map(), shared = [];
 for (let at = code.indexOf(INLINED); at >= 0;) {
  const end = code.indexOf('"', at + 1), literal = code.slice(at, end + 1);
  if (literal.length >= SHARED_FROM) seen.set(literal, (seen.get(literal) ?? 0) + 1);
  at = code.indexOf(INLINED, end + 1);
 }
 for (const [literal, count] of seen) {
  if (count < 2) continue;
  const name = '__raceAsset' + shared.length;
  shared.push('var ' + name + '=' + literal + ';');
  code = code.split(literal).join(name);
 }
 return shared.join('') + code;
}

// The private race car, when it is there (private-assets/race/sportscar.glb): its file goes into the page in place of
// the address the dev server would serve it at. Without it the page falls back to the kit's free SUV.
const car = resolve(root, 'private-assets/race/sportscar.glb'), carLoader = resolve(bench, 'sportscar.js');
const CAR_ADDRESS = "import.meta.env.BASE_URL + 'race/sportscar.glb'";
const carData = existsSync(car) ? 'data:model/gltf-binary;base64,' + (await readFile(car)).toString('base64') : null;

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : LEVELS;
for (const id of wanted) {
 if (!LEVELS.includes(id)) throw Error('Unknown race level: ' + id);
 const others = LEVELS.filter(other => other !== id).map(other => resolve(bench, 'levels', other + '.js'));
 const unused = UNUSED[id];
 const oneLevel = {name: 'race-offline-one-level', enforce: 'pre',
  // A globbed asset (the terrain textures) arrives here as a module that exports its address.
  load(module) { if (/[?&]url\b/.test(module) && unused.test(module)) return 'export default "";'; },
  transform(code, module) {
   if (module === launcher) return {code: 'export {};', map: null};
   if (others.includes(module)) return {code: 'export const level = null;', map: null};
   if (module === carLoader && carData) {
    if (!code.includes(CAR_ADDRESS)) throw Error('The race car loader no longer names its model as the build expects');
    return {code: code.replace(CAR_ADDRESS, JSON.stringify(carData)), map: null};
   }
   if (module.includes('/node_modules/') || !code.includes('import.meta.url')) return null;
   const pruned = code.replace(ASSET_URL, (whole, quote, path, href = '') => {
    if (unused.test(path)) return '""';
    const lighter = LIGHTER[id].reduce((name, [from, to]) => name.replace(from, to), path);
    return lighter === path ? whole : 'new URL(' + quote + lighter + quote + ', import.meta.url)' + href;
   });
   return pruned === code ? null : {code: pruned, map: null};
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
  .replace(ENTRY, () => GUARD + '<script>' + shareRepeats(chunks[0].code).replace(/<\/script/gi, '<\\/script') + '</script>');
 const destination = resolve(root, 'dist/race-offline', 'Race-' + id + '.html');
 await mkdir(resolve(root, 'dist/race-offline'), {recursive: true});
 await writeFile(destination, html);
 console.log('Offline race, ' + id + ': ' + destination + ' (' + (Buffer.byteLength(html) / 1e6).toFixed(1) + ' MB)');
}
