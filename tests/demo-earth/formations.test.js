import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Vector2 } from "three";
import {
  FORMATIONS,
  chartPoint,
  chartVector,
  createFormations,
  makeFormations,
  organise,
} from "../../bench/demo-earth/weather/formations.js";
import {
  flybyFrame,
  localCut,
} from "../../bench/demo-earth/weather/flyby-field.js";
import {
  direction,
  eastAt,
  nav,
  northAt,
  RADIUS,
} from "../../bench/demo-earth/navigation.js";
import { visitOpening, VISIT } from "../../bench/demo-earth/flight/atlantic.js";
import { CUMULUS_MARCH } from "../../src/weather/three/cumulus-march.js";

const size = 193;
const atlas = makeFormations(size);
const azores = direction(39, -26);
const wind = () => [7, -3];

test("Every pattern ranks its values evenly and repeats without a seam", () => {
  assert.deepEqual(makeFormations(size), atlas);
  for (let c = 0; c < 3; c++) {
    let below = 0,
      seam = 0,
      interior = 0;
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const a = atlas[4 * (j * size + i) + c],
          right = atlas[4 * (j * size + ((i + 1) % size)) + c],
          up = atlas[4 * (((j + 1) % size) * size + i) + c];
        below += a < 102;
        if (i === size - 1) seam += Math.abs(a - right);
        else interior += Math.abs(a - right);
        if (j === size - 1) seam += Math.abs(a - up);
        else interior += Math.abs(a - up);
      }
    assert.ok(Math.abs(below / size ** 2 - 0.4) < 0.01);
    const relative = (seam * (size - 1)) / interior;
    assert.ok(relative < 1.5, `channel ${c}: ${relative}`);
  }
});

test("Formations change the arrangement at nearly the same coverage", () => {
  const ranks = gunzipSync(readFileSync("bench/demo-flyby/assets/ranks.gz"));
  const [w, , d] = [224, 224, 72],
    peak = new Float32Array(w * w);
  for (let k = 0; k < d; k++)
    for (let i = 0; i < w * w; i++)
      peak[i] = Math.max(peak[i], ranks[4 * (k * w * w + i)] / 255);
  const f = createFormations(atlas, size, wind),
    p = new Vector2();
  const amount = (VISIT.cover - 0.05) * 0.8,
    cut = localCut(amount);
  // The sea is a deck: it fills its gaps on purpose.
  const covers = Object.keys(FORMATIONS).filter((name) => name !== 'sea').map((name) => {
    f.choose(name, azores);
    let hit = 0,
      n = 0;
    const from = chartPoint(azores);
    for (let y = 0; y < 120; y += 0.41)
      for (let x = 0; x < 120; x += 0.41) {
        p.set(from.x + x, from.y + y);
        const i = Math.floor(((x / 8.96) % 1) * w),
          j = Math.floor(((y / 8.96) % 1) * w);
        n++;
        hit += (peak[j * w + i] + f.shift(p)) * 1030 - 720 - cut > 0;
      }
    return hit / n;
  });
  const spread = Math.max(...covers) - Math.min(...covers);
  assert.ok(spread < 0.06, covers.map((c) => c.toFixed(3)).join());
});

test("Near and distant clouds read the same place on the chart", () => {
  // flyby-bridge linearises the chart at the eye. variation.js evaluates it exactly.
  for (const [lat, lon] of [
    [39, -26],
    [43.4, 2.6],
    [-52, 75],
    [78, 140],
  ]) {
    const up = direction(lat, lon),
      frame = flybyFrame();
    frame.move(up, 0, [0, 0], 0);
    const base = chartPoint(up),
      e = chartVector(up, frame.east),
      s = chartVector(up, frame.south);
    for (const [x, z] of [
      [8, 0],
      [0, -8],
      [6, 6],
    ]) {
      const n = up
        .clone()
        .addScaledVector(frame.east, x / RADIUS)
        .addScaledVector(frame.south, z / RADIUS)
        .normalize();
      const local = base.clone().addScaledVector(e, x).addScaledVector(s, z);
      assert.ok(local.distanceTo(chartPoint(n)) < 0.05, `${lat} ${lon}`);
    }
  }
});

test("The visit descends into one opening and returns to it after the turn", () => {
  const f = createFormations(atlas, size, wind);
  for (const name of ["streets", "open", "closed"]) {
    f.choose(name, azores);
    const opening = f.opening(azores);
    assert.ok(f.shift(chartPoint(opening)) < -0.12, name);
    assert.ok(opening.distanceTo(azores) * RADIUS < 40);
    const path = visitOpening(opening, f.wind(opening)),
      s = nav();
    // Remove the wind displacement to compare positions in the moving air.
    const drift = eastAt(opening)
      .multiplyScalar(7)
      .addScaledVector(northAt(opening), -3);
    const inAir = (t) => {
      path(s, t);
      return s.up
        .clone()
        .addScaledVector(drift, (-t * 0.001) / RADIUS)
        .normalize();
    };
    assert.ok(inAir(0).distanceTo(inAir(VISIT.descent)) * RADIUS < 0.02);
    const ahead = s.north.clone();
    path(s, VISIT.seconds);
    assert.ok(ahead.dot(s.north) < -0.99);
    assert.ok(
      inAir(VISIT.turnFrom).distanceTo(inAir(VISIT.seconds)) * RADIUS > 1.5,
    );
  }
  assert.throws(() => f.choose("toString", azores), /Unknown/);
});

test("Nothing changes until a formation is chosen", () => {
  const f = createFormations(atlas, size, wind);
  // Three.js starts a Vector4 at w = 1, which would flatten every tower.
  assert.deepEqual(f.uniforms.formation.value.toArray(), [0, 0, 0, 0]);
});

test("A changed Flyby shader stops the build instead of losing the formation", () => {
  assert.throws(() => organise(CUMULUS_MARCH), /Missing formation hook/);
});
