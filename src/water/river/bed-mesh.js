// The channel of a river as a strip over the host's ground: wet stones, banks and, away from the camera, the painted
// water. Its edges fade into whatever ground lies under it.
import * as T from 'three';
import {CURRENT, float, RIVER, streamBedGLSL} from './bed.js';

const STRIP = Object.freeze({columns: 28, bank: 3, lift: .02}); // m beyond the half width, m above the carved ground
const GROUND = '.16';                                            // grey the bed is mixed from: evenly lit ground
const LEAVES = [.22, .19, .12];
const FADE = [12, 34];                                           // m of ground per pixel over which a river is too small to draw

const VERTEX = /* glsl */`
attribute vec2 place;
attribute vec2 heading;
varying vec3 site,slope;
varying vec2 way,flow;
void main(){
 site=position;slope=normal;way=place;flow=heading;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`;
const fragment = light => /* glsl */`
varying vec3 site,slope;
varying vec2 way,flow;
${light}
${streamBedGLSL(LEAVES)}
void main(){
 groundDx=dFdx(site.xz);groundDy=dFdy(site.xz);
 groundRange=distance(cameraPosition,site);
 float footprint=max(length(groundDx),length(groundDy));
 vec3 ground=vec3(${GROUND});
 vec3 mixed=currentRiver(ground,site.xz,way.x,way.y,flow,riverTime,footprint,1.-smoothstep(${FADE.map(float).join(',')},footprint));
 if(riverCover<.004)discard;
 vec3 colour=max(vec3(0.),(mixed-ground*(1.-riverCover))/riverCover);
 vec3 n=normalize(normalize(slope)+vec3(groundBump.x,0.,groundBump.y)/riverCover);
 fresh.x/=riverCover;
 gl_FragColor=vec4(illuminate(site,n,colour,vec3(0.)),riverCover);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

// heightAt(x, z): the ground with the river carved into it.
export function createRiverBed({rows, heightAt, light, uniforms}) {
  const position = [], place = [], heading = [], index = [], wide = STRIP.columns + 1;
  rows.forEach(({x, z, station, half, dx, dz}, j) => {
    const reach = Math.min(half + STRIP.bank, CURRENT.across / 2 - RIVER.rim);
    for (let i = 0; i < wide; i++) {
      const side = i / STRIP.columns * 2 * reach - reach, px = x - dz * side, pz = z + dx * side;
      position.push(px, heightAt(px, pz) + STRIP.lift, pz);
      place.push(station, side);
      heading.push(dx, dz);
      if (i && j) { const k = j * wide + i; index.push(k - wide - 1, k - wide, k - 1, k - wide, k, k - 1); }
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('place', new T.Float32BufferAttribute(place, 2));
  geometry.setAttribute('heading', new T.Float32BufferAttribute(heading, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const normal = geometry.attributes.normal;
  for (let k = 0; k < normal.count; k++) if (normal.getY(k) < 0) normal.setXYZ(k, -normal.getX(k), -normal.getY(k), -normal.getZ(k));
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
    defines: light.defines, uniforms: {...light.uniforms, ...uniforms}, vertexShader: VERTEX, fragmentShader: fragment(light.glsl),
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'River bed';
  mesh.renderOrder = -1; // under the water's own surface
  return {mesh, dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); }};
}
