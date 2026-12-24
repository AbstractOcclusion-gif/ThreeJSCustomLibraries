import {atlanticGLSL} from './atlantic.js';
export const cubeSampling = `
${atlanticGLSL}
vec3 cubeUV(vec3 n){
 vec3 a=abs(n);
 if(a.x>=a.y && a.x>=a.z)return vec3(n.y/n.x,n.z/a.x,n.x>=0.?0.:1.);
 if(a.y>=a.z)return vec3(-n.x/n.y,n.z/a.y,n.y>=0.?2.:3.);
 return vec3(n.x/a.z,n.y/n.z,n.z>=0.?4.:5.);
}
vec4 measure(vec3 p,float slot){
 return textureLod(weatherCube,vec3((p.xy*96.+96.5)/193.,p.z+slot*6.),0.);
}
vec4 flowAt(vec3 p,float slot,float off){
 vec2 st=(p.xy*47.5+vec2(48.+off,48.))/193.;
 return textureLod(weatherCube,vec3(st,p.z+36.+slot*6.),0.)*255.-128.;
}
vec3 shiftCloud(vec3 n,vec2 velocity,float dt){
 vec3 e=vec3(-n.y,n.x,0.)/max(.00001,length(n.xy));
 return normalize(n+(e*velocity.x+cross(n,e)*velocity.y)*(dt/6371000.));
}
vec3 blendCloud(vec3 n,vec2 speed){
 vec2 uv;
 float weight=atlanticWeight(n,uv);
 if(weight>=1.)return atlanticField(uv);
 float f=weatherTime.z;
 float seconds=weatherTime.y==2.||weatherTime.y==3.?10800.:21600.;
 // Trace both fields to their respective observation times on the sphere.
 vec3 a=cubeUV(shiftCloud(n,speed,-seconds*f));
 vec3 b=cubeUV(shiftCloud(n,speed,seconds*(1.-f)));
 vec3 base=mix(measure(a,weatherTime.x).rgb,measure(b,weatherTime.y).rgb,f);
 if(weight>0.)return mix(base,atlanticField(uv),weight);
 return base;
}
`;
