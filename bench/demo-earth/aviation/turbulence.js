import {MathUtils, Vector2, Vector3} from 'three';
import {Atmosphere} from '../../demo-flyby/air.mjs';

const neutralRegion = [0.5];

const maxSampleAge = 0.55;
// Use Flyby's gust, entry, updraft and wing shear model. The planetary
// shader provides the three densities instead of a repeating local field.
export class FlightAir extends Atmosphere {
  constructor() {
    super(null, null, null, 0, new Vector2());
    this.env = {enabled: true, time: 0, rain: 0, storm: 0, detail: 1};
    this.samples = new Vector3();
    this.target = new Vector3();
    this.plane = {pos: new Vector3(), q: null};
    this.clear();
  }
  clear() {
    this.reset();
    this.age = Infinity;
    this.samples.setScalar(0);
    this.target.setScalar(0);
    this.vel.setScalar(0);
    this.plane.pos.setScalar(0);
  }
  setMass(centre, left, right) {
    this.target.set(centre, left, right);
    this.age = 0;
  }
  region() {
    return neutralRegion;
  }
  density(x, y, z) {
    const p = this.plane.pos;
    const side = (x - p.x) * this.tip.x + (y - p.y) * this.tip.y + (z - p.z) * this.tip.z;
    return side < -1 ? this.samples.y : side > 1 ? this.samples.z : this.samples.x;
  }
  step(sim, dt, time) {
    if (!Number.isFinite(this.age)) return;
    this.age += dt;
    if (this.age > maxSampleAge) this.target.setScalar(0);
    this.samples.lerp(this.target, 1 - Math.exp(-dt * 13));
    // Integrating displacement keeps gust phase continuous across rebases.
    const {pos} = this.plane;
    pos.addScaledVector(sim.vel, dt);
    pos.y = sim.pos.y;
    this.plane.q = sim.q;
    this.env.time = time;
    this.update(this.plane, dt, this.env);
    const strength = MathUtils.smoothstep(
      Math.max(this.samples.x, this.samples.y, this.samples.z, this.shock),
      0.001,
      0.09,
    );
    this.vel.multiplyScalar(strength);
    this.shear *= strength;
  }
}
