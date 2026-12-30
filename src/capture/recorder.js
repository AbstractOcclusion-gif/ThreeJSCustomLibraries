// Fixed output size for the duration of a clip, including across orientation changes.
// Copy only while recording and immediately after render, before WebGL discards the frame.
// MP4 first: Instagram and the editors refuse WebM.
const codecs = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E028', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const BITS_PER_PIXEL = .16;   // of each frame; the browser's own choice is far lower
export function createRecorder(canvas, drawUI) {
  let current;
  const mimeType = globalThis.MediaRecorder && codecs.find(type => MediaRecorder.isTypeSupported(type));

  function stop() {
    if (current?.recorder.state === 'recording') current.recorder.stop();
  }

  function start(ui, fps) {
    if (!mimeType || !canvas.captureStream) throw new Error('Video recording unavailable');
    if (!Number.isInteger(fps) || fps < 1 || fps > 60) throw new RangeError('Choose 1–60 fps');
    const output = canvas.ownerDocument.createElement('canvas');
    output.width = canvas.width;
    output.height = canvas.height;
    const ctx = output.getContext('2d');
    const stream = output.captureStream(fps);
    return new Promise((resolve, reject) => {
      const chunks = [];
      function release() {
        for (const track of stream.getTracks()) track.stop();
        current = null;
      }
      try {
        const recorder = new MediaRecorder(stream, {mimeType, videoBitsPerSecond: Math.round(output.width * output.height * fps * BITS_PER_PIXEL)});
        const clip = current = {recorder, ctx, ui};
        recorder.ondataavailable = ({data}) => { if (data.size) chunks.push(data); };
        recorder.onerror = event => { clip.error = event.error ?? new Error('Recording failed'); };
        recorder.onstop = () => {
          release();
          if (clip.error || !chunks.length) reject(clip.error ?? new Error('Empty clip'));
          else resolve(new Blob(chunks, {type: mimeType.split(';')[0]}));
        };
        recorder.start();
      } catch (error) {
        release();
        reject(error);
      }
    });
  }

  function frame() {
    if (current?.recorder.state !== 'recording') return;
    const {ctx, ui} = current;
    const {width, height} = ctx.canvas;
    try {
      const scale = Math.min(width / canvas.width, height / canvas.height);
      const w = canvas.width * scale, h = canvas.height * scale;
      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(canvas, (width - w) / 2, (height - h) / 2, w, h);
      if (ui) {
        ctx.save();
        drawUI(ctx, width, height);
        ctx.restore();
      }
    } catch (error) {
      current.error = error;
      stop();
    }
  }

  return {get supported() { return Boolean(mimeType && canvas.captureStream); },
    get active() { return Boolean(current); }, start, frame, stop};
}
