import {MathUtils} from 'three';
import './panel.css';

const $ = (id) => document.getElementById(id);
// Focus in the flight's Lambert-93 frame, camera distance and inclination.
const shots = [
  ['Collioure', 148, 547, 0, 436, 1.12, 0.91],
  ['Le Racou', -2310, -895, 0, 420, 1.05, 0.94],
  ['Argelès', -2840, -2140, 0, 370, 1.13, 0.77],
  ['La Massane', -3250, -1960, 2, 163, 2.77, 0.87],
  ['D914', -962, 1731, 80, 365, -0.28, 0.55],
  ['Roads', -2450, -90, 37, 335, 0.31, 1.08],
  ['Swash', -2913, -2100, 0, 57, 0.77, 0.56],
];
export function coastPanel({shelf, control, ground, refresh, fly, signal}) {
  let index = 0,
    active = false;
  const zoom = $('coastRange'),
    info = $('coastInfo');
  function mode(n) {
    shelf.mode.value = n;
    for (const b of $('coastMode').children) b.setAttribute('aria-pressed', String(+b.dataset.water === n));
    $('salt').disabled = n !== 1;
    updateInfo();
    refresh();
  }
  const coastal = (i) => i < 3 || shots[i][0] === 'Swash';
  function updateInfo() {
    const [, x, z] = shots[index];
    const bed = ground(x, z);
    info.textContent =
      coastal(index)
        ? [
            'Original E35 water',
            shots[index][0] === 'Swash'
              ? 'Argelès · Run-up, foam and wet sand'
              : 'Simulated depth · ' + Math.max(0, -bed).toFixed(1) + ' m at centre',
            'Illustrative relief · 5 m contours',
            'IGN aerial · original sea colours',
          ][shelf.mode.value]
        : index === 3
          ? 'Permanent channel · TerraSketch cut'
          : index === 4
            ? 'Graded roads · separate bridge deck'
            : 'Road paint · toggle Roads to compare';
  }
  function shot(i) {
    index = i;
    const [label, , , , distance, orbit, lift] = shots[i];
    control.orbit = orbit;
    control.lift = lift;
    zoom.value = distance;
    $('bayTitle').textContent = label + ' · Coast';
    for (const [j, b] of [...$('coastShots').children].entries())
      b.setAttribute('aria-pressed', String(j === index));
    $('coastMode').hidden = $('clarityRow').hidden = !coastal(i);
    $('waysRow').hidden = coastal(i);
    mode(1);
  }
  $('coastShots').replaceChildren();
  for (const [i, [name]] of shots.entries()) {
    const b = document.createElement('button');
    b.textContent = name;
    b.onclick = () => shot(i);
    $('coastShots').append(b);
  }
  for (const b of $('coastMode').children) b.onclick = () => mode(+b.dataset.water);
  for (const id of ['salt', 'worldClarity']) {
    $(id).oninput = () => {
      $('salt').value = $('worldClarity').value = $(id).value;
      shelf.clarity.value = +$(id).value / 100;
    };
  }
  for (const b of $('waysRow').children) {
    const option = $(b.dataset.switch);
    const sync = () => b.setAttribute('aria-pressed', String(option.checked));
    b.onclick = () => {
      option.click();
      sync();
    };
    option.addEventListener('change', sync, {signal});
    sync();
  }
  $('coastFly').onclick = () => {
    const [, x, z, y] = shots[index];
    fly(x, z, Math.max(y, ground(x, z)) + 55);
  };
  return {
    open() {
      active = true;
      document.body.classList.add('surveying');
      shot(0);
    },
    close() {
      if (!active) return;
      active = false;
      document.body.classList.remove('surveying');
      mode(1);
    },
    position(camera) {
      const [, x, z, y] = shots[index],
        distance = +zoom.value;
      control.lift = MathUtils.clamp(control.lift, 0.16, 1.56);
      const arm = distance * Math.cos(control.lift);
      const a = x + arm * Math.sin(control.orbit),
        b = z + arm * Math.cos(control.orbit);
      camera.position.set(a, Math.max(y + distance * Math.sin(control.lift), ground(a, b) + 16), b);
      camera.lookAt(x, y, z);
    },
  };
}
