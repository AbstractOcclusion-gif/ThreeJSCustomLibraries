import {BufferAttribute} from 'three';
import {treeMesh} from './tree-mesh.js';
import {leavedTreeGeometry} from '../../src/trees/index.js';
import {sprayRect,barkRect,cedarAtlas} from './cedar-spray.js';

// Metres. The tier radii describe the pads of foliage, not the trunk.
const HEIGHT=17, REACH=7.4;
const tiers=[
  [.122,.725,.34,7],[.225,.745,.35,7],[.335,.66,.34,6],
  [.448,.576,.33,6],[.556,.478,.32,6],[.667,.38,.30,5],
  [.767,.28,.27,5],[.853,.175,.23,4],[.921,.089,.17,3],
].map(([height,reach,radius,branches])=>({height,reach,radius,branches}));
const profile={
  base:'spruce',name:'blueAtlasCedar',
  trunk:{sides:5,radiusBottom:.049,radiusTop:.003,topIntoCrown:1,belowGround:.01},
  crown:{depth:.91,mainRadius:.14,mainCentreY:.963,fixedSquash:.33,bottomFlatten:.81},
  lobes:{tiers,tierVariation:{gapChance:.15,angle:.39,length:[.83,1.11],elevation:.074,droop:-.036}},
  core:{radiusShare:0},
  cards:{size:[.235,.405],yCompensation:REACH/HEIGHT,tintJitter:.10,
    onBranches:{start:.19,minimum:17,perRadius:48,leaderBase:.82,leaderCount:64,
      taper:.59,tipReduction:.67,lift:1.75,rise:[-.68,.73],sweep:1.83,
      aspect:.86,stem:.034,seat:.63,shade:[.61,1.08],innerShade:.54,normalLift:.32}},
  branches:{radius:.0085,tipRadius:.001,bend:-.022,shoots:[]},
};
// A slender green conifer. Low drooping whorls turn up at the tips.
const spruceHeight=12, spruceReach=3.6;
const spruce={
  ...profile,name:'greenSpruce',
  trunk:{...profile.trunk,radiusBottom:.058},
  lobes:{tiers:[
    [.094,.68,7],[.182,.74,7],[.274,.69,6],[.369,.636,6],[.47,.57,6],
    [.563,.51,5],[.652,.415,5],[.738,.319,5],[.827,.19,4],[.906,.099,3],
  ].map(([height,reach,branches])=>({height,reach,branches,radius:reach/2})),
    tierVariation:{gapChance:.14,angle:.37,length:[.87,1.1],elevation:.055,droop:.036}},
  cards:{...profile.cards,size:[.26,.435],yCompensation:spruceReach/spruceHeight,
    onBranches:{...profile.cards.onBranches,minimum:12,perRadius:39,leaderCount:54,
      taper:.55,tipReduction:.69,rise:[-1.1,.64],lift:1.9,sweep:1.68}},
  branches:{...profile.branches,radius:.009,bend:-.033},
};
// Divide the existing taper into shorter bands. A single 17 m triangle
// stretches the same strip at radically different rates on its two sides.
function trunkBands(g,detail){
  const {start,sides}=detail.trunk,stride=sides+1,bands=12;
  for(const [key,attr] of Object.entries(g.attributes)){
    const size=attr.itemSize,values=new Float32Array((start+(bands+1)*stride)*size);
    values.set(attr.array.subarray(0,start*size));
    for(let i=0;i<=bands;i++)for(let j=0;j<stride;j++)for(let k=0;k<size;k++){
      const index=(start+2*j)*size+k,a=attr.array[index],b=attr.array[index+size];
      values[(start+i*stride+j)*size+k]=a+(b-a)*i/bands;
    }
    g.setAttribute(key,new BufferAttribute(values,size));
  }
  const faces=Array.from(g.index.array.subarray(0,g.index.count-6*sides));
  for(let i=0;i<bands;i++)for(let j=0;j<sides;j++){
    const a=start+i*stride+j,b=a+stride;
    faces.push(a,b,a+1,a+1,b,b+1);
  }
  g.setIndex(faces);
  detail.trunk.count=bands+1;
}

export const cedarCut=.35;
function coniferGeometry(seed,species,reach,height,[red,green,blue],detail){
  if(detail)species={...species,trunk:{...species.trunk,sides:12}};
  const g=leavedTreeGeometry(species,seed,sprayRect);
  const {position:p,leaf,color,uv}=g.attributes;
  const [u,v,w,h]=barkRect;
  if(detail){
    const sides=species.trunk.sides,stride=sides+1,start=p.count-2*stride;
    detail.trunk={start,sides,conifer:true};
    for(let i=0;i<start;){
      if(leaf.getX(i)<0){
        detail.limbs.push({start:i,sides,count:3});
        i+=3*stride;
      }else i+=4;
    }
  }
  for(let i=0;i<p.count;i++){
    if(leaf.getX(i)<0){
      uv.setXY(i,u+w*uv.getX(i),v+h*uv.getY(i));
      color.setXYZ(i,1,1,1);
    }else{
      const light=color.getX(i);
      color.setXYZ(i,red*light,green*light,blue*light);
    }
  }
  g.scale(reach,height,reach);
  g.deleteAttribute('sway');
  if(detail)trunkBands(g,detail);
  g.computeBoundingBox();
  return g;
}
export const cedarGeometry=(seed,detail)=>coniferGeometry(seed,profile,REACH,HEIGHT,[.72,.86,.86],detail);
export const spruceGeometry=(seed,detail)=>coniferGeometry(seed,spruce,spruceReach,spruceHeight,[.84,.86,.32],detail);
function conifer(make,seed,type,title){
  const detail={limbs:[]};
  return treeMesh(make(seed,detail),cedarAtlas(type),title,cedarCut,detail);
}
export const blueCedar=(seed,bark)=>conifer(cedarGeometry,seed,bark,'Blue Atlas cedar');
export const greenSpruce=(seed,bark='scaly')=>conifer(spruceGeometry,seed,bark,'Green spruce');
