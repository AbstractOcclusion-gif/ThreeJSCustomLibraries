// Cost is spent along the ray. Keep enough image samples for ridge silhouettes.
export const nearShare = [0.42, 0.45, 0.49, 0.53, 0.58, 0.64, 0.71];
// Keep Eco at the proven E23.1 ray count. Spend available headroom
// on the width of the bank as well as the steps through it.
export const detailShare = [0.42, 0.47, 0.53, 0.59, 0.66, 0.74, 0.84];
export const nearSteps = [46, 48, 50, 53, 56, 60, 64];
export const coreSettings = {firstMetres: 7, visibilityMetres: 105, history: 0.78};
// A full-width dither that moves every frame only settles over a longer history.
// Each retained frame adds one phase of the sequence to the average.
export const convergence = {history: 0.93, frames: 16};

// The first cell is independent of the horizon. Reserve short strides only
// when that sample lands in the bank. Blend the tail back into the full
// planetary segment instead of ending the march at the edge of a local box.
export const setup23 = `
 float eyeMass=0., fringe23=0.;
 float local23=1.-smoothstep(.0,1.8,start);
 float first23=min(reach*width,${coreSettings.firstMetres}e-3+.015*start);
 float launch23=mix(reach*mix(width,width*width,curve),first23,local23);
`;
export const stride23 = `
 float v23=float(i)/float(samples-1);
 float sq23=v23*v23;
 float cubic23=sq23*v23;
 float fine23=mix(cubic23,cubic23*sq23,eyeMass);
 float tail23=reach-launch23;
 float reserve23=min(tail23,first23*float(samples-1));
 float strideEnd=launch23+reserve23*v23+(tail23-reserve23)*fine23;
 boundary=mix(boundary,start+strideEnd,local23);
`;

// Flyby's 154 m folds and their finer streaks affect interior scattering,
// never the weather threshold sampled by the wings and shadow receivers.
export const interior23 = `
 float core23=smoothstep(.018,.156,noise.w)*(1.-smoothstep(.18,1.1,t));
 if(core23>.001){
   vec3 fold=(vec3(region.xy*cellSpan,h*3.48)+clockSeconds*vec3(.00146,-.00313,-.00036))/.154;
   // Stationary scales in the advected field avoid swimming as the eye moves.
   float fibres=detailed?smoothstep(.03,.52,eyeMass)*(1.-smoothstep(.055,.185,t)):0.;

   vec4 billow=textureLod(eddy,fold,0.);
   float streak=textureLod(eddy,fold.yzx*1.96+billow.xyz*.21,0.).w;
   float cloudLight=.64+.66*smoothstep(.18,.81,billow.w*.7+streak*.3)+.19*dot(ray,sun);
   float milk=(.46+.28*h+.13*cell.g+.095*noise.y+.065*noise.z)*cloudLight;
   // As in Tailfin, retain short-range wisps at the edge of the
   // view. Reuse the first three actual in-volume positions, already
   // advected, clipped to scene depth and weighted by extinction.
   if(i<3&&t<.026&&eyeMass>.02){
     vec3 nearPos=vec3(region.xy*cellSpan,h*3.48)+clockSeconds*vec3(.001,-.002,-.0004);
     vec4 curl=textureLod(eddy,nearPos/(.064+.023*float(i)),0.);
     float periphery=1.-pow(max(0.,dot(ray,forward)),4.);
     float fibre=smoothstep(.39,.75,dot(curl.xw,vec2(.55,.45)))-.43;
     fringe23+=eyeMass*fibre*(.09+.13*periphery)*(1.-smoothstep(.017,.026,t));
   }
   if(fibres>0.){
     float curl=textureLod(eddy,fold*2.6,0.).w;
     milk*=1.+fibres*(.76*(smoothstep(.18,.82,curl)-.5)+.13*noise.z);
   }
   milk*=1.+fringe23;
   shade=mix(shade,milk,.87*core23);
   // As in the local flight, 2% transmission defines visibility. Fade
   // gradually into this extra extinction as the eye enters dense cloud.
   float inside=${((-Math.log(0.02) * 1000) / coreSettings.visibilityMetres).toFixed(5)};
   sigma=mix(sigma,inside,.70*core23);
 }
`;
