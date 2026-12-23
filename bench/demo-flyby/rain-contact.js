import * as T from 'three';
import {createParticleDepthBinding} from '../../src/particles/water/depth-binding.js';

// Flyby's near drops render after the world depth is cleared for the aircraft.
// Bind the existing scene depth so a foreground drop disappears behind the
// actual tiles, rails, foliage and waves, even in the separate cabin camera.
export function clipRain(meshes, camera, renderer) {
  const viewport = new T.Vector2();
  const depth = createParticleDepthBinding({
    THREE: T,
    camera,
    depthTexture: new T.Texture(),
    viewport,
    softDistance: 0.1,
  });
  const enabled = {value: false};
  for (const {material: m} of meshes) {
    Object.assign(m.uniforms, depth.uniforms, {hasRoofDepth: enabled});
    m.vertexShader =
      'varying vec3 rainWorld;\n' +
      m.vertexShader.replace('gl_Position=projectionMatrix', 'rainWorld=p; gl_Position=projectionMatrix');
    m.fragmentShader =
      depth.glsl +
      '\nvarying vec3 rainWorld;uniform bool hasRoofDepth;\n' +
      m.fragmentShader.replace(
        'gl_FragColor=vec4(uColor,a*uOpacity);',
        'if(hasRoofDepth)a*=fxDepthFade(rainWorld); gl_FragColor=vec4(uColor,a*uOpacity);',
      );
  }
  return (texture, on) => {
    enabled.value = !!(texture && on);
    if (enabled.value) {
      depth.uniforms.tFxDepth.value = texture;
      renderer.getDrawingBufferSize(viewport);
      depth.update();
    }
  };
}

// Small fixed grid around the camera. Only refresh contacts after crossing a
// grid line. Reuse the building index instead of raycasting the whole village.
export function contactHeight(scenery, x, z) {
  const roof = scenery.buildings.surface(x, z);
  const land = scenery.ground(x, z);
  if (roof && roof.y >= land) return roof.y + (roof.building?.site ? 0.031 : 0.009);
  return land > 0 ? land + 0.022 : null;
}

const maxDrops = 1024,
  runoff = 256;
function hash(x) {
  const t = Math.sin(x) * 43758.5453;
  return t - Math.floor(t);
}
export function rainContacts(scene, scenery) {
  const quad = new T.PlaneGeometry(1, 1);
  const geo = new T.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  const site = new T.InstancedBufferAttribute(new Float32Array((maxDrops + runoff) * 4), 4).setUsage(
    T.DynamicDrawUsage,
  );
  geo.setAttribute('source', site);
  const state = new T.Vector4();
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {drops: {value: state}},
    vertexShader: `
    attribute vec4 source;
    uniform vec4 drops;
    varying vec2 v;
    varying float alpha;
    void main(){
      vec3 p=source.xyz;
      bool drip=source.w<0.;
      float seed=abs(source.w);
      float gateSeed=fract(seed*37.79);
      float phase=fract(seed*11.37+drops.x*(drip?(.93+.66*gateSeed):(2.45+2.18*gateSeed)));
      float range=length(p-cameraPosition);
      float gate=fract(seed*61.37);
      alpha=smoothstep(gate,gate+.18,drops.y*1.18)*(1.-smoothstep(14.,27.,range));
      v=position.xy*2.;
      vec3 side=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
      float size=.036+seed*.049;
      if(drip){
        float age=phase*.79;
        p.y-=4.905*age*age;
        p.xz+=vec2(.17,.07)*age*age;
        p.y+=position.y*(.06+.19*phase);
        p+=side*position.x*max(.021,range*.0027);
        alpha*=.85*(1.-smoothstep(.72,1.,phase));
      }else{
        float age=phase*(.19+.13*seed);
        p.y+=max(0.,age*(.932+seed*.638-4.905*age));
        p.xz+=vec2(cos(seed*142.),sin(seed*142.))*age*.67;
        p+=side*position.x*size;
        p.y+=position.y*size;
        alpha*=.76*(1.-smoothstep(.16,1.,phase));
      }
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    uniform vec4 drops;
    varying vec2 v;
    varying float alpha;
    void main(){
      float r=dot(v,v);
      float a=alpha*(1.-smoothstep(.02,1.,r));
      gl_FragColor=vec4(vec3(.71,.86,1.)*(.25+1.15*drops.z+drops.w),a);
    }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);
  let lastX, lastY, lastZ, lastCount, lastVersion;
  function rebuild(p, count, drains) {
    const x0 = Math.floor(p.x / 3) * 3,
      z0 = Math.floor(p.z / 3) * 3;
    if (
      lastX === x0 &&
      Math.abs(lastY - p.y) < 3 &&
      lastZ === z0 &&
      lastCount === count &&
      lastVersion === drains?.version
    )
      return;
    lastX = x0;
    lastY = p.y;
    lastZ = z0;
    lastCount = count;
    lastVersion = drains?.version;
    let n = 0;
    // Stable distribution in world cells. Include the same first samples on all quality tiers.
    for (let i = 0; i < count; i++) {
      const x = x0 - 15 + 3 * (i % 10),
        z = z0 - 15 + 3 * (Math.floor(i / 10) % 10);
      const seed = x * 12.98 + z * 78.23 + Math.floor(i / 100) * 19.49;
      const a = x + hash(seed + 0.2) * 3,
        b = z + hash(seed + 0.57) * 3;
      const y = contactHeight(scenery, a, b);
      if (y !== null && Math.abs(y - p.y) < 26) site.setXYZW(n++, a, y, b, hash(seed + 0.9));
    }
    if (drains) {
      const limit = n + runoff;
      for (let i = 0; i < drains.count && n < limit; i++) {
        const j = i * 3,
          a = drains.data[j],
          h = drains.data[j + 1],
          b = drains.data[j + 2];
        if ((a - p.x) ** 2 + (h - p.y) ** 2 + (b - p.z) ** 2 > 24 ** 2) continue;
        site.setXYZW(n++, a, h, b, -0.001 - hash(i * 4.18 + 0.1));
      }
    }
    geo.instanceCount = n;
    site.clearUpdateRanges();
    site.addUpdateRange(0, n * 4);
    site.needsUpdate = true;
  }
  return {
    update(p, t, rain, daylight, flash, level) {
      mesh.visible = false;
      if (rain < 0.012 || p.y > scenery.ground(p.x, p.z) + 90) return;
      state.set(t, rain, daylight, flash);
      rebuild(p, level <= 1 ? 400 : level <= 4 ? 700 : 1000, scenery.drains);
      mesh.visible = geo.instanceCount > 0;
    },
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
      quad.dispose();
    },
  };
}
