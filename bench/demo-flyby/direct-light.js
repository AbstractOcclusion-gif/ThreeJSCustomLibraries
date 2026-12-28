import * as T from 'three';
import {createSunShadows, sunShadowGLSL} from '../../src/lighting/index.js';

// Two tiles in one depth texture. A downward view keeps the map fixed when
// the pilot looks around. Each refresh uses the whole neighbourhood, including
// the roofs behind the viewer. The shadow scene borrows the visible buffers.
const tiles = 2,
  travel = 52,
  span = 1060;
export function createLocalLight(renderer) {
  const map = createSunShadows({
    renderer,
    cascades: tiles,
    resolution: 768,
    distance: span,
    reach: 1600,
    lambda: 0.53,
    normalOffset: 0.84,
    depthBias: 0.52,
    softness: 0.72,
    blend: 0.16,
  });
  const overhead = new T.PerspectiveCamera(54, 1, 0.5, span);
  overhead.rotation.x = -Math.PI / 2;
  const source = new T.Vector3(),
    last = new T.Vector3(),
    anchor = new T.Vector3();
  const options = {
    terrainShadows: {value: true},
    buildingShadows: {value: true},
    earthClouds: {value: true},
    guardGlints: {value: true},
    cloudReflections: {value: true},
  };
  const enabled = {value: false};
  const scene = new T.Scene(),
    stone = new T.MeshBasicMaterial({side: T.DoubleSide});
  const ground = new T.Group(),
    town = new T.Group();
  scene.add(ground, town);
  let previous, lots;
  const rings = [];
  function caster(parent, geometry) {
    const mesh = new T.Mesh(geometry, stone);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  return {
    options,
    uniforms: {...map.sun.uniforms, moonBeam: {value: 1}, localShadows: enabled, ...options},
    outcrop(geometry) {
      return caster(ground, geometry);
    },
    attach(clip, village, landmarks) {
      for (const ring of clip.rings.slice(0, 6)) {
        const group = new T.Group();
        ground.add(group);
        for (const mesh of ring.meshes) caster(group, mesh.geometry);
        rings.push({group, meshes: ring.meshes});
      }
      caster(town, landmarks.mesh.geometry);
      lots = village.castInto(town, stone);
    },
    update(camera, water, terrain, detail) {
      const day = water.flightLight.value.w > 0.5;
      source.copy(day ? water.uSkySun.value : water.uMoonDir.value);
      ground.visible = options.terrainShadows.value;
      town.visible = options.buildingShadows.value;
      const p = camera.position;
      enabled.value = (ground.visible || town.visible) && source.y > 0.013 && p.y < 1650;
      if (!enabled.value) {
        previous = undefined;
        return;
      }
      const version =
        (ground.visible ? 1 : 0) +
        (town.visible ? 2 : 0) +
        (day ? 4 : 0) +
        (terrain.cliffsOn ? 8 : 0) +
        16 * (terrain.buildings.version + (detail?.relief?.version ?? 0));
      if (
        previous === version &&
        Math.hypot(anchor.x - p.x, anchor.z - p.z) < travel &&
        last.distanceToSquared(source) < 0.0026 ** 2
      )
        return;
      // Keep the near tile over the land even when flying high.
      anchor.set(p.x, Math.max(0, terrain.heightAt(p.x, p.z)), p.z);
      overhead.position.copy(anchor);
      overhead.position.y += 132;
      overhead.updateMatrixWorld(true);
      if (ground.visible)
        for (const {group, meshes} of rings) {
          group.position.copy(meshes[0].parent.position);
          meshes.forEach((mesh, i) => (group.children[i].visible = mesh.visible));
        }
      if (town.visible) lots.update(anchor, detail?.district?.footprints);
      map.render(scene, overhead, source);
      last.copy(source);
      previous = version;
    },
    dispose() {
      lots?.dispose();
      stone.dispose();
      map.dispose();
    },
  };
}

// fogLight is already the very same map as seaLight. Share the sampler to
// stay within a 16-sampler WebGL2 fragment stage.
export const directLightGLSL = `
${sunShadowGLSL(tiles)}
uniform bool localShadows,earthClouds,guardGlints,cloudReflections;
float castLight(vec3 p,vec3 n){
 if(!localShadows)return 1.;
 float r=distance(cameraPosition.xz,p.xz);
 if(r>1150.)return 1.;
 float s=r<345.?sunShadowAt(p,n).r:sunShadowRead(p,n,0).r;
 return mix(s,1.,smoothstep(800.,1150.,r));
}
// Earth soft column filter. Cubic weights combine four bilinear reads on
// Flyby's repeating 80 m grid. Project in world coordinates before filtering.
float cloudBeam(vec2 uv,vec3 weights){
 if(!earthClouds)return dot(textureLod(seaLight,uv,0.).rgb,weights);
 vec2 size=vec2(textureSize(seaLight,0)),cell=uv*size-.5;
 vec2 f=fract(cell),g=1.-f;
 vec2 a=g*g*g/6.,b=f*f*f/6.;
 vec2 w=(4.+f*f*(3.*f-6.))/6.+a;
 vec2 low=(floor(cell)+.5-a/w)/size,high=(floor(cell)+1.5+b/(1.-w))/size;
 vec3 lower=mix(textureLod(seaLight,vec2(high.x,low.y),0.).rgb,textureLod(seaLight,low,0.).rgb,w.x);
 vec3 upper=mix(textureLod(seaLight,high,0.).rgb,textureLod(seaLight,vec2(low.x,high.y),0.).rgb,w.x);
 return dot(mix(upper,lower,w.y),weights);
}
`;
