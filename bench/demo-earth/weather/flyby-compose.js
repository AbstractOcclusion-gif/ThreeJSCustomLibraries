import {localWeight} from './flyby-field.js';

export const layers17 = `
uniform bool fly17;
// Three panels side by side: the distant clouds, the near ones, and how far both
// are. A single atlas keeps the sampler count unchanged on WebGL2. Use the
// same terrain weights for both layers before the front-to-back blend.
void layers17(vec2 uv,float z,out vec4 earth,out vec4 local){
 ivec2 size=textureSize(puffImage,0);
 size.x/=3;
 if(!clipWeather){
   vec2 tc=clamp(uv,.5/vec2(size),1.-.5/vec2(size));
   tc.x/=3.;
   earth=texture2D(puffImage,tc);
   local=texture2D(puffImage,tc+vec2(1./3.,0.));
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
 // A tree top, a ridge or a tile edge can be thinner than a cloud pixel, so
 // no tap lies at its distance. First look a little further around. Failing
 // that, the distance of the cloud itself tells whether it hides the pixel.
 if(total<.015||nearTotal<.015){
   vec4 far=vec4(0.),close=vec4(0.),farSoft=vec4(0.),closeSoft=vec4(0.);
   float farSum=0.,closeSum=0.,soft=0.;
   float km=(exp2(z*11.32)-1.)/10.;
   for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
     ivec2 at=clamp(ivec2(floor(p+.5))+ivec2(x,y),ivec2(0),size-1);
     vec4 tap=texelFetch(puffImage,at,0),mist=texelFetch(puffImage,at+ivec2(size.x,0),0);
     vec2 cloudKm=texelFetch(puffImage,at+ivec2(2*size.x,0),0).rg;
     float reach=1./(1.+float(x*x+y*y));
     float a=reach*(1.-smoothstep(.005,.062,abs(z-tap.a)));
     float b=reach*(1.-smoothstep(.005,.062,abs(min(ceiling17,z)-min(ceiling17,tap.a))));
     far+=a*tap;farSum+=a;
     close+=b*mist;closeSum+=b;
     vec2 hides=1.-smoothstep(vec2(.8*km),vec2(1.05*km),cloudKm);
     farSoft+=reach*vec4(tap.rg*hides.y,tap.ba);
     closeSoft+=reach*mix(vec4(0.,0.,0.,1.),mist,hides.x);
     soft+=reach;
   }
   if(total<.015){
     earth=farSum>.015?far:farSoft;
     total=farSum>.015?farSum:soft;
   }
   if(nearTotal<.015){
     local=closeSum>.015?close:closeSoft;
     nearTotal=closeSum>.015?closeSum:soft;
   }
 }
 earth/=total;
 local/=nearTotal;
}

vec3 compose17(vec3 color,vec4 cloud,float strength){
 // Flyby returns premultiplied RGB and remaining transmittance.
 return mix(color,cloud.rgb+cloud.a*color,${localWeight}*strength);
}
`;
