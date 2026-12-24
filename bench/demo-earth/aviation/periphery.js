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
   // The old fourth-power mask reached half strength only in the
   // outermost 4% along the horizontal centreline. Use a softer ellipse.
   float radius2=dot(q,q);
   float edge=smoothstep(.22,1.,radius2);
   if(edge<=.005) return colour;
   // Stagger the four taps by a fixed fraction per pixel, without time
   // noise or a history buffer. Keep the centre and overlay untouched.
   float phase=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
   vec2 stepUV=axis*(.018*uEdgeMotion*edge);
   vec2 start=p-stepUV*(.6+.8*phase);
   vec3 streak=.34*edgeSample(start)+.28*edgeSample(start-stepUV)
              +.22*edgeSample(start-2.*stepUV)+.16*edgeSample(start-3.*stepUV);
   return mix(colour,streak,.86*edge);
 }`,
};
