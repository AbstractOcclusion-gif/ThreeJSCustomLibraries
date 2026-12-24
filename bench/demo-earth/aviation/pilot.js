import {direct} from './free-flight.js';
import {compass} from './compass.js';
import {france} from '../france/panel.js';
import {Vector3, Quaternion, MathUtils} from 'three';
import {Leg} from './leg.js';
import {setView} from './aircraft.js';
const $ = (id) => document.getElementById(id);
export function flightDeck(s, survey, tour, planeView, fly, show, manual) {
  let ticket = 0,
    stick = {x: 0, y: 0, throttle: 0};
  const updateCompass = compass();
  const national = france(s, tour, planeView, manual, show);
  const mode = $('handlingMode');
  const handling = $('handlingToggle');
  function selectHandling() {
    const f = s.plane;
    if (!f || f.hover) return;
    f.freeFlight = mode.value === 'free';
    showHandling(f);
    setView(s, f, 0);
  }
  function showHandling(f) {
    handling.textContent = f.freeFlight ? 'Free Flight' : 'Assisted';
    handling.classList.toggle('on', f.freeFlight);
    handling.setAttribute('aria-pressed', String(f.freeFlight));
    handling.title = 'Switch manual handling and chase camera';
  }
  mode.onchange = selectHandling;
  handling.onclick = () => {
    const f = s.plane;
    if (!f || f.hover || f.orbit || f.arrived) return;
    mode.value = f.freeFlight ? 'assisted' : 'free';
    f.auto = f.circle = false;
    selectHandling();
  };
  function close() {
    national.stop();
    ticket++;
    $('depart').hidden = true;
    document.body.classList.remove('flying', 'preparing');
    s.plane = null;
  }
  function launch(full, restore = null) {
    manual();
    show();
    const current = ++ticket;
    $('depart').hidden = false;
    $('depart').textContent = 'Preparing Cessna…';
    planeView
      .load()
      .then(() => {
        if (current !== ticket) return;
        const f =
          restore ??
          Object.assign(new Leg(full), {
            look: 0,
            lift: 0,
            cabin: false,
            rotation: new Quaternion(),
            offset: new Vector3(),
            eye: new Vector3(),
          });
        f.freeFlight = mode.value === 'free';
        if (!restore) f.auto = !$('manual18').checked;
        const pose = () => setView(s, f, 0);
        fly(
          () => {
            s.plane = f;
            // The local IGN tiles often arrive before the more distant mountain meshes.
            // Hold the aircraft while the two terrain layers settle on the same view.
            let last = 0,
              frames = 0,
              ready = false;
            tour.start((state, t) => {
              const dt = t - last;
              last = t;
              const core = survey.field?.core;
              if (!core?.horizon) {
                manual();
                return;
              }
              if (!ready) {
                const terrain = state.surveyStats.traversal;
                const settled = terrain?.visible >= 16 && terrain.queue <= 12;
                if (++frames < 80 && (frames < 4 || !settled)) {
                  setView(state, f, 0);
                  return;
                }
                ready = true;
                $('depart').hidden = true;
                document.body.classList.remove('preparing');
                document.body.classList.add('flying');
              }
              f.advance(dt, stick, core);
              if (!f.drag) {
                f.look = MathUtils.damp(f.look, 0, 4.5, dt);
                f.lift = MathUtils.damp(f.lift, 0, 4.5, dt);
              }
              setView(state, f, dt);
              if (f.arrived && !tour.paused) tour.toggle();
            }, Infinity);
          },
          true,
          pose,
        );
        document.body.classList.add('preparing');
        $('depart').hidden = false;
        $('depart').textContent = restore
          ? 'Rejoining the valley…'
          : full
            ? 'Mazamet   →   Lacabarède'
            : 'Lacabarède   /   East meadow';
      })
      .catch((e) => {
        if (current === ticket) {
          $('depart').textContent = 'Aircraft unavailable · open Views to retry';
          console.error(e);
        }
      });
  }
  $('launchHome').onclick = () => launch(Boolean(survey.destinations.find((e) => e.horizon?.full)));
  $('flyPlane').onclick = $('launchHome').onclick;
  $('cessnaPreview').onclick = () => {
    $('manual18').checked = false;
    $('launchHome').click();
  };
  $('viewPlane').onclick = () => {
    const f = s.plane;
    if (f) {
      f.cabin = !f.cabin;
      f.look = f.lift = 0;
      setView(s, f, 0);
      s.relocate = true;
    }
  };
  $('flyMode').onclick = () => {
    const f = s.plane;
    if (!f) return;
    if (f.stream) {
      if (f.auto) f.auto = false;
      else f.rejoin();
      return;
    }
    if (f.arrived) {
      launch(!!survey.field?.core?.meta.full);
      return;
    }
    if (
      f.block === 'Coverage' ||
      (!f.auto && (Math.abs(f.cross) > 330 || Math.cos(f.heading - f.course) < 0.35))
    ) {
      f.rejoin();
      f.look = f.lift = 0;
      const p = f.sim.pos;
      if (!Number.isFinite(survey.field.core.maximum(p.x, p.z, 85)))
        return launch(!!survey.field.core.meta.full, f);
      s.relocate = true;
      setView(s, f, 0);
    } else f.auto = !f.auto;
  };
  $('leavePlane').onclick = () => {
    manual();
    show('viewPane');
  };
  return {
    close,
    travel: national.travel,
    steer(x, y, throttle, yaw = 0) {
      if (s.plane?.stream) s.plane.input = stick;
      stick.x = x;
      stick.y = y;
      stick.throttle = throttle;
      stick.yaw = yaw;
    },
    drag(dx, dy) {
      const f = s.plane;
      f.look = MathUtils.clamp(f.look - dx * 0.006, -1.45, 1.45);
      f.lift = MathUtils.clamp(f.lift + dy * 0.004, -0.22, 0.19);
      setView(s, f, 0);
    },
    hud() {
      const f = s.plane;
      if (document.body.classList.contains('preparing') && s.surveyStats.horizon?.failed) {
        document.body.classList.remove('preparing');
        $('depart').hidden = true;
      }
      if (!f) return;
      const sim = f.sim;
      const h = survey.field?.core?.level(sim.pos.x, sim.pos.z);
      handling.hidden = !!(f.hover || f.orbit || f.arrived);
      if (!handling.hidden && handling.getAttribute('aria-pressed') !== String(f.freeFlight))
        showHandling(f);
      $('flyMode').textContent = f.arrived
        ? 'Again'
        : f.block === 'Coverage'
          ? 'Rejoin'
          : f.auto
            ? 'Auto'
            : 'Manual';
      $('flyMode').title = f.auto ? 'Take manual control' : 'Rejoin with terrain assist';
      $('flyMode').classList.toggle('on', f.auto);
      $('viewPlane').textContent = f.cabin ? 'Chase' : f.jet || f.hover ? 'Nose' : 'Cockpit';
      $('flyHold').textContent = tour.paused ? 'Resume' : 'Pause';
      $('flyHold').hidden = f.arrived;
      const lensButton = $('chaseToggle');
      lensButton.disabled = !!(f.cabin || f.orbit);
      const optics = f.cabin ? 'Cockpit' : f.orbit ? 'Orbit'
        : Math.round(f.offset.length()) + ' m · ' + Math.round(f.fov) + '°';
      if (lensButton.dataset.optics !== optics) lensButton.dataset.optics = optics;
      $('flightLabel').textContent = f.arrived
        ? 'Lacabarède  ·  Arrived'
        : f.block === 'Coverage'
          ? 'Survey edge  ·  Rejoin'
          : f.block ||
            (f.contactEnabled
              ? 'Manual · Contact'
              : 'Lacabarède   ' + (f.remaining * 0.001).toFixed(1) + ' km');
      $('flySpeed').textContent = Math.round(sim.speed * 3.6);
      $('flyHeight').textContent = Number.isFinite(h) ? Math.round(sim.pos.y - h) : '–';
      if (f.stream) national.hud(f);
      if (direct(f) && !f.jet && !f.block && f.lever != null)
        $('flightLabel').textContent = 'Cessna · Power ' + Math.round(f.lever * 100) + '%';
      if (!f.block && f.air.mass > 0.06)
        $('flightLabel').textContent = 'In cloud · ' + Math.round(100 * f.air.mass) + '%';
      updateCompass(f);
      $('needle').style.transform =
        'rotate(' + Math.atan2(Math.sin(f.course - f.heading), Math.cos(f.course - f.heading)) + 'rad)';
    },
  };
}
