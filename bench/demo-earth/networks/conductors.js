// Adapted for the Collioure pack from AbstractOcclusion-gif/InvestorsJourney
// src/world/ at 42f6671. Geometry is in metres relative to the regional origin.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const WIRE_SEGMENTS = 18,
  MIN_WIRE_ALPHA = 0.55;
const LATTICE = {
  baseRatio: 0.2,
  topRatio: 0.05,
  lowerArm: 0.72,
  upperArm: 0.86,
  armHalf: 0.15,
  beam: 0.12,
  panel: 4.5,
  string: 1.5,
};

function conductors(heightM) {
  const arm = LATTICE.armHalf * heightM;
  return [
    {across: -arm, up: LATTICE.lowerArm * heightM - LATTICE.string, wire: 'hv'},
    {across: arm, up: LATTICE.lowerArm * heightM - LATTICE.string, wire: 'hv'},
    {across: 0.6 * arm, up: LATTICE.upperArm * heightM - LATTICE.string, wire: 'hv'},
    {across: 0, up: heightM, wire: 'earth'},
  ];
}
export function supportFrames(line) {
  const pts = line.supports.map((s) => s.position);
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz) || 1;
    return {x: p[0], z: p[1], dirX: dx / len, dirZ: dz / len, acrossX: -dz / len, acrossZ: dx / len};
  });
}

// ── wires ────────────────────────────────────────────────────────────────────
export function wireMaterial(minPx, sun) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide, // ribbon winding flips with view direction
    uniforms: {flightLight: sun, uResolution: {value: new THREE.Vector2(1, 1)}, uMinPx: {value: minPx}},
    vertexShader: /* glsl */ `
      uniform vec2 uResolution; uniform float uMinPx;
      attribute vec3 prev; attribute vec3 next; attribute float side; attribute float radius; attribute vec3 color;
      varying vec3 vColor; varying float vAlpha; varying float vDistance;
      void main() {
        // modelMatrix too: the mission relief exaggeration scales the scene vertically and wires must follow the poles.
        mat4 viewProjection = projectionMatrix * viewMatrix * modelMatrix;
        vec4 clip = viewProjection * vec4(position, 1.0);
        vec4 clipPrev = viewProjection * vec4(prev, 1.0), clipNext = viewProjection * vec4(next, 1.0);
        vec2 screenDir = normalize((clipNext.xy / clipNext.w - clipPrev.xy / clipPrev.w) * uResolution + 1e-6);
        vec2 screenNormal = vec2(-screenDir.y, screenDir.x);
        float pixelsPerMetre = projectionMatrix[1][1] * uResolution.y * 0.5 / max(clip.w, 2.);
        float realPx = 2.0 * radius * pixelsPerMetre;
        float drawPx = max(realPx, uMinPx);
        vAlpha = clamp(realPx / uMinPx, ${MIN_WIRE_ALPHA.toFixed(2)}, 1.0);
        clip.xy += screenNormal * side * drawPx / uResolution * clip.w;
        gl_Position = clip;
        vColor = color;
        vDistance = distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec4 flightLight;
      varying vec3 vColor; varying float vAlpha; varying float vDistance;
      void main() {
        gl_FragColor = vec4(vColor*(.18+.82*flightLight.w), vAlpha*(1.-smoothstep(530.,1250.,vDistance)));
        #include <colorspace_fragment>
      }`,
  });
}

export class WireBuilder {
  constructor() {
    this.position = [];
    this.prev = [];
    this.next = [];
    this.side = [];
    this.radius = [];
    this.color = [];
    this.index = [];
  }

  polyline(points, radius, color) {
    const base = this.position.length / 3;
    points.forEach((p, i) => {
      const prev = points[Math.max(0, i - 1)],
        next = points[Math.min(points.length - 1, i + 1)];
      for (const side of [-1, 1]) {
        this.position.push(...p);
        this.prev.push(...prev);
        this.next.push(...next);
        this.side.push(side);
        this.radius.push(radius);
        this.color.push(color.r, color.g, color.b);
      }
      if (i) {
        const a = base + (i - 1) * 2,
          b = base + i * 2;
        this.index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    });
  }

  toGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('prev', new THREE.Float32BufferAttribute(this.prev, 3));
    g.setAttribute('next', new THREE.Float32BufferAttribute(this.next, 3));
    g.setAttribute('side', new THREE.Float32BufferAttribute(this.side, 1));
    g.setAttribute('radius', new THREE.Float32BufferAttribute(this.radius, 1));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}

// Conductor polylines of one line record, in world metres: the same sag curve is drawn here and checked by the mission clearance.
export function conductorSpans(line, sampleGround) {
  const frames = supportFrames(line);
  const arms = line.supports.map((s) => conductors(s.heightM));
  const spans = [];
  for (let i = 0; i + 1 < frames.length; i++) {
    const a = frames[i],
      b = frames[i + 1];
    const span = Math.hypot(b.x - a.x, b.z - a.z),
      sag = (span * line.sagPercent) / 100;
    const groundA = sampleGround(a.x, a.z),
      groundB = sampleGround(b.x, b.z);
    for (const [kArm, c] of arms[i].entries()) {
      const tip = arms[i + 1][kArm];
      const start = [a.x + a.acrossX * c.across, groundA + c.up, a.z + a.acrossZ * c.across];
      const end = [b.x + b.acrossX * tip.across, groundB + tip.up, b.z + b.acrossZ * tip.across];
      const points = [];
      for (let k = 0; k <= WIRE_SEGMENTS; k++) {
        const t = k / WIRE_SEGMENTS;
        points.push([
          start[0] + (end[0] - start[0]) * t,
          start[1] + (end[1] - start[1]) * t - 4 * sag * t * (1 - t),
          start[2] + (end[2] - start[2]) * t,
        ]);
      }
      spans.push({wire: c.wire, points});
    }
  }
  return spans;
}

function beam(from, to, thickness) {
  const a = new THREE.Vector3(...from),
    b = new THREE.Vector3(...to),
    length = a.distanceTo(b);
  const g = new THREE.BoxGeometry(thickness, length, thickness);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

// A simplified lattice pylon in its own frame (x = across, z = along), base at y = 0.
export function latticeGeometry(heightM) {
  const parts = [],
    base = (LATTICE.baseRatio * heightM) / 2,
    top = (LATTICE.topRatio * heightM) / 2,
    t = LATTICE.beam;
  const halfAt = (y) => base + (top - base) * (y / heightM);
  const corners = (y) => {
    const h = halfAt(y);
    return [
      [-h, y, -h],
      [h, y, -h],
      [h, y, h],
      [-h, y, h],
    ];
  };
  const levels = Math.max(2, Math.round(heightM / LATTICE.panel));
  for (let l = 0; l < levels; l++) {
    const y0 = (l / levels) * heightM,
      y1 = ((l + 1) / levels) * heightM,
      c0 = corners(y0),
      c1 = corners(y1);
    for (let k = 0; k < 4; k++) {
      parts.push(beam(c0[k], c1[k], t * 1.6)); // leg
      parts.push(beam(c1[k], c1[(k + 1) % 4], t)); // ring
      parts.push(beam(c0[k], c1[(k + 1) % 4], t * 0.7)); // diagonal
    }
  }
  for (const [level, halfWidth] of [
    [LATTICE.lowerArm, LATTICE.armHalf],
    [LATTICE.upperArm, LATTICE.armHalf * 0.6],
  ]) {
    const y = level * heightM,
      h = halfAt(y);
    for (const side of [-1, 1]) {
      const tip = side * halfWidth * heightM;
      parts.push(beam([side * h, y, 0], [tip, y, 0], t * 1.4));
      parts.push(beam([side * h, y + LATTICE.panel * 0.35, 0], [tip, y, 0], t));
      parts.push(beam([tip, y, 0], [tip, y - LATTICE.string, 0], t * 0.6)); // insulator string
    }
  }
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}
