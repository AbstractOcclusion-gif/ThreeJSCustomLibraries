import {Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3} from 'three';
import {EARTH_RADIUS} from './body.js';

// Behind the Moon there is only the sun and Earth. In sunlight the stars are far too faint to see.
const fragmentShader = `
uniform vec3 right,top,forward,sun,earth,earthX,earthY,earthZ;
uniform vec2 lens;
uniform float earthSize,exposure;
uniform sampler2D earthMap;
varying vec2 screen;
void main(){
  vec3 ray=normalize(forward+right*screen.x*lens.x+top*screen.y*lens.y);
  float away=acos(clamp(dot(ray,sun),-1.,1.));
  // The glare goes when Earth covers the sun: a lunar eclipse, seen from here.
  float open=smoothstep(earthSize-.0047,earthSize+.0047,acos(clamp(dot(sun,earth),-1.,1.)));
  vec3 colour=vec3(smoothstep(.0052,.0045,away)*4.+.3*exp(-away*60.)*open);
  // Earth as a ball: where the ray meets it gives the place on the map.
  float c=dot(ray,earth),q=c*c-1.+earthSize*earthSize;
  float rim=sqrt(max(0.,1.-c*c))/earthSize;
  if(c>0.&&q>0.){
    vec3 n=normalize(ray*(c-sqrt(q))-earth);
    vec3 p=vec3(dot(n,earthX),dot(n,earthY),dot(n,earthZ));
    vec2 uv=vec2(atan(p.y,p.x)*.15915494+.5,.5-asin(clamp(p.z,-1.,1.))*.31830989);
    vec3 map=textureLod(earthMap,uv,2.5).rgb;
    float day=dot(n,sun);
    float air=pow(1.-max(0.,-dot(n,ray)),2.5);
    colour=(map*map*1.15+vec3(.12,.27,.62)*(.13+.8*air))*smoothstep(-.08,.35,day)*max(.12,day)*exposure*.2;
    colour=1.-exp(-colour);
    colour*=smoothstep(1.,.985,rim);
  }else if(c>0.)colour+=vec3(.16,.34,.75)*exp(-(rim-1.)*42.)*smoothstep(-.1,.4,dot(normalize(ray-earth*c),sun))*.5;
  gl_FragColor=vec4(pow(colour,vec3(1./2.2)),1.);
}`;
export function createSky(earthMap) {
  const uniforms = Object.fromEntries(['right', 'top', 'forward', 'sun', 'earth', 'earthX', 'earthY', 'earthZ'].map((k) => [k, {value: new Vector3()}]));
  Object.assign(uniforms, {lens: {value: new Vector2()}, earthSize: {value: 0}, exposure: {value: 1}, earthMap: {value: earthMap}});
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms,
      fragmentShader,
      vertexShader: 'varying vec2 screen;void main(){screen=position.xy;gl_Position=vec4(position.xy,1.,1.);}',
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // after the ground, so covered pixels cost nothing
  return {
    mesh,
    set(frame, aspect, sky, exposure) {
      uniforms.right.value.copy(frame.right);
      uniforms.top.value.copy(frame.top);
      uniforms.forward.value.copy(frame.forward);
      uniforms.lens.value.set(aspect * frame.half, frame.half);
      uniforms.sun.value.copy(sky.sun);
      uniforms.earth.value.copy(sky.earth);
      sky.earthAxes.forEach((axis, i) => uniforms['earth' + 'XYZ'[i]].value.copy(axis));
      uniforms.earthSize.value = EARTH_RADIUS / sky.distance;
      uniforms.exposure.value = exposure;
    },
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
