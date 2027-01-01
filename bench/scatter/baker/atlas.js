import * as T from 'three';

// One atlas per template, reused across all instances. Leave a filtered
// texel on all edges. Expand the input triangles so the gutter samples
// extrapolate the original attributes, including leaf-local coordinates.
export function unwrap(source,size){
  // The rock's stage is per instance, never index it by triangle vertex.
  const input=new T.BufferGeometry();
  input.setIndex(source.index);
  for(const [name,attr] of Object.entries(source.attributes)){
    if(!attr.isInstancedBufferAttribute)input.setAttribute(name,attr);
  }
  const mesh=input.index?input.toNonIndexed():input.clone();
  for(const [name,attr] of Object.entries(source.attributes)){
    if(attr.isInstancedBufferAttribute)mesh.setAttribute(name,attr.clone());
  }
  const length=mesh.attributes.position.count,side=Math.ceil(Math.sqrt(length/6));
  const pad=1.5*side/size,scale=1-3*pad;
  if(scale<=0)throw RangeError('Atlas cells too small');
  const uv=new T.BufferAttribute(new Float32Array(length*2),2);
  const expanded=new T.BufferGeometry(),corners=new T.BufferAttribute(new Float32Array(length*2),2);
  for(let i=0;i<length;i++){
    // Opposite corners of each square hold two independent islands.
    const face=Math.floor(i/3),cell=face>>1,flip=face&1,x=cell%side+flip,y=Math.floor(cell/side)+flip;
    const sign=flip?-1:1;
    const u=+(i%3===1),v=+(i%3===2);
    corners.setXY(i,(x+sign*u)/side,(y+sign*v)/side);
    uv.setXY(i,(x+sign*(pad+scale*u))/side,(y+sign*(pad+scale*v))/side);
  }
  for(const name of ['position','color','surface']){
    const attr=mesh.getAttribute(name);
    if(!attr)continue;
    const a=attr.array,b=attr.clone();
    for(let i=0;i<a.length;i+=9)for(let k=i;k<i+3;k++){
      const delta=pad*(a[k]+a[k+3]+a[k+6]);
      for(let j=k;j<=k+6;j+=3)b.array[j]=(a[j]-delta)/scale;
    }
    expanded.setAttribute(name,b);
  }
  expanded.setAttribute('uv',corners);
  mesh.setAttribute('uv',uv);
  return {mesh,expanded};
}

// Bake to RGBA8 without readback. The renderer and frame loop stay with
// Studio. Mesh atlases avoid cross-island mips, terrain can use the full chain.
export function renderMap(renderer,size,geometry,shader,mips,count=1){
  const target=new T.WebGLRenderTarget(size,size,{count,depthBuffer:false,generateMipmaps:mips,
    minFilter:mips?T.LinearMipmapLinearFilter:T.LinearFilter});
  const material=new T.ShaderMaterial({...shader,side:T.DoubleSide,depthTest:false,depthWrite:false});
  const quad=new T.Mesh(geometry,material);
  quad.frustumCulled=false;
  const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace?.(),level=renderer.getActiveMipmapLevel?.();
  try{
    renderer.setRenderTarget(target);
    renderer.render(quad,new T.Camera());
  }catch(error){target.dispose();throw error}
  finally{renderer.setRenderTarget(previous,face,level);material.dispose();geometry.dispose()}
  return target;
}
export const project='gl_Position=vec4(uv*2.-1.,0.,1.);';
