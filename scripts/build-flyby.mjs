// Bundle the same bench entry into one offline tablet file using Vite's esbuild dependency.
import {build} from 'esbuild';
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, resolve, extname} from 'node:path';
const bench = 'bench/demo-flyby';
const text = (path) => readFileSync(path, 'utf8');
const mime = {'.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.png': 'image/png', '.webp': 'image/webp'};
const embed = (path) =>
  'data:' + (mime[extname(path)] ?? 'application/octet-stream') + ';base64,' + readFileSync(path).toString('base64');
const result = await build({
  entryPoints: [bench + '/main.js'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  write: false,
  outfile: 'flyby.js',
  plugins: [
    {
      name: 'flyby-assets',
      setup(b) {
        b.onLoad({filter: /bundled-assets\.js$/}, (args) => {
          const source = text(args.path);
          const files = Object.fromEntries(
            [...source.matchAll(/file\('([^']+)'\)/g)].map(([, name]) => [name, embed('assets/weather/' + name)]),
          );
          return {
            contents: source.replace(
              /const file = name => .*;/,
              () => 'const urls=' + JSON.stringify(files) + ';const file=name=>urls[name];',
            ),
          };
        });
        b.onLoad({filter: /demo-flyby.*\.js$|\/cumulus\.js$/}, (args) => ({
          contents: text(args.path).replace(
            /new URL\(\s*['"]([^'"]+)['"],\s*import.meta.url\s*\)(?:\.href)?/g,
            (_, name) =>
              name.endsWith('/light.rgba.gz') ? 'null' : JSON.stringify(embed(resolve(dirname(args.path), name))),
          ),
        }));
      },
    },
  ],
});
const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text;
const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text;
const licenses = text('LICENSE') + text('node_modules/three/LICENSE');
const html = text(bench + '/index.html')
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(
    /<script type="module" src=".\/main.js"><\/script>/,
    () => '<script type="module">\n/*\n' + licenses + '*/\n' + js.replaceAll('</script', '<\\/script') + '</script>',
  );
if (!html.includes('base64,') || html.includes('src="./main.js"')) throw Error('Offline entry missing');
mkdirSync('dist', {recursive: true});
writeFileSync('dist/Rustborn-Flight-13.1.html', html);
