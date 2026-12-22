import {localWeight} from './flyby-field.js';

export const layers17 = `
uniform bool fly17;
// A single atlas keeps the sampler count unchanged on WebGL2. Use the
// same terrain weights for both layers before the front-to-back blend.
void layers17(vec2 uv,float z,out vec4 earth,out vec4 local){
 ivec2 size=textureSize(puffImage,0);
 size.x/=2;
 if(!clipWeather){
   vec2 tc=clamp(uv,.5/vec2(size),1.-.5/vec2(size));
   tc.x*=.5;
   earth=texture2D(puffImage,tc);
   local=texture2D(puffImage,tc+vec2(.5,0.));
   return;
 }
 vec2 p=uv*vec2(size)-.5,f=fract(p);
 earth=vec4(0.);local=vec4(0.);
 float total=0.,nearTotal=0.;
 float ceiling17=surfaceCode(11.9,heightKm);
 for(int i=0;i<4;i++){
   ivec2 delta=ivec2(i%2,i/2);
   ivec2 at=clamp(ivec2(floor(p))+delta,ivec2(0),size-1);
   vec4 tap=texelFetch(puffImage,at,0);
   vec2 w=mix(1.-f,f,vec2(delta));
   float keep=1.-smoothstep(.005,tap.a>z?.029:.062,abs(z-tap.a));
   float weight=w.x*w.y*keep;
   earth+=weight*tap;
   // Ground farther than the local march is sky for this layer.
   float dz=abs(min(ceiling17,z)-min(ceiling17,tap.a));
   float nearWeight=w.x*w.y*(1.-smoothstep(.005,tap.a>z?.029:.062,dz));
   nearTotal+=nearWeight;
   local+=nearWeight*texelFetch(puffImage,at+ivec2(size.x,0),0);
   total+=weight;
 }
 // No matching sample on a thin ridge: assume half-lit air, not full shade.
 earth.b+=.6*max(0.,.015-total);
 earth/=max(.015,total);
 local.a+=max(0.,.015-nearTotal);
 local/=max(.015,nearTotal);
}

vec3 compose17(vec3 color,vec4 cloud,float strength){
 // Flyby returns premultiplied RGB and remaining transmittance.
 return mix(color,cloud.rgb+cloud.a*color,${localWeight}*strength);
}
`;
