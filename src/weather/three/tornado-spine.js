// The axis of the tornado, from Flyby: Bert's snake spine from ParallaxWallpaper (tornado/TornadoSpine.kt), in metres on the ground
// plane instead of pixels on a phone. The tip roams with a wandering heading, the top follows it late, and between them
// a Verlet chain is sprung to a corkscrew that climbs the funnel: two to three soft bends.
export const NODES = 16;
const TAU = 2 * Math.PI,
  HALF = 0.5;
// The wallpaper's shape and springs.
const TOP_LAG = 0.9,
  TURNS = 1.25,
  SPEED_GAIN = 0.6,
  STIFFNESS = 90,
  DAMPING = 4.5,
  SMOOTHING = 0.25,
  SLOPE_MAX = 0.6,
  GRIP_SHARES = 4,
  WANDER_TURN = 0.6,
  WANDER_RATE = [0.37, 0.91],
  WANDER_PHASE = 1.3,
  DRAG = 0.5;
// Slower than on the phone, where the whole funnel is as tall as a hand, and a wider corkscrew round a wide funnel.
const SPEED_MAX = 0.03, // shares of the height per second
  WANDER = 0.012,
  SNAKE_HZ = 0.1,
  SNAKE = 0.06; // of the height
const MAX_STEP = 1 / 30; // s, of the springs

// nodes: x, z of each node from the ground up, as the shader takes them. lean: of the top from the foot, m.
export function createSpine(height, lean, random = Math.random) {
  const nodes = new Float32Array(2 * NODES),
    previous = new Float32Array(2 * NODES),
    velocity = [0, 0],
    top = [0, 0],
    bow = [lean.x, lean.z];
  let heading = 0,
    clock = 0,
    phase = 0;
  function moveTip(dt, drift) {
    heading += (Math.sin(clock * WANDER_RATE[0]) + Math.sin(clock * WANDER_RATE[1] + WANDER_PHASE)) * WANDER_TURN * dt;
    const push = [Math.cos(heading), Math.sin(heading)],
      keep = Math.exp(-DRAG * dt);
    for (let c = 0; c < 2; c++) velocity[c] = (velocity[c] + push[c] * WANDER * height * dt) * keep;
    const share = Math.min(1, (SPEED_MAX * height) / Math.max(Math.hypot(...velocity), 1e-6));
    for (let c = 0; c < 2; c++) {
      velocity[c] *= share;
      nodes[c] += (velocity[c] + drift[c]) * dt;
    }
  }
  // Keeps the chain a rope: round bends, and no link leaning past the steepest slope.
  function constrain() {
    const longest = (SLOPE_MAX * height) / (NODES - 1);
    for (let i = 1; i < NODES; i++) {
      const k = 2 * i;
      if (i < NODES - 1)
        for (let c = 0; c < 2; c++) nodes[k + c] += ((nodes[k + c - 2] + nodes[k + c + 2]) * HALF - nodes[k + c]) * SMOOTHING;
      const dx = nodes[k] - nodes[k - 2],
        dz = nodes[k + 1] - nodes[k - 1],
        length = Math.hypot(dx, dz);
      if (length > longest) {
        nodes[k] = nodes[k - 2] + (dx * longest) / length;
        nodes[k + 1] = nodes[k - 1] + (dz * longest) / length;
      }
    }
  }
  function advance(dt, drift) {
    clock += dt;
    moveTip(dt, drift);
    const follow = 1 - Math.exp(-dt / TOP_LAG);
    for (let c = 0; c < 2; c++) top[c] += (nodes[c] - top[c]) * follow;
    phase = (phase + SNAKE_HZ * TAU * dt) % TAU;
    const speedShare = Math.hypot(...velocity) / (SPEED_MAX * height),
      radius = SNAKE * (1 + speedShare * SPEED_GAIN) * height,
      keep = Math.exp(-DAMPING * dt),
      spring = STIFFNESS * dt * dt;
    for (let i = 1; i < NODES; i++) {
      const share = i / (NODES - 1),
        grip = Math.min(1, share * GRIP_SHARES),
        angle = share * TURNS * TAU - phase,
        bend = [Math.cos(angle), Math.sin(angle)];
      for (let c = 0; c < 2; c++) {
        const k = 2 * i + c,
          target = nodes[c] + (top[c] - nodes[c] + bow[c]) * share + bend[c] * radius * grip,
          next = nodes[k] + (nodes[k] - previous[k]) * keep + (target - nodes[k]) * spring;
        previous[k] = nodes[k];
        nodes[k] = next;
      }
    }
    constrain();
  }
  return {
    nodes,
    place(x, z) {
      for (let i = 0; i < NODES; i++) nodes.set([x + (bow[0] * i) / (NODES - 1), z + (bow[1] * i) / (NODES - 1)], 2 * i);
      previous.set(nodes);
      top[0] = x;
      top[1] = z;
      velocity.fill(0);
      heading = random() * TAU;
    },
    // driftX, driftZ: m/s, of the storm that carries it.
    step(dt, driftX, driftZ) {
      for (let left = dt; left > 1e-6; left -= MAX_STEP) advance(Math.min(left, MAX_STEP), [driftX, driftZ]);
    },
  };
}
