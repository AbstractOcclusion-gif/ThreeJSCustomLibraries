import {profileGLSL} from './profile.js';
import {fogTapGLSL} from './height-fog.js';

// Three pressure bands on the globe. Inside the regional flight zone the
// two upper bands are integrated over depth by both rendering passes.
export const weatherGLSL7 = `
${profileGLSL}
uniform highp sampler2DArray weatherCube;
uniform vec4 weatherTime,nearCover,upperWind,cellPhase;
uniform vec3 decks;
${fogTapGLSL}
vec4 fieldNoise(vec2 p){
 return textureLod(weatherCube,vec3(p,72.),0.);
}
float stratum(vec2 p, float h, bool ice, vec2 speed){
 vec2 axis=speed/max(.1,length(speed));
 vec2 q=vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
 if(ice){
   q*=vec2(.79,1.11);
   q+=vec2(.68*sin(.41*q.y+h),.77*sin(.48*q.x-1.6*h));
 }
 vec4 a=fieldNoise((q+vec2(h*1.6,h*.41))/52.);
 vec4 b=fieldNoise((q*mat2(.8,.6,-.6,.8)+a.rg*1.4)/13.);
 float strands=1.;
 float shape=a.r*.47+a.g*.19+b.r*.21+b.b*.13;
 if(ice){
   // Long filaments follow the pressure-level flow, with small crosswind curls.
   vec2 streamer=q*vec2(.095,.16)+a.rg*.11+vec2(h*.18,h*.027);
   vec4 fibres=fieldNoise(streamer);
   shape=.47*shape+.27*b.r+.18*fibres.r+.08*fibres.g;
   shape=.5+(shape-.5)*1.95;
   // Maintain coherent gaps over depth instead of averaging the whole sky to grey.
   vec4 plume=fieldNoise(q*vec2(.057,.118)+vec2(.16,.48)+a.rg*.031);
   float thread=dot(plume,vec4(.44,.33,.15,.08))+.12*(fibres.b-.5);
   strands=.06+.94*smoothstep(.39,.61,thread);
 }
 float c=ice?nearCover.z:nearCover.y;
 return strands*smoothstep(.36,.68,shape+(c-.5)*.68)*smoothstep(.0,.11,c);
}
vec2 slab(vec3 eye,vec3 ray,float limit,bool ice){
 vec2 bounds=ice?iceBand:midBand;
 float base=bounds.x,thick=bounds.y-base;
 float weight=ice?decks.z:decks.y;
 if(weight==0. || (ice?nearCover.z:nearCover.y)<.003)return vec2(0.);
 float inv=1./(abs(ray.y)<.00001?.00001:ray.y);
 vec2 d=(vec2(base,base+thick)-eye.y)*inv;
 float a=max(0.,min(d.x,d.y)),b=min(limit,max(d.x,d.y));
 if(b<=a)return vec2(0.);
 vec2 speed=ice?upperWind.zw:upperWind.xy;
 vec2 wind=ice?cellPhase.zw:cellPhase.xy;
 // A coarse-to-fine density profile with a diffuse cap and denser base.
 float tau=0.,light=0.;
 for(int i=0;i<5;i++){
   vec3 p=eye+ray*mix(a,b,(float(i)+.5)*.2);
   float h=clamp((p.y-base)/thick,0.,1.);
   float shape=stratum(p.xz-wind*vec2(1.,-1.),h,ice,speed*vec2(1.,-1.));
   float density=shape*smoothstep(0.,.17,h)*(1.-smoothstep(.60,1.,h));
   tau+=density;
   light+=density*(.62+.38*h);
 }
 // The storm seed belongs to the low deck. Keep the upper cover from
 // the archive and limit extinction even on long, grazing paths.
 float alpha=(ice?.20:.56)*(1.-exp(-tau*min(ice?4.:7.,b-a)*(ice?.14:.24)*weight));
 return vec2(alpha,light/max(.001,tau));
}
vec4 strata(vec3 eye,vec3 ray,float limit,float day){
 vec2 ice=slab(eye,ray,limit,true),water=slab(eye,ray,limit,false);
 vec3 a=mix(vec3(.012,.024,.044),vec3(.95,.956,1.),day)*ice.y;
 vec3 b=mix(vec3(.008,.015,.038),vec3(.80,.86,.97),day)*water.y;
 float t=(1.-ice.x)*(1.-water.x);
 return vec4(ray.y<0.?a*ice.x+(1.-ice.x)*b*water.x:b*water.x+(1.-water.x)*a*ice.x,t);
}
`;

export function extendFlight(volume, atlas) {
  Object.assign(volume.uniforms, atlas.uniforms);
  const finish = 'gl_FragColor=vec4(mix(lit,overcast,veil),trans*(1.-veil));';
  const clear = 'gl_FragColor=vec4(overcast*veil,1.-veil);return;';
  const src = volume.fragmentShader;
  if (!src.includes(finish) || !src.includes(clear)) throw Error('Missing flight deck integration hook');
  // A clear lower deck still admits cirrus. Stop at opaque scene depth.
  volume.fragmentShader =
    weatherGLSL7 +
    src
      .replace(
        'float visible=depth',
        `
 vec4 aloft=strata(cameraWorld[3].xyz*.001,dir,depth>=infinityDepth?100.:min(100.,length(ray)*.001),smoothstep(-.12,.27,sunDirection.y));
 float visible=depth`,
      )
      .replace(
        clear,
        `
 gl_FragColor=vec4(overcast*veil+aloft.rgb*(1.-veil),aloft.a*(1.-veil));return;`,
      )
      .replace(
        finish,
        finish +
          `
 if(dir.y>0.) gl_FragColor.rgb+=gl_FragColor.a*aloft.rgb;
 else gl_FragColor.rgb=aloft.rgb+aloft.a*gl_FragColor.rgb;
 gl_FragColor.a*=aloft.a;`,
      );
}
