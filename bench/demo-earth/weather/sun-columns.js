import {localWeight} from './flyby-field.js';
import {flybyDensity} from './flyby-field.js';
import {detail22} from './volume.js';
import {lightBasis, visibilityGLSL} from './transmission.js';
import {Mesh, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget} from 'three';
import {RADIUS} from '../navigation.js';
import {cubeSampling} from './sampling.js';
import {weatherVariation} from './variation.js';
import {profileGLSL} from './profile.js';

// An orthographic grid of parallel sun paths. Coordinates are kilometres
// on the local tangent plane. Pack transmission at four heights into RGBA.
export const lightSteps = [8, 9, 10, 11, 12, 14, 16];
export function useShafts(enabled, km, cosine, latitudeZ, storm) {
  return Boolean(enabled && !storm && km < 27 && cosine > 0.04 && Math.abs(latitudeZ) > 0.004);
}
const fragmentShader = (source) => `
varying vec2 vUv;
uniform float homeCover;
uniform highp sampler3D tower,eddy;
uniform highp sampler2DArray weatherCube;
uniform vec3 sun,vertical,site;uniform float heightKm;
uniform vec4 weatherTime,nearCover;
const float radius=${RADIUS}.;
${lightBasis}
${cubeSampling}
${profileGLSL}
${weatherVariation}
${detail22}
${flybyDensity(source)}
void main(){
 vec3 east,north;vec2 slope;
 lightFrame(east,north,slope);
 vec2 p=(vUv-.5)*sunSpan;
 vec3 n=normalize(vertical*radius+east*p.x+north*p.y);
 float pole=sign(vertical.z);
 vec3 chart=cubeUV(n);
 vec2 speed=.5*mix(flowAt(chart,weatherTime.x,0.),flowAt(chart,weatherTime.y,0.),weatherTime.z).xy;
 float cover=mix(blendCloud(n,speed).x,nearCover.x,1.-smoothstep(18.,52.,length(n-site)*radius));
 if(homeCover>=0.)cover=homeCover;
 gl_FragColor=vec4(1.);
 if(!unified22&&cover<.015)return;
 vec2 centre=plane(n,pole)-windAt(n,speed,pole)*clockSeconds*.001;
 vec2 shift=windAt(n,slope,pole);
 vec4 path=vec4(0.);
 float opacity=0.;
 const float dz=(lowBand.y-lowBand.x)/8.;
 for(int i=0;i<8;i++){
   float h=1.-(float(i)+.5)/8.;
   float z=mix(lowBand.x,lowBand.y,h);
   vec4 cell;
   if(unified22){
     vec2 q=p+slope*(z-referenceKm);
     vec3 axis=normalize(vertical*radius+east*q.x+north*q.y);
     vec2 localFlow=flow22(axis);
     cell=field22(axis,localFlow);
     if(homeCover<0.)cover=mix(blendCloud(axis,localFlow).x,nearCover.x,1.-smoothstep(18.,52.,length(axis-site)*radius));
   }else cell=regionalCells(centre+shift*(z-referenceKm));
   float level=h*crownScale(cell);
   float portion=1.;
   if(fly17){
     vec2 q=p+slope*(z-referenceKm);
     vec3 offset=east*q.x+north*q.y;
     float d=length(vec3(q,z-heightKm));
     portion=mix(1.,smoothstep(8.4,11.9,d),${localWeight});
     if(portion<1.)opacity+=(1.-portion)*5.93*flyMass(offset,z*1000.,d*1000.);
   }
   if(level<1.&&portion>0.){
     if(unified22){
       vec3 pos=vec3(cell.xy+.5,level);
       vec4 source=textureLod(tower,pos,0.),detail;
       opacity+=portion*mass22(pos,level,cellCut(cover,cell),0.,source,detail)*smoothstep(.02,.23,cover);
     }else{
       float density=textureLod(tower,vec3(cell.xy+.5,level),0.).r-cellCut(cover,cell);
       opacity+=smoothstep(-.044,.10,density)*(1.-smoothstep(.88,1.,level));
     }
   }
   if((i%2)==1)path=vec4(opacity,path.xyz);
 }
 gl_FragColor=mix(vec4(1.),exp(-path*dz*2.7/max(.18,dot(sun,vertical))),unified22?1.:smoothstep(.02,.23,cover));
}`;

export const shaftGLSL = `
${lightBasis}
${visibilityGLSL}
uniform sampler2D sunColumns;
uniform int airSteps;
uniform bool shaftsOn;
float integrateSun(vec3 ray,float limit,float noise){
 vec3 east,north;vec2 slope;
 lightFrame(east,north,slope);
 float mu=dot(ray,vertical);
 float start=heightKm>lowBand.y ? (heightKm-lowBand.y)/max(.0001,-mu):0.;
 if(mu>0.)limit=min(limit,(lowBand.y-heightKm)/mu);
 limit=min(limit,44.);
 if(limit<=start)return 0.;
 vec2 slopeRay=vec2(dot(ray,east),dot(ray,north))-slope*mu;
 vec2 uv0=.5+slope*(referenceKm-heightKm)/sunSpan;
 float stepKm=(limit-start)/float(airSteps);
 float total=0.,openPath=0.;
 for(int i=0;i<16;i++){
   if(i>=airSteps)break;
   float t=start+(float(i)+.3+.4*noise)*stepKm;
   float z=max(0.,heightKm+mu*t+(1.-mu*mu)*t*t/(2.*radius));
   vec2 uv=uv0+slopeRay*(t/sunSpan);
   vec4 paths=texture2D(sunColumns,uv);

   float lit=transmissionAt(paths,z);
   float edge=max(abs(uv.x-.5),abs(uv.y-.5));
   float density=(1.-smoothstep(.38,.5,edge))*exp(-z*.5-t*.052);
   total+=lit*lit*density;
   openPath+=density;
 }
 // Clear-air scattering already comes from the planet. Emphasise
 // uninterrupted paths through the cloud shadow, limiting extra haze.
 float transmission=total/max(openPath,.001);
 return (1.-exp(-total*stepKm*.16))*mix(.10,1.,transmission);
}
`;
const resolution = [152, 168, 184, 200, 224, 240, 256];
export function sunColumns(uniforms, camera, source) {
  const map = new WebGLRenderTarget(1, 1, {depthBuffer: false});
  const scene = new Scene();
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: fragmentShader(source),
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  let previous = '';
  return {
    texture: map.texture,
    draw(renderer, level) {
      const size = resolution[level];
      const key = [
        size,
        uniforms.unified22.value,
        uniforms.fly17?.value
          ? [uniforms.heightKm.value, uniforms.cut.value, ...uniforms.eye17.value].join(',')
          : '',
        ...uniforms.vertical.value,
        ...uniforms.sun.value.toArray().map((x) => Math.round(x * 1800)),
        uniforms.grouped.value,
        ...(uniforms.formation?.value ?? []),
        uniforms.homeCover?.value,
        Math.floor(uniforms.weatherTime.value.w / 2),
        Math.floor(uniforms.clockSeconds.value * 5),
      ].join('/');
      if (previous === key) return;
      map.setSize(size, size);
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(map);
      renderer.render(scene, camera);
      renderer.setRenderTarget(target);
      previous = key;
    },
    dispose() {
      quad.geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}
