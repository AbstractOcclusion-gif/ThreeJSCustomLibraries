import * as T from 'three';
import {valueNoise,fbm} from '../../../src/core/value-noise.js';
import {createTerrainField} from '../../../src/terrain/field.js';
import {createSandLook} from '../../../src/terrain/index.js';

const sand=createSandLook();
export const SPAN=2.4,HALF=SPAN/2;
export const profiles={
  glade:{name:'Moss trail',label:'Woodland · velvet moss, shale and humus',rock:'woodland',plant:'clover',color:0x706339},
  dune:{name:'Dune crest',label:'Coastal sand · wind ripples and shell grit',rock:'desert',plant:'seedStalk',color:sand.color.value},
  playa:{name:'Dry creek',label:'Alluvium · cracked clay and exposed gravel',rock:'coast',plant:'daisy',color:0xad6742}
};
export const RIPPLE=sand.rippleSize.value,ANGLE=T.MathUtils.degToRad(sand.rippleHeading.value);
export const grid={far:32,field:64,fine:128};
export const trail={amplitude:.21,rate:3.6,phase:.17,drift:.09};
export const pathX=z=>trail.amplitude*Math.sin(trail.rate*z+trail.phase)+trail.drift*z;
export function makeLand(kind,seed,lod){
  const n=grid[lod],side=n+1,noise=valueNoise(seed);
  const heights=new Float32Array(side*side);
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=SPAN*i/n-HALF,z=SPAN*j/n-HALF;
    const bank=T.MathUtils.smoothstep(Math.abs(x-pathX(z)),.05,.72);
    const bed=fbm(noise,x*1.85,z*1.85);
    const ripple=(x*Math.cos(ANGLE)+z*Math.sin(ANGLE))/RIPPLE+.19*noise(4*x,4*z);
    const dune=.063*Math.sin(3.4*x+z*2.7+.61*bed)+.006*Math.sin(2*Math.PI*ripple);
    heights[j*side+i]=kind==='dune'?dune+.039*bed:
      (kind==='glade'?.17:.09)*bank*(.77+bed)+.029*bed-.035*z;
  }
  const field=createTerrainField({origin:[-HALF,-HALF],size:[SPAN,SPAN],resolution:[side,side],heights,seed});
  // Follow the exact edge vertices down to the base of the soil sample.
  const g=field.geometry,edge=[],colors=[],indices=[],p=g.attributes.position;
  const samples=[];
  for(let i=0;i<n;i++)samples.push(i);
  for(let i=0;i<n;i++)samples.push(n+i*side);
  for(let i=0;i<n;i++)samples.push(n*side+n-i);
  for(let i=0;i<n;i++)samples.push((n-i)*side);
  samples.push(0);
  const layers=14,base=-.22,earth=new T.Color(),subsoil=new T.Color(0x482e20),tint=new T.Color(profiles[kind].color);
  for(const [i,index] of samples.entries()){
    const x=p.getX(index),z=p.getZ(index),h=p.getY(index);
    for(let k=0;k<=layers;k++){
      const depth=k/layers,y=T.MathUtils.lerp(h,base,depth);
      edge.push(x,y,z);
      const sediment=noise(x*6+z*5,y*44);
      earth.copy(tint).lerp(subsoil,kind==='dune'?.34:.65)
        .multiplyScalar((1.1-.64*depth)*(.86+.28*sediment+.11*Math.sin(69*y+sediment)));
      colors.push(earth.r,earth.g,earth.b);
      if(i&&k){
        const b=i*(layers+1)+k,a=b-layers-1;
        indices.push(a-1,a,b,b,b-1,a-1);
      }
    }
  }
  const skirt=new T.BufferGeometry();
  skirt.setAttribute('position',new T.Float32BufferAttribute(edge,3));
  skirt.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  skirt.setIndex(indices);skirt.computeVertexNormals();
  const wall=new T.Mesh(skirt,new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide}));
  return {field,wall,dispose(){field.dispose();skirt.dispose();wall.material.dispose()}};
}
