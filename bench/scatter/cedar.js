import * as T from 'three';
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
export const cedarCut=.35;
export function cedarGeometry(seed){
  const g=leavedTreeGeometry(profile,seed,sprayRect);
  const {position:p,leaf,color,uv}=g.attributes;
  const [u,v,w,h]=barkRect;
  for(let i=0;i<p.count;i++){
    if(leaf.getX(i)<0){
      uv.setXY(i,u+w*uv.getX(i),v+h*uv.getY(i));
      color.setXYZ(i,1,1,1);
    }else{
      const light=color.getX(i);
      color.setXYZ(i,.72*light,.86*light,.86*light);
    }
  }
  g.scale(REACH,HEIGHT,REACH);
  g.deleteAttribute('sway');
  g.computeBoundingBox();
  return g;
}
export function blueCedar(seed){
  const geometry=cedarGeometry(seed);
  const material=new T.MeshStandardMaterial({map:cedarAtlas(),side:T.DoubleSide,vertexColors:true,
    alphaTest:cedarCut,roughness:.86});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Blue Atlas cedar';
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}
