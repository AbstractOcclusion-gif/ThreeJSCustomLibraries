// Test the actual offline page, including its authored JSON roundtrip.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createWorldDocument} from '../src/worldkit/document.js';
const require=createRequire(import.meta.url),{chromium}=require('playwright-core');
const html=resolve(process.argv[2]??'dist/world-creator-offline/World-Creator.html'),out=resolve(process.argv[3]??'dist/world-creator-browser');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1007,height:601},deviceScaleFactor:1,hasTouch:true,isMobile:true,acceptDownloads:true});
const errors=[],requests=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
const readStatus=()=>page.locator('#status').textContent();
const state=()=>page.evaluate(()=>({ready:document.body.dataset.ready,status:document.querySelector('#status')?.textContent,error:document.querySelector('#error')?.textContent,selection:document.querySelector('#objects')?.value}));
async function exportDoc(){
 const pending=page.waitForEvent('download');await page.locator('#save').click();const download=await pending;
 return JSON.parse(await readFile(await download.path(),'utf8'));
}
try{
 await page.goto(pathToFileURL(html).href,{waitUntil:'domcontentloaded',timeout:60000});
 await page.waitForFunction(()=>document.body.dataset.ready==='true'&&!document.querySelector('#error')?.textContent&&document.querySelector('#status')?.textContent.startsWith('EDIT'),{},{timeout:60000});
 const original=await exportDoc();assert.equal(original.id,'living-garden');assert(original.water.length>0);
 await page.locator('#play').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('SIMULATING'),{},{timeout:30000});
 await page.locator('#play').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('EDIT'));
 assert.deepEqual(await exportDoc(),original,'simulation must not mutate authored JSON');
 console.log('PASS offline startup, water simulation and export');
 // Explicit fixture: the bridge is at the camera centre, away from vegetation.
 const fixture={...createWorldDocument(),id:'editor-browser-fixture',terrain:[[-12,-1.5],[12,-1.5]],water:[],links:[],boundaries:[],digs:[],sculpt:[],appearance:{theme:'woodland',density:0,depth:1,foreground:false,textures:false},objects:[{id:'bridge-test',assetId:'structure.wood-bridge',position:[0,.5,0],params:{size:2,seed:1}}]};
 await page.locator('#file').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await page.waitForFunction(()=>document.querySelector('#objects').options.length===1&&document.querySelector('#objects').options[0].value==='bridge-test');
 assert.deepEqual(await exportDoc(),fixture);
 await page.locator('#tool').selectOption('select');
 await page.locator('#objects').selectOption('bridge-test');
 assert.equal(await page.locator('#canvas canvas').getAttribute('data-selected-asset'),'bridge-test');
 // The view targets world centre [0,.5,0]; the deck lies at that exact point.
 const c=await page.locator('#canvas canvas').boundingBox();assert(c);
 const x=c.x+c.width/2,y=c.y+c.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+55,y-8,{steps:5});await page.mouse.up();
 await page.waitForFunction(()=>Number(document.querySelector('#properties [data-key=p0]')?.value)>0,{},{timeout:30000});
 const moved=await exportDoc();assert(moved.objects[0].position[0]>0);assert.equal(moved.objects[0].position[2],0);
 await page.locator('#undo').click();assert.deepEqual(await exportDoc(),fixture);
 await page.locator('#redo').click();assert.deepEqual(await exportDoc(),moved);
 console.log('PASS import, selected object drag, depth preservation, undo and redo');
 await page.locator('#zoom-in').click();assert(Number(await page.locator('#zoom').inputValue())>1);
 await page.locator('#camera-home').click();assert.equal(Number(await page.locator('#zoom').inputValue()),1);
 await page.locator('#traverse').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('EXPLORING'),{},{timeout:30000});
 await page.locator('#traverse').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('EDIT'),{},{timeout:30000});
 console.log('PASS camera controls and Explore lifecycle');
 // A dry flat strip with the entire spawn region marked as mud.
 const environmentFixture={...fixture,objects:[],environment:{surface:'earth',windSpeed:4,windHeading:90},surfaceZones:[{id:'mud-test',kind:'surface',material:'mud',x:[-12,12]}]};
 await page.locator('#file').setInputFiles({name:'environment.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(environmentFixture))});
 await page.waitForFunction(()=>document.querySelector('#objects').options.length===1&&document.querySelector('#objects').options[0].value==='mud-test');
 assert.deepEqual(await exportDoc(),environmentFixture);
 await page.locator('#objects').selectOption('mud-test');
 await page.locator('#properties [data-key=material]').selectOption('ice');
 await page.locator('#apply').click();
 const ice=await exportDoc();assert.equal(ice.surfaceZones[0].material,'ice');
 await page.locator('#undo').click();assert.deepEqual(await exportDoc(),environmentFixture);
 await page.locator('#traverse').click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Mud · friction 0.65'),{},{timeout:45000});
 await page.locator('#traverse').click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('EDIT'),{},{timeout:30000});
 console.log('PASS authored physical surface, undo and actual terrain-contact material');
 await page.locator('#soft-ground-course').click();
 const course=await exportDoc();assert.equal(course.id,'soft-ground-course');assert.equal(course.surfaceZones.length,5);
 await page.locator('#traverse').click();
 await page.waitForFunction(()=>Number((document.querySelector('#status')?.textContent??'').match(/Tracks (\d+)/)?.[1])>0,{},{timeout:45000});
 await page.locator('#traverse').click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('EDIT'),{},{timeout:30000});
 assert.deepEqual(await exportDoc(),course,'runtime tracks must never mutate authored data');
 await page.screenshot({path:resolve(out,'soft-ground-tracks.png'),timeout:30000});
 await page.locator('#reset').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Tracks 0'),{},{timeout:30000});
 assert.deepEqual(await exportDoc(),course);
 console.log('PASS actual terrain contact creates track, export remains authored, reset clears tracks');
 await page.locator('#wind-speed').fill('12');await page.locator('#wind-heading').fill('0');
 await page.locator('#apply-environment').click();
 const windy=await exportDoc();assert.equal(windy.environment.windSpeed,12);assert.equal(windy.environment.windHeading,0);
 await page.locator('#traverse').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('EXPLORING'),{},{timeout:30000});
 await page.screenshot({path:resolve(out,'wind-and-tracks.png'),timeout:30000});
 await page.locator('#traverse').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('EDIT'),{},{timeout:30000});
 console.log('PASS authored wind controls and wind scene rendering');
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 await page.screenshot({path:resolve(out,'world-creator.png'),timeout:30000});
 console.log('PASS actual offline World Creator browser gate');
}catch(e){console.error('State',await state().catch(()=>null));console.error('Browser errors',errors,'External requests',requests);await page.screenshot({path:resolve(out,'failure.png'),timeout:10000}).catch(()=>{});throw e;}
finally{await browser.close();}
