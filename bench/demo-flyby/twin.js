// The kit uses positive X for left. Trim each axis separately after its
// circular dead zone so a rudder correction won't gradually cut the power.
const trim = (v) => (Math.sign(v) * Math.max(0, Math.abs(v) - 0.15)) / 0.85;
const throttleRate = 68; // percent per second at full travel
// Softens a stick around its centre and keeps its full travel. Sensitivity 1
// is the plain linear stick; lower values hand more of the travel to small
// corrections, so a thumb's twitch moves the surfaces less.
export const soften = (v, sensitivity) => v * (sensitivity + (1 - sensitivity) * v * v);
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
