import {CAPTURE_DEFAULTS, CLIP_DEFAULTS, createCapture, PHOTO_SIZES, PHOTO_TYPES} from '../../src/capture/index.js';

function save(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name + '-' + Date.now() + '.' + blob.type.split('/')[1];
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

// A compact version of the demo heading and live readout. Never include the editor or browser chrome.
function drawReadout(ctx, width, height, title, status) {
  const unit = Math.min(width, height) / 42;
  ctx.scale(unit, unit);
  ctx.font = 'bold 1.1px system-ui';
  const heading = ctx.measureText(title).width;
  ctx.font = '.78px system-ui';
  const span = Math.min(width / unit - 4, Math.max(heading, ctx.measureText(status).width) + 2.4);
  ctx.fillStyle = 'rgba(14, 30, 34, .86)';
  ctx.fillRect(2, 2, span, 4.4);
  ctx.fillStyle = '#e6be79';
  ctx.fillText(status, 3.2, 5.4, span - 2.4);
  ctx.fillStyle = '#f3eee2';
  ctx.font = 'bold 1.1px system-ui';
  ctx.fillText(title, 3.2, 4, span - 2.4);
}

const LABELS = {photo: 'Save photo', smooth: 'Film smooth (any device)', live: 'Film live (real fps)'};
const SMOOTH_FPS = [30, 60], SMOOTH_SECONDS = [3, 60], EVEN = 2;

// quality, resize: of a page with qualityControls; a smooth clip is filmed at its best level. The page's loop takes `pace`.
export function captureControls(gui, {name, status, quality: picture, resize, ...options}) {
  const title = document.querySelector('h1')?.textContent ?? name, canvas = options.renderer.domElement;
  let disposed = false, filming = null;
  const capture = createCapture({
    drawUI: (ctx, w, h) => drawReadout(ctx, w, h, title, filming === 'smooth' ? '' : status()), ...options,   // no frame rate in a film that has not the device's
  });
  const folder = gui.addFolder('Capture').close();
  gui.domElement.classList.add('with-capture');
  const settings = {...CAPTURE_DEFAULTS, size: 'Full HD · 16:9', clipFps: CLIP_DEFAULTS.fps, seconds: CLIP_DEFAULTS.seconds,
    photo() {
      const [width, height] = PHOTO_SIZES[settings.size] ?? [];
      run('photo', () => capture.still({...settings, width, height}));
    },
    smooth() {
      if (filming) return capture.stop();
      const [width, height] = PHOTO_SIZES[settings.size] ?? [canvas.width, canvas.height].map(side => side - side % EVEN);
      run('smooth', () => filmSmooth({width, height, fps: settings.clipFps, seconds: settings.seconds, ui: settings.ui}));
    },
    live() {
      if (filming) return capture.stop();
      run('live', () => capture.record({ui: settings.ui}));
    },
  };
  folder.add(settings, 'size', Object.keys(PHOTO_SIZES)).name('Size');
  folder.add(settings, 'ui').name('Include UI · HUD');
  folder.add(settings, 'format', Object.keys(PHOTO_TYPES)).name('Photo format')
    .onChange(value => quality.show(value !== 'PNG'));
  const quality = folder.add(settings, 'quality', .5, 1, .01).name('Photo quality').hide();
  const buttons = {photo: folder.add(settings, 'photo')};
  if (capture.clipSupported) {
    folder.add(settings, 'seconds', ...SMOOTH_SECONDS, 1).name('Smooth film · s');
    folder.add(settings, 'clipFps', SMOOTH_FPS).name('Smooth film · fps');
    buttons.smooth = folder.add(settings, 'smooth');
  }
  if (capture.videoSupported) buttons.live = folder.add(settings, 'live');
  const label = () => { for (const [key, button] of Object.entries(buttons)) button.name(LABELS[key]); };
  label();
  const notice = document.createElement('div');
  notice.setAttribute('role', 'status');
  notice.style.cssText = 'padding:6px 10px;line-height:1.45;overflow-wrap:anywhere';
  folder.$children.append(notice);
  const hint = [buttons.smooth ? 'Smooth: pick a camera first, then wait; it is slower than real time.' : 'Smooth films need https and a recent browser.', buttons.live && 'Live: the picture and the frame rate you see.'].filter(Boolean).join(' ');
  notice.textContent = hint;

  // At the best level, with the screen kept on and no finger on the camera.
  async function filmSmooth(clip) {
    const mode = picture?.mode, {pointerEvents, objectFit} = canvas.style, started = performance.now();
    const awake = await navigator.wakeLock?.request('screen').catch(() => null);
    if (picture) picture.mode = 'fine';
    Object.assign(canvas.style, {pointerEvents: 'none', objectFit: 'contain'});
    try {
      return await capture.clip({...clip, onProgress(share) {
        const left = (performance.now() - started) / 1000 * (1 / share - 1);
        notice.textContent = `Filming… ${Math.round(share * 100)} %, about ${left < 90 ? Math.ceil(left) + ' s' : Math.ceil(left / 60) + ' min'} left. Keep this page open.`;
      }});
    } finally {
      Object.assign(canvas.style, {pointerEvents, objectFit});
      if (picture) { picture.mode = mode; resize?.(); }
      awake?.release();
    }
  }
  async function run(kind, start) {
    if (kind !== 'photo') filming = kind;
    for (const [key, button] of Object.entries(buttons)) if (key === kind && filming) button.name('Stop and save'); else button.disable();
    notice.textContent = kind === 'photo' ? 'Rendering…' : 'Filming…';
    try {
      const blob = await start();
      if (!disposed) {
        save(blob, name);
        notice.textContent = `Saved, ${(blob.size / 1e6).toFixed(1)} MB. ${hint}`;
      }
    } catch (error) {
      notice.textContent = error.message;
    } finally {
      filming = null;
      if (!disposed) { for (const button of Object.values(buttons)) button.enable(); label(); }
    }
  }

  return {frame: capture.frame, pace: capture.pace, dispose() {
    disposed = true;
    capture.dispose();
    gui.domElement.classList.remove('with-capture');
    folder.destroy();
  }};
}
