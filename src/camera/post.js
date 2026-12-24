import {gradeShader} from './grade-shader.js';
import * as T from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {TexturePass} from 'three/addons/postprocessing/TexturePass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {FXAAPass} from 'three/addons/postprocessing/FXAAPass.js';
// The stock normal override includes transparent meshes and sprites. Exclude effects/sky
// during that render only, and restore visibility even if rendering throws.
class OpaqueGTAOPass extends GTAOPass {
  _renderOverride(renderer, material, target, color, alpha) {
    const hidden = [],
      previous = this.scene.overrideMaterial;
    this.scene.traverse(o => {
      // Sprites (particle puffs) are always see-through: they never take part in the AO.
      if ((!o.isMesh && !o.isSprite) || !o.visible) return;
      const materials = Array.isArray(o.material) ? o.material : [o.material];
      if (materials.every(m => m.transparent || m.depthWrite === false)) {
        hidden.push(o);
        o.visible = false;
      }
    });
    try {
      super._renderOverride(renderer, material, target, color, alpha);
    } finally {
      for (const o of hidden) o.visible = true;
      this.scene.overrideMaterial = previous;
    }
  }
}
// The grading a frame gets while post is off and another pass hands its frame over: none, only the tone mapping.
const UNGRADED = Object.freeze({ao: false, bloom: 0, exposure: 1, contrast: 1, saturation: 1, vignette: 0});
// Where the ambient occlusion goes in the chain: after the two passes that put the frame in (scene render, handed frame).
const AO_PASS_INDEX = 2;
// Adapted from WebAquarium src/ocean/post.js: HDR output, post-tone-map
// contrast/saturation and UnrealBloomPass. No aquarium/water/depth dependencies.
// render(scene, camera, dt, input): input is {color}, a frame another pass already drew at the size of the screen
// (the lighting module's volumetric.capture()); it is graded in place of a render of the scene, so post is the last
// pass of a chain. With post off such a frame is still put on screen, tone mapped and ungraded.
export function createCameraPost(renderer) {
  const settings = {
    enabled: false,
    ao: false,
    antialias: false, // smooths edges on the finished frame (Three's FXAA): one more pass over the screen
    aoStrength: 0.7,
    aoRadius: 0.65,
    bloom: 0.18,
    bloomThreshold: 1,
    bloomRadius: 0.3,
    exposure: 1,
    contrast: 1,
    saturation: 1,
    vignette: 0.1,
    toneMap: 'ACES',
  };
  let composer = null,
    renderPass = null,
    texturePass = null,
    bloom = null,
    ao = null,
    output = null,
    smooth = null,
    width = 0,
    height = 0;
  function disposeAO() {
    if (!ao) return;
    composer.removePass(ao);
    ao.dispose();
    /* These two materials are not disposed by the installed GTAOPass. */ ao.gtaoMaterial.dispose();
    ao.blendMaterial.dispose();
    ao = null;
  }
  function init() {
    if (composer) return;
    const target = new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType, depthBuffer: true});
    composer = new EffectComposer(renderer, target);
    renderPass = new RenderPass(null, null);
    composer.addPass(renderPass);
    texturePass = new TexturePass(null);
    composer.addPass(texturePass);
    bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.18, 0.3, 1);
    composer.addPass(bloom);
    output = new ShaderPass({
      uniforms: {
        tDiffuse: {value: null},
        uMode: {value: 3},
        uExposure: {value: 1},
        uContrast: {value: 1},
        uSaturation: {value: 1},
        uVignette: {value: 0},
        uEncode: {value: false},
        toneMappingExposure: {value: 1},
      },
      vertexShader:
        'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: gradeShader(),
    });
    output.material.toneMapped = false;
    composer.addPass(output);
    // Last, on the frame as the screen shows it: the grade then writes it encoded (uEncode).
    smooth = new FXAAPass();
    composer.addPass(smooth);
  }
  return {
    settings,
    render(scene, camera, dt = 0, input) {
      const handed = input?.color ?? null;
      if (!settings.enabled && !handed) {
        renderer.render(scene, camera);
        return;
      }
      const grade = settings.enabled ? settings : UNGRADED;
      init();
      const size = renderer.getSize(new T.Vector2()),
        ratio = renderer.getPixelRatio();
      const w = Math.round(size.x * ratio),
        h = Math.round(size.y * ratio);
      if (w !== width || h !== height) {
        width = w;
        height = h;
        composer.setPixelRatio(ratio);
        composer.setSize(size.x, size.y);
      }
      smooth.enabled = settings.enabled && settings.antialias;
      renderPass.scene = scene;
      renderPass.camera = camera;
      renderPass.enabled = !handed;
      texturePass.enabled = Boolean(handed);
      texturePass.map = handed;
      if (grade.ao) {
        if (!ao) {
          ao = new OpaqueGTAOPass(
            scene,
            camera,
            w,
            h,
            undefined,
            {radius: settings.aoRadius, samples: 8},
            {samples: 8},
          );
          composer.insertPass(ao, AO_PASS_INDEX);
        }
        ao.scene = scene;
        ao.camera = camera;
        ao.blendIntensity = settings.aoStrength;
        ao.updateGtaoMaterial({radius: settings.aoRadius});
        const perspective = camera.isPerspectiveCamera ? 1 : 0;
        if (ao.gtaoMaterial.defines.PERSPECTIVE_CAMERA !== perspective) {
          ao.gtaoMaterial.defines.PERSPECTIVE_CAMERA = perspective;
          ao.gtaoMaterial.needsUpdate = true;
        }
      } else disposeAO();
      bloom.enabled = grade.bloom > 0;
      bloom.strength = grade.bloom;
      bloom.threshold = settings.bloomThreshold;
      bloom.radius = settings.bloomRadius;
      const u = output.uniforms;
      u.uMode.value = {None: 0, AgX: 1, Neutral: 2, ACES: 3, Reinhard: 4}[settings.toneMap] ?? 3;
      u.uExposure.value = renderer.toneMappingExposure * grade.exposure;
      u.uContrast.value = grade.contrast;
      u.uSaturation.value = grade.saturation;
      u.uVignette.value = grade.vignette;
      u.uEncode.value = smooth.enabled;
      composer.render(dt);
    },
    dispose() {
      if (!composer) return;
      disposeAO();
      bloom.dispose();
      output.dispose();
      smooth.dispose();
      renderPass.dispose();
      texturePass.dispose();
      composer.dispose();
      composer = null;
    },
  };
}
