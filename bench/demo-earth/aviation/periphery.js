// Final composite only. Three inward taps stretch scenery towards the edge.
// Explicit LOD keeps these samples valid inside a spatially varying branch.
// The middle of the image, aircraft overlay, bloom and HUD get no extra taps.
export const periphery = {
  uniforms: {uEdgeMotion: {value: 0}},
  glsl: `
 uniform float uEdgeMotion;
 vec3 edgeSample(vec2 p) {
   vec3 c=textureLod(tDiffuse,p,0.).rgb;
   if(hasClouds){
     vec4 cloud=textureLod(tClouds,p,0.);
     c=c*cloud.a+cloud.rgb;
   }
   return c;
 }
 vec3 sceneFilter(vec3 colour,vec2 p) {
   if(uEdgeMotion<=0.001) return colour;
   vec2 axis=p-.5;
   vec2 q=axis*2.;
   float edge=smoothstep(.31,1.12,dot(q*q,q*q));
   if(edge<=.001) return colour;
   vec2 stepUV=axis*(.010*uEdgeMotion*edge);
   vec3 streak=.44*edgeSample(p-stepUV)+.34*edgeSample(p-2.*stepUV)+.22*edgeSample(p-3.*stepUV);
   return mix(colour,streak,.76*edge);
 }`,
};
