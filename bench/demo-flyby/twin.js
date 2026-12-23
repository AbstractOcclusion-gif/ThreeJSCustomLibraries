// The kit uses positive X for left. Trim each axis separately after its
// circular dead zone so a rudder correction won't gradually cut the power.
const trim = (v) => (Math.sign(v) * Math.max(0, Math.abs(v) - 0.15)) / 0.85;
const throttleRate = 68; // percent per second at full travel
export function makePowerStick() {
  let remainder = 0,
    lifting = false;
  return {
    reset() {
      remainder = 0;
      lifting = false;
    },
    read(move, vertical, value, dt) {
      const y = trim(move.y),
        yaw = trim(move.x);
      let power = value;
      if (vertical) {
        if (y || lifting) power = Math.round(50 + 50 * y);
        lifting = !!y;
      } else if (y) {
        const adjusted = value + remainder + y * throttleRate * dt;
        power = Math.max(0, Math.min(100, Math.round(adjusted)));
        remainder = adjusted <= 0 || adjusted >= 100 ? 0 : adjusted - power;
      } else remainder = 0;
      return {yaw, power};
    },
  };
}
