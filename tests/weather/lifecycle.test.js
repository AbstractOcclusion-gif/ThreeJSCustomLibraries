import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {loadCloudNoise,createCloudUniforms,createCloudLightUniforms} from '../../src/weather/three/cloud-density.js';
import {createCloudFlight,CLOUD_FLIGHT_QUALITY} from '../../src/weather/three/cloud-flight.js';
import {createCloudWeatherMap} from '../../src/weather/three/cloud-weather-map.js';
import {createCloudShadows} from '../../src/weather/three/cloud-shadows.js';
import {createPrecipitation} from '../../src/weather/three/precipitation.js';
import {resolveVisualConfig,DYNAMIC_SKY_DEFAULTS,SKY_FIELDS} from '../../src/weather/three/settings.js';

test('visual config exposes every active sky setting and validates changes before application',()=>{
 const fields=Object.assign({},...Object.values(SKY_FIELDS));assert.deepEqual(Object.keys(fields).sort(),Object.keys(DYNAMIC_SKY_DEFAULTS).sort());
 const initial=resolveVisualConfig({precipitation:{count:120,radius:45}});
 const next=resolveVisualConfig({sky:{turbidity:1},appearance:{hemiIntensity:2},precipitation:{count:240}},initial);
 assert.equal(next.precipitation.radius,45);assert.equal(next.precipitation.count,240);assert.equal(initial.precipitation.count,120);
 for(const bad of [{sky:{quality:'ultra'}},{sky:{captureInterval:0}},{appearance:{sunIntensity:-1}},{precipitation:{count:1.5}},{precipitation:true},{sky:null},{unknown:1}])assert.throws(()=>resolveVisualConfig(bad,initial));
 assert.equal(resolveVisualConfig({precipitation:false},initial).precipitation,false);
});

test('cloud shadow receivers compose with material hooks and restore them when detached',()=>{
 const cloudUniforms=createCloudUniforms(),shadows=createCloudShadows(cloudUniforms);
 const material=new THREE.MeshPhysicalMaterial();
 const originalCompile=shader=>{shader.uniforms.custom={value:1};};
 const originalKey=()=> 'custom-material';
 material.onBeforeCompile=originalCompile;
 material.customProgramCacheKey=originalKey;
 const detach=shadows.add(material);
 assert.equal(shadows.add(material),detach);
 assert.match(material.customProgramCacheKey(),/^custom-material\|light-slots:\[\["weather-cloud-shadows",/);
 const {vertexShader,fragmentShader}=THREE.ShaderLib.physical;
 const shader={uniforms:{},vertexShader,fragmentShader};
 material.onBeforeCompile(shader);
 assert.equal(shader.uniforms.custom.value,1);
 assert.equal(shader.uniforms.uCloudOffset,cloudUniforms.uCloudOffset);
 assert.match(shader.vertexShader,/vLightWorld =/);
 assert.match(shader.fragmentShader,/getDirectionalLightInfo\( directionalLight, directLight \);\s*\{[^\n]*\s*if \(uWeatherShadowStrength/);
 shadows.dispose();
 assert.equal(material.onBeforeCompile,originalCompile);
 assert.equal(material.customProgramCacheKey,originalKey);
 material.dispose();
});

test('noise volumes validate bytes and reject failed or cancelled loads',async()=>{
 const fetch=async url=>({ok:true,arrayBuffer:async()=>new ArrayBuffer((url.includes('base-64')?64:32)**3*4)});
 const textures=await loadCloudNoise('https://example.invalid/',{fetch});
 assert.deepEqual(textures.map(t=>t.image.width),[64,32]);assert.notEqual(textures[0],textures[1]);textures.forEach(t=>t.dispose());
 await assert.rejects(loadCloudNoise('https://example.invalid/',{fetch:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(2)})}),/size/);
 const signal=AbortSignal.abort();await assert.rejects(loadCloudNoise('https://example.invalid/',{fetch,signal}),/aborted/);
});
test('offscreen weather map restores the caller render state, also on failure',()=>{
 const viewport = new THREE.Vector4(2, 3, 40, 50);
 const scissor = new THREE.Vector4(6, 7, 20, 30);
 const canvasViewport = new THREE.Vector4(0, 0, 800, 600);
 const canvasScissor = new THREE.Vector4(0, 0, 400, 300);
 const original = {viewport, scissor, scissorTest: true};
 for (const fail of [false, true]) {
  let target = original, face = 4, level = 2;
  const logicalViewport = canvasViewport.clone(), logicalScissor = canvasScissor.clone();
  const activeViewport = viewport.clone(), activeScissor = scissor.clone();
  let logicalScissorTest = false, activeScissorTest = true;
  const renderer = {
   getRenderTarget: () => target,
   getActiveCubeFace: () => face,
   getActiveMipmapLevel: () => level,
   getViewport: out => out.copy(logicalViewport),
   getScissor: out => out.copy(logicalScissor),
   getScissorTest: () => logicalScissorTest,
   setRenderTarget(next, nextFace = 0, nextLevel = 0) {
    target = next;
    face = nextFace;
    level = nextLevel;
    activeViewport.copy(target?.viewport ?? logicalViewport);
    activeScissor.copy(target?.scissor ?? logicalScissor);
    activeScissorTest = target?.scissorTest ?? logicalScissorTest;
   },
   setViewport(value) {
    logicalViewport.copy(value);
    activeViewport.copy(value);
   },
   setScissor(value) {
    logicalScissor.copy(value);
    activeScissor.copy(value);
   },
   setScissorTest(value) {
    logicalScissorTest = activeScissorTest = value;
   },
   render() {
    if (fail) throw Error('GPU failure');
   },
  };
  const uniforms = createCloudUniforms();
  if (fail) {
   assert.throws(() => createCloudWeatherMap(renderer, uniforms), /GPU failure/);
  } else {
   const map = createCloudWeatherMap(renderer, uniforms);
   assert.equal(uniforms.tCloudWeather.value, map.texture);
   map.dispose();
  }
  assert.equal(target, original);
  assert.equal(face, 4);
  assert.equal(level, 2);
  assert.deepEqual(activeViewport, viewport);
  assert.deepEqual(activeScissor, scissor);
  assert.equal(activeScissorTest, true);
  assert.deepEqual(logicalViewport, canvasViewport);
  assert.deepEqual(logicalScissor, canvasScissor);
  assert.equal(logicalScissorTest, false);
 }
});
test('precipitation is bounded, isolated and releases its scene nodes/resources',()=>{
 const group=new THREE.Group();assert.throws(()=>createPrecipitation(group,{radius:0}),/radius/);assert.equal(group.children.length,0);
 const rain=createPrecipitation(group,{count:100});const nodes=[...group.children];let disposed=0;
 for(const n of nodes){n.geometry.addEventListener('dispose',()=>disposed++);n.material.addEventListener('dispose',()=>disposed++);}
 rain.update(1,{windHeading:0,wind:6,rain:2,snow:.25},{daylight:1},new THREE.Vector3(2,3,4));
 assert.equal(rain.instanceCount,125);assert.equal(nodes[0].geometry.instanceCount,100);
 rain.dispose();assert.equal(group.children.length,0);assert.equal(disposed,4);
});

test('fly-through cloud layer draws at its quality share of the screen and rejects an unknown quality',()=>{
 const drawn=[];let target=null;
 const renderer={getDrawingBufferSize:out=>out.set(1001,500),setRenderTarget(next){target=next;},render(){drawn.push([target.width,target.height]);}};
 const sky={tDynamicSky:{value:null},tDynamicSkyPrev:{value:null},uDynamicSkyBlend:{value:1},uEnvI:{value:1}};
 const flight=createCloudFlight({cloudUniforms:createCloudUniforms(),lightUniforms:createCloudLightUniforms(new THREE.Color()),skyUniforms:sky,sunDirection:new THREE.Vector3(0,1,0)});
 const camera=new THREE.PerspectiveCamera();camera.updateMatrixWorld();
 const look={sunAbove:1,insideVisibility:150,insideExtinction:.026,insideSunlight:.08,smoothing:0};
 for(const [quality,tier] of Object.entries(CLOUD_FLIGHT_QUALITY)){
  flight.draw(renderer,camera,null,{...look,quality});
  const expected=[Math.round(1001*tier.share),Math.round(500*tier.share)];
  assert.deepEqual(drawn.at(-1),expected);assert.deepEqual(flight.size.toArray(),expected);
 }
 assert.deepEqual(Object.keys(CLOUD_FLIGHT_QUALITY),SKY_FIELDS['Capture & performance'].quality.options);
 assert.throws(()=>flight.draw(renderer,camera,null,{...look,quality:'ultra'}),/Unknown cloud quality/);
 // smoothing: the march, then its blend with the frames before, in a target of its own that the layer hands out
 const raw=flight.texture,before=drawn.length;
 flight.draw(renderer,camera,null,{...look,quality:'low',smoothing:.8});
 assert.equal(drawn.length,before+2);assert.notEqual(flight.texture,raw);
 const first=flight.texture;
 flight.draw(renderer,camera,null,{...look,quality:'low',smoothing:.8});
 assert.notEqual(flight.texture,first);assert.notEqual(flight.texture,raw);
 flight.draw(renderer,camera,null,{...look,quality:'low'});
 assert.equal(flight.texture,raw);
 flight.dispose();
});
