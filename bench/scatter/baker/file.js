import * as T from 'three';
import {assertPreset,presetFile} from '../../../src/core/presets.js';
import {makeAsset,SIZES,MAPS,MAX_VERTICES,mapBytes} from './runtime.js';

const SCHEMA='three-kit/baked-asset',VERSION=1,HEADER=4096;
const attributes={position:3,normal:3,uv:2};
const stride=Object.values(attributes).reduce((a,b)=>a+b,0)*Float32Array.BYTES_PER_ELEMENT;
export const MAX_BYTES=HEADER+stride*MAX_VERTICES+mapBytes(SIZES.at(-1));

// One fixed, aligned UTF-8 header, float attributes, then raw RGBA8 maps.
// Readback happens on explicit export only. Re-exporting a file uses its CPU bytes.
export async function writeAsset(renderer,asset,preset){
  const {geometry,target,images}=asset;
  const count=geometry.attributes.position.count,size=target?.width??images[0].image.width;
  const rock=preset.recipe.source==='rocks';
  const header=new Uint8Array(HEADER);
  const bytes=new TextEncoder().encode(JSON.stringify(presetFile(SCHEMA,VERSION,{count,size,rock,preset})));
  if(bytes.length>=HEADER)throw Error('Asset header too large');
  header.set(bytes);
  const arrays=Object.keys(attributes).map(k=>geometry.attributes[k].array);
  const maps=images?images.map(t=>t.image.data):await Promise.all(target.textures.map((_,i)=>{
    const data=new Uint8Array(size*size*4);
    return renderer.readRenderTargetPixelsAsync(target,0,0,size,size,data,undefined,i);
  }));
  return new Blob([header,...arrays,...maps],{type:'application/octet-stream'});
}

// Runtime-only path. No code, URLs, image decoders or procedural generators
// are resolved from a file. Validate all offsets before constructing a mesh.
export function readAsset(buffer){
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<HEADER||buffer.byteLength>MAX_BYTES)throw Error('Invalid asset length');
  const header=new Uint8Array(buffer,0,HEADER),end=header.indexOf(0);
  if(end<0)throw Error('Unterminated header');
  const data=JSON.parse(new TextDecoder().decode(header.subarray(0,end)));
  const {count,size,rock,preset}=assertPreset(data,SCHEMA,VERSION);
  if(!Number.isInteger(count)||count<=0||count>MAX_VERTICES||count%3||!SIZES.includes(size)||
    typeof rock!=='boolean'||preset?.family!=='baker'||rock!==(preset.recipe?.source==='rocks')||
    buffer.byteLength!==HEADER+count*stride+mapBytes(size))throw Error('Invalid asset layout');
  let offset=HEADER;
  const geometry=new T.BufferGeometry();
  for(const [name,n] of Object.entries(attributes)){
    const array=new Float32Array(buffer,offset,count*n);
    const low=name==='uv'?0:name==='normal'?-1.001:-16,high=name==='uv'?1:-low;
    for(const value of array)if(!(value>=low&&value<=high))throw Error('Invalid '+name);
    geometry.setAttribute(name,new T.BufferAttribute(array,n));
    offset+=array.byteLength;
  }
  geometry.computeBoundingBox();
  if(geometry.boundingBox.getSize(new T.Vector3()).length()<.0001)throw Error('Empty mesh');
  const images=Array.from({length:MAPS},()=>{
    const pixels=new Uint8Array(buffer,offset,size*size*4);
    offset+=pixels.byteLength;
    const texture=new T.DataTexture(pixels,size,size);
    texture.minFilter=texture.magFilter=T.LinearFilter;
    texture.needsUpdate=true;
    return texture;
  });
  const asset=makeAsset(geometry,images,rock,()=>images.forEach(t=>t.dispose()));
  return {asset:Object.assign(asset,{images}),preset};
}
