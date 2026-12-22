import {Group, MathUtils, Vector3} from 'three';
import {createPlumeFlow} from '../../demo-blast/plume-flow.js';
import {createFireball} from '../../demo-blast/fireball.js';
import {FIRE_LOOK} from '../../demo-blast/fire-look.js';
import {createNoiseVolume} from '../../../src/core/volume-noise.js';

// A brief fuel pulse. Keep Blast's radial projection solve and integrate it
// in 3D only for the first second, leaving the aftermath to the flipbooks.
const quality = {columns: 16, rows: 28, cell: 2.3, pressureIterations: 12};
const duration = 1.12;
export function makeBlast(parent, renderer, enabled) {
  if (!renderer?.extensions?.has('OES_texture_float_linear')) return null;
  const layer = new Group();
  parent.add(layer);
  const origin = new Vector3(),
    drift = new Vector3();
  const look = {...FIRE_LOOK, fuel: 1.2, glow: 0.83, density: 2.6};
  const flow = createPlumeFlow(origin, 0.2, look, quality);
  const noise = createNoiseVolume({size: 24, period: 4, octaves: 3});
  const ball = createFireball(layer, look, noise, flow, null, 24);
  // All shells share a centre. Composite from the farthest one first.
  layer.children.forEach((m, i) => {
    if (m.isMesh) m.renderOrder = -i - 1;
  });
  const light = layer.children.find((o) => o.isPointLight);
  let age = duration,
    size;
  function clear() {
    age = duration;
    ball.clear();
    layer.visible = false;
  }
  clear();
  return {
    ignite(point, velocity, radius) {
      if (enabled && !enabled()) return false;
      age = 0;
      size = 0.21 * radius;
      origin.copy(point);
      drift.copy(velocity).multiplyScalar(0.69);
      drift.y = 1.3 * radius;
      layer.visible = true;
      flow.ignite();
      flow.setGroundFeed(0);
      return true;
    },
    advance(dt, camera) {
      if (age >= duration) return;
      age += dt;
      if (age >= duration) {
        clear();
        return;
      }
      origin.addScaledVector(drift, dt);
      drift.multiplyScalar(Math.exp(-3.2 * dt));
      flow.update(2 * dt);
      const fade = 1 - MathUtils.smoothstep(age, 0.48, duration);
      look.glow = 0.83 * fade;
      ball.update(dt, 0.42 + age * 6, origin, size, {columnOpacity: fade, cloudOpacity: fade});
      light.intensity *= 0.014;
      ball.sort(camera);
    },
    clear,
    dispose() {
      ball.dispose();
      noise.dispose();
      flow.dispose();
      layer.removeFromParent();
    },
  };
}
