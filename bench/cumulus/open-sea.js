import * as THREE from 'three';
import {airGLSL, EARTH_RADIUS} from '../../src/weather/three/open-sky.js';
import {cloudShade} from '../../src/weather/three/cloud-cover.js';

// A plain round sea under the open sky, on to the horizon, in the shade of the clouds and in the same air.
export const SEA_FAR = 1250000; // m
const HALF = 800000, // m: past the horizon seen from 38 km
  CELLS = 256;

export function createOpenSea(volume, wind, cloudBase) {
  const shade = cloudShade(volume),
    light = {value: new THREE.Vector3(0, 1, 0)};
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * HALF, 2 * HALF, CELLS, CELLS).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: {...shade.uniforms, wind: {value: wind}, light, dusk: volume.uniforms.dusk, seaHorizon: volume.horizon},
      vertexShader: `varying vec3 world;
 void main(){
 world=(modelMatrix*vec4(position,1.)).xyz;
 vec3 seen=world;
 vec2 away=world.xz-cameraPosition.xz;
 seen.y-=dot(away,away)*${(0.5 / EARTH_RADIUS).toExponential(6)};
 gl_Position=projectionMatrix*viewMatrix*vec4(seen,1.);
 }`,
      fragmentShader: `varying vec3 world;
 uniform float dusk;uniform vec3 seaHorizon,light;uniform vec2 wind;
 ${shade.glsl}
 ${airGLSL}
 void main(){
 vec2 above=world.xz-wind+light.xz*(${cloudBase.toFixed(1)}/max(.08,light.y));
 float pixel=max(length(dFdx(world.xz)),length(dFdy(world.xz)));
 float open=dot(openAbove(above/8960.+.5,pixel),flightLight.xyz);
 vec3 water=mix(vec3(.015,.125,.18),vec3(.045,.07,.155),dusk)*(.45+.65*open)*mix(.08,1.,flightLight.w);
 gl_FragColor=vec4(mix(water,seaHorizon,airVeil(cameraPosition.y,0.,distance(world,cameraPosition))),1.);
 }`,
    }),
  );
  sea.frustumCulled = false;
  sea.userData.update = (day) => light.value.copy(day.lightDir);
  return sea;
}
