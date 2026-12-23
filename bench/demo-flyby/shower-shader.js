import {moistureGLSL} from './wetness.js';
// Shared ground footprint. Zero strength restores the underlying weather preset.
export const showerSurface = /* glsl */ `
uniform vec4 shower,stormHit,stormFX;
uniform float showerTime;
 ${moistureGLSL}
float rainAt(vec2 site){
 vec2 p=(site-shower.xy)*shower.z;
 return shower.w*(1.-smoothstep(.05,1.,dot(p,p)));
}
// A fresh impact per cycle. The radius is bounded by the distance to
// the cell edge so that no wave is cut in half. Use only world time and
// position to keep paused views stable when the camera orbits.
float dropWave(vec2 uv,float t){
 vec2 cell=floor(uv);
 vec3 h=fract(cell.xyx*vec3(.1031,.103,.0973));
 h+=dot(h,h.yzx+33.33);
 vec3 seed=fract((h.xxy+h.yzz)*h.zyx);
 float clock=seed.x+t*(.92+1.24*seed.y);
 float age=fract(clock);
 vec3 hit=fract(seed.yzx+floor(clock)*vec3(.618034,.414214,.732051));
 hit=fract((hit.yzx+7.13)*(hit.zxy+hit.xyz*3.71));
 float size=.13+.21*hit.z;
 vec2 q=fract(uv)-.5+(hit.xy-.5)*(.90-2.*size);
 float r=length(q);
 float front=size*(.1+age*(1.22-.32*age));
 float width=.017+.024*seed.z;
 float crest=1.-smoothstep(.006,width,abs(r-front));
 float arc=clamp(.65+dot(q,seed.yz-.5)*5.,.13,1.);
 float splash=(1.-smoothstep(.008,.053,r))*(1.-smoothstep(.02,.17,age));
 return (splash+crest*arc)*(1.-age)*(.48+.79*hit.z);
}
float impactRing(vec2 p,float t){
 return dropWave(mat2(.8,.6,-.6,.8)*p*1.35,t);
}
float strikeLight(vec3 site){
 if(stormHit.w<=0.)return 0.;
 vec3 delta=(site-stormHit.xyz)*.004;
 return stormHit.w/(1.+dot(delta,delta));
}
float showerShade(vec2 site){
 vec2 p=(site-shower.xy)*shower.z;
 return shower.w*(1.-smoothstep(.15,2.25,dot(p,p)));
}
`;

// Intersect one slanted column, clipping the visible chord to the ground/scene and
// cloud base. Sample the existing curl atlas along the fall lines. No second march.
const curtain = /* glsl */ `
uniform vec4 shower,stormHit;
uniform float showerTime;
vec4 rainLayer(vec3 eyePos,vec3 direction,float visible,float daylight,out float rainDepth){
 rainDepth=visible;
 vec4 emptyLayer=vec4(0.,0.,0.,1.);
 if(shower.w<=0.)return emptyLayer;
 vec2 slant=vec2(.17,.075);
 vec2 p=eyePos.xz-shower.xy+eyePos.y*slant;
 vec2 v=direction.xz+direction.y*slant;
 float a=max(dot(v,v),.000001);
 float closest=-dot(p,v)/a;
 vec2 radial=p+v*closest;
 float r=1./shower.z;
 float chord=r*r-dot(radial,radial);
 if(chord<=0.)return emptyLayer;
 float halfSpan=sqrt(chord/a);
 float invY=1./(abs(direction.y)<.00001?.00001:direction.y);
 float floorT=(-25.-eyePos.y)*invY;
 float capT=(700.-eyePos.y)*invY;
 float entry=max(max(0.,closest-halfSpan),min(floorT,capT));
 float exitT=min(min(visible,closest+halfSpan),max(floorT,capT));
 if(exitT<=entry)return emptyLayer;
 float mid=.5*(entry+exitT);
 rainDepth=mid;
 vec2 q=p+mid*v;
 // Bands advect inside the rain shaft, with lighter, finer streaks at its edges.
 float height=clamp((eyePos.y+direction.y*mid)/700.,0.,1.);
 vec3 uv=vec3(q/720.,showerTime*.019+height*.22);
 vec3 bands=textureLod(eddy,uv,0.).xyz;
 float wisps=textureLod(eddy,uv*vec3(3.2,3.2,.35)+.035*bands,0.).w;
 float edge=1.-smoothstep(.08,1.,dot(q,q)*shower.z*shower.z);
 float density=clamp(.19+bands.x*.87+wisps*.52,.36,1.56);
 // Allow the shelf to show through the longest chords. At a distance the
 // lower shaft picks up softer skylight from the air over the harbour.
 float distant=smoothstep(250.,1350.,mid);
 float opticalDepth=(exitT-entry)*.0034*edge*density*shower.w;
 float transmittance=exp(-opticalDepth/(1.+(.16+.48*distant)*opticalDepth));
 vec3 daylightTint=mix(vec3(.162,.24,.335),vec3(.065,.098,.155),height);
 daylightTint+=distant*vec3(.052,.031,.018);
 vec3 rainColour=mix(vec3(.016,.029,.065),daylightTint,daylight)*(.77+.31*bands.y+.15*wisps);
 return vec4(rainColour*(1.-transmittance),transmittance);
}
`;

export function attachShower(volume, cell) {
  const time = {value: 0};
  Object.assign(volume.uniforms, {shower: {value: cell}, showerTime: time});
  function patch(key, code) {
    if (!volume.fragmentShader.includes(key)) throw Error('Missing Flyby shower hook ' + key);
    volume.fragmentShader = volume.fragmentShader.replace(key, code);
  }
  // The dawn mist compositor orders its layers above and below the horizon.
  // Add the local shower once, after both layers, so a shaft crossing the horizon
  // is never cut in half. Reuse its depth-clipped ray and reprojection hit.
  patch('void drawHigh(){', curtain + '\nvoid drawHigh(){');
  patch('void main(){', 'void drawAtmosphere(){');
  volume.fragmentShader += `
  void main(){
    drawAtmosphere();
    if(shower.w<=0.)return;
    float rainDepth;
    vec4 rain=rainLayer(cameraWorld[3].xyz,lowDir,lowLimit,flightLight.w,rainDepth);
    float above=smoothstep(520.,700.,cameraWorld[3].y);
    float weight=(1.-rain.a)*mix(1.,gl_FragColor.a,above);
    hit.r=mix(hit.r,rainDepth/range,weight);
    vec3 sheet=rain.rgb;
    if(stormHit.w>0.){
      vec3 centre=stormHit.xyz+vec3(-35.,325.,22.)-cameraWorld[3].xyz;
      float proj=clamp(dot(centre,lowDir),0.,lowLimit);
      vec3 delta=(centre-proj*lowDir)*.004;
      float scatter=stormHit.w/(1.+dot(delta,delta));
      sheet+=vec3(.17,.28,.59)*scatter*(1.-rain.a);
    }
    gl_FragColor.rgb=mix(sheet+rain.a*gl_FragColor.rgb,gl_FragColor.rgb+gl_FragColor.a*sheet,above);
    gl_FragColor.a*=rain.a;
  }`;
  // Bias both the distance used to skip empty cells and the warped sample. Only
  // shorten steps in the shelf. Keep the original iteration cap and cache.
  patch(
    'if(amount<=0. || end<=t || uCloudDensity<=0.)',
    'if(end<=t || ((amount<=0. || uCloudDensity<=0.) && shower.w<=0.))',
  );
  patch(
    'raw=d;',
    `raw=d;
    float shelf=-1000.;
    if(shower.w>0.){
      vec2 local=(p.xz+uCloudOffset-shower.xy)*shower.z;
      shelf=320.*shower.w-198.-133.*dot(local,local)-abs(p.y-815.)*.36+(c.r-.5)*140.;
      d=raw=max(d,shelf);
    }`,
  );
  patch(
    'float mass=smoothstep',
    `d=max(d,shelf+noise*freq);
    float mass=smoothstep`,
  );
  patch(
    'lit+=mix(shade,mist,aerial)*weight;',
    `
    shade*=mix(vec3(1.),vec3(.19,.245,.345),smoothstep(-65.,39.,shelf));
    if(stormHit.w>0.){
     vec3 nearStrike=(p+vec3(uCloudOffset.x,0.,uCloudOffset.y)-stormHit.xyz-vec3(-62.,690.,38.))*.003;
     shade+=vec3(.62,.95,1.7)*stormHit.w/(1.+dot(nearStrike,nearStrike));
    }
    lit+=mix(shade,mist,aerial)*weight;`,
  );
  return time;
}
