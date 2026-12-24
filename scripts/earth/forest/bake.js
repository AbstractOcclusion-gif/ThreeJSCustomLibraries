import {Tree} from './ezt/src/lib/tree.js';
import * as T from 'three';
const size = 112,
  N = 7;
const r = new T.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
  premultipliedAlpha: false,
});
r.setSize(2 * N * size, 2 * N * size);
r.setClearColor(0, 0);
r.clear();
r.autoClear = false;
const camera = new T.OrthographicCamera(-0.6, 0.6, 0.6, -0.6, 0.1, 6);
const models = ['Oak Large', 'Ash Large', 'Pine Large', 'Oak Large'];
function canopy(leaf, pine) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    defines: {LEAF: leaf ? 1 : 0, PINE: pine ? 1 : 0},
    vertexShader: `
 varying vec2 tc; varying vec3 norm;varying vec3 loc;
 void main(){
  loc=(modelMatrix*vec4(position,1.)).xyz;tc=uv;
  norm=normalize(normalMatrix*normal);
  gl_Position=projectionMatrix*viewMatrix*vec4(loc,1.);
 }`,
    fragmentShader: `
 varying vec2 tc;varying vec3 norm;varying vec3 loc;
 void main(){
 vec3 n=normalize(norm);
 float tone=.12+.05*norm.y;
 #if LEAF == 1
 vec2 q=tc*2.-1.;
 float leafEdge=1.-.12*sin(19.*q.y+q.x*3.)-.10*cos(22.*q.x-4.*q.y);
 #if PINE == 1
 if(abs(q.x)>(.65-.38*q.y)*leafEdge)discard;
 #else
 if(length(q)>leafEdge)discard;
 #endif
 vec3 roundN=normalize(mat3(viewMatrix)*vec3(loc.x,loc.y-.11,loc.z));
 n=normalize(mix(roundN,n*.9+vec3(.16*q,.12),.51));
 tone=clamp(.63+.45*loc.y+.088*n.z+.09*tc.y+.035*sin(260.*loc.x+loc.z*340.),.4,1.);
 #endif
 if(n.z<0.) n.z*=-1.;
 gl_FragColor=vec4(n.xy*.5+.5,tone,1.);
 }`,
  });
}
for (let j = 0; j < 4; j++) {
  const t = new Tree();
  t.loadPreset(models[j]);
  const box = new T.Box3().setFromObject(t),
    h = box.max.y;
  const radius = Math.max(box.max.x, box.max.z, -box.min.x, -box.min.z);
  t.scale.set(0.36 / radius, 1 / h, 0.36 / radius);
  t.position.y = -0.5;
  t.leavesMesh.visible = j !== 3;
  t.branchesMesh.material = canopy(false, false);
  t.leavesMesh.material = canopy(true, j === 2);
  if (j === 3) {
    const g = t.branchesMesh.geometry,
      p = g.attributes.position,
      n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      let k = 0.12 + (0.12 * p.getY(i)) / h;
      p.setXYZ(i, p.getX(i) + k * n.getX(i), p.getY(i) + k * n.getY(i), p.getZ(i) + k * n.getZ(i));
    }
  }
  const scene = new T.Scene();
  scene.add(t);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const a = (x / (N - 1)) * 2 - 1,
        b = (y / (N - 1)) * 2 - 1;
      const dx = (b + a) / 2,
        dz = (b - a) / 2,
        dy = 1 - Math.abs(dx) - Math.abs(dz);
      camera.position.set(dx, dy, dz).normalize().multiplyScalar(3);
      if (dx === 0 && dz === 0) camera.up.set(0, 0, -1);
      else camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, 0);
      r.setViewport(((j % 2) * N + x) * size, (Math.floor(j / 2) * N + y) * size, size, size);
      r.render(scene, camera);
    }
}
window.atlas = r.domElement.toDataURL();
