import {createCameraPostPanel} from '../../src/camera/panel.js';
import {LOOKS, ORIGINAL, TONE_MAPS} from './looks.js';

const STORAGE = 'flyby.look.v1';
const $ = (id) => document.getElementById(id);
const percent = (v) => Math.round(v * 1000) / 10 + '%';

// Use the camera kit's tone selector and grading controls. Only mount the
// controls supported by Flyby's two passes, leaving the full composer out.
export function bindPostPanel(post) {
  const values = post.settings;
  const panel = createCameraPostPanel({post, parent: document.createDocumentFragment()});
  const controls = new Map(),
    presets = new Map();
  const grade = $('gradeControls'),
    glow = $('glowControls');
  const compare = $('compareLook'),
    save = $('saveLook'),
    load = $('loadLook');
  const status = $('lookStatus');
  const listeners = new AbortController();
  const listen = (element, type, fn) => element.addEventListener(type, fn, {signal: listeners.signal});

  function row(parent, key, title, input, format = percent) {
    const label = document.createElement('label');
    input.id = key;
    label.htmlFor = key;
    label.textContent = title;
    const output = document.createElement('output');
    output.id = key + 'Val';
    output.htmlFor.add(key);
    const slider = input.type === 'range';
    const toggle = input.type === 'checkbox';
    if (slider) input.className = 'slider';
    const wrap = document.createElement('div');
    wrap.className = slider ? 'fx-slider' : 'fx-row';
    wrap.append(label, input);
    if (slider) wrap.append(output);
    parent.append(wrap);
    controls.set(key, {
      input,
      group: parent,
      sync() {
        if (toggle) input.checked = values[key];
        else input.value = values[key];
        if (slider) output.value = format(values[key]);
      },
    });
    listen(input, slider ? 'input' : 'change', () => {
      values[key] = toggle ? input.checked : slider ? input.valueAsNumber : input.value;
      refresh();
    });
  }
  function toggle(parent, key, title) {
    row(parent, key, title, Object.assign(document.createElement('input'), {type: 'checkbox'}));
  }
  function range(key, title, min, max, step, format) {
    row(glow, key, title, Object.assign(document.createElement('input'), {type: 'range', min, max, step}), format);
  }
  toggle(grade, 'film', 'Film colour');
  row(grade, 'toneMap', 'Tone mapping', panel.root.querySelector('select'));
  for (const key of ['exposure', 'contrast', 'saturation', 'vignette', 'bloom']) {
    const title = key[0].toUpperCase() + key.slice(1);
    const input = panel.root.querySelector('input[aria-label="' + title + '"]');
    // Keep the exact 13.1 values between the kit's usual 5% increments.
    if (key !== 'bloom') input.step = '0.005';
    row(key === 'bloom' ? glow : grade, key, title, input);
  }
  panel.dispose();
  range('threshold', 'Threshold', 0.15, 2.5, 0.05, (v) => v.toFixed(2));
  range('radius', 'Spread', 0.25, 2, 0.05);
  range('nightGlow', 'Night glow', 0, 2, 0.05);
  toggle(glow, 'shafts', 'God rays');
  range('rayGain', 'Ray strength', 0, 2, 0.05);
  range('flare', 'Lens flare', 0, 2, 0.05);

  function valid(look) {
    if (!look || !Object.hasOwn(TONE_MAPS, look.toneMap)) return false;
    for (const [key, {input}] of controls) {
      const value = look[key];
      if (typeof value !== typeof ORIGINAL[key]) return false;
      if (input.type === 'range' && (!Number.isFinite(value) || value < +input.min || value > +input.max)) return false;
    }
    return true;
  }
  let saved = null;
  try {
    // A look saved before a control existed takes its usual value.
    const stored = JSON.parse(localStorage.getItem(STORAGE));
    const look = stored && {...ORIGINAL, ...stored};
    if (valid(look)) saved = look;
  } catch {
    /* Some offline browsers deny storage. Session save still works. */
  }
  function refresh(message = '') {
    for (const [key, {input, group, sync}] of controls) {
      sync();
      input.disabled =
        (group === grade && key !== 'film' && !values.film) ||
        (['threshold', 'radius', 'nightGlow'].includes(key) && values.bloom === 0) ||
        (key === 'rayGain' && !values.shafts);
    }
    for (const [button, look] of presets) {
      const active = Object.keys(ORIGINAL).every((key) => look[key] === values[key]);
      button.classList.toggle('selected', active);
      button.setAttribute('aria-pressed', String(active));
    }
    load.disabled = !saved;
    status.textContent = message;
    status.hidden = !message;
  }
  function comparing(active) {
    post.compare = active;
    compare.classList.toggle('selected', active);
    compare.setAttribute('aria-pressed', String(active));
    compare.textContent = active ? 'Back to edit' : 'Compare';
    $('fxSettings').disabled = save.disabled = active;
    load.disabled = active || !saved;
    status.hidden = !active;
    status.textContent = active ? 'Showing Original. Back to edit restores your settings.' : '';
  }
  function endCompare() {
    if (post.compare) comparing(false);
  }
  function apply(look, message) {
    endCompare();
    for (const key of controls.keys()) values[key] = look[key];
    refresh(message);
  }
  for (const [name, look] of Object.entries(LOOKS)) {
    const button = document.createElement('button');
    button.textContent = name;
    presets.set(button, look);
    listen(button, 'click', () => apply(look));
    $('lookPresets').append(button);
  }
  listen(compare, 'click', () => comparing(!post.compare));
  listen(save, 'click', () => {
    saved = {...values};
    try {
      localStorage.setItem(STORAGE, JSON.stringify(saved));
      refresh('Look saved on this device. Tap Load look to recall it.');
    } catch {
      refresh('Look saved for this session only.');
    }
  });
  listen(load, 'click', () => apply(saved, 'Loaded your saved look.'));
  listen($('sky').querySelector('.tabs'), 'click', endCompare);
  refresh();
  return {
    endCompare,
    dispose() {
      listeners.abort();
      for (const node of [grade, glow, $('lookPresets')]) node.replaceChildren();
    },
  };
}
