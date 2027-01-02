import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';

const require=createRequire(import.meta.url);
const dir='bench/scatter';
export async function buildScatter(file='dist/Scatter-S01.html',family='diorama',preset='',view=''){
  const entry='<script type="module" src="./main.js"></script>';
  const template=await readFile(dir+'/index.html','utf8');
  if(!template.includes(entry))throw Error('Missing Scatter Studio entry');
  const worker=await build({entryPoints:['bench/rocks/study/fall-worker.js'],bundle:true,minify:true,format:'iife',write:false});
  const previews={};
  for(const file of await readdir(dir+'/thumb')){
    if(!file.endsWith('.webp'))continue;
    const bytes=await readFile(dir+'/thumb/'+file);
    previews[file]='data:image/webp;base64,'+bytes.toString('base64');
  }
  const define={__ROCK_WORKER__:JSON.stringify(worker.outputFiles[0].text),__SCATTER_PREVIEWS__:JSON.stringify(previews)};
  const result=await build({define,entryPoints:[dir+'/main.js'],outdir:'dist',bundle:true,minify:true,format:'esm',write:false});
  const js=result.outputFiles.find(f=>f.path.endsWith('.js')).text.replace(/<\/script/gi,'<\\/script');
  const css=result.outputFiles.find(f=>f.path.endsWith('.css')).text;
  const paths=['LICENSE','src/vegetation/weedsjs/LICENSE',...['three','cannon-es'].map(name=>resolve(require.resolve(name),'../../LICENSE'))];
  const notices=await Promise.all(paths.map(path=>readFile(path,'utf8')));
  const html=template.replace('data-family=""','data-family="'+family+'" data-preset="'+preset+'" data-view="'+view+'"')
    .replace(entry,()=>'<style>'+css+'</style><script type="module">'+js+'</script>');
  await mkdir(resolve(file,'..'),{recursive:true});
  await writeFile(file,html+'\n<!--\n'+notices.join('\n').replaceAll('--','—')+'\n-->\n');
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.includes('--life'))await buildScatter('dist/Scatter-Living-Dandelion-L01.html','plants','dandelion','life');
  else if(process.argv.includes('--library'))await buildScatter('dist/Scatter-Library-D08.html','');
  else if(process.argv.includes('--birch'))await buildScatter('dist/Scatter-Birch-D07.html','trees','birch');
  else if(process.argv.includes('--bark'))await buildScatter('dist/Scatter-Bark-D06.html','trees','oak','fork');
  else if(process.argv.includes('--oak'))await buildScatter('dist/Scatter-Oak-D05.1.html','trees','oak');
  else if(process.argv.includes('--spruce'))await buildScatter('dist/Scatter-Green-Spruce-D04.html','trees','greenSpruce');
  else if(process.argv.includes('--cedar'))await buildScatter('dist/Scatter-Blue-Cedar-D03.html','trees');
  else if(process.argv.includes('--shallows'))await buildScatter('dist/Mediterranean-Shallows.html','diorama','shallows');
  else if(process.argv.includes('--baker'))await buildScatter('dist/Scatter-Baker-B02.html','baker');
  else if(process.argv.includes('--terrain'))await buildScatter('dist/Scatter-T01.html','terrain');
  else await buildScatter();
}
