import * as T from 'three';
import catalogue from './assets/figures.json' with {type: 'json'};
import {loadPacked} from './coast.js';

export const {figures, named, count} = catalogue;
export function decodeSky(buffer) {
  if (buffer.byteLength !== count * 10 + 512 * 256 * 3) throw Error('Invalid Collioure sky');
  const records = new Int16Array(buffer, 0, count * 5);
  const directions = new Float32Array(count * 3),
    stars = new Float32Array(count * 4);
  const p = new T.Vector3(),
    rgb = new T.Color(),
    warm = new T.Color(1, 0.52, 0.26),
    cold = new T.Color(0.52, 0.72, 1);
  for (let i = 0; i < count; i++) {
    const j = i * 5;
    p.fromArray(records, j)
      .normalize()
      .toArray(directions, i * 3);
    const bv = records[j + 4] === 32767 ? 0.55 : records[j + 4] / 1000;
    rgb
      .setRGB(1, 0.94, 0.88)
      .lerp(bv < 0.55 ? cold : warm, Math.min(1, Math.abs(bv - 0.55) / (bv < 0.55 ? 0.92 : 1.28)));
    rgb.toArray(stars, 4 * i);
    stars[4 * i + 3] = records[j + 3] * 0.01;
  }
  const src = new Uint8Array(buffer, count * 10);
  const pixels = new Uint8Array(512 * 256 * 4).fill(255);
  for (let i = 0, j = 0; i < src.length; i += 3, j += 4) {
    pixels[j] = src[i];
    pixels[j + 1] = src[i + 1];
    pixels[j + 2] = src[i + 2];
  }
  const glow = new T.DataTexture(pixels, 512, 256, T.RGBAFormat);
  glow.wrapS = T.RepeatWrapping;
  glow.minFilter = glow.magFilter = T.LinearFilter;
  glow.needsUpdate = true;
  return {directions, stars, glow};
}
const vertex = `
uniform mat3 toLocal;
uniform vec3 moon;
uniform float disc,brightness,scale,guideLight;
attribute vec4 photo;
varying vec3 tint;
void main(){
 vec3 ray=toLocal*position;
 vec4 q=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
 gl_Position=q.xyww;
 float transmission=smoothstep(.02,.27,ray.y);
 if(dot(ray,moon)>cos(disc))transmission=0.;
 #ifdef GUIDE
 tint=vec3(.055,.185,.38)*transmission*guideLight;
 #else
 float intensity=clamp(pow(10.,.4*(3.-photo.a)),.018,45.);
 gl_PointSize=scale*(2.1+1.47*pow(intensity,.26));
 tint=photo.rgb*(.018+1.45*pow(intensity,.75))*transmission*brightness;
 #endif
}`;
const fragment = `
varying vec3 tint;
void main(){
 float power=1.;
 #ifndef GUIDE
 vec2 r=gl_PointCoord*2.-1.;
 power=exp(-6.3*dot(r,r));
 #endif
 gl_FragColor=vec4(tint*power,1.);
}`;

// Catalogue points are at the far depth, before the flight cloud composite.
// The dome itself still supplies the Moon, atmospheric capture and horizon.
export async function starField(scene, view) {
  const data = decodeSky(await loadPacked(new URL('./assets/sky.gz', import.meta.url)));
  const dome = view.group.children.find((m) => m.material?.defines?.SKY_CELESTIAL !== undefined).material;
  const enabled = {value: false},
    axes = new T.Matrix3(),
    gain = {value: 0};
  const uniforms = {
    toLocal: {value: axes},
    moon: view.uniforms.uMoonDir,
    disc: view.uniforms.uMoonRadius,
    brightness: gain,
    guideLight: {value: 0},
    scale: {value: 1},
  };
  Object.assign(dome.uniforms, {
    useAtlas: enabled,
    galacticGlow: {value: data.glow},
    milkyLight: {value: 0},
    toLocal: uniforms.toLocal,
  });
  const original =
    'night = (starPoints(uv, uStarIntensity) + equirectSample(tGalaxy, uv) * uGalaxyIntensity) * uNightIntensity;';
  if (!dome.fragmentShader.includes(original)) throw Error('Missing sky dome celestial layer');
  dome.fragmentShader =
    'uniform bool useAtlas;uniform mat3 toLocal;uniform sampler2D galacticGlow;uniform float milkyLight;\n' +
    dome.fragmentShader.replace(
      original,
      `
 if(useAtlas){
   vec3 eq=d*toLocal;
   vec2 atlasUV=vec2(atan(eq.y,eq.x)*.15915494,asin(clamp(eq.z,-1.,1.))*.31830989+.5);
   vec3 root=textureLod(galacticGlow,atlasUV,0.).rgb;
   night=max(vec3(0.),root*root-.052)*vec3(.135,.19,.30)*milkyLight;
 }else{${original}}`,
    );
  // In the astronomical view project the actual sunlight into the disc basis.
  // The positive normal axis points from the Moon towards the observer.
  dome.fragmentShader = dome.fragmentShader
    .replace(
      'vec3(sin(phase), 0.0, -cos(phase))',
      '(useAtlas ? vec3(dot(right,uSkySun),dot(up,uSkySun),-dot(uMoonDir,uSkySun)) : $&)',
    )
    .replace('/ SUN_DISC_RADIUS;', '/ (useAtlas ? .00465 : SUN_DISC_RADIUS);');
  dome.needsUpdate = true;
  const points = new T.BufferGeometry(),
    lines = new T.BufferGeometry();
  const position = new T.BufferAttribute(data.directions, 3);
  points.setAttribute('position', position);
  points.setAttribute('photo', new T.BufferAttribute(data.stars, 4));
  lines.setAttribute('position', position);
  const indices = [],
    ranges = new Map();
  for (const f of figures) {
    const start = indices.length;
    indices.push(...f.joins);
    const target = new T.Vector3(),
      p = new T.Vector3();
    for (const i of new Set(f.joins)) target.add(p.fromBufferAttribute(position, i));
    ranges.set(f.id, {start, length: f.joins.length, target: target.normalize()});
  }
  lines.setIndex(indices);
  function draw(g, guide) {
    const mat = new T.ShaderMaterial({
      uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      defines: guide ? {GUIDE: 1} : {},
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
    });
    const mesh = guide ? new T.LineSegments(g, mat) : new T.Points(g, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = guide ? -901 : -900;
    scene.add(mesh);
    return mesh;
  }
  const stars = draw(points, false),
    guide = draw(lines, true);
  return {
    axes,
    target(id, out) {
      return id === 'all'
        ? out.set(0, 0, 1).applyMatrix3(axes)
        : out.copy(ranges.get(id).target).applyMatrix3(axes);
    },
    update(on, figure, showLines, showGalaxy, look, day, sky) {
      enabled.value = on;
      const dark = 1 - T.MathUtils.smoothstep(day.sunDir.y, -0.21, -0.055);
      const moonlight = sky && sky.moon.y > 0 ? (1 - Math.cos(2 * Math.PI * sky.phase)) * 0.5 : 0;
      const exposure = dark * (1 - 0.42 * moonlight);
      gain.value = exposure * look.starGain;
      uniforms.guideLight.value = exposure * look.lineGain;
      uniforms.scale.value = look.starSize * Math.max(0.82, Math.min(1.6, innerHeight / 720));
      dome.uniforms.milkyLight.value = showGalaxy ? exposure * look.galaxyGain : 0;
      stars.visible = on && gain.value > 0.001;
      guide.visible = on && showLines && uniforms.guideLight.value > 0.001;
      const subset = ranges.get(figure);
      lines.setDrawRange(subset?.start ?? 0, subset?.length ?? indices.length);
    },
    dispose() {
      for (const mesh of [stars, guide]) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      data.glow.dispose();
    },
  };
}
