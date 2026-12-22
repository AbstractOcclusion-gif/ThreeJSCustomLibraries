import {flybyDensity, localBase, localTop} from './flyby-field.js';
import {detail22} from './volume.js';
import {
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import {basis} from '../aviation/leg.js';
import {RADIUS} from '../navigation.js';
import {cubeSampling} from './sampling.js';
import {weatherVariation} from './variation.js';
import {profileGLSL, bands} from './profile.js';
import {densityGLSL} from './mass.js';

const fragmentShader = (source) => `
uniform highp sampler3D tower,eddy;
uniform highp sampler2DArray weatherCube;
uniform vec4 weatherTime,nearCover;
uniform vec3 site;
uniform vec3 centre,tip;
uniform float homeCover;
const float radius=${RADIUS}.;
${cubeSampling}
${profileGLSL}
${weatherVariation}
${detail22}
${flybyDensity(source)}
uniform vec3 vertical;
${densityGLSL}
void main(){
 vec3 p=centre+tip*(floor(gl_FragCoord.x)-1.);
 if(fly17){
   vec3 delta=p-vertical*radius;
   float sampled=flyMass(delta,(length(p)-radius)*1000.,0.);
   gl_FragColor=vec4(sampled,0.,0.,1.);
   return;
 }
 vec3 n=normalize(p);
 float pole=n.z<0.?-1.:1.;
 vec3 chart=cubeUV(n);
 vec2 speed=.5*mix(flowAt(chart,weatherTime.x,0.),flowAt(chart,weatherTime.y,0.),weatherTime.z).xy;
 vec4 cells=unified22?field22(n,speed):regionalCells(plane(n,pole)-windAt(n,speed,pole)*clockSeconds*.001);
 float h=(length(p)-radius-lowBand.x)/(lowBand.y-lowBand.x)*crownScale(cells);
 float mass=0.;
 if(h>0.&&h<1.){
   vec3 pos=vec3(cells.xy+.5,h);
   vec4 cell,curl;
   float cover=homeCover>=0.?homeCover:
     mix(blendCloud(n,speed).x,nearCover.x,1.-smoothstep(18.,52.,length(n-site)*radius));
   if(unified22){
     cell=textureLod(tower,pos,0.);
     mass=mass22(pos,h,cellCut(cover,cells),0.,cell,curl);
   }else mass=cloudMass(pos,h,cellCut(cover,cells),cell,curl);
   mass*=smoothstep(.02,.23,cover);
 }
 gl_FragColor=vec4(mass,0.,0.,1.);
}`;

// Left wing, fuselage, right wing. At most one asynchronous read in flight.
export function flightProbe(uniforms, source) {
  const centre = new Vector3(),
    tip = new Vector3(),
    arm = new Vector3();
  const target = new WebGLRenderTarget(3, 1, {depthBuffer: false});
  const data = new Uint8Array(12);
  const scene = new Scene(),
    camera = new OrthographicCamera();
  const material = new ShaderMaterial({
    uniforms: {...uniforms, centre: {value: centre}, tip: {value: tip}},
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: fragmentShader(source),
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  let current = null,
    next = 0,
    pending = false,
    revision = 0,
    failed = false;
  function reset() {
    current?.air.clear();
    current = null;
    revision++;
    next = 0;
  }
  return {
    reset,
    draw(renderer, f, enabled) {
      const km = (f?.sim?.pos.y ?? 0) * 0.001,
        level = km - uniforms.cloudLift.value;
      if (
        !enabled ||
        !f ||
        f.orbit ||
        level < (uniforms.fly17?.value ? localBase : bands.lowBand[0]) - 0.01 ||
        level > (uniforms.fly17?.value ? localTop : bands.lowBand[1]) + 0.01
      ) {
        if (current) reset();
        return;
      }
      if (current !== f) {
        reset();
        current = f;
      }
      if (failed || pending || f.time < next) return;
      const frame = f.frame ?? basis,
        p = f.sim.pos;
      centre.copy(frame.normal(p.x, p.z)).multiplyScalar(RADIUS + km);
      arm.set(f.jet ? 0.008 : 0.0067, 0, 0).applyQuaternion(f.sim.q);
      tip
        .copy(frame.east)
        .multiplyScalar(arm.x)
        .addScaledVector(frame.up, arm.y)
        .addScaledVector(frame.south, arm.z);
      const old = renderer.getRenderTarget(),
        ticket = revision,
        time = f.time;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(old);
      }
      next = time + 1 / 12;
      pending = true;
      renderer
        .readRenderTargetPixelsAsync(target, 0, 0, 3, 1, data)
        .then(() => {
          if (revision === ticket && f.time - time < 0.45)
            f.air.setMass(data[4] / 255, data[0] / 255, data[8] / 255);
        })
        .catch((error) => {
          if (revision !== ticket) return;
          failed = true;
          reset();
          console.warn('Cloud turbulence unavailable', error);
        })
        .finally(() => {
          pending = false;
        });
    },
    dispose() {
      reset();
      failed = false;
      target.dispose();
      material.dispose();
      mesh.geometry.dispose();
    },
  };
}
