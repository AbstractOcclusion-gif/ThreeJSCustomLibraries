// The well between the two worlds (ride.js holds its timing): a narrow tube through the crust of the Moon, first rock, then its
// armour, with rings of light, and an iris hatch at both ends. It stands in the craft's own space, in metres, the craft at
// the origin, turned the way the tube is: the same mesh and light in both worlds, so nothing shows when the page changes world.
// The hatches also stand by themselves in the two worlds (demo-moon/pad.js, ceiling.js), made of the same steel in the same
// light: so nobody sees the lift's own take their place.
import {BackSide, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, MathUtils, Mesh, MeshBasicMaterial, ShaderMaterial, Vector2} from 'three';
import {FINISH_GLSL} from '../../src/core/surface-finish.js';
import {GLOW, PASS, STEEL} from './cabin.js';
import {createIrisGeometry, IRIS_GLSL} from './iris.js';
import {WELL as SIZE} from './layout.js';
import {PLATE_GLSL} from './steel.js';

const WELL = SIZE.radius;
const REACH = 1000, HAZE = 260, CLEAR = 60;   // m of it that are drawn each way, and over which its light dies out
const RINGS = {collar: 2.2, strip: .42, rails: 8, rail: .055};   // m: half height of a ring's collar and of its strip; rails down the wall, half width as a share of the space between two
export const LAYERS = {rock: .5, blend: .03};  // share of the way that is rock; how soft the border is
const LIGHT = {wall: 1.5, core: 0xb9ccff, reach: 170, level: 2.4};   // of a strip on the wall; of the core, through the lower hatch: m up the wall over which it dies out, and how bright
const ROCK = {relief: 1, step: .25, beds: .085, blocks: [5, 14], out: 1.1, crack: .4};   // how steep its face is, and m between two looks at it; beds to a metre; blocks round it; m that a block stands out, and half as wide as a crack
const PLATE = {unit: 9, round: 16, high: 14};   // m of the armour to a unit of PLATE_GLSL, plates round it, m high
const KERB = {high: 1.4, inset: .5};      // m: how far a hatch's kerb stands out, over the hatch and from the wall
const SIDES = 72;
const f = value => value.toFixed(4), glsl = hex => `vec3(${new Color(hex).toArray().map(f).join(', ')})`;
const VERTEX = body => /* glsl */`
varying vec3 vAt, vFace, vViewPosition, vToEye;
uniform float uY;
void main() {
  vec3 at = position, face = normal;
  ${body}
  vAt = at; vFace = face;
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  vViewPosition = -seen.xyz;
  vToEye = transpose(mat3(modelViewMatrix)) * vViewPosition;
  gl_Position = projectionMatrix * seen;
}`;
const VARYING = 'varying vec3 vAt, vFace, vViewPosition, vToEye;';
// A hatch far down the well fades with the wall. The one before the craft, as those in the worlds, does not.
const FADED = `exp(-max(abs(vAt.y) - ${f(CLEAR)}, 0.0) / ${f(HAZE)})`;
const make = (uniforms, vertex, fragment, side = DoubleSide) => new ShaderMaterial({uniforms, vertexShader: VERTEX(vertex), fragmentShader: `${VARYING}\n${FINISH_GLSL}\n${STEEL}\n${fragment}`, side});

// A hatch: iris blades in a kerb with a ring of light. In metres, round the axis of the well. side: 1 at the top of the well,
// -1 at its foot. Returns {group, uniforms: {uOpen, uY}, dispose()}.
export function createHatch(side) {
  const uniforms = {uOpen: {value: 0}, uY: {value: 0}}, tone = glsl(GLOW.ring);
  const blades = new Mesh(createIrisGeometry(), make(uniforms, `at = vec3(at.x * ${f(WELL)}, uY, at.z * ${f(WELL)}); face = vec3(0.0, 1.0, 0.0);`, /* glsl */`
    ${IRIS_GLSL}
    uniform float uOpen;
    void main() {
      float blade, rim, cover; vec2 on, lean;
      if (!irisAt(vAt.xz / ${f(WELL)}, uOpen, blade, on, rim, cover, lean)) discard;
      vec3 base = steel(vec3(on.x, blade * 0.3, on.y) * ${f(WELL)}, vec3(0.17, 0.175, 0.19)) * irisShade(rim, cover, length(fwidth(vAt)) / ${f(WELL)});
      // Lit by the ring in its kerb, each blade as it leans to it.
      float edge = ${f(WELL)} - length(vAt.xz), leans = 1.0 + 0.35 * dot(lean, normalize(vAt.xz + 0.001));
      gl_FragColor = vec4(base * ${tone} * leans * (0.5 + 2.2 / (1.0 + edge * edge * 0.012)) * ${FADED}, 1.0);
    }`));
  const kerb = new LatheGeometry([[WELL - KERB.inset, -2], [WELL - KERB.inset, KERB.high], [WELL - KERB.inset, KERB.high], [WELL + SIZE.kerb * .55, KERB.high], [WELL + SIZE.kerb * .55, KERB.high], [WELL + SIZE.kerb, -.5]].map(([r, y]) => new Vector2(r, y * side)), SIDES);
  const rim = new Mesh(kerb, make(uniforms, 'at.y += uY;', /* glsl */`
    uniform float uY;
    void main() {
      vec3 n = normalize(vFace) * (dot(vFace, vToEye) < 0.0 ? -1.0 : 1.0);
      float r = length(vAt.xz), off = abs(r - ${f(WELL + 1.3)}), pixel = fwidth(r), strip = 1.0 - smoothstep(0.35, 0.35 + pixel, off);
      vec3 colour = steel(vAt - vec3(0.0, uY, 0.0), vec3(0.2, 0.205, 0.215)) * ${tone} * (0.35 + 0.4 * abs(n.y) + 1.6 / (1.0 + off * off));
      gl_FragColor = vec4(mix(colour, ${tone} * ${f(GLOW.strip)}, strip * min(1.0, 1.4 / pixel)) * ${FADED}, 1.0);
    }`));
  const group = new Group();
  group.add(blades, rim);
  for (const mesh of group.children) mesh.frustumCulled = false;
  return {group, uniforms, dispose() { for (const {geometry, material} of [blades, rim]) { geometry.dispose(); material.dispose(); } }};
}

// Returns {group, core, pose(ride, scroll, arc), dispose()}.
export function createWell() {
  const group = new Group(), uniforms = {uScroll: {value: 0}, uTop: {value: 0}, uBottom: {value: 0}, uArc: {value: 0}, uCore: {value: 0}, uY: {value: 0}};
  const wall = new Mesh(new CylinderGeometry(WELL, WELL, REACH * 2, SIDES, 1, true), make(uniforms, '', /* glsl */`
    uniform float uScroll, uTop, uBottom, uArc, uCore;
    ${PLATE_GLSL}
    float strips(float y) { return (fract((y - uScroll) / ${f(PASS)} + 0.5) - 0.5) * ${f(PASS)}; }   // m to the nearest ring
    // How far the face of the broken rock stands out: beds of uneven thickness, broken into blocks, each set back or forward,
    // with cracks between them. turn: 0 to 1 round the wall.
    float rockAt(vec3 at, float turn) {
      float bed = at.y * ${f(ROCK.beds)} + 2.4 * valueNoise(at * vec3(0.028, 0.045, 0.028)), row = floor(bed), many = floor(mix(${ROCK.blocks.map(f).join(', ')}, hash13(vec3(row, 5.0, 1.0))));
      float across = turn * many + 1.6 * valueNoise(at * 0.07) + hash13(vec3(row, 9.0, 1.0)), column = floor(across);
      vec2 in_ = 0.5 - abs(fract(vec2(across, bed)) - 0.5);
      float crack = min(in_.x * ${f(Math.PI * 2 * WELL)} / many, in_.y / ${f(ROCK.beds)});   // m to the nearest one
      return ${f(ROCK.out)} * (hash13(vec3(row, mod(column, many), 3.0)) - 0.45 * (1.0 - smoothstep(0.0, ${f(ROCK.crack)}, crack))) + 2.2 * valueNoise(at * 0.19) + 0.8 * valueNoise(at * 0.7);
    }
    void main() {
      if (vAt.y > uTop || vAt.y < uBottom) discard;
      // The wall itself stands still: a place on it is counted from a ring that passes.
      vec3 own = vec3(vAt.x, vAt.y - uScroll, vAt.z), n = vec3(-vAt.x, 0.0, -vAt.z) / ${f(WELL)}, round_ = vec3(-n.z, 0.0, n.x);
      float way = clamp((uTop - vAt.y) / (uTop - uBottom), 0.0, 1.0), ragged = (valueNoise(own * 0.03) - 0.5) * 0.05;
      float armour = smoothstep(${f(LAYERS.rock - LAYERS.blend / 8)}, ${f(LAYERS.rock + LAYERS.blend / 8)}, way + ragged), pixel = 0.7 * length(fwidth(own));
      vec3 base = vec3(0.0), leans = n;
      float shade = 1.0;
      if (armour < 1.0) {
        float near_ = 1.0 - smoothstep(0.5, 4.0, pixel), step_ = max(${f(ROCK.step)}, pixel), turn = atan(vAt.z, vAt.x) * 0.15915494, here = rockAt(own, turn);
        vec2 slope = vec2(rockAt(own + round_ * step_, turn + step_ * ${f(1 / (Math.PI * 2 * WELL))}), rockAt(own + vec3(0.0, step_, 0.0), turn)) - here;
        slope = clamp(slope / step_ * ${f(ROCK.relief)}, -1.6, 1.6) * near_;
        leans = normalize(n - round_ * slope.x - vec3(0.0, slope.y, 0.0));
        base = mix(vec3(0.13, 0.12, 0.11), vec3(0.42, 0.40, 0.37), clamp(here * 0.32 - 0.12, 0.0, 1.0)) * (0.8 + 0.4 * valueNoise(own * 2.1));
      }
      if (armour > 0.0) {
        vec2 plate = vec2(atan(vAt.z, vAt.x) * ${f(PLATE.round / (Math.PI * 2))}, own.y / ${f(PLATE.high)});
        plate.x += 0.5 * mod(floor(plate.y), 2.0);
        Plated plated = platesAt(plate, vec2(${f(Math.PI * 2 * WELL / PLATE.round / PLATE.unit)}, ${f(PLATE.high / PLATE.unit)}), vec3(floor(plate), 5.0), ${f(PLATE.round)}, own / ${f(PLATE.unit)}, pixel / ${f(PLATE.unit)});
        base = mix(base, plated.steel * 0.8, armour);
        leans = normalize(mix(leans, n + round_ * plated.lean.x + vec3(0.0, plated.lean.y, 0.0), armour));
        shade = mix(1.0, plated.shade, armour);
      }
      // Steel all the way down: the rails, and a collar round every ring.
      float across = abs(fract(atan(vAt.z, vAt.x) * ${f(RINGS.rails / (Math.PI * 2))}) - 0.5) * 2.0, off = strips(vAt.y);
      float collar = 1.0 - step(${f(RINGS.collar)}, abs(off)), rail = 1.0 - step(${f(RINGS.rail * 2)}, 1.0 - across), kept = max(collar, rail);
      base = mix(base, steel(own, vec3(0.2, 0.205, 0.215)), kept);
      leans = mix(leans, n, kept);
      shade = mix(shade, 1.0, kept);
      // The light of the rings above and below, grazing along the wall.
      float light = 0.0;
      for (int i = -1; i <= 1; i++) { float high = off - float(i) * ${f(PASS)}, lean = 0.5 + 0.5 * clamp(-leans.y * sign(high) * 1.8 + 0.4, 0.0, 1.0); light += lean * (0.6 + 0.4 * dot(leans, n)) / (1.0 + high * high * 0.02); }
      vec3 colour = ${glsl(GLOW.ring)} * light * ${f(LIGHT.wall)} + ${glsl(GLOW.arc)} * uArc * 0.16 * exp(-vAt.y * vAt.y / 900.0);
      // The core shines up through the lower hatch.
      colour += ${glsl(LIGHT.core)} * uCore * exp((uBottom - vAt.y) / ${f(LIGHT.reach)}) * (0.55 + 0.45 * clamp(-leans.y * 1.6, -1.0, 1.0));
      colour *= base * shade;
      float strip = 1.0 - smoothstep(${f(RINGS.strip)}, ${f(RINGS.strip)} + pixel, abs(off));
      colour = mix(colour, ${glsl(GLOW.ring)} * ${f(GLOW.strip)}, strip * (1.0 - rail));
      gl_FragColor = vec4(colour * exp(-abs(vAt.y) / ${f(HAZE)}), 1.0);
    }`, BackSide));
  const black = new MeshBasicMaterial({color: 0x000000, side: DoubleSide});
  const caps = [1, -1].map(way => new Mesh(new CylinderGeometry(WELL * 1.01, WELL * 1.01, .1, SIDES).translate(0, way * REACH, 0), black));
  const hatches = [createHatch(1), createHatch(-1)];
  group.add(wall, ...caps, ...hatches.map(hatch => hatch.group));
  for (const mesh of [wall, ...caps]) mesh.frustumCulled = false;
  return {
    group,
    get core() { return uniforms.uCore.value / LIGHT.level; },   // 0 to 1: how much of its light comes in
    // scroll: m the wall has passed. arc: brightness of the arcs.
    pose({up, down, upper, lower, phase}, scroll, arc) {
      uniforms.uTop.value = up;
      uniforms.uBottom.value = -down;
      uniforms.uScroll.value = scroll;
      uniforms.uArc.value = arc;
      uniforms.uCore.value = MathUtils.smoothstep(lower.open, 0, 1) * LIGHT.level;
      hatches.forEach(({group: hatch, uniforms: own}, i) => {
        const y = i ? -down : up;
        own.uY.value = y;
        own.uOpen.value = (i ? lower : upper).open;
        hatch.visible = Math.abs(y) < REACH;
        caps[i].visible = Math.abs(y) >= REACH || (i ? down : up) > REACH;
      });
      // While the arcs pull the craft the hatches are still the worlds' own.
      group.visible = phase !== 'pull';
    },
    dispose() {
      for (const mesh of [wall, ...caps]) { mesh.geometry.dispose(); mesh.material.dispose(); }
      for (const hatch of hatches) hatch.dispose();
    },
  };
}
