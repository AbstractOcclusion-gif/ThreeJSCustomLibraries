// From WeedsJS 0.24.1 (6c603b4) by Max Liebscher, MIT licence (see LICENSE). https://github.com/maxliebscher/WeedsJS
// Changed: the tiles of a ring are drawn nearest first, and a tile behind a rise of the ground is left out (`horizon`, `hidden`).
// Blades can stand in clumps (`clumping`, `clumpSize`), their normals round across the width and their tips dry first, and
// `facing` hands a host the blade's own normal and height for its light through the blade, and `press` lets a host lay
// the blades down (tracks, a ball). `layers` draws a host's own meshes on the same tiles and the same ground (plants, stones),
// with four more shares of the ground for them (`out.scatter` of `sample`).
// Dense grass for the classic WebGLRenderer. Blades stand in repeated tiles, height and growth of the ground travel with
// the viewer in two small textures, so moving costs a few texture rows instead of a new scatter. Metres, y up.
import * as THREE from 'three'
import {leafTransmittance,patchLeafShader} from './transmission.js'

const mod=(a,n)=>(a%n+n)%n
function stream(seed){let a=seed>>>0;return()=>{a=a+0x6d2b79f5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/** Near blades have four parts, distant ones a single triangle. `density` is blades per square metre, `reach` metres. */
export const turfRings=Object.freeze([
  Object.freeze({reach:15,density:430,parts:3,tile:4}),
  Object.freeze({reach:38,density:95,parts:2,tile:8}),
  Object.freeze({reach:95,density:22,parts:1,tile:16})
])

/** Square window over the ground that wraps round. Each texel holds height, growth, cover and dryness. */
export function createTurfWindow(sample,{size,cell,scatter=false}){
  const n=Math.round(size/cell),data=new Float32Array(n*n*4),texture=new THREE.DataTexture(data,n,n,THREE.RGBAFormat,THREE.FloatType),out={y:0,grow:1,cover:1,dry:0,scatter:new Float32Array(4)}
  // With `scatter`, a second picture holds the four shares a host scatters its own things by.
  const kinds=scatter?new Float32Array(n*n*4):null,spread=kinds&&new THREE.DataTexture(kinds,n,n,THREE.RGBAFormat,THREE.FloatType)
  if(spread){spread.minFilter=spread.magFilter=THREE.NearestFilter;spread.needsUpdate=true}
  const box=new THREE.Vector4(1e9,1e9,cell,n);let ci=null,cj=null
  texture.minFilter=texture.magFilter=THREE.NearestFilter;texture.needsUpdate=true
  const put=(i,j)=>{out.y=0;out.grow=out.cover=1;out.dry=0;out.scatter.fill(0);sample(i*cell,j*cell,out);const k=(mod(j,n)*n+mod(i,n))*4;data[k]=out.y;data[k+1]=out.grow;data[k+2]=out.cover;data[k+3]=out.dry;kinds?.set(out.scatter,k)}
  /** Moves the window. Returns how many texels were sampled again. */
  function follow(x,z,force=false){
    const a=Math.round(x/cell)-(n>>1),b=Math.round(z/cell)-(n>>1),fresh=force||ci===null
    if(!fresh&&Math.abs(a-ci)<n/16&&Math.abs(b-cj)<n/16)return 0
    let count=0
    for(let j=b;j<b+n;j++)for(let i=a;i<a+n;i++)if(fresh||i<ci||i>=ci+n||j<cj||j>=cj+n){put(i,j);count++}
    ci=a;cj=b;box.set(a*cell,b*cell,cell,n);texture.needsUpdate=true;if(spread)spread.needsUpdate=true
    return count
  }
  // Conservative bounds for all texels the shader may sample. Include the wide window when
  // a tile straddles the near window's inset. Height/cover are bilinear, scatter is nearest.
  function measure(x,z,side,bounds){
    const i0=Math.floor(x/cell),j0=Math.floor(z/cell),i1=Math.ceil((x+side)/cell),j1=Math.ceil((z+side)/cell)
    const endI=Math.min(i1,ci+n-1),endJ=Math.min(j1,cj+n-1)
    for(let j=Math.max(j0,cj);j<=endJ;j++){
      const row=mod(j,n)*n
      for(let i=Math.max(i0,ci);i<=endI;i++){
        const k=(row+mod(i,n))*4
        bounds.min=Math.min(bounds.min,data[k]);bounds.max=Math.max(bounds.max,data[k])
        if(data[k+2]>0)bounds.mask|=1
        if(kinds)for(let channel=0;channel<4;channel++)if(kinds[k+channel]>0)bounds.mask|=2<<channel
      }
    }
    return i0>ci+1&&j0>cj+1&&i1<ci+n-2&&j1<cj+n-2
  }
  /** Whether nothing grows in a square: `true` or `false` for the part inside the window, `null` when some of it lies outside and the rest is bare. */
  function bareAt(x,z,side){
    if(ci===null)return null
    const i0=Math.floor(x/cell),j0=Math.floor(z/cell),i1=Math.ceil((x+side)/cell),j1=Math.ceil((z+side)/cell)
    for(let j=Math.max(j0,cj);j<=Math.min(j1,cj+n-1);j++)for(let i=Math.max(i0,ci);i<=Math.min(i1,ci+n-1);i++){const k=(mod(j,n)*n+mod(i,n))*4;if(data[k+2]>0&&data[k+1]>0)return false}
    return i0<ci||j0<cj||i1>=ci+n||j1>=cj+n?null:true
  }
  return{texture,scatter:spread,box,follow,bareAt,measure,heightAt(x,z){const i=Math.round(x/cell),j=Math.round(z/cell);return ci===null||i<ci||j<cj||i>=ci+n||j>=cj+n?null:data[(mod(j,n)*n+mod(i,n))*4]}}
}

// Rows of a blade by height. Corn keeps its rows for the ear, so that few of them still show its outline.
const rowsAt=(rows,ear)=>Array.from({length:rows+1},(_,i)=>i===rows?1:!ear||!i?i/rows:rows<3?ear.from+(1-ear.from)*.35*i:i===rows-2?ear.from:i===rows-1?ear.from+(1-ear.from)*.5:ear.from*i/(rows-2))

// Blades of a full clump: with fewer in a clump a ring is gathered less, so that a thin ring keeps the ground covered.
const CLUMP_FULL=20
// Of a fully gathered clump: the share of the way to its centre a blade goes (GATHER), the shares of its bearing (LEAN) and of
// its shade and height (SHADE) it takes from the clump, the height lost one cell away from the centre (TAPER) and the height
// share of the shortest clump (LOW).
const CLUMP_GATHER=.7,CLUMP_LEAN=.8,CLUMP_SHADE=.7,CLUMP_TAPER=.9,CLUMP_LOW=.5
const BLADE_ROUND=.5 // tilt of the normal at the two edges of a blade, which rounds it in the light
const TIP_DRY=.2    // dryness added at the tip of a blade

function tileGeometry({density,parts,tile},seed,ear,clump){
  const level=rowsAt(parts,ear),r=stream(seed),count=Math.round(density*tile*tile),rows=parts,verts=rows*2+1,pos=new Float32Array(count*verts*3),blade=new Float32Array(count*verts*4),up=new Int8Array(count*verts*3),index=new (count*verts<=65535?Uint16Array:Uint32Array)(count*(rows*2-1)*3)
  // Clump centres, jittered on a grid that wraps round the tile. Each holds its place in the cell, its shade and its height.
  const cells=clump?Math.max(1,Math.round(tile/clump.size)):1,cell=tile/cells,pull=clump?clump.strength*Math.min(1,density*cell*cell/CLUMP_FULL):0
  const centres=Float32Array.from({length:pull?cells*cells*4:0},()=>r())
  let q=0
  for(let b=0;b<count;b++){
    let x=r()*tile,z=r()*tile
    const side=[r(),r(),r()],first=b*verts
    if(pull){
      // The nearest centre of the nine cells around: the blade goes toward it, leans away from it and stands taller near it.
      const ci=Math.floor(x/cell),cj=Math.floor(z/cell);let best=Infinity,bx=0,bz=0,bk=0
      for(let dj=-1;dj<=1;dj++)for(let di=-1;di<=1;di++){
        const i=ci+di,j=cj+dj,k=(mod(j,cells)*cells+mod(i,cells))*4,dx=(i+centres[k])*cell-x,dz=(j+centres[k+1])*cell-z,d=dx*dx+dz*dz
        if(d<best){best=d;bx=dx;bz=dz;bk=k}
      }
      const near=Math.max(0,1-CLUMP_TAPER*Math.sqrt(best)/cell),share=pull*CLUMP_SHADE
      x=mod(x+bx*pull*CLUMP_GATHER,tile);z=mod(z+bz*pull*CLUMP_GATHER,tile)
      if(best>0)side[0]=mod(Math.atan2(-bz,-bx)/(2*Math.PI)+(side[0]-.5)*(1-pull*CLUMP_LEAN),1)
      side[1]+=(centres[bk+2]-side[1])*share
      side[2]+=((CLUMP_LOW+(1-CLUMP_LOW)*centres[bk+3])*near-side[2])*share
    }
    for(let v=0;v<verts;v++){
      const k=first+v,t=level[v===verts-1?rows:v>>1]
      pos.set([x,t,z],k*3);blade.set([v===verts-1?0:v&1?1:-1,...side],k*4);up[k*3+1]=127
    }
    for(let row=0;row<rows;row++){
      const a=first+row*2
      if(row===rows-1){index[q++]=a;index[q++]=a+1;index[q++]=a+2}
      else{index.set([a,a+1,a+2,a+2,a+1,a+3],q);q+=6}
    }
  }
  const g=new THREE.BufferGeometry()
  g.userData.gathered=pull>0
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('normal',new THREE.BufferAttribute(up,3,true));g.setAttribute('blade',new THREE.BufferAttribute(blade,4));g.setIndex(new THREE.BufferAttribute(index,1))
  return g
}

// The tiles around the viewer's own, as pairs of steps from it, nearest first.
function nearestFirst(span){
  const side=span*2+1,order=new Int16Array(side*side*2)
  Array.from({length:side*side},(_,k)=>[k%side-span,Math.floor(k/side)-span]).sort((a,b)=>a[0]*a[0]+a[1]*a[1]-b[0]*b[0]-b[1]*b[1]).forEach(([i,j],k)=>{order[k*2]=i;order[k*2+1]=j})
  return order
}

const colourDefault=`vec3 turfColour(vec2 p,float dry){
  float a=sin(p.x*.31+sin(p.y*.23)*1.7)*sin(p.y*.27+1.3)*.5+.5,b=sin(p.x*1.13+p.y*.71)*sin(p.y*1.37-p.x*.4)*.5+.5;
  return mix(mix(vec3(.075,.13,.03),vec3(.16,.21,.06),a*.7+b*.3),vec3(.31,.27,.12),dry);}`

/**
 * Grass that follows the camera on WebGLRenderer.
 * `sample(x, z, out)` fills `out.y` (ground height), `out.grow` (blade length, 0 to 1), `out.cover` (share of blades that stand)
 * and `out.dry`, all but the height defaulting to a lush lawn. `colour` replaces the palette: GLSL with
 * `vec3 turfColour(vec2 p, float dry)` in linear colour, `uniforms` are the values it needs. `ear` turns the blades into standing
 * corn: `{from, width, hue, nod}` with the start of the ear as a share of the height, its half width in metres and a factor on the colour.
 */
export function createTurf({sample=()=>{},height=.42,width=.0052,rings=turfRings,windows=[{size:64,cell:.25},{size:208,cell:1}],colour=colourDefault,uniforms={},ceiling=60,seed=1,ear=null,translucency=1,castShadow=false,receiveShadow=true,clumping=0,clumpSize=.46,facing=false,press=null,layers=[]}={}){
  if(!(height>0)||!(width>0)||!rings.length||rings.some(r=>!(r.tile>0&&r.tile<Infinity&&r.reach>0))||windows.length!==2)throw new RangeError('Turf needs a height, a width, rings and two windows')
  if(ear&&!(ear.from>0&&ear.from<1&&ear.width>0))throw new RangeError('An ear needs a start between 0 and 1 and a width')
  if(!(clumping>=0&&clumping<=1)||!(clumpSize>0))throw new RangeError('Clumping is 0 to 1 and a clump needs a size in metres')
  const clump=clumping>0?{size:clumpSize,strength:clumping}:null
  const E=ear&&{hue:[1.25,1.12,.85],nod:.5,...ear},f=v=>Number(v).toFixed(5)
  const pass=new THREE.Vector3(...leafTransmittance(E?'wheat':'grass',translucency))
  const dry=new THREE.Vector3(...leafTransmittance('dry',translucency))
  const group=new THREE.Group(),fields=windows.map(w=>createTurfWindow(sample,{...w,scatter:layers.length>0})),shared={uNearScatter:{value:fields[0].scatter},uWideScatter:{value:fields[1].scatter},uNear:{value:fields[0].texture},uWide:{value:fields[1].texture},uNearBox:{value:fields[0].box},uWideBox:{value:fields[1].box},uTurf:{value:new THREE.Vector4(height,width,0,0)},uBreeze:{value:new THREE.Vector2(.5,.2)},uEye:{value:new THREE.Vector3()},...uniforms}
  group.name='turf'
  // The ground as a shader reads it, for the blades and for a host's layers.
  const ground=`uniform highp sampler2D uNear,uWide;uniform vec4 uNearBox,uWideBox,uTurf;uniform vec2 uBreeze;uniform vec3 uEye;
        ${colour}
        vec4 turfCell(highp sampler2D m,vec4 box,vec2 p,out vec2 grade){
          vec2 u=p/box.z,c=floor(u),f=u-c;ivec2 n=ivec2(int(box.w)),a=ivec2(mod(c,box.w)),b=(a+1)%n;
          vec4 q=texelFetch(m,a,0),r=texelFetch(m,ivec2(b.x,a.y),0),s=texelFetch(m,ivec2(a.x,b.y),0),t=texelFetch(m,b,0);
          grade=vec2(mix(r.x-q.x,t.x-s.x,f.y),mix(s.x-q.x,t.x-r.x,f.x))/box.z;return mix(mix(q,r,f.x),mix(s,t,f.x),f.y);}
        bool turfInside(vec4 box,vec2 p){vec2 d=p-box.xy;return min(d.x,d.y)>box.z&&max(d.x,d.y)<box.z*(box.w-2.);}
        float turfHash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
        // The push of the wind on what stands at a point: a gust that travels and a flutter of its own (r: 0 to 1).
        vec2 turfWind(vec2 p,float r){return uBreeze*((sin(uTurf.w*1.7-dot(p,normalize(uBreeze+1e-4))*.55)*.5+.5)*.55+sin(uTurf.w*4.3+r*17.+p.x)*.18);}
        ${layers.length?`uniform highp sampler2D uNearScatter,uWideScatter;
        // The four shares a host scatters by at a point, from the nearest place of a window.
        vec4 turfScatter(vec2 p){
          if(turfInside(uNearBox,p))return texelFetch(uNearScatter,ivec2(mod(floor(p/uNearBox.z+.5),uNearBox.w)),0);
          if(turfInside(uWideBox,p))return texelFetch(uWideScatter,ivec2(mod(floor(p/uWideBox.z+.5),uWideBox.w)),0);
          return vec4(0.);}`:''}`
  // The cache belongs to one ring and follows its integer tile coordinates. A window move invalidates it.
  function tileCache(side){
    return Array.from({length:side*side},()=>({valid:false,x:NaN,z:NaN,min:0,max:0,mask:0,far:false}))
  }
  const sets=rings.map((ring,i)=>{
    const material=new THREE.MeshStandardMaterial({roughness:.82,side:THREE.DoubleSide}),geometry=tileGeometry(ring,seed*31+i,E,clump),inner=i?rings[i-1].reach:0,G=geometry.userData.gathered
    const band=ring.from!==undefined
    if(band&&!(ring.from>=0&&ring.full>ring.from&&ring.full<ring.reach&&ring.widthScale>0))throw new RangeError('Outer turf band needs increasing distances and positive width')
    // Tile and reach are written into the shader, so they belong to its key.
    material.customProgramCacheKey=()=>'weedsjs-turf'+i+':'+ring.tile+':'+ring.reach+(band?JSON.stringify(ring):'')+(E?JSON.stringify(E):'')+colour+!!translucency+G+!!facing+(press??'')
    function compile(s,depth){
      Object.assign(s.uniforms,shared)
      // Depth shaders normally construct a normal only for displacement.
      // Here that block also computes the actual camera-relative blade.
      if(depth)s.vertexShader=s.vertexShader.replace('#include <beginnormal_vertex>','')
        .replace('#include <begin_vertex>','#include <beginnormal_vertex>\n#include <begin_vertex>')
      s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
        attribute vec4 blade;varying vec3 vBlade;
        ${ground}
        ${press??''}`)
        .replace('#include <beginnormal_vertex>',`
        vec2 tileAt=instanceMatrix[3].xz;float salt=turfHash(tileAt*.137);
        vec2 local=mod(position.xz+vec2(salt,fract(salt*7.31))*${f(ring.tile)},${f(ring.tile)}),rootAt=tileAt+local,grade=vec2(0.);
        vec4 field=turfInside(uNearBox,rootAt)?turfCell(uNear,uNearBox,rootAt,grade):turfInside(uWideBox,rootAt)?turfCell(uWide,uWideBox,rootAt,grade):vec4(0.);
        vec3 rnd=fract(blade.yzw+salt*vec3(${G?'0.,5.3,0.':'3.7,5.3,9.1'}));float away=distance(uEye,vec3(rootAt.x,field.x,rootAt.y)),t=position.y;
        float fade=1.-smoothstep(${(ring.reach*.62).toFixed(1)},${ring.reach.toFixed(1)},away+(rnd.z-.5)*${(ring.reach*.2).toFixed(1)});
        ${band?`fade*=smoothstep(${f(ring.from)},${f(ring.full)},away);`:''}
        float stand=step(rnd.y,field.z)*fade*step(.02,field.y),tall=uTurf.x*field.y*(.42+.58*rnd.z)*stand,turn=rnd.x*6.2832;
        // A whole blade with zero coverage or fade collapses at the root. Skip its bend, contact and lighting.
        if(stand<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec2 along=vec2(cos(turn),sin(turn)),across=vec2(-along.y,along.x);
        vec2 bend=along*(.18+.5*rnd.y)${E?'*.3':''}+turfWind(rootAt,rnd.z);
        vec3 objectNormal=normalize(vec3(-grade.x,1.,-grade.y)+.42*vec3(-along.x*(1.-t),0.,-along.y*(1.-t))+${f(BLADE_ROUND)}*blade.x*vec3(across.x,0.,across.y));`)
        .replace('#include <begin_vertex>',`
        float half_=uTurf.y*(.7+.6*rnd.y)*(1.+away*${inner?'.075':'.03'})*(1.-t*t*.85)*stand${band?'*'+f(ring.widthScale):''};${E?`
        // The ear: a spindle on the upper end of a stalk that thins out only a little.
        float grain=smoothstep(${f(E.from-.02)},${f(E.from+(1-E.from)*.3)},t)*(1.-smoothstep(${f(E.from+(1-E.from)*.55)},1.,t)*.75);
        half_=(uTurf.y*.42+${f(E.width)}*grain*(.75+.5*rnd.z))*(1.+away*${inner?'.05':'.02'})*stand;`:''}
        vec3 transformed=vec3(local.x,field.x-.01,local.y);
        transformed.xz+=bend*tall*t*t*.8+across*blade.x*half_;transformed.y+=tall*(t-.22*t*t*length(bend));${E?`
        transformed.xz+=along*tall*${f(E.nod)}*(1.-${f(E.from)})*grain*t;transformed.y-=tall*${f(E.nod)}*.35*(1.-${f(E.from)})*grain*rnd.y;`:''}
        ${press?`// A host presses the blade down: it turns about its root toward where the host says.
        vec2 lie;float pressed=turfPress(rootAt,lie),rise=transformed.y-field.x+.01;
        transformed.xz+=lie*rise*sin(pressed);transformed.y-=rise*(1.-cos(pressed));`:''}
        vec3 hue=turfColour(rootAt,clamp(field.w+${f(TIP_DRY)}*t*t,0.,1.));vBlade=hue*mix(.5,1.32,pow(t,.8))*(.8+.4*rnd.y);${E?`vBlade*=mix(vec3(1.),vec3(${E.hue.map(f).join(',')}),grain);`:''}
        vBlade=mix(vBlade,vBlade*vec3(1.35,1.15,.8),step(.86,${G?'fract(rnd.y*31.)':'rnd.x'})*t);`)
      if(depth)return
      if(facing){
        // For a host's own light through the blade: the blade's normal in view space and the height along it, 0 at the root.
        const own='varying vec3 vTurfFace;varying float vTurfTip;\n'
        s.vertexShader=own+s.vertexShader.replace('#include <project_vertex>',`vTurfFace=normalize(normalMatrix*vec3(-along.x,dot(bend,along)*1.6*t,-along.y));vTurfTip=t;
        #include <project_vertex>`)
        s.fragmentShader=own+s.fragmentShader
      }
      s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vBlade;').replace('#include <color_fragment>','diffuseColor.rgb*=vBlade;')
        .replace('#include <normal_fragment_begin>','vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;float faceDirection=1.;')
      if(!translucency)return
      s.uniforms.uWeedsLeaf={value:pass}
      s.uniforms.uWeedsDry={value:dry}
      // The ground-biased lighting normal is a poor proxy for a blade
      // at sunrise. Use the actual bend and bearing for transmission.
      const vary='varying vec3 vTurfPass,vTurfBlade;\n'
      s.vertexShader=vary+'uniform vec3 uWeedsLeaf,uWeedsDry;\n'+s.vertexShader.replace('#include <project_vertex>',`
        vTurfBlade=normalize(normalMatrix*vec3(-along.x,dot(bend,along)*1.6*t,-along.y));
        vTurfPass=mix(uWeedsLeaf,uWeedsDry,clamp(field.w,0.,1.))*(.12+.88*t)${E?'*(1.-.78*grain)':''};
        #include <project_vertex>`)
      s.fragmentShader=vary+s.fragmentShader
      patchLeafShader(s,{pass:'vTurfPass',normal:'normalize(vTurfBlade)'})
    }
    material.onBeforeCompile=s=>compile(s,false)
    const span=Math.ceil(ring.reach/ring.tile)+1,mesh=new THREE.InstancedMesh(geometry,material,(span*2+1)**2)
    mesh.frustumCulled=false;mesh.receiveShadow=receiveShadow;mesh.castShadow=castShadow;mesh.count=0;mesh.name='turf-'+i;group.add(mesh)
    if(castShadow){
      mesh.customDepthMaterial=new THREE.MeshDepthMaterial({side:THREE.DoubleSide,depthPacking:THREE.RGBADepthPacking})
      mesh.customDepthMaterial.onBeforeCompile=s=>compile(s,true)
      mesh.customDepthMaterial.customProgramCacheKey=material.customProgramCacheKey
    }
    // Which tiles are bare, one place per tile of the square that follows the camera.
    const side=span*2+1
    // The tiles around the viewer's own, nearest first: blades drawn early hide the ones behind them.
    const order=nearestFirst(span)
    return{ring,mesh,span,side,order,cache:tileCache(side)}
  })
  const frustum=new THREE.Frustum(),view=new THREE.Matrix4(),ball=new THREE.Sphere(),M=new THREE.Matrix4(),eye=shared.uEye.value,probe={scatter:new Float32Array(4)}
  const groundAt=(x,z)=>fields[0].heightAt(x,z)??fields[1].heightAt(x,z)??0
  const boundsAt=(set,i,j,x,z,T)=>{
    const entry=set.cache[mod(j,set.side)*set.side+mod(i,set.side)]
    if(!entry.valid||entry.x!==x||entry.z!==z){
      if(entry.x!==x||entry.z!==z)entry.far=false
      entry.valid=true
      entry.x=x;entry.z=z;entry.min=Infinity;entry.max=-Infinity;entry.mask=0
      if(!fields[0].measure(x,z,T,entry))fields[1].measure(x,z,T,entry)
    }
    return entry
  }
  // The sphere is broad on flat ground. Check a tighter box too, padded for wind, tracks and blade width.
  const box=new THREE.Box3()
  const detailHysteresis=.1 // keep the previous model within ten percent of its switch
  function finishTiles(mesh,count){
    mesh.count=count;mesh.visible=count>0
    if(count){
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0,count*mesh.instanceMatrix.itemSize)
      mesh.instanceMatrix.needsUpdate=true
    }
  }
  // How far the ground of a tile rises or falls from its middle, for slopes that leave the plain ball.
  const relief=(x,z,T,y)=>{
    let most=0
    for(let a=0;a<3;a++)for(let b=0;b<3;b++){const u=x+a*T/2,v=z+b*T/2;most=Math.max(most,Math.abs((fields[0].heightAt(u,v)??fields[1].heightAt(u,v)??y)-y))}
    return most
  }
  const seen=reach=>ball.center.distanceTo(eye)-ball.radius<=reach&&frustum.intersectsSphere(ball)
  // A sight line to a point passes under the ground: it is looked at every `SIGHT_STEP` m, at `SIGHT_MOST` places at most,
  // and the ground must stand `SIGHT_SLACK` m over it. A rise between two of them is missed, which only draws a tile too many.
  const SIGHT_STEP=4,SIGHT_MOST=24,SIGHT_SLACK=.25
  const blocked=(u,v,top)=>{
    const steps=Math.min(SIGHT_MOST,Math.ceil(Math.hypot(u-eye.x,v-eye.z)/SIGHT_STEP))
    for(let k=1;k<steps;k++){const t=k/steps;if(groundAt(eye.x+(u-eye.x)*t,eye.z+(v-eye.z)*t)>eye.y+(top-eye.y)*t+SIGHT_SLACK)return true}
    return false
  }
  // A tile is behind a rise when its middle and its four corners all are, each taken as high as the tallest blade on the
  // highest ground of the tile: a crest inside the tile then keeps it.
  const behind=(x,z,T,y)=>{
    const top=y+relief(x,z,T,y)+height
    return blocked(x+T/2,z+T/2,top)&&blocked(x,z,top)&&blocked(x+T,z,top)&&blocked(x,z+T,top)&&blocked(x+T,z+T,top)
  }
  let stale=true
  // A host's own meshes, one to a tile like the blades: `make({uniforms, glsl})` gives `{ring: {reach, tile}, geometry, material}`.
  const own=layers.map((make,i)=>{
    const{ring,geometry,material,distant,detailRange,channels}=make({uniforms:shared,glsl:ground})
    const span=Math.ceil(ring.reach/ring.tile)+1,side=span*2+1
    function attach(g,suffix){
      const mesh=new THREE.InstancedMesh(g,material,side*side)
      mesh.frustumCulled=false;mesh.receiveShadow=receiveShadow;mesh.count=0;mesh.name='turf-layer-'+i+suffix;group.add(mesh)
      return mesh
    }
    const far=distant?attach(distant,'-far'):null,mesh=attach(geometry,'')
    return{ring,mesh,far,detailRange,channels,span,side,order:nearestFirst(span),layer:true,cache:tileCache(side)}
  })
  const blades=sets.map(s=>s.mesh)
  sets.push(...own)
  const api={group,rings:blades,layers:own.map(s=>s.mesh),
    /** Leave out the tiles behind a rise of the ground. */
    horizon:true,
    /** Tiles left out behind a rise at the last update. */
    hidden:0,
    /** Call once per picture. `wind` is a world vector, its length sets the strength. `refresh()` first when the ground has changed. */
    update(camera,seconds=0,wind,density=1){
      camera.updateMatrixWorld();eye.setFromMatrixPosition(camera.matrixWorld)
      probe.scatter.fill(0);sample(eye.x,eye.z,probe);group.visible=eye.y-(probe.y??0)<ceiling;if(!group.visible)return 0
      let count=0;for(const f of fields)count+=f.follow(eye.x,eye.z,stale);stale=false;if(count)for(const s of sets)for(const entry of s.cache)entry.valid=false
      shared.uTurf.value.w=seconds;if(wind)shared.uBreeze.value.set(wind.x,wind.z)
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),camera.coordinateSystem)
      // Shader bounds: blade lean + gust + flutter, then full flattening by contact.
      const maxLean=.18+.5+(.55+.18)*shared.uBreeze.value.length()
      const bladePad=height*(1+.8*maxLean)
      api.hidden=0
      for(const set of sets){
        const{ring,mesh,order,far}=set
        const mask=set.channels?.()??(set.layer?null:1)
        if(mask===0||!mesh.geometry.drawRange.count){finishTiles(mesh,0);if(far)finishTiles(far,0);continue}
        const range=far?set.detailRange(camera,density):Infinity
        // Hysteresis is for camera travel. A new quality or zoom must immediately restore its intended range.
        const travelling=range===set.previousRange
        set.previousRange=range
        const pad=bladePad+width*(ring.widthScale??1)*1.3*(1+ring.reach*.1)
        const tighten=!set.layer&&!E
        const T=ring.tile,ci=Math.floor(eye.x/T),cj=Math.floor(eye.z/T);let n=0,farthest=0
        for(let k=0;k<order.length;k+=2){
          const i=order[k],j=order[k+1],x=(ci+i)*T,z=(cj+j)*T,cx=x+T/2,cz=z+T/2,y=groundAt(cx,cz)
          ball.center.set(cx,y,cz);ball.radius=T*.78+height
          if(!seen(ring.reach)){ball.radius=Math.hypot(T*.78,relief(x,z,T,y))+height;if(!seen(ring.reach))continue}
          const bounds=boundsAt(set,ci+i,cj+j,x,z,T)
          if(mask!==null&&!(bounds.mask&mask))continue
          if(ring.from!==undefined){
            // The whole tile lies inside the empty centre of a distant-only ring.
            const dx=Math.abs(eye.x-cx)+T/2,dz=Math.abs(eye.z-cz)+T/2
            const dy=Math.max(Math.abs(eye.y-bounds.min),Math.abs(eye.y-bounds.max))
            if(dx*dx+dy*dy+dz*dz<ring.from*ring.from)continue
          }
          if(tighten){
            box.min.set(x-pad,bounds.min-height,z-pad);box.max.set(x+T+pad,bounds.max+height,z+T+pad)
            if(!frustum.intersectsBox(box))continue
          }
          if(api.horizon&&behind(x,z,T,y)){api.hidden++;continue}
          M.makeTranslation(x,0,z)
          if(far){
            const dx=Math.max(0,Math.abs(eye.x-cx)-T/2),dz=Math.max(0,Math.abs(eye.z-cz)-T/2)
            const limit=range*(travelling&&bounds.far?1-detailHysteresis:1)
            bounds.far=dx*dx+dz*dz>limit*limit
            if(bounds.far){far.setMatrixAt(farthest++,M);continue}
          }
          mesh.setMatrixAt(n++,M)
        }
        finishTiles(mesh,n);if(far)finishTiles(far,farthest)
      }
      return count
    },
    refresh(){stale=true},
    dispose(){group.removeFromParent();for(const{mesh,far}of sets){far?.geometry.dispose();far?.dispose();mesh.geometry.dispose();mesh.material.dispose();mesh.customDepthMaterial?.dispose();mesh.dispose()}for(const f of fields){f.texture.dispose();f.scatter?.dispose()}}
  }
  return api
}
