// One offline HTML file of bench/demo-sun.
import {build} from 'esbuild';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
const bench = 'bench/demo-sun', out = 'dist/Sun.html', read = path => readFileSync(path, 'utf8');
const result = await build({entryPoints: [bench + '/main.js'], outfile: 'sun.js', format: 'esm', target: 'es2022', bundle: true, minify: true, write: false});
const output = ext => result.outputFiles.find(file => file.path.endsWith(ext)).text;
const credits = ['LICENSE', 'node_modules/three/LICENSE'].map(read).join('\n').replaceAll('*/', '* /');
const html = read(bench + '/index.html')
  .replace('</head>', () => '<style>' + output('.css') + '</style></head>')
  .replace('<script type="module" src="./main.js"></script>', () => '<script type="module">\n/*\n' + credits + '\n*/\n' + output('.js').replaceAll('</script', '<\\/script') + '</script>');
if (html.includes('src="./main.js"')) throw Error('Offline build failed');
mkdirSync('dist', {recursive: true});
writeFileSync(out, html);
console.log(out, (html.length / 1e6).toFixed(1), 'MB');
