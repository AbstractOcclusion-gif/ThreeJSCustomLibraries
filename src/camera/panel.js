// Optional DOM adapter: shot select, bullet time, replay controls, post settings. Styles in panel.css: the host loads them
// (three-kit/camera/panel.css), as with ui/theme.css, so this file stays plain ESM that runs without a bundler.
export function createCameraPanel({
  director,
  replay,
  post,
  onReplay,
  onExit,
  onSeek = () => {},
  onShot = () => {},
  shots = ['auto', 'side', 'orbit'],
  floating = false,
  parent = document.body,
}) {
  const root = document.createElement('details');
  root.className = 'camera-panel' + (floating ? ' camera-floating' : '');
  const summary = document.createElement('summary');
  summary.textContent = '◉ CAMERA';
  root.append(summary);
  const content = document.createElement('div');
  content.className = 'camera-content';
  root.append(content);
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Camera shot');
  for (const id of shots) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = id === 'behind' ? 'Back view' : id[0].toUpperCase() + id.slice(1);
    select.append(o);
  }
  select.value = director.selected;
  select.onchange = () => {
    director.select(select.value);
    onShot(select.value);
  };
  content.append(select);
  const button = (text, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onclick = fn;
    content.append(b);
    return b;
  };
  button('BULLET TIME · 2s', () => director.bullet());
  const replayButton = button('REPLAY LAST RUN', () => onReplay());
  const controls = document.createElement('div');
  controls.hidden = true;
  controls.className = 'replay-controls';
  content.append(controls);
  const angleLabel = document.createElement('label'),
    angle = document.createElement('select');
  angleLabel.textContent = 'Recorded angle';
  angle.setAttribute('aria-label', 'Recorded replay angle');
  for (const id of replay.cameraIds) {
    const option = document.createElement('option');
    option.value = id;
    option.textContent =
      {recorded: 'Live camera', side: 'Side camera', behind: 'Back camera', orbit: 'Orbit camera'}[id] ?? id;
    angle.append(option);
  }
  angle.onchange = () => {
    onSeek(replay.selectCamera(angle.value));
    director.select('recorded', {duration: 0.25});
  };
  angleLabel.append(angle);
  controls.append(angleLabel);
  angleLabel.hidden = replay.cameraIds.length < 2;
  const play = document.createElement('button');
  play.textContent = 'PAUSE / PLAY';
  play.onclick = () => replay.setPlaying(!replay.playing);
  controls.append(play);
  const seek = document.createElement('input');
  seek.type = 'range';
  seek.min = 0;
  seek.max = 1;
  seek.step = 0.01;
  seek.value = 0;
  seek.setAttribute('aria-label', 'Replay position');
  seek.oninput = () => {
    replay.setPlaying(false);
    onSeek(replay.seek(Number(seek.value)));
  };
  controls.append(seek);
  const speed = document.createElement('select');
  speed.setAttribute('aria-label', 'Replay speed');
  for (const n of [0.25, 0.5, 1, 2]) {
    const o = document.createElement('option');
    o.value = n;
    o.textContent = n + '× replay';
    speed.append(o);
  }
  speed.value = '1';
  speed.onchange = () => replay.setSpeed(Number(speed.value));
  controls.append(speed);
  const exit = document.createElement('button');
  exit.textContent = 'EXIT REPLAY';
  exit.onclick = onExit;
  controls.append(exit);
  const check = (text, get, set) => {
    const label = document.createElement('label'),
      input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = get();
    input.onchange = () => set(input.checked);
    label.append(input, document.createTextNode(' ' + text));
    content.append(label);
  };
  check(
    'Cinematic bars',
    () => director.cinematic,
    v => director.setCinematic(v),
  );
  appendPostControls(content, post);
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  content.append(status);
  parent.append(root);
  const bars = document.createElement('div');
  bars.className = 'camera-letterbox';
  bars.setAttribute('aria-hidden', 'true');
  parent.append(bars);
  return {
    root,
    update() {
      bars.hidden = !director.cinematic;
      controls.hidden = !replay.active;
      replayButton.disabled = replay.frames < 2 || replay.active;
      for (const o of select.options) o.disabled = o.value === 'recorded' && !replay.active;
      select.value = director.selected;
      angle.value = replay.selectedCamera;
      if (document.activeElement !== seek) {
        seek.max = replay.duration;
        seek.value = replay.position;
      }
      status.textContent = replay.active
        ? `REPLAY ${replay.position.toFixed(1)} / ${replay.duration.toFixed(1)}s`
        : `${replay.cameraIds.length} camera${replay.cameraIds.length === 1 ? '' : 's'} · ${replay.duration.toFixed(1)}s recorded · ${(replay.bytes / 1048576).toFixed(1)} MB${director.bulletActive ? ' · BULLET TIME' : ''}`;
    },
    dispose() {
      root.remove();
      bars.remove();
    },
  };
}

function appendPostControls(content, post) {
  const check = (text, get, set) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = get();
    input.onchange = () => set(input.checked);
    label.append(input, document.createTextNode(' ' + text));
    content.append(label);
  };
  check(
    'Post effects',
    () => post.settings.enabled,
    v => (post.settings.enabled = v),
  );
  const toneLabel = document.createElement('label'),
    tone = document.createElement('select');
  toneLabel.textContent = 'Tone mapping';
  tone.setAttribute('aria-label', 'Tone mapping');
  for (const name of ['ACES', 'AgX', 'Neutral', 'Reinhard', 'None']) {
    const option = document.createElement('option');
    option.value = option.textContent = name;
    tone.append(option);
  }
  tone.value = post.settings.toneMap;
  tone.onchange = () => (post.settings.toneMap = tone.value);
  toneLabel.append(tone);
  content.append(toneLabel);
  check(
    'Ambient occlusion (GTAO)',
    () => post.settings.ao,
    v => (post.settings.ao = v),
  );
  check(
    'Antialiasing (FXAA)',
    () => post.settings.antialias,
    v => (post.settings.antialias = v),
  );
  for (const [name, min, max, step] of [
    ['aoStrength', 0, 1.5, 0.05],
    ['aoRadius', 0.1, 3, 0.05],
    ['bloom', 0, 1, 0.02],
    ['exposure', 0.3, 2, 0.05],
    ['contrast', 0.5, 1.5, 0.05],
    ['saturation', 0, 2, 0.05],
    ['vignette', 0, 0.7, 0.05],
  ]) {
    const label = document.createElement('label'),
      input = document.createElement('input');
    label.textContent =
      {aoStrength: 'AO strength', aoRadius: 'AO radius (world units)'}[name] ?? name[0].toUpperCase() + name.slice(1);
    input.type = 'range';
    Object.assign(input, {min, max, step, value: post.settings[name]});
    input.setAttribute('aria-label', label.textContent);
    input.oninput = () => (post.settings[name] = Number(input.value));
    label.append(input);
    content.append(label);
  }
  const fxNote = document.createElement('p');
  fxNote.textContent = 'Enable Post effects for tone mapping and AO. AO adds GPU cost; start with a small radius.';
  content.append(fxNote);

}

export function createCameraPostPanel({post, parent = document.body}) {
  const root = document.createElement('details');
  root.className = 'camera-panel';
  const summary = document.createElement('summary');
  summary.textContent = 'Post effects';
  const content = document.createElement('div');
  content.className = 'camera-content';
  root.append(summary, content);
  appendPostControls(content, post);
  parent.append(root);
  return {root, dispose() { root.remove(); }};
}
