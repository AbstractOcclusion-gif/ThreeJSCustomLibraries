import * as T from 'three';

// What a camera lens adds when it faces the sun: a starburst on it, then a ring and ghosts of the six-bladed aperture on
// the line from the sun through the middle of the picture. Drawn, not photographed, so there is no picture to load.
// along: 0 on the sun, 1 in the middle of the picture, 2 opposite the sun. size: half its height, in picture heights.
const SHAPES = {star: 0, ghost: 1, ring: 2};
const PIECES = [
  {shape: 'star', along: 0, size: 0.42, light: 0.85, colour: [1, 0.95, 0.86]},
  {shape: 'ghost', along: 0.42, size: 0.035, light: 0.2, colour: [1, 0.72, 0.4]},
  {shape: 'ghost', along: 0.62, size: 0.062, light: 0.12, colour: [0.55, 1, 0.62]},
  {shape: 'ghost', along: 0.84, size: 0.022, light: 0.26, colour: [0.6, 0.8, 1]},
  {shape: 'ghost', along: 1.22, size: 0.05, light: 0.15, colour: [1, 0.55, 0.38]},
  {shape: 'ghost', along: 1.46, size: 0.105, light: 0.1, colour: [0.45, 0.72, 1]},
  {shape: 'ghost', along: 1.7, size: 0.04, light: 0.17, colour: [0.78, 0.58, 1]},
  {shape: 'ghost', along: 2.05, size: 0.16, light: 0.085, colour: [0.5, 1, 0.82]},
  {shape: 'ring', along: 1.85, size: 0.36, light: 0.13, colour: [1, 1, 1]},
];
const WARM = {from: 0.4, to: 0.05, colour: new T.Color(1, 0.7, 0.42)}; // sine of the sun's height, high to low

// layers: the uniforms of the final pass that say what stands before the sun (sceneDepth, tClouds, hasClouds, tAir, hasAir).
export function createLensFlare({sceneDepth, tClouds, hasClouds, tAir, hasAir}) {
  const geometry = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2, 2));
  const pack = (values, n) => new T.InstancedBufferAttribute(new Float32Array(values), n);
  geometry.setAttribute('piece', pack(PIECES.flatMap((p) => [p.along, p.size, SHAPES[p.shape], p.light]), 4));
  geometry.setAttribute('colour', pack(PIECES.flatMap((p) => p.colour), 3));
  geometry.instanceCount = PIECES.length;
  const uniforms = {
    sceneDepth,
    tClouds,
    hasClouds,
    tAir,
    hasAir,
    sun: {value: new T.Vector3()}, // where it is on screen (-1 to 1), and the strength of the flare
    warmth: {value: new T.Color()},
    aspect: {value: 1},
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    toneMapped: false,
    depthTest: false,
    depthWrite: false,
    // Screen: light on light brightens without burning out.
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcColorFactor,
    vertexShader: `
 attribute vec4 piece;
 attribute vec3 colour;
 uniform highp sampler2D sceneDepth;
 uniform sampler2D tClouds,tAir;
 uniform bool hasClouds,hasAir;
 uniform vec3 sun,warmth;
 uniform float aspect;
 varying vec2 corner;
 varying vec3 light;
 varying float shape;
 const int LOOKS=16;          // points on and around the sun's disc, so it dims smoothly behind an edge
 const float DISC=.014;       // their reach, in picture heights
 float sunShowing(){
   float shown=0.;
   for(int i=0;i<LOOKS;i++){
     float turn=float(i)*2.39996,reach=DISC*sqrt((float(i)+.5)/float(LOOKS));
     vec2 uv=clamp(sun.xy*.5+.5+reach*vec2(cos(turn)/aspect,sin(turn)),0.,1.);
     float open=step(1.,textureLod(sceneDepth,uv,0.).r);
     if(hasClouds)open*=textureLod(tClouds,uv,0.).a;
     if(hasAir)open*=textureLod(tAir,uv,0.).a;
     shown+=open;
   }
   return shown/float(LOOKS);
 }
 void main(){
   corner=position.xy;
   shape=piece.z;
   light=colour*warmth*piece.w*sun.z*sunShowing();
   gl_Position=vec4(sun.xy*(1.-piece.x)+2.*piece.y*position.xy*vec2(1./aspect,1.),0.,1.);
 }`,
    fragmentShader: `
 varying vec2 corner;
 varying vec3 light;
 varying float shape;
 void main(){
   float r=length(corner);
   if(r>=1.)discard;
   vec3 glow;
   if(shape<.5){
     float angle=atan(corner.y,corner.x),out1=1.-r;
     float blades=pow(abs(cos(3.*angle+.35)),90.);
     float fine=pow(abs(sin(8.*angle+1.1)),30.)*.35+pow(abs(sin(13.*angle+.4)),40.)*.2;
     glow=vec3(.8*exp(-34.*r*r)+.3*exp(-5.*r)*out1+(blades+fine)*out1*out1*out1*.55/(1.+5.*r));
   }else if(shape<1.5){
     vec2 q=abs(mat2(.966,.259,-.259,.966)*corner);
     float hexagon=max(dot(q,vec2(.866,.5)),q.y)*1.155;
     // Glass bends red and blue apart, which colours the rim.
     glow=smoothstep(vec3(1.,.97,.94),vec3(.9,.86,.82),vec3(hexagon))*mix(.45,1.,smoothstep(.3,.95,hexagon));
   }else{
     vec3 off=(r-vec3(.9,.86,.82))/.04;
     glow=exp(-off*off);
   }
   gl_FragColor=vec4(light*glow,1.);
 }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    // x, y: the sun on screen, -1 to 1. height: sine of its height over the horizon. strength: 0 = no flare.
    aim(x, y, height, strength, aspect) {
      mesh.visible = strength > 0;
      uniforms.sun.value.set(x, y, strength);
      uniforms.warmth.value.setRGB(1, 1, 1).lerp(WARM.colour, T.MathUtils.smoothstep(WARM.from - height, 0, WARM.from - WARM.to));
      uniforms.aspect.value = aspect;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
