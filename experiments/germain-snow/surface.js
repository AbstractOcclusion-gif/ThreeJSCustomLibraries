function hXA(scene,pack,grain,pave,pass){
 const {road,route}=pass, stats={tiles:0,triangles:0,upload:0}
 const N=jr, span=L8,depth=Qc,origin=xl
 // An eight by eight toroidal cache. Only layers touched by the tyres need an upload.
 const side=8, pixels=N*N, data=new Uint8Array(pixels*2*side*side)
 const clean=new Uint8Array(2*pixels)
 for(let i=0;i<clean.length;i+=2){clean[i]=depth;clean[i+1]=128}
 for(let i=0;i<side*side;i++)data.set(clean,2*i*pixels)
 const atlas=new W6(data,N,N,side*side)
 atlas.format=Dj;atlas.minFilter=atlas.magFilter=Do;atlas.needsUpdate=true
 const live=Array.from({length:side*side},()=>({tile:null,ver:-1,ink:-1}))
 let initialized=false
 function upload(p){
   const X=Math.round((p.x+origin)/span),Z=Math.round((p.z+origin)/span)
   for(let z=Z-4;z<Z+4;z++)for(let x=X-4;x<X+4;x++){
     const slot=(z&7)*8+(x&7),old=live[slot],t=pack.tiles.get(dc(x,z))
     const tile=t?.tracked?t:null
     if(tile)stats.tiles++
     if(old.tile===tile&&(!tile||old.ver===tile.version&&old.ink===tile.ink))continue
     const start=slot*pixels*2
     if(!tile)data.set(clean,start)
     else{
       const a=tile.mm,b=tile.tread
       for(let n=0,k=start;n<pixels;n++,k+=2){data[k]=a[n];data[k+1]=b[n]||128}
     }
     old.tile=tile;old.ver=tile?.version;old.ink=tile?.ink
     if(initialized)atlas.addLayerUpdate(slot)
     stats.upload+=pixels*2
   }
   if(stats.upload)atlas.needsUpdate=true
   initialized=true
 }
 // The entire visible roadway, including its banks, is a single connected ribbon.
 // Every anchor and shoulder stays fixed when extra rows enter the wheel area.
 const cells=route.count,step=route.spacing, inner=4.02,across=88,lip=4,cols=1+across+2*lip
 const sub=12,radius=8,slots=2*radius+2,extra=sub-1
 const rows=cells+1+slots*extra
 const geom=new ni(),pos=new oo(new Float32Array(rows*cols*3),3).setUsage(Tc)
 const coord=new oo(new Float32Array(rows*cols*2),2).setUsage(Tc)
 const nor=new oo(new Float32Array(rows*cols*3),3).setUsage(Tc)
 geom.setAttribute('position',pos);geom.setAttribute('normal',nor);geom.setAttribute('uv',coord)
 const profile=[5.55,4.92,4.53,4.25],heights=[-.51,-.14,.033,.077],slopes=[.65,.53,.2,-.12]
 const frames=Array.from({length:cells},(_,i)=>route.frame(i*step))
 function rowAt(row,i){
   const f=frames[i%cells],p=f.position,a=f.left,n=f.up
   for(let j=0;j<cols;j++){
     const k=row*cols+j,m=Math.min(j,cols-1-j),dir=j<cols/2?1:-1
     const u=m<lip?dir*profile[m]:inner*(1-2*(j-lip)/across)
     const drift=.016*Math.cos(i*2*Math.PI*41/cells+dir)+.012*Math.sin(i*2*Math.PI*19/cells)
     const height=m<lip?heights[m]+drift:0, slope=m<lip?slopes[m]*dir:0
     pos.setXYZ(k,p.x+a.x*u,p.y+a.y*u+height+.08,p.z+a.z*u)
     nor.setXYZ(k,n.x+slope*a.x,n.y+slope*a.y,n.z+slope*a.z)
     coord.setXY(k,u,i*step)
   }
 }
 for(let i=0;i<=cells;i++)rowAt(i,i)
 const owner=new Int32Array(slots).fill(-1)
 function refine(i,slot){
   const first=cells+1+slot*extra
   if(owner[slot]===i)return first
   owner[slot]=i
   for(const a of [pos,nor,coord]){
    const len=cols*a.itemSize,base=i*len,d=a.array
    for(let n=1;n<sub;n++){
      const target=(first+n-1)*len
      for(let j=0;j<len;j++)d[target+j]=d[base+j]+(d[base+len+j]-d[base+j])*(n/sub)
    }
    a.addUpdateRange(first*len,extra*len);a.needsUpdate=true
   }
   return first
 }
 const idx=new Uint32Array(6*(2*radius*sub*(cols-1)+cells*(2*lip+1)))
 geom.setIndex(new oo(idx,1).setUsage(Tc))
 let cursor=0,last=-1
 function join(A,B,fine){
   for(let j=0;j<cols-1;){
     const delta=!fine&&j===lip?across:1
     const a=A*cols+j,b=a+delta,c=B*cols+j,d=c+delta
     idx[cursor++]=a;idx[cursor++]=b;idx[cursor++]=c;idx[cursor++]=b;idx[cursor++]=d;idx[cursor++]=c
     j+=delta
   }
 }
 function updateStrip(s){
   const center=Math.round(s/step)
   if(center===last)return
   last=center;cursor=0
   for(let delta=-110;delta<110;delta++){
     const i=(center+delta+cells)%cells
     if(delta>=-radius&&delta<radius){
       const first=refine(i,((center+delta)%slots+slots)%slots)
       let a=i
       for(let j=0;j<extra;j++){join(a,first+j,true);a=first+j}
       join(a,i+1,true)
     }else join(i,i+1,false)
   }
   geom.index.clearUpdateRanges();geom.index.addUpdateRange(0,cursor)
   geom.index.needsUpdate=true;geom.setDrawRange(0,cursor)
 }
 const mat=new Eu({color:0xffffff}),focus={value:new V()}
 const library=`
    uniform highp sampler2DArray trackPack;
    uniform vec3 snowFocus;
    varying vec3 snowPoint;
    varying vec2 roadST;
    vec2 sampleProfile(vec2 point){
      vec2 t=(point+4.)/7.9375;
      vec2 tile=mod(floor(t),8.);
      vec2 uvSnow=(fract(t)*127.+.5)/128.;
      return textureLod(trackPack,vec3(uvSnow,tile.x+8.*tile.y),0.).rg*255.;
    }
 `
 mat.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,{trackPack:{value:atlas},snowFocus:focus,snowGrain:{value:grain},carFrame:pave.u.carFrame,lowLight:pave.u.lowLight,braking:pave.u.braking})
   shader.vertexShader=library+shader.vertexShader.replace('#include <begin_vertex>',`
    vec3 transformed=position;
    roadST=uv;
    float proximity=1.-smoothstep(6.5,10.,length(position.xz-snowFocus.xz));
    if(proximity>0. && abs(uv.x)<4.03)transformed.y+=(sampleProfile(position.xz).r-80.)*.001*proximity;
    snowPoint=transformed;
   `)
   shader.fragmentShader=library+`
    uniform sampler2D snowGrain;
    uniform mat4 carFrame;
    uniform float lowLight,braking;
   `+shader.fragmentShader.replace('#include <color_fragment>',`
    vec2 p=snowPoint.xz;
    float viewDist=length(p-snowFocus.xz);
    float fade=(1.-smoothstep(18.,26.,viewDist))*(1.-smoothstep(4.,4.22,abs(roadST.x)));
    vec2 sampleMM=sampleProfile(p);
    float mm=mix(80.,sampleMM.r,fade);
    float packedSnow=1.-smoothstep(68.,80.,mm);
    float side=abs((sampleMM.g-128.)/126.);
    float ridge=smoothstep(80.,85.,mm);
    float grain=dot(texture2D(snowGrain,p*.285).rgb,vec3(.333));
    float clods=texture2D(snowGrain,p*2.7).g;
    float pitch=roadST.y*7.7-side*.94;
    float detail=(1.-smoothstep(.2,.62,fwidth(pitch)))*(1.-smoothstep(.10,.29,fwidth(side)));
    float cut=1.-smoothstep(.06,.19,abs(fract(pitch)-.5));
    float rib=1.-smoothstep(.033,.115,min(abs(side-.24),abs(side-.60)));
    float tread=detail*max(rib,cut*.76)*smoothstep(.12,.8,packedSnow);
    float wall=smoothstep(.02,.47,packedSnow)*(1.-smoothstep(.5,.96,packedSnow));
    vec3 powder=mix(vec3(.74,.805,.89),vec3(.315,.41,.54),packedSnow);
    diffuseColor.rgb=powder*(.66+.48*grain+.14*(clods-.38)+ridge*(.28+clods*.26)-wall*.19+tread*.51);
    vec3 local=(carFrame*vec4(snowPoint,1.)).xyz;
    float x=abs(local.x),z=local.z;
    float beams=smoothstep(1.75,3.8,z)*(1.-smoothstep(10.,38.,z))*exp(-pow(abs(x-.79)/(.56+max(0.,z)*.185),2.));
    float glow=exp(-pow(abs(x-.79)/.45,2.))*smoothstep(1.95,2.5,-z)*(1.-smoothstep(2.5,4.2,-z));
    totalEmissiveRadiance+=lowLight*beams*diffuseColor.rgb*.61+vec3(.28,.018,.006)*glow*(.17+.8*braking);
   `)
 }
 mat.customProgramCacheKey=()=> 'meadow-bank-v2'
 const mesh=new lr(geom,mat)
 mesh.name='Snow ribbon';mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.userData.noMirror=true;scene.add(mesh)
 function update(car,camera,level,s){
  stats.tiles=stats.triangles=stats.upload=0;mesh.visible=pack.enabled
  for(let i=0;i<3;i++)road.group.children[i].visible=!pack.enabled
  if(!pack.enabled)return
  focus.value.copy(car.position)
  upload(car.position);updateStrip(s);stats.triangles=cursor/3
 }
 return {update,stats,dispose(){scene.remove(mesh);geom.dispose();mat.dispose();atlas.dispose()}}
}
