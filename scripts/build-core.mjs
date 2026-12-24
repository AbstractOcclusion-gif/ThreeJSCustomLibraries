// One offline HTML file of bench/demo-core.
import {build} from 'esbuild';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
const bench = 'bench/demo-core', out = 'dist/Hollow-Moon-core.html';
const read = p => readFileSync(p, 'utf8');
const result = await build({entryPoints: [bench + '/main.js'], outfile: 'core.js', format: 'esm', target: 'es2022', bundle: true, minify: true, write: false});
const output = ext => result.outputFiles.find(f => f.path.endsWith(ext)).text;
const credits = ['LICENSE', 'node_modules/three/LICENSE'].map(read).join('\n').replaceAll('*/', '* /');
const html = read(bench + '/index.html')
  .replace('</head>', () => '<style>' + output('.css') + '</style></head>')
  .replace('<a href="../" target="_top">All modules ↗</a>', '')
  .replace('<script type="module" src="./main.js"></script>', () => '<script type="module">\n/*\n' + credits + '\n*/\n' + output('.js').replaceAll('</script', '<\\/script') + '</script>');
if (html.includes('src="./main.js"')) throw Error('Offline build failed');
mkdirSync('dist', {recursive: true});
writeFileSync(out, html);
console.log(out, (html.length / 1e6).toFixed(1), 'MB');
