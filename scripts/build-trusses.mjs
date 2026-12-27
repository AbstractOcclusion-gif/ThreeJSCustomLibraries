// One offline HTML file of bench/trusses, with the weather's sky textures inside.
import {build} from 'esbuild';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
const embed = (name, type) => `data:${type};base64,${readFileSync('assets/weather/' + name).toString('base64')}`;
const bench = 'bench/trusses', out = 'dist/Trusses.html', read = p => readFileSync(p, 'utf8');
const result = await build({entryPoints: [bench + '/main.js'], outfile: 'trusses.js', format: 'esm', target: 'es2022', bundle: true, minify: true, write: false,
  define: {'import.meta.env.BASE_URL': '"./"'},
  plugins: [{
    name: 'weather-textures',
    setup(b) {
      b.onLoad({filter: /bundled-assets\.js$/}, args => {
        const source = read(args.path), files = Object.fromEntries([...source.matchAll(/file\('([^']+)'\)/g)].map(([, name]) => [name, embed(name, name.endsWith('.png') ? 'image/png' : 'application/octet-stream')]));
        return {contents: source.replace(/const file = name => .*;/, () => `const urls=${JSON.stringify(files)};const file=name=>urls[name];`)};
      });
    },
  }],
});
const output = ext => result.outputFiles.find(f => f.path.endsWith(ext)).text;
const credits = ['LICENSE', 'node_modules/three/LICENSE', 'node_modules/cannon-es/LICENSE'].map(read).join('\n').replaceAll('*/', '* /');
const html = read(bench + '/index.html')
  .replace('</head>', () => '<style>' + output('.css') + '</style></head>')
  .replace('<a href="../" target="_top">All modules ↗</a>', '')
  .replace('<script type="module" src="./main.js"></script>', () => '<script type="module">\n/*\n' + credits + '\n*/\n' + output('.js').replaceAll('</script', '<\\/script') + '</script>');
if (html.includes('src="./main.js"') || !html.includes('base64,')) throw Error('Offline build failed');
mkdirSync('dist', {recursive: true});
writeFileSync(out, html);
console.log(out, (html.length / 1e6).toFixed(1), 'MB');
