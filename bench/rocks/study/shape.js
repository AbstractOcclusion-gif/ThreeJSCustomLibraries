import * as T from 'three';
import {createRocks, ROCK_DEFAULTS, ROCK_PROFILES} from '../../../src/rocks/index.js';
import {perlin3} from '../../../src/core/noise-3d.js';

// A shared object-space outline taken from the kit's convex rock. Sample it on
// nested octahedra. Every old vertex stays in place. Every new vertex starts
// at the straight midpoint of its old edge, then moves out to its own sample.
// Historical IDs are part of the shared live/bake shader contract.
function shore(scaleM,exposure,substrate){
  return {revision:'C03',biomes:['island','cliffs'],habitats:['swash','rock pool'],scaleM,exposure,substrate};
}
export const finishes={
  alpine:{id:0,name:'Granite',label:'Alpine · rose feldspar',color:0xaa9383,round:.024,relief:.084},
  desert:{id:1,name:'Sandstone',label:'Desert · iron bands',color:0xc07441,round:.035,relief:.048},
  coast:{id:2,name:'Basalt',label:'Coast · calcite veins',color:0x555d64,round:.098,relief:.032,
    site:{biomes:['island','cliffs'],habitats:['swash'],substrate:'gravel',scaleM:.15,exposure:'tidal'}},
  woodland:{id:3,name:'Greenstone',label:'Woodland · lichen',color:0x757750,round:.043,relief:.072},
  schist:{id:4,base:'coast',name:'Schist',label:'Surf polished · folded quartz',color:0x383c46,round:.076,relief:.017,
    aspect:[1,.49,.79],wear:.48,site:shore(.16,'tidal','gravel')},
  limestone:{id:5,base:'woodland',name:'Limestone',label:'Honey calcite · solution pits',color:0xd9ad71,round:.065,relief:.032,
    aspect:[1,1.08,.94],wear:.67,site:shore(.22,'tidal','sand')},
  slab:{id:6,base:'desert',name:'Shore slab',label:'Fractured beds · olive film',color:0x807369,round:.013,relief:.087,
    aspect:[1,.42,.76],wear:0,site:shore(.78,'splash','rock')}
};
export const LEVELS=6;
export const MAX_COUNT=120;
const vec=(...a)=>new T.Vector3(...a);
const WIDTH=1; // convert the source hull to a unit specimen before placement
const OFFSETS=[[1,0,0],[0,0,1],[-1,0,0],[0,0,-1],[0,1,0],[0,-1,0]];
function baseOf(kind){
  if(!Object.hasOwn(finishes,kind))throw RangeError('Unknown profile');
  return finishes[kind].base??kind;
}
function kernel(seed,kind){
  const environment=baseOf(kind);
  const source=createRocks({...ROCK_DEFAULTS,mode:'stone',seed,environment,burial:0});
  const g=source.group.children[0].geometry,box=g.boundingBox,centre=box.getCenter(vec()),size=box.getSize(vec());
  const scale=WIDTH/Math.max(...size.toArray()),planes=[];
  for(let i=0;i<g.attributes.position.count;i+=3){
    const norm=vec().fromBufferAttribute(g.attributes.normal,i);
    const p=vec().fromBufferAttribute(g.attributes.position,i).sub(centre).multiplyScalar(scale);
    const distance=norm.dot(p);
    if(distance>1e-6)planes.push(norm.divideScalar(distance));
  }
  source.dispose();
  const {round,relief,aspect,wear:polish}=finishes[kind];
  const radii=size.clone().multiplyScalar(scale*.5);
  // Round the intersections of supporting planes. The coast profile is the most worn.
  function sample(direction) {
    const d=direction.clone().multiply(size).normalize();
    let top=0,second=0;
    for(const plane of planes){
      const k=d.dot(plane);
      if(k>top){second=top;top=k}else second=Math.max(second,k);
    }
    const p=d.multiplyScalar(1/(top+round*top*Math.max(0,1-(top-second)/(top*round*3))**2));
    const n=(scale,id)=>perlin3(14+p.x*scale,9+p.y*scale,33+p.z*scale,128,seed+id);
    const fracture=Math.abs(n(4,4)+.11)-.22;
    const wear=n(2,0)*.79+fracture*.55+.33*n(9,1)+.14*n(19,2)+.066*n(42,3);
    const ripple=kind==='desert'?.15*Math.sin(91*(p.y+.13*p.x)+n(5,2)):0;
    if(aspect){
      // Blend the hull toward the bounding ellipsoid during abrasion.
      p.lerp(direction.clone().multiply(radii),polish);
      if(kind==='limestone'){
        const pit=T.MathUtils.smoothstep(n(13,5),.16,.41);
        p.multiplyScalar(1-.046*pit);
      }
      if(kind==='slab'){
        const seam=p.y+.17*p.x+.021*n(6,5);
        const chip=Math.max(0,Math.cos(61*seam))**6;
        p.multiplyScalar(1-.082*chip);
      }
      p.multiply(vec(...aspect));
    }
    return p.multiplyScalar(1+relief*(wear+ripple)/.45);
  }
  return sample;
}
const attribute=list=>new T.Float32BufferAttribute(list.flatMap(p=>p.toArray()),3);
export function createStone(seed,environment){
  const sample=kernel(seed,environment),levels=[];
  const dirs=OFFSETS.map(a=>vec(...a)),points=dirs.map(sample);
  let faces=[];
  for(let i=0;i<4;i++){const j=(i+1)%4;faces.push(4,j,i,5,i,j)}
  const extent=new T.Box3().setFromPoints(points);
  // A fixed origin and bedding plane for all levels, regardless of camera.
  const height=extent.max.y-extent.min.y;
  function level(index){
    if(!Number.isInteger(index)||index<0||index>=LEVELS)throw RangeError('Detail outside pyramid');
    if(levels[index])return levels[index];
    const prev=index?level(index-1):null;
    const from=points.slice(),normals=[];
    if(prev){
      const oldNormal=prev.attributes.normal;
      for(let i=0;i<oldNormal.count;i++)normals.push(vec().fromBufferAttribute(oldNormal,i));
      const split=new Map(),next=[];
      function midpoint(a,b){
        const id=Math.min(a,b)*65536+Math.max(a,b);
        if(split.has(id))return split.get(id);
        const dir=dirs[a].clone().add(dirs[b]).normalize();
        const i=dirs.length;dirs.push(dir);
        points.push(sample(dir));
        from.push(points[a].clone().lerp(points[b],.5));
        normals.push(normals[a].clone().lerp(normals[b],.5));
        split.set(id,i);return i;
      }
      for(let i=0;i<faces.length;i+=3){
        const a=faces[i],b=faces[i+1],c=faces[i+2];
        const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);
        next.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
      }
      faces=next;
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',attribute(points));
    geometry.setAttribute('parentPosition',attribute(from));
    geometry.setIndex(faces);geometry.computeVertexNormals();
    geometry.setAttribute('parentNormal',prev?attribute(normals):geometry.attributes.normal);
    geometry.computeBoundingSphere();
    levels[index]=geometry;return geometry;
  }
  return {level,height,base:extent.min.y,dispose(){for(const g of levels)g.dispose()}};
}

// Keep kit scatter roots and turns. Reuse one hull with varying aspect, tilt,
// size and mineral coordinates rather than allocating a draw call per stone.
export const specimen=()=>({x:0,z:0,yaw:0,scale:vec(1,1,1),tint:1,phase:0});
export function layout(seed,environment,count){
  const base=baseOf(environment);
  const {group,dispose}=createRocks({seed,environment:base,count:Math.max(1,count-1),mode:'scatter',span:7.8,size:.46});
  const list=[specimen()];
  for(const [i,m] of group.children.entries()){
    if(list.length===count)break;
    const s=m.geometry.boundingBox.getSize(vec()),r=Math.hypot(m.position.x,m.position.z);
    const clearance=Math.max(1,.83/Math.max(r,.0001));
    let x=m.position.x*clearance,z=m.position.z*clearance;
    const w=Math.max(s.x,s.z);
    const shape=ROCK_PROFILES[base].size;
    const scale=vec(s.x,T.MathUtils.clamp(s.y/shape[1]*1.18,.52*w,1.56*w),s.z);
    // Keep the host layout, moving only samples which collide on the display table.
    // Earlier accepted sites never move when the count increases.
    for(let k=1;k<=90;k++){
      if(list.every(o=>Math.hypot(x-o.x,z-o.z)>.51*(w+Math.max(o.scale.x,o.scale.z))))break;
      const a=m.rotation.y+k*2.39996323;
      x=m.position.x+.18*Math.sqrt(k)*Math.cos(a);
      z=m.position.z+.18*Math.sqrt(k)*Math.sin(a);
    }
    list.push({x,z,scale,yaw:m.rotation.y,tint:.67+(i*13%31)/44,phase:(i+1)*.719});
  }
  dispose();
  return list;
}
// A stone under two CSS pixels disappears. Spend the high levels only on
// silhouettes large enough for small chips and fractures to change the outline.
export const PIXELS=[2,18,44,90,160,230,320];
export function detailFor(px){
  if(px<=PIXELS[0])return 0;
  for(let i=1;i<PIXELS.length;i++)if(px<=PIXELS[i])
    return i-1+(px-PIXELS[i-1])/(PIXELS[i]-PIXELS[i-1]);
  return LEVELS;
}
