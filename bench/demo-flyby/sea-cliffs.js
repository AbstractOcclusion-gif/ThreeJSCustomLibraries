import * as T from 'three';
import {createRocks} from '../../src/rocks/index.js';
import {seededRandom} from '../../src/core/hash.js';
import {NOISE_GLSL} from '../../src/core/lighting.js';
import {triplanarGLSL, triplanarAxesGLSL, triplanarNormalGLSL} from '../../src/core/triplanar.js';
import sites from './assets/streets.json' with {type: 'json'};

// Reuse a small library of convex hulls. Build each coastal section once,
// with the long axis along the local tangent and the back buried inland.
function hulls(mode) {
  return Array.from({length: 9}, (_, i) => {
    const rock = createRocks({seed: 401 + i * 47, environment: 'coast', mode, span: 4, variation: 0.85});
    const g = rock.group.children[0].geometry,
      b = g.boundingBox,
      c = b.getCenter(new T.Vector3()),
      s = b.getSize(new T.Vector3());
    g.translate(-c.x, -b.min.y, -c.z).scale(1 / s.x, 1 / s.y, 1 / s.z);
    const vertices = g.attributes.position.array.slice();
    rock.dispose();
    return vertices;
  });
}
export function coastalGeometry(rows = sites.cliffs) {
  const rand = seededRandom(170131),
    walls = hulls('cliff'),
    stones = hulls('boulder');
  const sections = new Map(),
    vertex = new T.Vector3();
  for (const [x, z, angle, lower, upper, back, crest] of rows) {
    const nx = Math.cos(angle),
      nz = Math.sin(angle);
    // One run of slanted beds. Vary strike slowly along the coast, then
    // split the outermost beds into narrower ribs and loose apron blocks.
    const tilt = 0.07 + 0.17 * Math.sin(x * 0.021 + z * 0.016);
    function place(kind, lateral, inland, y, width, depth, h, shear) {
      const key = kind + ':' + Math.floor(x / 400) + ':' + Math.floor(z / 400);
      if (!sections.has(key)) sections.set(key, {kind, positions: [], tones: []});
      const {positions, tones} = sections.get(key);
      const shapes = kind === 'seaCliffs' ? walls : stones;
      const a = shapes[Math.floor(rand() * shapes.length)],
        tone = 0.66 + 0.46 * rand();
      const twist = (rand() - 0.5) * 0.49;
      for (let i = 0; i < a.length; i += 3) {
        vertex.fromArray(a, i);
        const u = lateral + vertex.x * width + vertex.z * depth * twist + vertex.y * h * tilt;
        const v = inland + vertex.z * depth - vertex.x * width * twist + vertex.y * h * shear;
        positions.push(x + nz * u + nx * v, y + vertex.y * h, z - nx * u + nz * v);
        tones.push(tone);
      }
    }
    // The high plates stop below the surveyed crest and before any mapped road.
    if (back > 23) {
      const peak = crest * (0.56 + 0.31 * rand());
      const run = back * 0.53;
      place('seaCliffs', 0, back * 0.29, -4, 16 + rand() * 9, back * 0.52, peak + 4, run / (peak + 4));
      if (back >= 33)
        place(
          'seaCliffs',
          -3,
          back * 0.22,
          -3,
          6 + rand() * 7,
          back * 0.39,
          peak * 0.72 + 3,
          run / (peak + 4),
        );
    }
    place('seaCliffs', 0, 4, -7, 19 + rand() * 6, 18, upper * (0.82 + 0.19 * rand()) + 7, 0.24);
    const count = 2 + Math.floor(rand() * 3);
    for (let j = 0; j < count; j++) {
      const side = 13 * ((j + rand() * 0.45) / count - 0.5);
      place(
        'seaCliffs',
        side,
        rand() * 3,
        -5,
        2.6 + rand() * 4,
        7 + rand() * 7,
        lower * (0.85 + rand() * 0.72) + 5,
        0.11 + rand() * 0.25,
      );
    }
    const blocks = Math.floor(rand() * 6) + 1;
    for (let j = 0; j < blocks; j++) {
      const span = 1.1 + rand() ** 2 * 5;
      place(
        'shoreRocks',
        rand() * 13 - 6.5,
        -rand() * 5,
        -4,
        span,
        span * (0.6 + rand() * 0.65),
        4 + span * (0.16 + rand() * 0.47),
        0.02,
      );
    }
  }
  return [...sections.values()].map(({kind, positions, tones}) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setAttribute('tone', new T.Float32BufferAttribute(tones, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return {kind, g};
  });
}

const vertexShader = `
attribute float tone;
varying vec3 site,slope;
varying float pigment;
void main(){
 site=position;slope=normal;pigment=tone;
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;
const fragmentShader = (light) => `
varying vec3 site,slope;
varying float pigment;
uniform sampler2D cliffColour,cliffBump;
uniform bool rockDetail;
${light}
${NOISE_GLSL}
vec4 cliffSample(int layer,vec2 uv,vec2 dx,vec2 dy){
 if(layer==0)return textureGrad(cliffColour,uv,dx,dy);
 return textureGrad(cliffBump,uv,dx,dy);
}
vec4 cliffDecode(int layer,vec4 texel){return vec4(texel.rgb*2.-1.,1.);}
${triplanarGLSL({prefix: 'slate', sample: 'cliffSample', antiTiling: '1.0'})}
${triplanarNormalGLSL({prefix: 'slate', decode: 'cliffDecode'})}
void main(){
 vec3 n=normalize(slope);
 float range=distance(site,cameraPosition);
 float grain=.68*valueNoise(site*.26)+.32*valueNoise(site*1.65);
 float plane=site.y+.43*site.x-.37*site.z+grain*.96+valueNoise(site*.10)*1.3;
 float vein=1.-smoothstep(.015,.10+min(.19,fwidth(plane)),abs(fract(plane*.56)-.5));
 vec3 base=mix(vec3(.135,.142,.159),vec3(.40,.325,.264),grain)*pigment;
 base*=1.+(.19*vein-.04)*(1.-smoothstep(.06,.72,fwidth(plane)));
 vec3 p=vec3(site.x+.25*site.y,site.y*.85+.15*plane,site.z-.24*site.y)*vec3(.088,.063,.088);
 vec3 dx=dFdx(p),dy=dFdy(p);
 if(rockDetail&&range<360.){
    ${triplanarAxesGLSL({normal: 'n', sharpness: '5.', axes: 'axis', sign: 'face'})}
    vec3 stone=slateTriplanar(0,p,dx,dy,face,axis).rgb;
    base*=mix(clamp(mix(vec3(dot(stone,vec3(.32,.54,.14))),stone,.16)*7.9,.25,2.65),vec3(1.),smoothstep(185.,360.,range));
    if(range<128.)n=normalize(n+slateNormalDetail(1,p*3.,dx*3.,dy*3.,face,axis).xyz*.87*(1.-smoothstep(68.,128.,range)));
 }
 float dry=smoothstep(.02,1.35,site.y+grain*.63-.32);
 base*=mix(vec3(.34,.44,.47),vec3(1.),dry);
 vec3 col=illuminate(site,n,base,vec3(0.));
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export async function createSeaCliffs(scene, terrain, sunlight) {
  const loader = new T.TextureLoader();
  const [colour, normal] = await Promise.all([
    loader.loadAsync(new URL('../../assets/terrain/aerial_rocks_02/color.jpg', import.meta.url).href),
    loader.loadAsync(new URL('../../assets/terrain/rock_wall_02/normal.jpg', import.meta.url).href),
  ]);
  colour.colorSpace = T.SRGBColorSpace;
  for (const t of [colour, normal]) t.wrapS = t.wrapT = T.RepeatWrapping;
  const options = {seaCliffs: {value: true}, shoreRocks: {value: true}, rockDetail: {value: true}};
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: fragmentShader(terrain.illumination),
    uniforms: {
      ...terrain.shared,
      cliffColour: {value: colour},
      cliffBump: {value: normal},
      rockDetail: options.rockDetail,
    },
  });
  const chunks = coastalGeometry().map(({kind, g}) => {
    const mesh = new T.Mesh(g, material);
    scene.add(mesh);
    const shadow = kind === 'seaCliffs' ? sunlight.outcrop(g) : null;
    return {mesh, kind, shadow};
  });
  return {
    options,
    update(camera) {
      for (const {mesh, kind, shadow} of chunks) {
        const bounds = mesh.geometry.boundingSphere;
        mesh.visible =
          options[kind].value &&
          !terrain.seabed.exposeBed.value &&
          camera.position.distanceTo(bounds.center) < bounds.radius + (shadow ? 1550 : 570);
        if (shadow) shadow.visible = mesh.visible;
      }
    },
    dispose() {
      for (const {mesh, shadow} of chunks) {
        mesh.removeFromParent();
        shadow?.removeFromParent();
        mesh.geometry.dispose();
      }
      material.dispose();
      colour.dispose();
      normal.dispose();
    },
  };
}
