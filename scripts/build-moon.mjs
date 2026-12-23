// One offline HTML file of bench/demo-moon: code, styles and the baked Moon.
import {build} from 'esbuild';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
const bench = 'bench/demo-moon';
const UFO = 'private-assets/flyby/bob_lazar_ufo.glb';
const TYPES = {glb: 'model/gltf-binary', svg: 'image/svg+xml', png: 'image/png'};
const embed = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`;
const read = (p) => readFileSync(p, 'utf8');
const bundle = (options) => build({format: 'esm', target: 'es2022', bundle: true, minify: true, write: false, ...options});
const result = await bundle({
  entryPoints: [bench + '/main.js'],
  outfile: 'moon.js',
  plugins: [
    {
      name: 'inline-worker',
      setup(b) {
        // Shared images are embedded. The UFO is private: it travels only in a file built where it is on hand.
        b.onLoad({filter: /demo-flyby\/fleet\.js$|src\/particles\/puff-config\.js$|demo-moon\/(whale|sky)\.js$/}, (args) => ({
          contents: read(args.path)
            .replace("'/flyby/bob_lazar_ufo.glb'", () => JSON.stringify(existsSync(UFO) ? embed(UFO, 'model/gltf-binary') : null))
            .replace(/new URL\('([^']+)', import\.meta\.url\)(?:\.href)?/g, (_, name) => JSON.stringify(embed(resolve(dirname(args.path), name), TYPES[name.split('.').pop()]))),
        }));
        b.onResolve({filter: /relief\.worker\.js\?worker&inline$/}, (args) => ({path: resolve(args.resolveDir, args.path.split('?')[0]), namespace: 'worker'}));
        b.onLoad({filter: /.*/, namespace: 'worker'}, async (args) => ({
          contents:
            'export default function makeWorker(){const url=URL.createObjectURL(new Blob([' +
            JSON.stringify((await bundle({entryPoints: [args.path]})).outputFiles[0].text) +
            "],{type:'text/javascript'}));const worker=new Worker(url);URL.revokeObjectURL(url);return worker}",
        }));
      },
    },
  ],
});
const output = (ext) => result.outputFiles.find((f) => f.path.endsWith(ext)).text;
const pack = readFileSync(bench + '/maps/moon.moonpack');
const start = 8 + pack.readUInt32LE(4),
  directory = JSON.parse(pack.subarray(8, start));
// Every piece gets its own tag, so the page only decodes what the view needs.
const tag = (name, bytes) => `<script type="application/octet-stream" data-moon="${name}">${bytes.toString('base64')}</script>`;
const ranges = [...directory.roots, ...directory.albedo, ...directory.tint, directory.earth, directory.soil, directory.rubble, ...Object.values(directory.groups)];
const data = tag('head', pack.subarray(0, start)) + ranges.map(([at, size]) => tag(at, pack.subarray(start + at, start + at + size))).join('');
const credits = ['LICENSE', 'node_modules/three/LICENSE', bench + '/maps/CREDITS.md'].map(read).join('\n').replaceAll('*/', '* /');
const html = read(bench + '/index.html')
  .replace('</head>', () => '<style>' + output('.css') + '</style></head>')
  .replace('<script type="module" src="./main.js"></script>', () => data + '<script type="module">\n/*\n' + credits + '\n*/\n' + output('.js').replaceAll('</script', '<\\/script') + '</script>');
if (html.includes('src="./main.js"')) throw Error('Offline build failed');
mkdirSync('dist', {recursive: true});
writeFileSync('dist/Moon-M04.1.html', html);
console.log('dist/Moon-M04.1.html', (html.length / 1e6).toFixed(1), 'MB', existsSync(UFO) ? 'with the UFO model' : 'with a stand-in UFO');
