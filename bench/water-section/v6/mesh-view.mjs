// Orthographic CPU triangle rasterizer for the offline Canvas bench.
// Supports the Creator eye atlas, vertex tints, instanced meshes and normals.
export function meshView(){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
 let pixels,zbuf,cache=new WeakMap(),triangles=0
 function paint(dst,rig,root,screen,scale,water){
  const w=Math.min(1200,Math.ceil(dst.canvas.width)),h=Math.min(900,Math.ceil(dst.canvas.height))
  const transform=dst.getTransform(),sx=w/dst.canvas.width*transform.a,sy=h/dst.canvas.height*transform.d
  if(canvas.width!==w||canvas.height!==h||!pixels){
   canvas.width=w;canvas.height=h
   pixels=ctx.createImageData(w,h);zbuf=new Float32Array(w*h)
  }
  pixels.data.fill(0);zbuf.fill(-Infinity);triangles=0
  const [ox,oy]=screen(0,0),rgba=pixels.data
  const sky=screen(0,water)[1]*sy
  const T=rig.T,m=new T.Matrix4(),local=new T.Matrix4(),normal=new T.Matrix3(),vec=new T.Vector3()
  root.traverseVisible(o=>{
   if(!o.isMesh||o.material.visible===false)return
   const geo=o.geometry,att=geo.attributes,pos=att.position,idx=geo.index?.array
   let item=cache.get(geo)
   if(!item||item.capacity<pos.count){
    item={capacity:pos.count,buf:new Float32Array(pos.count*6)}
    cache.set(geo,item)
   }
   const v=item.buf,col=o.material.color,tex=o.material.map?.image
   if(tex&&!item.texture)item.texture=tex.getContext('2d').getImageData(0,0,tex.width,tex.height).data
   const rgb=col.clone().convertLinearToSRGB()
   for(let inst=0;inst<(o.isInstancedMesh?o.count:1);inst++){
    if(o.isInstancedMesh){o.getMatrixAt(inst,local);m.multiplyMatrices(o.matrixWorld,local)}
    else m.copy(o.matrixWorld)
    normal.getNormalMatrix(m)
    for(let i=0,k=0;i<pos.count;i++,k+=6){
     vec.fromBufferAttribute(pos,i).applyMatrix4(m)
     v[k]=(ox+scale*vec.x)*sx;v[k+1]=(oy-scale*vec.y)*sy;v[k+2]=vec.z
     let light=.95
     if(att.normal){
      vec.fromBufferAttribute(att.normal,i).applyNormalMatrix(normal)
      const l=-.36*vec.x+.63*vec.y+.67*vec.z
      light=.59+.51*Math.max(0,l)+.19*Math.pow(Math.max(0,l),12)
     }
     for(let c=0;c<3;c++){
      const tint=att.color?Math.sqrt(Math.max(0,att.color.array[i*att.color.itemSize+c])):1
      v[k+3+c]=255*(c===0?rgb.r:c===1?rgb.g:rgb.b)*tint*light
     }
    }
    const start=geo.drawRange.start,end=Math.min(idx?idx.length:pos.count,start+geo.drawRange.count)
    for(let i=start;i+2<end;i+=3){
     const a=6*(idx?idx[i]:i),b=6*(idx?idx[i+1]:i+1),c=6*(idx?idx[i+2]:i+2)
     const x=v[a],y=v[a+1],bx=v[b]-x,by=v[b+1]-y,cx=v[c]-x,cy=v[c+1]-y
     const det=bx*cy-cx*by
     if(Math.abs(det)<.001)continue
     const l=Math.max(0,Math.floor(Math.min(x,v[b],v[c]))),r=Math.min(w-1,Math.ceil(Math.max(x,v[b],v[c])))
     const t=Math.max(0,Math.floor(Math.min(y,v[b+1],v[c+1]))),bot=Math.min(h-1,Math.ceil(Math.max(y,v[b+1],v[c+1])))
     triangles++
     for(let j=t;j<=bot;j++)for(let q=l;q<=r;q++){
      const u=((q+.5-x)*cy-(j+.5-y)*cx)/det,s=((j+.5-y)*bx-(q+.5-x)*by)/det,p=1-u-s
      if(p<0||u<0||s<0)continue
      const k=j*w+q,z=p*v[a+2]+u*v[b+2]+s*v[c+2]
      if(z<=zbuf[k])continue
      zbuf[k]=z
      let tx=0
      if(tex){
       const uv=att.uv.array
       const U=p*uv[a/3]+u*uv[b/3]+s*uv[c/3],V=p*uv[a/3+1]+u*uv[b/3+1]+s*uv[c/3+1]
       tx=4*(Math.min(tex.width-1,Math.floor(U*tex.width))+tex.width*Math.min(tex.height-1,Math.floor((1-V)*tex.height)))
      }
      for(let d=0;d<3;d++){
       let value=(p*v[a+3+d]+u*v[b+3+d]+s*v[c+3+d])*(tex?item.texture[tx+d]/255:1)
       if(j>sky)value=.72*value+(d===0?3:d===1?40:67)
       rgba[4*k+d]=value
      }
      rgba[4*k+3]=255
     }
    }
   }
  })
  ctx.putImageData(pixels,0,0);dst.drawImage(canvas,0,0,w/sx,h/sy)
  return triangles
 }
 return paint
}
