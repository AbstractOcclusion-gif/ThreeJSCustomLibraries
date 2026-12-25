// Fixed output size for the duration of a clip, including across orientation changes.
// Copy only while recording and immediately after render, before WebGL discards the frame.
const codecs = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
export function createRecorder(canvas, drawUI) {
  let current;
  const mimeType = globalThis.MediaRecorder && codecs.find(type => MediaRecorder.isTypeSupported(type));

  function stop() {
    if (current?.recorder.state === 'recording') current.recorder.stop();
  }

  function start(ui, fps) {
    if (!mimeType || !canvas.captureStream) throw new Error('WebM recording unavailable');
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
        const recorder = new MediaRecorder(stream, {mimeType});
        const clip = current = {recorder, ctx, ui};
        recorder.ondataavailable = ({data}) => { if (data.size) chunks.push(data); };
        recorder.onerror = event => { clip.error = event.error ?? new Error('Recording failed'); };
        recorder.onstop = () => {
          release();
          if (clip.error || !chunks.length) reject(clip.error ?? new Error('Empty clip'));
          else resolve(new Blob(chunks, {type: 'video/webm'}));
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
