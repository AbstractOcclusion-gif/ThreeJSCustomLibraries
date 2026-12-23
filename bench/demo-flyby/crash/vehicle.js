import {Vector3} from 'three';
const part = (center, half, mass, limit) => ({center, half, mass, limit});
const profiles = {
  jet: {
    labels: ['Port wing', 'Starboard wing', 'Nose', 'Engines', 'Wheels'],
    parts: {
      cabin: part([0, 0, 0], [1.7, 1.12, 3.55], 6500),
      port: part([-4.1, 0.12, 2.7], [1.74, 0.19, 2.6], 975, 232000),
      starboard: part([4.1, 0.12, 2.7], [1.74, 0.19, 2.6], 975, 232000),
      engine: part([0, 0, -6.8], [0.8, 0.82, 3.65], 1750, 430000),
      tail: part([0, 0.52, 6.1], [2.3, 1.31, 2.47], 3100, 715000),
      gear: part([0, -1.7, -1.98], [2.25, 0.51, 3.24], 385, 103000),
    },
    section: (name, x, y, z) =>
      name === 'wheels'
        ? 'gear'
        : z > 5.5
          ? 'tail'
          : Math.abs(x) > 2.5
            ? x < 0
              ? 'port'
              : 'starboard'
            : z < -3.5
              ? 'engine'
              : 'cabin',
    radius: 1.38,
  },
  helicopter: {
    labels: ['Left rotor', 'Right rotor', 'Nose', 'Tail boom', 'Skids'],
    parts: {
      cabin: part([0, 0, 0], [0.88, 1, 1.56], 590),
      port: part([-2.65, 1.69, 0], [2.5, 0.1, 1.4], 48, 8400),
      starboard: part([2.65, 1.69, 0], [2.5, 0.1, 1.4], 48, 8400),
      engine: part([0, -0.05, -2.16], [0.73, 0.79, 0.78], 135, 29400),
      tail: part([0, 0.71, 4.87], [0.31, 0.41, 2.77], 115, 22200),
      gear: part([0, -1.31, -0.23], [1, 0.23, 1.49], 53, 9500),
    },
    section: (name, x, y, z) =>
      name === 'Object_26'
        ? 'gear'
        : name === 'Object_28'
          ? x < 0
            ? 'port'
            : 'starboard'
          : z > 2
            ? 'tail'
            : z < -1.52
              ? 'engine'
              : 'cabin',
    radius: 1,
  },
  drone: {
    labels: ['Left rotor', 'Right rotor', 'Front motor', 'Rear motor', 'Undercarriage'],
    parts: {
      cabin: part([0, 0, 0], [0.53, 0.27, 0.68], 7),
      port: part([-1.07, 0.27, 0], [0.42, 0.15, 1.29], 1.2, 130),
      starboard: part([1.07, 0.27, 0], [0.42, 0.15, 1.29], 1.2, 130),
      engine: part([0, 0, -0.91], [0.41, 0.2, 0.24], 1.1, 164),
      tail: part([0, 0, 0.91], [0.41, 0.2, 0.24], 1.1, 164),
      gear: part([0, -0.36, 0], [1, 0.13, 0.88], 0.9, 190),
    },
    section: (name, x, y, z) =>
      y < -0.24
        ? 'gear'
        : Math.abs(x) > 0.68
          ? x < 0
            ? 'port'
            : 'starboard'
          : z < -0.7
            ? 'engine'
            : z > 0.7
              ? 'tail'
              : 'cabin',
    radius: 0.145,
  },
  ufo: {
    labels: ['Port rim', 'Starboard rim', 'Front rim', 'Aft rim', 'Lower disc'],
    parts: {
      cabin: part([0, 0, 0], [2.36, 1.47, 2.36], 1710),
      port: part([-3.95, 0, 0], [1.69, 0.45, 2.9], 268, 51500),
      starboard: part([3.95, 0, 0], [1.69, 0.45, 2.9], 268, 51500),
      engine: part([0, 0, -3.95], [2.9, 0.45, 1.69], 268, 51500),
      tail: part([0, 0, 3.95], [2.9, 0.45, 1.69], 268, 51500),
      gear: part([0, -1.58, 0], [1.87, 0.28, 1.87], 193, 36000),
    },
    section: (name, x, y, z) =>
      Math.hypot(x, z) < 3.05
        ? y < -1
          ? 'gear'
          : 'cabin'
        : Math.abs(x) > Math.abs(z)
          ? x < 0
            ? 'port'
            : 'starboard'
          : z < 0
            ? 'engine'
            : 'tail',
    radius: 1,
  },
};
// The S9 was prototyped at five times its final scale.
const droneScale = 0.2;
for (const piece of Object.values(profiles.drone.parts)) {
  piece.center = piece.center.map((n) => n * droneScale);
  piece.half = piece.half.map((n) => n * droneScale);
}
const section = profiles.drone.section;
profiles.drone.section = (name, x, y, z) => section(name, x / droneScale, y / droneScale, z / droneScale);
export function profileFor(craft) {
  const profile = profiles[craft.id];
  if (profile.probes) return profile;
  profile.probes = [];
  for (const [
    key,
    {
      center: [x, y, z],
      half: [w, h, d],
    },
  ] of Object.entries(profile.parts)) {
    for (const side of [-1, 1])
      for (const end of [-1, 1]) {
        profile.probes.push({key, local: new Vector3(x + w * side, y - h, z + d * end * 0.68)});
      }
    profile.probes.push({key, local: new Vector3(x, y + h, z)});
  }
  if (craft.id === 'helicopter')
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      profile.probes.push({
        key: Math.cos(a) < 0 ? 'port' : 'starboard',
        local: new Vector3(5.15 * Math.cos(a), 1.62, 5.15 * Math.sin(a)),
      });
    }
  if (craft.id === 'jet') {
    profile.probes = profile.probes.filter((p) => p.key !== 'gear');
    for (const [x, z] of [
      [-2.25, 1.26],
      [2.25, 1.26],
      [0, -5.22],
    ])
      profile.probes.push({key: 'gear', local: new Vector3(x, -2.21, z)});
    profile.probes.push({key: 'engine', local: new Vector3(0, 0, -10.51)});
  }
  return profile;
}
export function descent(key, craft) {
  const scale = craft.id === 'drone' ? 0.55 : 1;
  const common = {drop: -1.55, forward: 0, lean: 0, tilt: 0};
  if (key === 'wheelTest') return common;
  if (key === 'wingStrike')
    return {
      ...common,
      drop: -12 * scale,
      lean: craft.id === 'helicopter' ? 1.16 : 0.92,
      forward: (20 * scale) / craft.speed,
    };
  if (key === 'seaLanding') return {...common, drop: -16 * scale, tilt: -0.14, forward: (31 * scale) / craft.speed};
  return {...common, drop: -46 * scale, tilt: -0.59, forward: (23 * scale) / craft.speed};
}
