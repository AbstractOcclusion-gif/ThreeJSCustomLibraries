import * as T from 'three';

// Absolute flight time lets the life slider retrace the same paths in reverse.
export const flightSeconds=5.5;
export const sheltered=fruit=>fruit.axis.x<-.33;
export function seedFlight(){
  const centre=new T.Vector3(),rot=new T.Quaternion(),to=new T.Quaternion(),direction=new T.Vector3();
  const rotation=new T.Matrix4();
  function carry(f,t,source,target,offset,scale=1){
    // The seeds turn until the fruit hangs beneath the plume. Horizontal drag eases them into the breeze.
    const distance=f.speed*.062*(t-.135*(1-Math.exp(-t/.135)));
    centre.copy(f.origin);
    centre.x+=distance;centre.z+=distance*f.side+.002*Math.sin(t*5+f.spin)*Math.min(t*4,1);
    centre.y+=.028*f.up*(1-Math.exp(-t*2))-.008*t+.002*(Math.sin(t*4+f.spin)-Math.sin(f.spin));
    direction.set(.22+.18*Math.cos(4*t+f.spin),1,.26*Math.sin(3*t+f.spin)).normalize();
    to.setFromUnitVectors(f.axis,direction);
    rot.identity().slerp(to,1-Math.exp(-t*5));
    // One rigid rotation per fruit, shared by every vertex of its plume.
    const m=rotation.makeRotationFromQuaternion(rot).elements;
    const end=f.end*3;
    for(let i=f.start*3;i<end;i+=3,offset+=3){
      const x=(source[i]-f.origin.x)*scale,y=(source[i+1]-f.origin.y)*scale,z=(source[i+2]-f.origin.z)*scale;
      target[offset]=m[0]*x+m[4]*y+m[8]*z+centre.x;
      target[offset+1]=m[1]*x+m[5]*y+m[9]*z+centre.y;
      target[offset+2]=m[2]*x+m[6]*y+m[10]*z+centre.z;
    }
  }
  return carry;
}

export function gust(geometry,{position:source,fruits:particles}){
  const attr=geometry.attributes.position;
  const carry=seedFlight();
  let time=0;
  return dt=>{
    time+=dt;
    for(const f of particles){
      const t=time-f.delay;
      if(t>0&&!sheltered(f))carry(f,t,source,attr.array,f.start*3);
    }
    attr.needsUpdate=true;geometry.computeVertexNormals();
    return time<flightSeconds;
  };
}
