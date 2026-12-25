import {MathUtils, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget} from 'three';

const {clamp, damp, smoothstep} = MathUtils;
const AIR_KM = [8, 30], SUN_HEIGHT = [.04, .55];
const METER_HZ = 5, MID_GREY = .18, LOG_MIN = -6, LOG_MAX = 2;
const OPEN_SECONDS = 1.15, CLOSE_SECONDS = .32, MAX_STEP = .2;
const SUN_EV = .29, SHADOW_EV = .39, GLARE_EV = -.55, RESPONSE = .22;

// Work in stops before the existing film curve. The user exposure stays manual.
// A cloud break closes the pupil faster than entering shade opens it.
export function daylightShare(mu, km, gloom) {
  return smoothstep(mu, ...SUN_HEIGHT) * (1 - smoothstep(km, ...AIR_KM)) * (1 - clamp(gloom, 0, 1));
}
export function adaptEV(ev, luminance, dt) {
  const relative = Math.log2(MID_GREY / Math.max(2 ** LOG_MIN, luminance));
  const target = clamp(RESPONSE * relative, GLARE_EV, SHADOW_EV);
  return damp(ev, target, 1 / (target < ev ? CLOSE_SECONDS : OPEN_SECONDS), clamp(dt, 0, MAX_STEP));
}

// One asynchronous pixel from the actual composed HDR sky and terrain, before
// bloom, cockpit, UI and exposure. Log averaging limits the sun's influence.
function meter(renderer) {
  const target = new WebGLRenderTarget(1, 1, {depthBuffer: false});
  const material = new ShaderMaterial({
    uniforms: {frame: {value: null}, clouds: {value: null}, hasClouds: {value: false}},
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
      uniform sampler2D frame,clouds;
      uniform bool hasClouds;
      void main(){
        float total=0.,weight=0.;
        for(int y=-2;y<=2;y++)for(int x=-3;x<=3;x++){
          vec2 offset=vec2(x,y)/vec2(7.,5.);
          float w=1.-2.*dot(offset,offset);
          vec3 c=textureLod(frame,vec2(.5)+offset,0.).rgb;
          if(hasClouds){
            vec4 bank=textureLod(clouds,vec2(.5)+offset,0.);
            c=c*bank.a+bank.rgb;
          }
          float yLog=log2(max(exp2(${LOG_MIN}.),dot(c,vec3(.2126,.7152,.0722))));
          total+=w*min(yLog,${LOG_MAX}.);
          weight+=w;
        }
        gl_FragColor=vec4((total/weight + ${-LOG_MIN}.)/${LOG_MAX-LOG_MIN}.,0.,0.,1.);
      }`,
    depthTest: false, depthWrite: false,
  });
  const scene = new Scene(), camera = new OrthographicCamera(), quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const bytes = new Uint8Array(4);
  return {
    read(frame, clouds) {
      const previous = renderer.getRenderTarget();
      material.uniforms.frame.value = frame;
      material.uniforms.clouds.value = clouds;
      material.uniforms.hasClouds.value = !!clouds;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(previous);
        material.uniforms.frame.value = material.uniforms.clouds.value = null;
      }
      const reading = renderer.readRenderTargetPixelsAsync(target, 0, 0, 1, 1, bytes);
      // Three leaves its pixel pack buffer bound until the fence resolves.
      // Same-frame canvas probes read into typed arrays and need it unbound.
      // The async reader rebinds its own buffer when the result is ready.
      const gl = renderer.getContext();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      return reading.then(() => 2 ** (LOG_MIN + (LOG_MAX - LOG_MIN) * bytes[0] / 255));
    },
    dispose() {
      quad.geometry.dispose();
      material.dispose();
      target.dispose();
    },
  };
}

export function flightEye(renderer) {
  let photometer, waiting = false, failed = false, generation = 0;
  let delay = 0, ev = 0, luminance = MID_GREY;
  const settings = {enabled: true, adapt: true};
  function reset() {
    generation++;
    ev = delay = 0;
    luminance = MID_GREY;
  }
  return {
    settings,
    reset,
    update(frame, share, dt, clouds = null) {
      if (!settings.enabled || share <= 0) {
        reset();
        return 1;
      }
      if (!settings.adapt) reset();
      else if (dt > 0) {
        delay -= dt;
        if (!waiting && !failed && delay <= 0 && renderer.readRenderTargetPixelsAsync) {
          photometer ??= meter(renderer);
          const ticket = generation;
          waiting = true;
          delay = 1 / METER_HZ;
          photometer.read(frame, clouds).then(value => {
            if (ticket === generation) luminance = value;
          }).catch(() => {
            if (ticket === generation) {
              failed = true;
              luminance = MID_GREY;
            }
          }).finally(() => { waiting = false; });
        }
        ev = adaptEV(ev, luminance, dt);
      }
      return 2 ** ((SUN_EV + ev) * share);
    },
    dispose() {
      reset();
      photometer?.dispose();
      photometer = null;
      failed = false;
    },
  };
}
