export const colourGLSL = `
#ifdef CANOPY_CARD
uniform sampler2D crownPhoto;
uniform vec4 crownTransform;
uniform vec4 crownGain;
uniform float canopyTint;
vec3 localFoliage(vec3 nativeLeaf,vec2 root,float pine) {
  // Same orientation as the ground, including the survey's 2-pixel collar.
  float amount=canopyTint*crownGain.w;
  if(amount<=0.)return nativeLeaf;
  #ifdef HORIZON
    root-=pageOffset;
  #endif
  vec2 groundUV=crownTransform.xy+root*crownTransform.z;
  vec4 colourSample=textureLod(crownPhoto,groundUV,crownTransform.w);
  vec3 sampleRGB=colourSample.rgb/max(colourSample.a,.1);
  // Reject gaps, glare, near-black pixels, water and conspicuously red roofs.
  float y=dot(sampleRGB,vec3(.24,.64,.12));
  float trust=smoothstep(.55,.95,colourSample.a)*smoothstep(.055,.155,y)*(1.-smoothstep(.51,.76,y));
  trust*=1.-smoothstep(.025,.105,sampleRGB.r-sampleRGB.g);
  trust*=1.-smoothstep(.04,.13,sampleRGB.b-sampleRGB.g);
  // The target stays inside a species-specific envelope. Ground imagery has
  // its own baked shadows. Preserve some leaf brightness under a dark canopy.
  vec3 tint=sampleRGB*crownGain.rgb;
  #ifndef STREAM_CROWN
    tint=(tint-vec3(.053,.065,.09))*1.19+vec3(.029,.039,.017);
  #endif
  vec3 target=tint*mix(vec3(1.,1.08,.88),vec3(.86,1.03,.96),pine);
  target=clamp(target,nativeLeaf*vec3(.65,.66,.72),nativeLeaf*vec3(1.20,1.10,1.42));
  return mix(nativeLeaf,target,amount*trust);
}
#endif
`;
export const cardVertex = `
 // Map the eye to one of 49 views of the upper hemisphere.
 float high=tree.w;
 float pine=step(form.y,0.);
 float seed=fract(sin(dot(mod(tree.xz,vec2(997.)),vec2(7.13,17.41)))*253.38);
 float a=seed*6.2831853;
 float ca=cos(a),sa=sin(a);
 mat2 spin=mat2(ca,sa,-sa,ca);
 vec3 center=tree.xyz+vec3(0.,high*.5,0.);
 vec3 scale=vec3(form.x/.36,high,form.x/.36);
 vec3 look=(localEye-center)/max(scale,vec3(.01));
 look.xz=spin*look.xz;
 look.y=max(0.,look.y);
 look/=max(.001,dot(abs(look),vec3(1.)));
 vec2 viewId=clamp(floor(3.5+3.*vec2(look.x-look.z,look.x+look.z)),0.,6.);
 vec2 q=(viewId-3.)/6.;
 vec3 front=vec3(q.x+q.y,0.,q.y-q.x);
 front.y=1.-abs(front.x)-abs(front.z);
 front=normalize(front);
 vec3 right=front.y>.999?vec3(1.,0.,0.):normalize(vec3(front.z,0.,-front.x));
 vec3 up=cross(front,right);
 right.xz=right.xz*spin;
 up.xz=up.xz*spin;
 float bare=(1.-pine)*winterPreview;
 kind=bare;
 vec2 species=vec2(mix(step(.51,seed),0.,pine),pine);
 species=mix(species,vec2(1.),bare);
 vec2 frameId=7.*species+viewId;
 vec4 rect=texelFetch(canopyFits,ivec2(frameId),0)*(255./112.);
 int ix=gl_VertexID;
 vec2 corner=vec2(float(ix==1 || ix==2),float(ix>=2));
 // Crop in model space and texture space together so roots stay fixed.
 corner=mix(rect.xy,rect.zw,corner);
 vec3 offset=(corner.x-.5)*right+(corner.y-.5)*up;
 p=center+1.20*scale*offset;
 p.x+=sin(time*1.35+tree.x*.07+tree.z*.05)*(.05+.1*step(3.,weatherMode))*(.5+offset.y);
 slope=right;
 canopyUp=up;
 tile=(frameId+corner)/14.;
 vec3 greens=mix(vec3(.29,.418,.164),vec3(.133,.284,.19),pine);
 if(bare<.5)greens=localFoliage(greens,tree.xz,pine);
 if(datedWeather){
   float warm=smoothstep(.05,.4,seasonalSurface.y-seasonalSurface.z);
   greens=mix(greens,vec3(.415,.31,.16),warm*(1.-pine));
   greens=seasonalPaint(greens,seasonalSurface,smoothstep(-.2,.35,offset.y)*.65);
 }
 paint=(greens+sin(tree.x*.7+tree.z)*vec3(.043,.027,.008))*abs(form.y);
`;
export const cardFragment = `
 vec4 texel=readCrown(tile,kind);
 vec3 data=texel.rgb/texel.a;
 vec2 xy=data.rg*2.-1.;
 vec3 nz=cross(slope,canopyUp);
 n=normalize(slope*xy.x+canopyUp*xy.y+nz*sqrt(max(.02,1.-dot(xy,xy))));
 float wood=1.-smoothstep(.2,.37,data.b);
 vec3 bark=vec3(.30,.23,.168)*(.82+data.b);
 if(datedWeather)bark=seasonalPaint(bark,seasonalSurface,max(n.y,0.)*.65);
 c=mix(c*(.56+.59*data.b),bark,wood);
`;
