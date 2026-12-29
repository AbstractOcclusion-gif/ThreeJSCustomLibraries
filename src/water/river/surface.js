import * as T from 'three';
import {CURRENT, currentGLSL, float, LOOK, RIVER, rippleGLSL} from './bed.js';

// The water of the wide rivers near the camera: a strip above the dug bed, moved by
// the current that current.js computed. Further away the bed paints it.
const range = (r) => r.map(float).join(',');
const STRIP = {
  columns: 12,
  bank: 1.5, // m beyond the river's half width, where the strip runs into the ground
  chunk: 40, // rows drawn together
};
const WAVE = {
  high: [0.012, 0.075], // m, in still and in fast water
  long: [2.6, 1.7, 4.3], // m of river per wave
  slow: [0.5, -0.8, 0.35], // m/s: waves of a rapid stand almost still
  wide: 0.8, // waves per metre across
};
const WATER = {
  murk: 0.75, // per metre
  shallow: [0.01, 0.1], // m of depth over which the water's edge appears
  touch: [0.16, 0.35], // m of depth, foam where fast water meets a bank or a rock
  shelter: 0.4, // sky left under trees
};

const vertexShader = `
attribute vec4 river; // metres along, metres to the left, open sky, half width
attribute vec2 heading;
uniform float riverTime;
varying vec3 site;
varying vec4 way;
varying vec2 flow,lean;
${currentGLSL}
void main(){
 site=position;way=river;flow=heading;
 vec4 here=currentAt(river.x,river.y,.5);
 float rapid=smoothstep(${range(RIVER.rapid)},length(here.xy));
 float high=mix(${range(WAVE.high)},rapid)*smoothstep(0.,.3,here.a);
 vec3 turn=6.2832*(river.x-riverTime*vec3(${range(WAVE.slow)}))/vec3(${range(WAVE.long)})
  +river.y*${float(WAVE.wide)}*vec3(1.,-1.7,.6);
 site.y+=high*dot(sin(turn),vec3(.5,.3,.4));
 float rise=high*dot(cos(turn)*6.2832/vec3(${range(WAVE.long)}),vec3(.5,.3,.4));
 float side=high*dot(cos(turn)*${float(WAVE.wide)}*vec3(1.,-1.7,.6),vec3(.5,.3,.4));
 lean=-(rise*heading+side*vec2(-heading.y,heading.x));
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;
const fragmentShader = (light) => `
varying vec3 site;
varying vec4 way;
varying vec2 flow,lean;
${light}
${rippleGLSL}
${currentGLSL}
void main(){
 vec3 ray=site-cameraPosition;
 float distant=length(ray);
 ray/=distant;
 float near=1.-smoothstep(${range(RIVER.lifted)},distant);
 groundDx=dFdx(site.xz);
 groundDy=dFdy(site.xz);
 float footprint=max(length(groundDx),length(groundDy));
 vec4 here=currentAt(way.x,way.y,footprint);
 if(near<=0.||here.a<${float(WATER.shallow[0])})discard;
 vec2 along=normalize(flow),velocity=along*here.x+vec2(-along.y,along.x)*here.y;
 float rapid=smoothstep(${range(RIVER.rapid)},length(here.xy));
 vec4 ripple=riverRipple(site.xz,velocity,riverTime);
 vec2 tilt=(ripple.xy*2.-1.)*mix(${range(LOOK.tilt)},rapid)+lean;
 float churn=min(.95,here.b*${float(RIVER.foam)}+(1.-smoothstep(0.,${float(WATER.touch[0])},here.a))*${float(WATER.touch[1])}*rapid);
 float lace=mix(smoothstep(1.-churn,1.15-churn,ripple.z),churn*.6,smoothstep(${range(LOOK.fine)},footprint));
 vec3 n=normalize(vec3(tilt.x,1.,tilt.y));
 waterTilt=tilt;
 waterShelter=mix(${float(WATER.shelter)},1.,way.z);
 fresh.z=mix(${range(LOOK.rough)},rapid);
 float mirror=waterShelter*roughFresnel(max(.02,-dot(n,ray)),sqrt(fresh.z));
 float murk=1.-exp(-${float(WATER.murk)}*here.a/max(.25,-ray.y));
 // The light rig mixes in its haze, so the colour is that of the covered part alone.
 float cover=max(.02,1.-(1.-murk)*(1.-mirror)*(1.-lace));
 fresh.x=(1.-lace)/cover;
 vec3 body=(vec3(${range(LOOK.depths)})*murk*(1.-lace)+vec3(${range(LOOK.foam)})*lace)/cover;
 vec3 lit=illuminate(site,n,body,vec3(0.));
 gl_FragColor=vec4(max(lit,0.),cover*near*smoothstep(${range(WATER.shallow)},here.a));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

// rows: river.js. light: {glsl, uniforms, defines} of light.js.
export function createRiverSurface({rows, light, uniforms}) {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    defines: light.defines,
    uniforms: {...light.uniforms, ...uniforms},
    vertexShader,
    fragmentShader: fragmentShader(light.glsl),
  });
  const group = new T.Group();
  group.name = 'River surface';
  for (let k = 0; k < rows.length - 1; k += STRIP.chunk)
    group.add(new T.Mesh(strip(rows.slice(k, k + STRIP.chunk + 1)), material));
  const reach = RIVER.lifted[1];
  return {
    group,
    update(camera) {
      for (const mesh of group.children) {
        const {center, radius} = mesh.geometry.boundingSphere;
        mesh.visible = center.distanceTo(camera) < radius + reach;
      }
    },
    dispose() {
      group.removeFromParent();
      for (const mesh of group.children) mesh.geometry.dispose();
      material.dispose();
    },
  };
}

function strip(rows) {
  const position = [],
    river = [],
    heading = [],
    index = [],
    wide = STRIP.columns + 1;
  rows.forEach(({x, z, level, station, half, dx, dz, open}, j) => {
    const reach = Math.min(half + STRIP.bank, CURRENT.across / 2 - RIVER.rim);
    for (let i = 0; i < wide; i++) {
      const side = (i / STRIP.columns) * 2 * reach - reach;
      position.push(x - dz * side, level, z + dx * side);
      river.push(station, side, open, half);
      heading.push(dx, dz);
      if (i && j) {
        const k = j * wide + i;
        index.push(k - wide - 1, k - wide, k - 1, k - wide, k, k - 1);
      }
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('river', new T.Float32BufferAttribute(river, 4));
  geometry.setAttribute('heading', new T.Float32BufferAttribute(heading, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}
