import {Matrix3, Mesh, PlaneGeometry, ShaderMaterial, Vector3} from 'three';
import {STAR_POINTS_GLSL} from '../../src/core/sky.js';
import {EARTH_RADIUS} from './body.js';

// The library's star and Milky Way pictures. They are drawn, not measured: no real constellation is in them.
export const STAR_PICTURES = {stars: new URL('../../assets/weather/stars.png', import.meta.url), galaxy: new URL('../../assets/weather/galaxy.png', import.meta.url)};

// Behind the Moon there is the sun, Earth and the stars. The stars are on the same light scale as the ground (light.js):
// in sunlight they stay far below what a screen can show, and they come out as the eye opens.
const fragmentShader = `
uniform vec3 sun,earth,earthX,earthY,earthZ;
uniform float earthSize,sunSize,exposure,softbox;
uniform vec3 above;
uniform sampler2D earthMap,tStars,tGalaxy;
uniform mat3 toStars;
uniform float starLight,galaxyLight;
varying vec3 view;
${STAR_POINTS_GLSL}
void main(){
  vec3 ray=normalize(view);
  float away=acos(clamp(dot(ray,sun),-1.,1.));
  // The glare goes when Earth covers the sun: a lunar eclipse, seen from here.
  float open=smoothstep(earthSize-sunSize,earthSize+sunSize,acos(clamp(dot(sun,earth),-1.,1.)));
  // Bright enough for the post pass to bloom and to throw its rays. A wide, soft source keeps the coarse rays free of dots.
  vec3 colour=vec3(1.,.97,.92)*(smoothstep(sunSize*1.15,sunSize*.85,away)*2.2+open*(2.1*exp(-away*24.)+.07*exp(-away*5.)));
  if(starLight>0.){
    // The star map is fixed among the stars. They do not twinkle: there is no air.
    vec3 fixedRay=toStars*ray;
    vec2 uv=vec2(atan(fixedRay.y,fixedRay.x)*.15915494+.5,asin(clamp(fixedRay.z,-1.,1.))*.31830989+.5);
    colour+=starPoints(uv,starLight)+equirectSample(tGalaxy,uv)*galaxyLight;
  }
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
    // Oceans mirror the sun, the air scatters blue at the rim, and dusk is warm.
    float glint=pow(max(0.,dot(reflect(ray,n),sun)),60.)*smoothstep(.12,.0,map.r-map.b*.8);
    vec3 dusk=mix(vec3(1.,.55,.3),vec3(1.),smoothstep(0.,.35,day));
    colour=((map*map*1.2+glint*.8)*dusk+vec3(.1,.26,.66)*(.12+1.1*air))*smoothstep(-.1,.3,day)*max(.1,day)*exposure*.5;
    colour*=smoothstep(1.,.985,rim);
  }else if(c>0.)colour+=vec3(.16,.34,.75)*exp(-(rim-1.)*34.)*smoothstep(-.1,.4,dot(normalize(ray-earth*c),sun))*.5;
  // For reflections only: a soft light from above and from the side of the sun.
  colour+=softbox*vec3(.86,.94,1.)*(.25+.75*smoothstep(-.1,1.,dot(ray,normalize(above+sun*.8))));
  gl_FragColor=vec4(colour,1.);
}`;
const SUN_RADIUS = 0.0047; // radians
// pictures: {stars, galaxy} textures of STAR_PICTURES.
export function createSky(earthMap, pictures) {
  const uniforms = Object.fromEntries(['sun', 'earth', 'earthX', 'earthY', 'earthZ'].map((k) => [k, {value: new Vector3()}]));
  Object.assign(uniforms, {earthSize: {value: 0}, sunSize: {value: 0}, exposure: {value: 1}, softbox: {value: 0}, above: {value: new Vector3()}, earthMap: {value: earthMap}, tStars: {value: pictures.stars}, tGalaxy: {value: pictures.galaxy}, toStars: {value: new Matrix3()}, starLight: {value: 0}, galaxyLight: {value: 0}});
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms,
      fragmentShader,
      // The ray comes from the camera that draws, so the probe's six views see the same sky.
      vertexShader:
        'varying vec3 view;void main(){view=transpose(mat3(viewMatrix))*vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);gl_Position=vec4(position.xy,1.,1.);}',
      depthWrite: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 10; // after the ground, so covered pixels cost nothing
  return {
    mesh,
    // enlarge: 1 is true size, more is a stand-in that reads better on a screen.
    // stars, galaxy: brightness of a full pixel of their pictures as drawn, exposure included. 0 leaves them out at no cost.
    set(sky, exposure, enlarge, softbox = 0, up = sky.sun, stars = 0, galaxy = 0) {
      const {x, y, z} = sky.axes;
      uniforms.toStars.value.set(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z);
      uniforms.starLight.value = stars;
      uniforms.galaxyLight.value = galaxy;
      uniforms.softbox.value = softbox;
      uniforms.above.value.copy(up).normalize();
      uniforms.sunSize.value = SUN_RADIUS * enlarge;
      uniforms.sun.value.copy(sky.sun);
      uniforms.earth.value.copy(sky.earth);
      sky.earthAxes.forEach((axis, i) => uniforms['earth' + 'XYZ'[i]].value.copy(axis));
      uniforms.earthSize.value = (EARTH_RADIUS / sky.distance) * enlarge;
      uniforms.exposure.value = exposure;
    },
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
