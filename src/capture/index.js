import {Vector2, Vector4} from 'three';
import {CLIP_DEFAULTS, CLIP_LIMITS, createClip} from './clip.js';
import {createRecorder} from './recorder.js';

export {CLIP_DEFAULTS, CLIP_LIMITS};

export const PHOTO_SIZES = Object.freeze({
  'Live size': null, 'HD · 16:9': [1280, 720], 'Full HD · 16:9': [1920, 1080],
  '4K · 16:9': [3840, 2160], 'Square · 1:1': [1080, 1080], 'Portrait · 4:5': [1080, 1350],
  'Vertical · 9:16': [1080, 1920],
});
export const PHOTO_TYPES = Object.freeze({PNG: 'image/png', JPEG: 'image/jpeg', WebP: 'image/webp'});
export const CAPTURE_DEFAULTS = Object.freeze({format: 'PNG', quality: .94, ui: false, fps: 30});
const MAX_PIXELS = 4096 * 4096;

function checkSize(gl, width, height) {
  const max = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
  const [x, y] = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0) ||
      width > Math.min(max, x) || height > Math.min(max, y) || width * height > MAX_PIXELS)
    throw new RangeError('Unsupported capture size. Try a smaller resolution.');
}

function encode(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.size && blob.type === type) resolve(blob);
      else reject(new Error('Cannot encode ' + type + '. Try PNG or a smaller resolution.'));
    }, type, quality);
  });
}

// Render synchronously between ticks. No simulation step, extra RAF, or preserved WebGL buffer.
// The host owns post-processing. Its draw callback must render synchronously to the screen.
export function createCapture({renderer, camera, scene, draw = () => renderer.render(scene, camera), drawUI}) {
  const canvas = renderer.domElement;
  let busy = false, disposed = false;
  const recorder = createRecorder(canvas, drawUI), smooth = createClip({renderer, camera, drawUI});

  function available(ui) {
    if (disposed) throw new Error('Capture disposed');
    if (busy || recorder.active || smooth.active) throw new Error('Capture in progress');
    if (ui && !drawUI) throw new Error('No UI painter supplied');
  }

  function snapshot(width, height, ui, type, quality) {
    const gl = renderer.getContext();
    if (renderer.getRenderTarget() || renderer.xr?.isPresenting)
      throw new Error('Capture between frames on the default framebuffer');
    checkSize(gl, width, height);
    const size = renderer.getSize(new Vector2()), ratio = renderer.getPixelRatio();
    const viewport = renderer.getViewport(new Vector4()), scissor = renderer.getScissor(new Vector4());
    const clipped = renderer.getScissorTest(), aspect = camera.aspect;
    const resize = width !== canvas.width || height !== canvas.height;
    if (resize && !camera.isPerspectiveCamera) throw new Error('Custom sizes require a perspective camera');

    try {
      if (resize) {
        renderer.setDrawingBufferSize(width, height, 1);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, resize ? width : size.x, resize ? height : size.y);
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height || gl.isContextLost())
        throw new Error('GPU could not allocate the requested size');
      draw();
      if (gl.isContextLost()) throw new Error('WebGL context lost');
      if (!ui) return encode(canvas, type, quality);
      const output = canvas.ownerDocument.createElement('canvas');
      output.width = width;
      output.height = height;
      const ctx = output.getContext('2d');
      ctx.drawImage(canvas, 0, 0);
      drawUI(ctx, width, height);
      return encode(output, type, quality);
    } finally {
      // toBlob snapshots its input before returning, even though encoding finishes later.
      if (renderer.getRenderTarget()) renderer.setRenderTarget(null);
      if (resize) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        renderer.setDrawingBufferSize(size.x, size.y, ratio);
      }
      renderer.setViewport(viewport);
      renderer.setScissor(scissor);
      renderer.setScissorTest(clipped);
    }
  }

  return {
    async still({width = canvas.width, height = canvas.height, ui = CAPTURE_DEFAULTS.ui,
      format = CAPTURE_DEFAULTS.format, quality = CAPTURE_DEFAULTS.quality} = {}) {
      available(ui);
      if (!Object.hasOwn(PHOTO_TYPES, format) || !Number.isFinite(quality) || quality < 0 || quality > 1)
        throw new RangeError('Invalid photo format or quality');
      busy = true;
      try {
        return await snapshot(width, height, ui, PHOTO_TYPES[format], quality);
      } finally { busy = false; }
    },
    get videoSupported() { return recorder.supported; },
    record({ui = CAPTURE_DEFAULTS.ui, fps = CAPTURE_DEFAULTS.fps} = {}) {
      available(ui);
      return recorder.start(ui, fps);
    },
    // A smooth MP4 (H.264) whatever the device's speed: see clip.js. The loop must take its time from pace().
    get clipSupported() { return smooth.supported; },
    async clip(options = {}) {
      const s = {...CLIP_DEFAULTS, ...options};
      available(s.ui);
      if (!smooth.supported) throw new Error('MP4 needs a recent browser and a page opened over https');
      if (!camera.isPerspectiveCamera) throw new Error('Custom sizes require a perspective camera');
      checkSize(renderer.getContext(), s.width, s.height);
      if (s.width % 2 || s.height % 2) throw new RangeError('A clip needs even sizes');
      for (const [key, [min, max]] of Object.entries(CLIP_LIMITS)) if (!(s[key] >= min && s[key] <= max)) throw new RangeError(`Clip ${key} is ${min}..${max}`);
      busy = true;
      try { return await smooth.start(s); } finally { busy = false; }
    },
    pace: smooth.pace,
    frame() { recorder.frame(); smooth.frame(); },
    stop() { recorder.stop(); smooth.stop(); },
    dispose() { disposed = true; recorder.stop(); smooth.stop(); },
  };
}
