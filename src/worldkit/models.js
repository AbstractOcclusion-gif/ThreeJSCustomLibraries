// Portable embedded GLB descriptors; documents remain independent of Three.js.
export const MODEL_LIMITS=Object.freeze({count:12,bytes:8*1024*1024,sessionBytes:32*1024*1024});
export function validateEmbeddedModels(models=[]){
  if(!Array.isArray(models)||models.length>MODEL_LIMITS.count)throw Error('Too many imported models');
  const ids=new Set();let bytes=0;
  for(const m of models){
    if(!m||typeof m.id!=='string'||!/^imported\.[a-z0-9-]{1,100}$/.test(m.id)||ids.has(m.id)||typeof m.label!=='string'||!m.label||m.label.length>120||typeof m.base64!=='string'||m.base64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(m.base64))throw Error('Invalid embedded GLB descriptor');
    ids.add(m.id);bytes+=m.base64.length/4*3-(m.base64.endsWith('==')?2:m.base64.endsWith('=')?1:0);
    if(bytes>MODEL_LIMITS.bytes)throw Error('Embedded models exceed 8 MiB');
  }
  return ids;
}
export function inspectGLB(buffer){
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<20||buffer.byteLength>MODEL_LIMITS.bytes)throw Error('Invalid GLB size');
  const v=new DataView(buffer);
  if(v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==buffer.byteLength)throw Error('Expected binary glTF 2.0');
  const length=v.getUint32(12,true);
  if(v.getUint32(16,true)!==0x4e4f534a||length>buffer.byteLength-20)throw Error('Invalid GLB JSON chunk');
  const j=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length)));
  // A portable model must not refer to an external URL or file.
  for(const item of [...(j.buffers??[]),...(j.images??[])])if(item.uri!==undefined&&!String(item.uri).startsWith('data:'))throw Error('GLB must embed its buffers and textures');
  if(j.skins?.length||j.animations?.length)throw Error('Only static GLB models are supported for now');
  if((j.extensionsRequired??[]).some(e=>['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'].includes(e)))throw Error('Compressed GLB requires an unsupported decoder');
  return j;
}
