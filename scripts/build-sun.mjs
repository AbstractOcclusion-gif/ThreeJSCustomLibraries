// One offline HTML file of bench/demo-sun.
import {build} from 'esbuild';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
const bench = 'bench/demo-sun', out = 'dist/Sun.html', read = path => readFileSync(path, 'utf8');
const UFO = 'private-assets/flyby/bob_lazar_ufo.glb';
// As in build-moon.mjs: the UFO is private, and travels only in a file built where it is on hand. Elsewhere the page flies its stand-in.
const craft = {name: 'ufo', setup(b) {
  b.onLoad({filter: /demo-flyby\/fleet\.js$/}, args => ({contents: read(args.path).replace("'/flyby/bob_lazar_ufo.glb'", () => JSON.stringify(existsSync(UFO) ? 'data:model/gltf-binary;base64,' + readFileSync(UFO).toString('base64') : null))}));
}};
const result = await build({entryPoints: [bench + '/main.js'], outfile: 'sun.js', format: 'esm', target: 'es2022', bundle: true, minify: true, write: false, plugins: [craft]});
const output = ext => result.outputFiles.find(file => file.path.endsWith(ext)).text;
const credits = ['LICENSE', 'node_modules/three/LICENSE'].map(read).join('\n').replaceAll('*/', '* /');
const html = read(bench + '/index.html')
  .replace('</head>', () => '<style>' + output('.css') + '</style></head>')
  .replace('<script type="module" src="./main.js"></script>', () => '<script type="module">\n/*\n' + credits + '\n*/\n' + output('.js').replaceAll('</script', '<\\/script') + '</script>');
if (html.includes('src="./main.js"')) throw Error('Offline build failed');
mkdirSync('dist', {recursive: true});
writeFileSync(out, html);
console.log(out, (html.length / 1e6).toFixed(1), 'MB');
