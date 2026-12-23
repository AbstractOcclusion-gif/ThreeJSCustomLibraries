import {MathUtils, Matrix4, Quaternion, Vector3} from 'three';
import {RADIUS, cameraFrame} from '../navigation.js';
import {ZONES} from './zones.js';

const $ = (id) => document.getElementById(id);
const {smootherstep, clamp, radToDeg} = MathUtils;
// Seconds from here to the point above the destination, next door and to the antipodes.
const CROSSING = [1.2, 4.2];
// Camera height at the top of the arc. A short hop needs no view of the whole planet.
const APEX_KM = [60, 12100],
  RISE = 1.3; // of the distance covered
// A finger that moves or stays longer drags the globe instead.
const TAP = {pixels: 9, ms: 400};
const CHIP_MS = 9000,
  TAP_AGL = 900;

// Where a ray through the screen meets the sea-level sphere, in degrees.
export function globePoint(state, x, y, aspect) {
  const {forward, right, top, half} = cameraFrame(state, aspect);
  const ray = forward
    .clone()
    .addScaledVector(right, (2 * x - 1) * half * aspect)
    .addScaledVector(top, (1 - 2 * y) * half)
    .normalize();
  const r = RADIUS + state.km,
    b = r * ray.dot(state.up),
    c = state.km * (2 * RADIUS + state.km);
  if (b >= 0 || b * b < c) return null;
  const n = ray.multiplyScalar(c / (-b + Math.sqrt(b * b - c))).addScaledVector(state.up, r);
  n.normalize();
  return [radToDeg(Math.asin(clamp(n.z, -1, 1))), radToDeg(Math.atan2(n.y, n.x))];
}

const basis = ({east, north, up}) =>
  new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(east, north, up));
// From one camera pose to the top of the arc above another. Flight.js lands from there.
export function crossing(from, to) {
  const a = {...from, turn: basis(from)},
    turn = basis(to),
    angle = from.up.angleTo(to.up),
    apex = clamp(RISE * angle * RADIUS, Math.max(APEX_KM[0], Math.min(from.km, APEX_KM[1])), APEX_KM[1]),
    seconds = MathUtils.lerp(...CROSSING, Math.sqrt(angle / Math.PI)),
    q = new Quaternion(),
    x = new Vector3();
  return {
    apex,
    seconds,
    pose(state, time) {
      const f = clamp(time / seconds, 0, 1),
        rise = smootherstep(f, 0, 0.8);
      q.slerpQuaternions(a.turn, turn, smootherstep(f, 0, 1));
      for (const [name, axis] of [
        ['east', [1, 0, 0]],
        ['north', [0, 1, 0]],
        ['up', [0, 0, 1]],
      ])
        state[name].copy(x.fromArray(axis).applyQuaternion(q)).normalize();
      state.km = a.km * Math.pow(apex / a.km, rise);
      state.tilt = a.tilt * Math.pow(1 - rise, 3);
      state.roll = (a.roll || 0) * (1 - rise);
      return f >= 1;
    },
  };
}

// The list of zones, and a tap on the globe from space.
export function travelPanel(canvas, state, show, go) {
  const list = $('zoneList'),
    chip = $('flyHere'),
    aircraft = $('air20');
  let down = null,
    point = null,
    timer = 0;
  const hide = () => {
    clearTimeout(timer);
    chip.hidden = true;
    point = null;
  };
  for (const [title, zones] of Object.entries(ZONES)) {
    const heading = document.createElement('small'),
      grid = document.createElement('div');
    heading.textContent = title.toUpperCase();
    grid.className = 'grid';
    for (const zone of zones) {
      const button = document.createElement('button');
      button.textContent = zone.name;
      if (zone.note) {
        const note = document.createElement('small');
        note.textContent = zone.note;
        button.append(note);
      }
      button.onclick = () => {
        show();
        hide();
        go(zone);
      };
      grid.append(button);
    }
    list.append(heading, grid);
  }
  const choose = (kind) => {
    aircraft.value = kind;
    aircraft.dispatchEvent(new Event('change'));
    refresh();
  };
  function refresh() {
    $('travelJet').classList.toggle('active', aircraft.value === 'jet');
    $('travelHelicopter').classList.toggle('active', aircraft.value === 'helicopter');
    $('travelCessna').classList.toggle('active', aircraft.value === 'cessna');
  }
  $('travelHelicopter').onclick = () => choose('helicopter');
  $('travelJet').onclick = () => choose('jet');
  $('travelCessna').onclick = () => choose('cessna');
  refresh();
  chip.onclick = () => {
    const [lat, lon] = point;
    hide();
    go({name: 'your point', lat, lon, heading: 0, agl: TAP_AGL});
  };
  const eligible = () => !state.plane && !state.guided && $('panel').hidden;
  canvas.addEventListener('pointerdown', (e) => {
    down = eligible() && e.isPrimary ? {x: e.clientX, y: e.clientY, at: e.timeStamp} : null;
    hide();
  });
  canvas.addEventListener('pointerup', (e) => {
    const tap =
      down &&
      e.isPrimary &&
      e.timeStamp - down.at < TAP.ms &&
      Math.hypot(e.clientX - down.x, e.clientY - down.y) < TAP.pixels;
    down = null;
    if (!tap || !eligible()) return;
    point = globePoint(state, e.clientX / innerWidth, e.clientY / innerHeight, innerWidth / innerHeight);
    if (!point) return;
    const [lat, lon] = point;
    chip.textContent =
      `Fly here · ${Math.abs(lat).toFixed(1)}°${lat < 0 ? 'S' : 'N'} ` +
      `${Math.abs(lon).toFixed(1)}°${lon < 0 ? 'W' : 'E'} →`;
    chip.hidden = false;
    timer = setTimeout(hide, CHIP_MS);
  });
  return {refresh};
}
