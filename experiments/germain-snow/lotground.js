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
 // A small wheel grid follows the car. Four broad strips reach the horizon.
 const T=oVA,geom=new ni(),Nside=128,R=7.5,n=Nside+1
 const pos=[],idx=[]
 for(let j=0;j<=Nside;j++)for(let i=0;i<=Nside;i++){
  pos.push(i*R*2/Nside-R,0,j*R*2/Nside-R)
  if(i<Nside&&j<Nside){const k=j*n+i;idx.push(k,k+n,k+1,k+n,k+n+1,k+1)}
 }
 for(const [x,z,u,v] of [[-R,-R,-R,R],[R,R,R,-R],[-R,R,R,R],[R,-R,-R,-R]]){
   const k=pos.length/3;pos.push(x,0,z,u,0,v,u*22,0,v*22,x*22,0,z*22)
   idx.push(k,k+2,k+1,k,k+3,k+2)
 }
 geom.setAttribute('position',new oo(new Float32Array(pos),3));geom.setIndex(idx)
 const uniforms={packMap:{value:atlas},litMap:{value:pass.lightMap},striping:{value:pass.paint},snowTex:{value:grain},asphaltMap:pave.u.stoneAlbedo,normalRoad:pave.u.stoneSlope,windows:{value:pass.shop},carFrame:pave.u.carFrame,lowLight:pave.u.lowLight,braking:pave.u.braking,isSnow:{value:1},wetness:pave.u.water,day:pass.lighting,gleam:{value:1},centre:{value:new V()}}
 const common=`
   uniform highp sampler2DArray packMap;
   uniform vec3 centre;
   uniform float isSnow;
   varying vec3 point;
   vec2 track(vec2 p){
     vec2 t=(p+4.)/7.9375,id=mod(floor(t),8.);
     return textureLod(packMap,vec3((fract(t)*127.+.5)/128.,id.x+id.y*8.),0.).rg*255.;
   }
 `
 const mat=new Zi({uniforms,side:ti,vertexShader:common+`
 void main(){
  point=(modelMatrix*vec4(position,1.)).xyz;
  float fall=1.-smoothstep(4.5,6.8,length(position.xz));
  point.y+=isSnow*fall*(track(point.xz).r-80.)*.001;
  gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
 }`,fragmentShader:common+`
 uniform sampler2D litMap,striping,snowTex,asphaltMap,normalRoad,windows;
 uniform float lowLight,braking,wetness,day,gleam;
 uniform mat4 carFrame;
 float sat(float x){return clamp(x,0.,1.);}
 void main(){
   vec2 p=point.xz;
   vec2 uv=p/vec2(102.4,76.8)+.5;
   vec3 eye=cameraPosition-point;
   float range=length(eye);
   vec3 dir=eye/range;
   vec2 tile=track(p);
   float fade=isSnow*(1.-smoothstep(19.,26.,distance(centre.xz,p)));
   float mm=mix(80.,tile.x,fade);
   float rut=1.-smoothstep(68.,80.,mm),ridge=smoothstep(80.,85.,mm);
   float side=abs((tile.g-128.)/126.);
   float pitch=(p.y+p.x*.72)*7.5-side*.8;
   float fine=(1.-smoothstep(.2,.62,fwidth(pitch)))*(1.-smoothstep(.10,.29,fwidth(side)));
   float tread=max(.72*(1.-smoothstep(.06,.18,abs(fract(pitch)-.5))),1.-smoothstep(.03,.11,min(abs(side-.24),abs(side-.60))))*fine*rut;
   vec3 marks=texture2D(striping,uv).rgb;
   vec2 pool=texture2D(litMap,uv).rg;
   vec2 st=p*.37;
   float snow=texture2D(snowTex,st).g;
   float mottling=texture2D(snowTex,p*.046+vec2(.23,.72)).r;
   float grit=dot(texture2D(asphaltMap,st).rgb,vec3(3.35));
   vec2 slope=texture2D(normalRoad,st).rg*2.-1.;
   float oil=texture2D(asphaltMap,vec2(p.x*.095+p.y*.022,p.y*.031)).r*12.;
   float stripe=abs(fract((p.x+.023*sin(p.y*.51))*.14)-.5);
   float furrow=1.-smoothstep(.016,.052,abs(stripe-.113));
   float pathWet=1.-smoothstep(.16,.43,stripe);
   float mixSnow=.505+.82*(snow-.43)+1.55*(mottling-.42)+.245*(grit-.91)-.50*pathWet-.34*furrow-.18*pool.r;
   float bays=sat(marks.b-marks.r);
   float cover=(1.-.86*bays)*isSnow*smoothstep(-.05,.60,mixSnow+.22*ridge-.47*rut);
   float wet=sat(.49+wetness*.6+.22*isSnow+.22*(oil-.76)-.22*abs(grit-1.));
   vec3 road=vec3(.029,.039,.061)*(.29+grit*.76);
   road=mix(road,vec3(.45,.5,.49)*(.42+.61*grit),marks.r);
   road=mix(road,vec3(.025,.31,.89),sat(marks.b-marks.r));
   vec3 ice=vec3(.48,.62,.83)*(.53+.81*snow+.17*grit+.18*ridge);
   vec3 albedo=mix(road,ice,cover);
   albedo=mix(albedo,vec3(.104,.153,.234)*(.72+snow*.83),rut*.8);
   albedo+=vec3(.16,.19,.225)*tread;
   vec3 local=(carFrame*vec4(point,1.)).xyz;
   float x=abs(local.x),z=local.z;
   float beams=smoothstep(1.7,3.8,z)*(1.-smoothstep(10.,34.,z))*exp(-pow(abs(x-.79)/(.68+max(0.,z)*.19),2.));
   float glow=exp(-pow(abs(x-.79)/.45,2.))*smoothstep(1.93,2.55,-z)*(1.-smoothstep(2.6,4.7,-z));
   vec3 illum=vec3(.143,.208,.38)+day*.39+pool.r*vec3(1.06,.665,.327);
   illum+=vec3(1.25,1.27,1.34)*beams*lowLight;
   vec3 color=albedo*illum;
   float fres=pow(max(0.,1.-dir.y),3.);
   float gloss=gleam*wet*(1.-cover*.95)*(.31+.69*fres);
   color+=vec3(.043,.085,.199)*gloss;
   if(gloss>.022){
     float f=(34.-p.y)/max(.001,-dir.z);
     vec2 hit=vec2(p.x-dir.x*f,dir.y*f)+slope*vec2(.52,2.45)+vec2(.08,1.34)*(grit-.97);
     float block=floor((hit.x+34.5)/13.8);
     float row=abs(block-2.)<.1?1.:(block==3.||block==0.?2.:0.);
     vec2 glass=vec2(1.-fract((hit.x+34.5)/13.8),(2.-row+clamp(hit.y/4.55,.02,.98))/3.);
     vec3 bounce=texture2DLodEXT(windows,glass,3.4).rgb;
     float front=smoothstep(.04,.26,-dir.z)*step(0.,f)*(1.-smoothstep(31.,35.,abs(hit.x)))*(1.-smoothstep(3.8,5.6,hit.y))*smoothstep(-2.,1.,hit.y);
     color+=gloss*front*(bounce*1.7+vec3(.22,.063,.003))*(.66+.3*grit);
     vec2 refl=p-dir.xz*7.1/max(.08,dir.y)+slope*vec2(.85,1.73);
     vec2 nearLamp=abs(refl)-vec2(9.02,10.6);
     color+=vec3(1.,.73,.46)*gloss*3.1/(1.+dot(nearLamp,nearLamp)*.44);
   }
   color+=vec3(1.,.018,.004)*glow*(.32+1.15*braking)*(.22+wet);
   color+=vec3(.37,.011,.002)*exp(-abs(x-.805)*5.5)*smoothstep(2.2,3.8,-z)*(1.-smoothstep(3.8,7.5,-z))*gloss*(.31+braking)*grit;
   color*=1.-pool.g*.87;
   float blueBay=step(-16.53,p.x)*step(p.x,-10.48)*step(11.37,p.y)*step(p.y,16.56);
   vec3 surfBlue=mix(vec3(.012,.103,.38),vec3(.58,.68,.84),smoothstep(.19,.89,marks.r));
   color=mix(color,surfBlue*(.63+.32*grit+.18*pool.r)+tread*.15,blueBay*.83);
   float outer=max(abs(p.x)-47.,abs(p.y)-35.);
   color=mix(color,vec3(.124,.192,.33)*(.54+snow*.73),smoothstep(.0,.65,outer));
   color=mix(color,vec3(.104,.168,.28),smoothstep(38.,98.,range)*.83);
   gl_FragColor=vec4(color,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`.replace('texture2DLodEXT','textureLod')})
 const mesh=new lr(geom,mat);mesh.frustumCulled=false;mesh.name='Snow lot';scene.add(mesh)
 function update(car,camera,level,s){
  stats.tiles=stats.upload=0;stats.triangles=idx.length/3
  const p=car.position
  mesh.position.set(Math.round(p.x*128/15)*15/128,pack.enabled?6.08:6,Math.round(p.z*128/15)*15/128)
  uniforms.centre.value.copy(p);uniforms.isSnow.value=pack.enabled?1:0;uniforms.gleam.value=pass.hills.group.visible?1:0
  if(pack.enabled)upload(p)
 }
 return {update,stats,dispose(){scene.remove(mesh);geom.dispose();mat.dispose();atlas.dispose()}}
}
