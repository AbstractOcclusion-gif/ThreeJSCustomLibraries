// Both sides of the lighting calculation use the same local solar projection.
export const SIDE_KM = 72;
// Height of the sun, as the cosine of its zenith angle. Below `gone` shadows run past
// the grid. From `full` up it carries all of the light. Screen rays take over between.
export const GRID_SUN = Object.freeze({gone: 0.04, full: 0.115});
export const lightBasis = `
uniform vec2 columnShift;
const float sunSpan=${SIDE_KM}.;
const float referenceKm=2.;
void lightFrame(out vec3 east,out vec3 north,out vec2 slope){
 east=normalize(vec3(-vertical.y,vertical.x+1.e-7,0.));
 north=cross(vertical,east);
 slope=vec2(dot(sun,east),dot(sun,north))/max(.055,dot(sun,vertical));
}
`;

export const visibilityGLSL = `
float transmissionAt(vec4 paths,float z){
 vec4 f=clamp(vec4((z-lowBand.x)*4./(lowBand.y-lowBand.x))-vec4(0.,1.,2.,3.),0.,1.);
 return paths.x+dot(paths.yzw-paths.xyz,f.xyz)+(1.-paths.w)*f.w;
}
`;

// The storm atlas and the planetary light field never run together.
// Reuse the same texture binding so the planet stays at 16 fragment samplers.
export const projectedLight = `
${lightBasis}
${visibilityGLSL}
uniform bool castShadows,projected,followColumn;
float lightAt(vec3 offset,float z,out float weight){
 vec3 east,north;vec2 slope;
 lightFrame(east,north,slope);
 vec2 p=vec2(dot(offset,east),dot(offset,north))+slope*(referenceKm-z);
 vec2 uv=p/sunSpan+columnShift;
 weight=(1.-smoothstep(.38,.5,max(abs(uv.x),abs(uv.y))))*
   smoothstep(${GRID_SUN.gone},${GRID_SUN.full},dot(vertical,sun))*smoothstep(.004,.012,abs(vertical.z))*
   (followColumn?1.:1.-smoothstep(19.,27.,heightKm));
 if(weight<=0.)return 1.;
 return transmissionAt(textureLod(gulf,uv+.5,0.),z);
}
// Sun on the fog banks. Outside the grid assume broken cloud, as Flyby does.
float airLight(vec3 offset,float km){
 if(!projected||!castShadows)return .68;
 float weight,open=lightAt(offset,km,weight);
 return mix(.68,open,weight);
}
`;

export const receiverGLSL = `
float surfaceExtinction(vec3 n,float elevation,float mu,float r,float lod,vec2 speed,float lowAmount,float lowDensity,vec3 optical){
  // Keep the receiver separate from the cloud visible along the view ray.
  // At grazing angles a break in the deck can reveal a fully shaded coast.
  if(!castShadows||mu<=0.||inspectSea>.5)return 0.;
  float shade=0.,weight=0.;
  if(projected){
    float opening=lightAt((n-vertical)*(radius+elevation),elevation,weight);
    shade=1.-opening;
  }
  if(traceSky&&homeCover<0.){
    if(weight<1.)shade=mix(low57(n,elevation),shade,weight);
    float blocked=1.-(1.-clamp(shade,0.,1.))*upper57(n,elevation);
    return blocked*mix(.53,.96,1.-smoothstep(27.,170.,heightKm))*smoothstep(.0,.095,mu);
  }
  if(weight<1.){
    // Beyond the local light grid use the planetary columns displaced
    // towards the Sun. Keep the low band below the mountain tops.
    float distant=0.;
    if(stormOn>.5&&r<420.){
      distant=coverage(normalize(n+sun*(max(.0,3.04-elevation)/radius)/max(.09,mu)),false).x*decks.x;
      if(cellMotion.z>=0.){
        vec2 p=gulfMetres(n)*.001;
        vec2 light=vec2(dot(sun,siteEast),-dot(sun,siteNorth))/max(.12,mu);
        float body=length(p+light*max(.0,cellShape.x*.45-elevation));
        float wing=length((p+light*max(.0,8.5-elevation)-vec2(5.15,-.62))*vec2(.55,1.));
        float shadeBody=cellShape.y*(1.-smoothstep(2.,5.,body));
        float shadeWing=cellShape.z*(1.-smoothstep(3.,5.,wing));
        distant=max(max(shadeBody,shadeWing),distant*mix(.24,.74,cellShape.y)*smoothstep(9.,42.,length(p)));
      }
    }else if(decks.x>.0&&elevation<lowBand.y){
      float reach=max(0.,2.15-elevation)/max(.09,mu);
      vec3 receiver=normalize(n+sun*(reach/radius));
      float low=0.;
      if(lod<6.7){
        float pole=sign(receiver.z+.000001);
        readRegime(receiver);
        vec4 region=regionalCells(plane(receiver,pole)-windAt(receiver,speed,pole)*clockSeconds*.001);
        float column=textureLod(localCover,region.xy+.5,max(.8,lod)).r;
        low=grouped?bankCover(lowAmount,region,column):column*smoothstep(.04,.40,lowAmount);
        low=mix(lowDensity,low,smoothstep(.0,.012,abs(receiver.z)));
      }
      distant=mix(low,lowDensity,smoothstep(3.8,6.7,lod))*decks.x*(1.-smoothstep(lowBand.x,lowBand.y,elevation));
    }
    shade=mix(distant,shade,weight);
  }
  // Preserve indirect skylight, city emission and the ambient ocean.
  // The specular solar path is part of direct and vanishes under a bank.
  float extinction=1.-(1.-clamp(shade,0.,1.))*(1.-.44*optical.y)*(1.-.13*optical.z);
  float strength=mix(.53,.96,1.-smoothstep(27.,170.,heightKm));
  return strength*extinction*smoothstep(.0,.095,mu);
}
`;
