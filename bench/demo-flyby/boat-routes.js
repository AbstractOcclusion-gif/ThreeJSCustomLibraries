import * as T from 'three';

// Scenery paths in metres, not navigation tracks. Both loops stay outside the
// moorings and the 34 m damping strip of Flyby's Gerstner field.
const cruises = [
  {
    length: 10.4,
    speed: 5.2,
    paint: 0xc74722,
    points: [
      [390, 441],
      [289, 479],
      [224, 519],
      [178, 493],
      [143, 437],
      [185, 408],
      [262, 405],
      [364, 373],
      [459, 336],
      [544, 375],
      [523, 438],
      [456, 456],
    ],
  },
  {
    length: 8.1,
    speed: 7.7,
    paint: 0x16777b,
    points: [
      [347, 219],
      [284, 138],
      [141, 71],
      [62, -47],
      [179, -129],
      [428, -94],
      [622, 26],
      [746, 235],
      [639, 301],
      [495, 243],
    ],
  },
];

export function makeRoutes() {
  return cruises.map(({length, speed, paint, points}) => {
    const curve = new T.CatmullRomCurve3(
      points.map(([x, z]) => new T.Vector3(x, 0, z)),
      true,
    );
    curve.arcLengthDivisions = 1024;
    const period = curve.getLength() / speed;
    const position = new T.Vector3(),
      direction = new T.Vector3(),
      ahead = new T.Vector3();
    const boat = {
      length,
      speed,
      paint,
      period,
      ready: true,
      direction,
      body: {position, forward: (out) => out.copy(direction)},
      at(seconds) {
        const u = T.MathUtils.euclideanModulo(seconds / period, 1);
        curve.getPointAt(u, position);
        // Straddle the end of the loop, keeping the tangent continuous.
        curve.getPointAt((u + 0.001) % 1, ahead);
        curve.getPointAt((u + 0.999) % 1, direction);
        direction.subVectors(ahead, direction).normalize();
        return boat;
      },
    };
    return boat.at(0);
  });
}
