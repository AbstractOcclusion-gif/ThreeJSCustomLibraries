import {Vector2} from 'three';

export const CLIP_DEFAULTS = Object.freeze({width: 1920, height: 1080, fps: 60, seconds: 10, ui: false});
export const CLIP_LIMITS = Object.freeze({fps: [1, 60], seconds: [1, 120]});
export const BITS_PER_PIXEL = .16;   // of each frame: about 20 Mbit/s for Full HD at 60 fps, enough for foam and spray
const KEY_FRAME_SECONDS = 2;
const WARM_SECONDS = .5;             // of the scene before the first picture kept: the larger targets and the finer levels settle

// A clip whose every frame takes the time it needs: the scene advances by exactly 1/fps between two pictures, however slow the device
// is, so the film is smooth. It says nothing of the device's own speed: record() films that.
// The host's loop asks pace(dt, now) for its time and draws nothing on null (the encoder is behind), then calls frame() after drawing.
export function createClip({renderer, camera, drawUI}) {
  const canvas = renderer.domElement, beat = {dt: 0, now: 0};
  let clip = null;

  // The page may resize the canvas meanwhile (a turned tablet): take the clip's size back, and keep the page's for the end.
  function fit() {
    const {width, height} = clip;
    if (canvas.width === width && canvas.height === height && camera.aspect === width / height) return;
    clip.live = {size: renderer.getSize(new Vector2()), ratio: renderer.getPixelRatio(), aspect: camera.aspect};
    renderer.setDrawingBufferSize(width, height, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (canvas.width !== width || canvas.height !== height) throw new Error('GPU could not allocate the requested size');
  }
  function restore({live}) {
    if (!live) return;
    camera.aspect = live.aspect;
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(live.size.x, live.size.y, live.ratio);
  }
  async function end(error) {
    const done = clip;
    if (!done || done.ending) return;
    done.ending = true;
    try {
      await done.pending;
      if (error) throw error;
      if (!done.drawn) throw new Error('Empty clip');
      await done.output.finalize();
      done.resolve(new Blob([done.output.target.buffer], {type: 'video/mp4'}));
    } catch (reason) {
      await done.output.cancel().catch(() => {});
      done.reject(reason);
    } finally {
      restore(done);
      clip = null;
    }
  }

  return {
    get supported() { return typeof VideoEncoder === 'function'; },
    get active() { return Boolean(clip); },
    async start({width, height, fps, seconds, ui, onProgress} = {}) {
      const {Output, Mp4OutputFormat, BufferTarget, CanvasSource, canEncodeVideo} = await import('mediabunny');
      const encoding = {bitrate: Math.round(width * height * fps * BITS_PER_PIXEL)};
      if (!await canEncodeVideo('avc', {width, height, frameRate: fps, ...encoding})) throw new Error(`This device cannot film ${width} × ${height} at ${fps} fps. Try a smaller size.`);
      let picture = canvas, ctx = null;
      if (ui) {
        picture = Object.assign(canvas.ownerDocument.createElement('canvas'), {width, height});
        ctx = picture.getContext('2d');
      }
      const output = new Output({format: new Mp4OutputFormat({fastStart: 'in-memory'}), target: new BufferTarget()});
      const source = new CanvasSource(picture, {codec: 'avc', keyFrameInterval: KEY_FRAME_SECONDS, latencyMode: 'quality', ...encoding});
      output.addVideoTrack(source, {frameRate: fps});
      await output.start();
      return new Promise((resolve, reject) => {
        clip = {width, height, fps, ctx, output, source, onProgress, resolve, reject, total: Math.round(seconds * fps), warm: Math.round(WARM_SECONDS * fps), drawn: 0, now: null, busy: false, paced: false, live: null, ending: false, pending: null};
      });
    },
    pace(dt, now) {
      if (!clip) { beat.dt = dt; beat.now = now; return beat; }
      if (clip.busy || clip.ending) return null;
      try { fit(); } catch (error) { end(error); return null; }
      clip.paced = true;
      clip.now = (clip.now ?? now) + 1000 / clip.fps;
      beat.dt = 1 / clip.fps; beat.now = clip.now;
      return beat;
    },
    frame() {
      if (!clip || clip.ending) return;
      if (!clip.paced) { end(new Error('A smooth clip needs the loop to follow capture.pace()')); return; }
      if (clip.warm > 0) { clip.warm--; return; }
      const mine = clip, {ctx, width, height, fps, source} = mine;
      try {
        if (ctx) {
          ctx.drawImage(canvas, 0, 0);
          ctx.save();
          drawUI(ctx, width, height);
          ctx.restore();
        }
        mine.busy = true;
        mine.pending = source.add(mine.drawn / fps, 1 / fps);   // it copies the picture at once, and settles when it can take the next
      } catch (error) { end(error); return; }
      mine.drawn++;
      mine.pending.then(() => {
        mine.busy = false;
        mine.onProgress?.(mine.drawn / mine.total);
        if (mine.drawn >= mine.total) end();
      }, end);
    },
    stop() { end(); },
  };
}
