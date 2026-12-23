import {wetPaint} from './wetness.js';
import * as T from 'three';

// A practice strip north of town. Grade the shared world before both mesh
// sampling and physics, leaving the underlying survey file untouched.
export const strip = {x: -6300, z: -5190, y: 8.5, width: 36, length: 1050};
export function gradeStrip(world) {
  const {heightAt, canopy} = world;
  const distance = (x, z) =>
    Math.max(Math.abs(x - strip.x) - strip.width / 2, Math.abs(z - strip.z) - strip.length / 2);
  world.heightAt = (x, z) => {
    const d = distance(x, z);
    return d > 48 ? heightAt(x, z) : T.MathUtils.lerp(strip.y, heightAt(x, z), T.MathUtils.smoothstep(d, 12, 48));
  };
  world.canopy = (x, z) => (distance(x, z) < 22 ? 0 : canopy(x, z));
}

function paintPad(code) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  c.fillStyle = '#414e52';
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 512; i += 64) {
    c.fillStyle = '#354349';
    c.fillRect(0, i, 512, 1);
    c.fillRect(i, 0, 1, 512);
  }
  c.translate(256, 256);
  for (const [r, color, width] of [
    [243, '#efaf39', 6],
    [182, '#f3f5e8', 11],
    [169, '#ffb939', 3],
  ]) {
    c.beginPath();
    c.arc(0, 0, r, 0, 2 * Math.PI);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  c.fillStyle = '#fff9e5';
  c.fillRect(-79, -96, 37, 192);
  c.fillRect(42, -96, 37, 192);
  c.fillRect(-60, -17, 120, 34);
  c.font = 'bold 34px sans-serif';
  c.textAlign = 'center';
  c.fillText(code, 0, 227);
  c.fillStyle = '#ffbd45';
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    c.fillRect(-14, -250, 28, 47);
  }
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function paintStrip() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 4096;
  const c = canvas.getContext('2d');
  c.fillStyle = '#44474c';
  c.fillRect(0, 0, 256, 4096);
  c.fillStyle = '#dadcd6';
  for (const x of [6, 247]) c.fillRect(x, 0, 3, 4096);
  for (let i = 290; i < 3840; i += 102) c.fillRect(125, i, 6, 56);
  for (const code of ['36', '18']) {
    for (let i = 0; i < 12; i++) c.fillRect(19 + i * 19, 4000, 9, 80);
    c.textAlign = 'center';
    c.font = 'bold 87px sans-serif';
    c.fillText(code, 128, 3950);
    for (const x of [42, 187]) c.fillRect(x, 3480, 27, 115);
    c.translate(256, 4096);
    c.rotate(Math.PI);
  }
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export function createMarkings(scene, pads, uniforms, lighting) {
  const items = [];
  function deck(x, y, z, angle, w, d, map, limit) {
    const group = new T.Group();
    group.position.set(x, y + 0.028, z);
    group.rotation.y = angle;
    const mat = new T.ShaderMaterial({
      uniforms: {
        ...uniforms,
        mark: {value: map},
        padAxis: {value: new T.Vector4(Math.cos(angle), 0, -Math.sin(angle), w)},
      },
      vertexShader: `
    varying vec2 uv0;varying vec3 site;
    void main(){uv0=uv;site=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);}`,
      fragmentShader: `varying vec2 uv0;varying vec3 site;uniform sampler2D mark;uniform vec4 padAxis;
    ${lighting}
    ${uniforms.trueColours && d < 100 ? 'uniform bool trueColours;uniform sampler2D wearMap;' : ''}
    void main(){vec3 paint=texture2D(mark,uv0).rgb;
    ${
      uniforms.trueColours && d < 100
        ? `
    if(trueColours){
      float grime=texture2D(wearMap,uv0*3.).g-.5;
      float grit=texture2D(wearMap,uv0*15.).g-.5;
      vec2 edge=abs(fract(uv0*8.)-.5);
      float joint=smoothstep(.476,.50,max(edge.x,edge.y));
      paint*=1.+grime*.72+grit*.46-.35*joint;
    }`
        : ''
    }
    vec3 colour=illuminate(site,vec3(0.,1.,0.),paint,paint*.036);
    ${
      uniforms.shower && uniforms.trueColours && d < 100
        ? `
    // A grazing reflection on wet paint. Use the existing wear map to break
    // up the sheen across helipad panels without another reflection pass.
    vec2 delta=(site.xz-shower.xy)*shower.z;
    float rain=shower.w*(1.-smoothstep(.05,1.,dot(delta,delta)));
    if(stormFX.z>.5){
    ${wetPaint}
    }else if(rain>.001){
      float wet=rain*smoothstep(.22,.74,texture2D(wearMap,uv0*3.).g);
      float graze=1.-abs(normalize(cameraPosition-site).y);
      float reflectance=graze*graze*graze;
      vec3 reflection=mix(vec3(.014,.028,.05),vec3(.17,.26,.38),flightLight.w);
      colour=mix(colour,colour*.82+reflection*(.12+.6*reflectance),wet);
    }`
        : ''
    }
    gl_FragColor=vec4(colour,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`,
    });
    group.add(new T.Mesh(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat));
    const n = d > 100 ? 36 : 6;
    const lights = new T.InstancedMesh(
      new T.CylinderGeometry(0.123, 0.14, 0.12, 8),
      new T.MeshBasicMaterial({color: new T.Color(0.2, 2.4, 1.55), toneMapped: false}),
      n * 2,
    );
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 2; j++)
        lights.setMatrixAt(
          2 * i + j,
          new T.Matrix4().makeTranslation((j - 0.5) * (w - 0.48), 0.06, (i / (n - 1) - 0.5) * (d - 0.48)),
        );
    group.add(lights);
    scene.add(group);
    items.push({group, map, limit});
  }
  for (const p of pads) {
    const size = 2 * p.d - 0.28;
    deck(p.x, p.top, p.z, p.angle, size, size, paintPad(p.site.code), 800);
  }
  deck(strip.x, strip.y, strip.z, 0, strip.width, strip.length, paintStrip(), 3200);
  return {
    update(camera) {
      for (const {group, limit} of items)
        group.visible = group.position.distanceToSquared(camera.position) < limit * limit;
    },
    dispose() {
      for (const {group, map} of items) {
        group.removeFromParent();
        map.dispose();
        for (const o of group.children) {
          o.geometry.dispose();
          o.material.dispose();
          o.dispose?.();
        }
      }
    },
  };
}
