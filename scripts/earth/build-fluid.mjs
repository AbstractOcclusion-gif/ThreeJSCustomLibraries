// Build the optional 2D wind diagnostic directly from the demo's annual atlas.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {build} from 'esbuild';
import {makeJune} from '../../bench/demo-earth/weather/june.js';
import {moistureSeeds} from '../../bench/demo-earth/weather/year-flow.js';
import {YEAR_LAYERS} from '../../bench/demo-earth/weather/year.js';
import {direction} from '../../bench/demo-earth/navigation.js';

const root='bench/demo-earth/', tools='scripts/earth/';
globalThis.fetch=async url=>new Response(readFileSync(url));
const atlas=await makeJune();
atlas.update(Date.UTC(2025,0,1),0,{year:{day:0},up:direction(0,0),km:13600},true,false);
const image=atlas.uniforms.weatherCube.value.image;
const seeds=moistureSeeds(image.data,image.depth-YEAR_LAYERS);
const data=Buffer.concat(seeds.map(a=>Buffer.from(a.buffer))).toString('base64');
atlas.dispose();
const {outputFiles}=await build({
  entryPoints:[tools+'fluid-map.js'],bundle:true,minify:true,write:false,
  define:{MOISTURE_DATA:JSON.stringify(data)},
});
const land=readFileSync(root+'maps/earth_day_4096.jpg').toString('base64');
const html=readFileSync(tools+'fluid-map.html','utf8')
  .replace('MAP_IMAGE',land)
  .replace('/* BUNDLE */',()=>outputFiles[0].text)
  .replace('THREE_LICENSE',readFileSync('node_modules/three/LICENSE','utf8'));
mkdirSync('dist',{recursive:true});
writeFileSync('dist/Earth-E57.5-Fluid-Map.html',html);
