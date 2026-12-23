import {Color, NearestFilter, ShaderMaterial, WebGLRenderTarget} from 'three';

// Encode radial distance in two UNORM8 channels so a 2 m near plane doesn't
// sacrifice precision at long range.
export const packKmGLSL = `
vec4 packKm(float km){
 float d=floor(min(1.,log2(1.+km)/8.)*65535.+.5);
 return vec4(floor(d/256.),mod(d,256.),0.,255.)/255.;
}
`;
// Match the cloud sample centres.
const output = ' gl_FragColor=packKm(length(relativePosition));}';
export function occlusionPass() {
  const target = new WebGLRenderTarget(1, 1, {minFilter: NearestFilter, magFilter: NearestFilter});
  const cache = new Map(),
    changed = [],
    clear = new Color();
  function depth(source) {
    if (cache.has(source)) return cache.get(source);
    const mat = new ShaderMaterial({
      vertexShader: source.vertexShader,
      defines: source.defines,
      uniforms: source.uniforms,
      side: source.side,
      toneMapped: false,
      fragmentShader: packKmGLSL + (source.userData.depthStart || 'varying vec3 relativePosition; void main(){') + output,
    });
    function release() {
      source.removeEventListener('dispose', release);
      cache.delete(source);
      mat.dispose();
    }
    source.addEventListener('dispose', release);
    mat.userData.release = release;
    cache.set(source, mat);
    return mat;
  }
  return {
    draw(renderer, scene, camera, width, height) {
      const previous = renderer.getRenderTarget(),
        alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      target.setSize(width, height);
      try {
        scene.traverseVisible((obj) => {
          if (!obj.material) return;
          const source = obj.material;
          changed.push(obj, source);
          if (obj.isMesh && source.depthWrite && source.vertexShader?.includes('relativePosition')) {
            obj.material = depth(source);
          } else obj.visible = false;
        });
        renderer.setRenderTarget(target);
        renderer.setClearColor(0xffffff, 1);
        renderer.render(scene, camera);
      } finally {
        for (let i = 0; i < changed.length; i += 2) {
          changed[i].material = changed[i + 1];
          changed[i].visible = true;
        }
        changed.length = 0;
        renderer.setClearColor(clear, alpha);
        renderer.setRenderTarget(previous);
      }
      return target.texture;
    },
    dispose() {
      for (const m of cache.values()) m.userData.release();
      target.dispose();
    },
  };
}
