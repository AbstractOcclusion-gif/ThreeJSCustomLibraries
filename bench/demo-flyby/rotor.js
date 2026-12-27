// Motor power is independent of collective while parked. Wait for rotor speed
// before releasing the landing lock, including when assisted lift is requested.
const spinDown = 2.8,
  spinUp = 1.65;
export function createRotor() {
  let powered = true,
    speed = 1;
  return {
    get powered() {
      return powered;
    },
    get speed() {
      return speed;
    },
    get status() {
      if (!speed && !powered) return 'Engine off';
      if (speed === 1 && powered) return '';
      return (powered ? 'Starting' : 'Stopping') + ' · Rotor ' + Math.round(speed * 100) + '%';
    },
    reset() {
      powered = true;
      speed = 1;
    },
    toggle() {
      powered = !powered;
    },
    step(dt, input) {
      if (input.power > 0.54) powered = true;
      speed = powered ? Math.min(1, speed + dt / spinUp) : Math.max(0, speed - dt / spinDown);
      if (speed < 1) input.power = 0.5;
    },
  };
}
