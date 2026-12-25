import {CAPTURE_DEFAULTS, createCapture, PHOTO_SIZES, PHOTO_TYPES} from '../../src/capture/index.js';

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

export function captureControls(gui, {name, status, ...options}) {
  const title = document.querySelector('h1')?.textContent ?? name;
  const capture = createCapture({
    drawUI: (ctx, w, h) => drawReadout(ctx, w, h, title, status()), ...options,
  });
  const folder = gui.addFolder('Capture').close();
  gui.domElement.classList.add('with-capture');
  let disposed = false, recording = false;
  const settings = {...CAPTURE_DEFAULTS, size: 'Full HD · 16:9',
    photo() {
      const [width, height] = PHOTO_SIZES[settings.size] ?? [];
      run(() => capture.still({...settings, width, height}));
    },
    video() {
      if (recording) return capture.stop();
      run(() => capture.record({ui: settings.ui}), true);
    },
  };
  folder.add(settings, 'size', Object.keys(PHOTO_SIZES)).name('Photo size');
  folder.add(settings, 'format', Object.keys(PHOTO_TYPES)).name('Format')
    .onChange(value => quality.show(value !== 'PNG'));
  const quality = folder.add(settings, 'quality', .5, 1, .01).name('Quality').hide();
  folder.add(settings, 'ui').name('Include UI · HUD');
  const photo = folder.add(settings, 'photo').name('Save photo');
  const video = capture.videoSupported ? folder.add(settings, 'video').name('Record WebM') : null;
  const notice = document.createElement('div');
  notice.setAttribute('role', 'status');
  notice.style.cssText = 'padding:6px 10px;line-height:1.45;overflow-wrap:anywhere';
  folder.$children.append(notice);
  const hint = video ? 'Video uses live size and frame rate. No audio.' : 'WebM unavailable in this browser.';
  notice.textContent = hint;

  async function run(start, clip = false) {
    recording = clip;
    photo.disable();
    if (clip) video.name('Stop and save');
    else video?.disable();
    notice.textContent = clip ? 'Recording…' : 'Rendering…';
    try {
      const blob = await start();
      if (!disposed) {
        save(blob, name);
        notice.textContent = 'Download requested. ' + hint;
      }
    } catch (error) {
      notice.textContent = error.message;
    } finally {
      recording = false;
      if (!disposed) {
        photo.enable();
        video?.enable().name('Record WebM');
      }
    }
  }

  return {frame: capture.frame, dispose() {
    disposed = true;
    capture.dispose();
    gui.domElement.classList.remove('with-capture');
    folder.destroy();
  }};
}
