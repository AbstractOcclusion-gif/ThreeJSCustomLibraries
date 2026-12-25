// Offline flight and live IGN client. The build itself uses local assets only.
import {RELEASE} from '../bench/demo-earth/release.js';
import {readSurvey} from './earth/surveys.mjs';
import {build} from 'esbuild';
import {zipSync} from 'three/addons/libs/fflate.module.js';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, resolve, extname} from 'node:path';
const privateFlight = process.argv.includes('--living');
const bench = 'bench/demo-earth';
const read = (p) => readFileSync(p, 'utf8');
const mime = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.svg':'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.earthpack': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.rgba': 'application/octet-stream',
  '.gz': 'application/octet-stream',
};
// Inline each shared image or heightfield exactly once, including Flyby URLs.
const paths = new Map(),
  assets = [];
function asset(path) {
  if (path.endsWith('/Horizon.earthpack')) return JSON.stringify('data:application/octet-stream;base64,');
  if (!paths.has(path)) {
    const mimeType = mime[extname(path)];
    if (!mimeType) throw Error('Missing media type for ' + path);
    paths.set(path, assets.length);
    assets.push('data:' + mimeType + ';base64,' + readFileSync(path).toString('base64'));
  }
  return '__earthMedia[' + paths.get(path) + ']';
}
const bundleWorker = async (path) =>
  (
    await build({
      entryPoints: [path],
      format: 'esm',
      bundle: true,
      target: 'es2022',
      write: false,
      minify: true,
    })
  ).outputFiles[0].text;
const result = await build({
  entryPoints: [bench + '/main.js'],
  outfile: 'earth.js',
  format: 'esm',
  target: 'es2022',
  write: false,
  bundle: true,
  minify: true,
  plugins: [
    {
      name: 'earth-maps',
      setup(b) {
        b.onResolve({filter: /(?:patch|decode|page|ign)\.worker\.js\?worker&inline$/}, (args) => ({
          path: resolve(args.resolveDir, args.path.split('?')[0]),
          namespace: 'worker',
        }));
        b.onLoad({filter: /.*/, namespace: 'worker'}, async (args) => ({
          contents:
            'export default function makeWorker(){const url=URL.createObjectURL(new Blob([' +
            JSON.stringify(await bundleWorker(args.path)) +
            "],{type:'text/javascript'})); const worker=new Worker(url); URL.revokeObjectURL(url);return worker}",
        }));
        b.onLoad({filter: /bundled-assets\.js$/}, (args) => {
          const files = [
            'cloud-base-64.rgba',
            'cloud-detail-32.rgba',
            'cirrus.png',
            'moon.png',
            'stars.png',
            'galaxy.png',
            'weather-map.png',
          ];
          const map = files
            .map((name) => JSON.stringify(name) + ':' + asset(resolve('assets/weather', name)))
            .join(',');
          return {
            contents: read(args.path).replace(
              /const file = .*?;/,
              'const file = name=>({' + map + '})[name];',
            ),
          };
        });
        if (privateFlight) b.onLoad({filter: /demo-flyby\/fleet\.js$/}, args=>({
          contents: read(args.path).replace(/['"](\/flyby\/[^'"]+\.glb)['"]/g, (_, name) => {
            const file = resolve('private-assets' + name);
            // The W05 jet and E35 Tomcat can be byte-identical. Keep a custom
            // replacement independent, otherwise share one embedded payload.
            const jet = resolve(bench, 'aviation/tomcat.glb');
            return asset(name.startsWith('/flyby/f-14_') && readFileSync(file).equals(readFileSync(jet)) ? jet : file);
          })
        }));
        b.onLoad({filter: /prefabs\.js$|puff-config\.js$|demo-(earth|flyby)\/.*\.js$/}, (args) => ({
          contents: read(args.path).replace(
            /new URL\('[^']*assets\/audio\/minor-ostinato\.mp3', import.meta.url\).href/g,
            (url) => privateFlight ? url : 'null',
          ).replace(
            /new URL\(\s*['"]([^'"]+)['"],\s*import.meta.url\s*,?\s*\)/g,
            (_, name) => 'new URL(' + asset(resolve(dirname(args.path), name)) + ')',
          ),
        }));
      },
    },
  ],
});
const output = (ext) => result.outputFiles.find((file) => file.path.endsWith(ext)).text;
// esbuild resolves independent modules concurrently. Canonicalize media
// order after bundling so a clean recovery reproduces the same HTML bytes.
const order = [...paths.keys()].sort().map((name) => paths.get(name));
const stableIndex = new Map(order.map((index, i) => [index, i]));
const code = output('.js').replace(/__earthMedia\[(\d+)\]/g, (_, key) => {
  if (!stableIndex.has(+key)) throw Error('Unknown Earth asset ' + key);
  return '__earthMedia[' + stableIndex.get(+key) + ']';
});
const credits =
  [
    'LICENSE',
    bench + '/horizon/vendor/LICENSE.txt',
    'node_modules/cannon-es/LICENSE',
    'node_modules/three/LICENSE','node_modules/@mapbox/vector-tile/LICENSE.txt','node_modules/@mapbox/point-geometry/LICENSE','node_modules/pbf/LICENSE',
    bench + '/vendor/nasa/README.md',
    bench + '/vendor/nasa/LICENSE',
    bench + '/maps/CREDITS.md',
    bench + '/forest/EZ-Tree-LICENSE.txt',
    'bench/demo-flyby/assets/COLLIOURE.md',
    ...(privateFlight ? ['bench/demo-flyby/assets/audio/README.md'] : []),
  ]
    .map(read)
    .join('\n') +
  '\nWind CC0 · Heavy gusts of wind · SamsterBirdies https://freesound.org/people/SamsterBirdies/sounds/565140/\nWaves CC0 · Short Sand Beach waves · ghosttropic https://freesound.org/people/ghosttropic/sounds/717145/';
// The root remains directly sliceable. Individual page strings are decoded only on demand.
function segmented(bytes) {
  const start = 12 + bytes.readUInt32LE(4);
  const pages = JSON.parse(bytes.subarray(12, start)).horizon.pages;
  const cuts = [0, ...pages.map((r) => start + r[0]), bytes.length];
  return cuts
    .slice(0, -1)
    .map(
      (a, i) =>
        '<script type="application/octet-stream" data-horizon="' +
        a +
        '" data-end="' +
        cuts[i + 1] +
        '">' +
        bytes.subarray(a, cuts[i + 1]).toString('base64') +
        '</script>',
    )
    .join('');
}
const allInOne = process.argv[2] === '--flight';
const landPack = allInOne
  ? readFileSync(resolve(process.argv[3], 'Thore-Horizon.earthpack'))
  : readSurvey('Horizon');
const page = read(bench + '/index.html');
const title = `Earth to Space · ${RELEASE}</title>`;
for (const marker of [title, '</head>', '</body>', '<script type="module" src="./main.js"></script>']) {
  if (page.split(marker).length !== 2) throw Error('Expected one Earth page marker: ' + marker);
}
const html = page
  .replace('</body>', () => segmented(landPack) + '</body>')
  .replace('</head>', () => '<style>' + output('.css') + '</style></head>')
  .replace(
    '<script type="module" src="./main.js"></script>',
    () =>
      '<script type="module">\n/*\n' +
      credits.replaceAll('*/', '* /') +
      '\n*/\n' +
      'const __earthMedia=' +
      JSON.stringify(order.map((index) => assets[index])) +
      ';\n' +
      code.replaceAll('</script', '<\\/script') +
      '</script>',
  );
if (html.includes('src="./main.js"') || !html.includes('base64,')) throw Error('Offline build failed');
mkdirSync('dist', {recursive: true});
const filename = privateFlight ? `Earth-${RELEASE}-Flight.html`
  : allInOne ? `Earth-to-Space-${RELEASE}-Flight.html` : `Earth-to-Space-${RELEASE}.html`;
writeFileSync(resolve('dist', filename), html);
// Optional tablet edition. Pico comes from the recovery archive.
const valley = {'Lacabarede.earthpack': readSurvey('Lacabarede')};
writeFileSync('dist/E14-Lacabarede.zip', zipSync(valley, {level: 0, mtime: new Date(2026, 11, 21)}));
if (process.argv[2] === '--tablet') {
  const folder = process.argv[3];
  if (!folder) throw Error('Pass the directory containing Pico.earthpack');
  const corridor = readFileSync(resolve(folder, 'Thore-Horizon.earthpack'));
  writeFileSync(
    'dist/E15-Thore.zip',
    zipSync({'Thore-Horizon.earthpack': corridor}, {level: 0, mtime: new Date(2026, 11, 21)}),
  );
  const files = {...valley, 'Costa-Brava.earthpack': readFileSync(bench + '/maps/Costa-Brava.earthpack')};
  const tags = ['Pico.earthpack'].map((name) => {
    const bytes = readFileSync(resolve(folder, name));
    files[name] = bytes;
    return '<script type="application/octet-stream" data-survey>' + bytes.toString('base64') + '</script>';
  });
  const tablet = html
    .replace('</body>', () => tags.join('') + '</body>')
    .replace(title, `Earth to Space · ${RELEASE} Tablet</title>`);
  writeFileSync(`dist/Earth-to-Space-${RELEASE}-Tablet.html`, tablet);
  writeFileSync('dist/E14-Regions.zip', zipSync(files, {level: 0, mtime: new Date(2026, 11, 21)}));
}
