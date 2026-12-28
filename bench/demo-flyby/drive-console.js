import {MathUtils} from 'three';

export function indicators() {
  let selection = 0,
    elapsed = 0,
    turned = false;
  return {
    get selection() {
      return selection;
    },
    toggle(value) {
      selection = selection === value ? 0 : value;
      elapsed = 0;
      turned = false;
    },
    advance(dt, steering, speed) {
      if (!selection) return 0;
      if (selection !== 2 && Math.abs(speed) > 1) {
        if (steering * selection > 0.36) turned = true;
        if (turned && steering * selection < 0.09) selection = 0;
      }
      elapsed = (elapsed + dt) % 0.72;
      return elapsed < 0.36 ? selection : 0;
    },
  };
}

// Bound to a single drive session. No per-frame DOM queries or new timers.
export function driveConsole($, car, signal, say, gt) {
  const {driver, vehicle} = car;
  if (!driver) return null;
  const lamps = indicators(),
    box = $('gearMode'),
    tach = $('driveRPM'),
    readout = $('gearNumber'),
    left = $('blinkLeft'),
    right = $('blinkRight'),
    both = $('hazard'),
    wiper = $('wiperMode'),
    limit = $('driveLimit');
  const {data} = driver;
  function toggleManual() {
    if (!driver.manual(!data.manual)) return;
    box.textContent = data.manual ? 'MAN' : 'AUTO';
    box.setAttribute('aria-pressed', String(data.manual));
    document.body.classList.toggle('sequential', data.manual);
    say(data.manual ? 'Manual · use − / +' : 'Automatic');
  }
  function change(direction) {
    if (data.manual && !driver.shift(direction)) say('Gear held');
  }
  const actions = {
    KeyQ: () => lamps.toggle(-1),
    KeyE: () => lamps.toggle(1),
    KeyH: () => lamps.toggle(2),
    KeyM: toggleManual,
    Comma: () => change(-1),
    Period: () => change(1),
    KeyV: () => {
      if (gt) wiper.selectedIndex = (wiper.selectedIndex + 1) % wiper.options.length;
    },
  };
  for (const [id, key] of Object.entries({
    blinkLeft: 'KeyQ',
    blinkRight: 'KeyE',
    hazard: 'KeyH',
    gearMode: 'KeyM',
    gearDown: 'Comma',
    gearUp: 'Period',
  }))
    $(id).addEventListener('click', actions[key], {signal});
  document.body.classList.add('livingCar');
  document.body.classList.toggle('gtCar', gt);
  box.textContent = 'AUTO';
  box.setAttribute('aria-pressed', 'false');
  const updateLimit = () => {
    driver.limit = Number(limit.value);
  };
  updateLimit();
  limit.addEventListener('change', updateLimit, {signal});
  let last = -1,
    previousSpeed = 0;
  return {
    actions,
    flash: 0,
    pitch: 0,
    lean: 0,
    get wipe() {
      return wiper.value;
    },
    reset() {
      lamps.toggle(0);
      this.pitch = this.lean = previousSpeed = 0;
    },
    update(dt, hud) {
      const {speed} = vehicle;
      const acceleration = dt > 0 ? (speed - previousSpeed) / dt : 0;
      previousSpeed = speed;
      this.pitch = MathUtils.damp(this.pitch, MathUtils.clamp(acceleration * 0.003, -0.032, 0.021), 6, dt);
      this.lean = MathUtils.damp(
        this.lean,
        MathUtils.clamp(speed * car.steering * 0.007, -0.048, 0.048),
        6,
        dt,
      );
      const flash = lamps.advance(dt, car.steering, speed);
      this.flash = flash;
      if (flash !== last) {
        left.classList.toggle('lit', flash === -1 || flash === 2);
        right.classList.toggle('lit', flash === 1 || flash === 2);
        both.classList.toggle('lit', flash === 2);
        last = flash;
      }
      if (!hud) return;
      const gear = data.gear < 0 ? 'R' : data.gear || 'N';
      readout.textContent = data.shifting ? '·' : gear;
      tach.textContent = Math.round(data.rpm / 50) * 50 + ' rpm';
      $('driveRev').style.transform = 'scaleX(' + Math.min(1, data.rpm / 6000) + ')';
    },
    dispose() {
      document.body.classList.remove('livingCar', 'gtCar', 'sequential');
    },
  };
}
