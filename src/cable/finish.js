// What a cable is made of, drawn on its smooth tube: strands wound round each other, wires wound the other way inside
// each strand, dark grooves, grease and dirt. The detail leaves before it is finer than a pixel.
import {addSurfaceFinish} from '../core/surface-finish.js';

// strands: round the cable. lay: how many diameters one turn takes. wires: seen across one strand. wireLay: turns of the
// wires for each turn of the strands, the other way. relief: 0 flat, 1 round. grime: dirt, 0 to 1. shine: roughness on
// the crowns, where it is rubbed bright; null leaves the roughness alone.
export const CABLE_FINISHES = Object.freeze({
  wire: Object.freeze({strands: 6, lay: 6.5, wires: 6, wireLay: 2.4, relief: 0.9, grime: 0.55, shine: 0.3}),
  conductor: Object.freeze({strands: 14, lay: 9, wires: 0, wireLay: 0, relief: 0.85, grime: 0.25, shine: 0.38}),
  rope: Object.freeze({strands: 3, lay: 3.4, wires: 9, wireLay: 2, relief: 0.95, grime: 0.35, shine: null}),
});
export const CABLE_FINISH_LIMITS = Object.freeze({strands: [1, 64], lay: [1, 50], wires: [0, 32], wireLay: [0, 20], relief: [0, 1], grime: [0, 1]});

// material: a standard material on a mesh whose uv is (turns round the cable, metres along it). radius: m.
export function applyCableFinish(material, options) {
  const finish = cableFinish(options);
  if (finish.wires) material.defines = {...material.defines, CABLE_WIRES: 1};
  return addSurfaceFinish(material, finish);
}
// The finish itself, for addSurfaceFinish or a shader of its own (which defines CABLE_WIRES where `wires` is true).
export function cableFinish({radius, finish = 'wire'}) {
  const look = typeof finish === 'string' ? CABLE_FINISHES[finish] : finish;
  if (!look) throw Error('Unknown cable finish: ' + finish);
  if (!(radius > 0)) throw Error('A cable finish needs the radius of the cable');
  for (const [name, [min, max]] of Object.entries(CABLE_FINISH_LIMITS)) {
    if (!(look[name] >= min && look[name] <= max)) throw new RangeError(`Cable finish ${name} must be between ${min} and ${max}`);
  }
  const turns = 1 / (look.lay * 2 * radius);   // of the cable's strands, per metre
  return {
    wires: look.wires > 0,
    key: `cable${look.wires ? '-wires' : ''}`,
    uniforms: {
      uCableStrands: {value: look.strands}, uCableLay: {value: turns * look.strands}, uCableRelief: {value: look.relief}, uCableGrime: {value: look.grime},
      uCableWires: {value: look.wires}, uCableWireLay: {value: turns * look.wireLay * look.wires}, uCableShine: {value: look.shine ?? -1},
    },
    vertexDeclarations: 'varying vec2 vCableUv;',
    vertex: 'vCableUv = uv;',
    declarations: /* glsl */`
varying vec2 vCableUv;
uniform float uCableStrands, uCableLay, uCableRelief, uCableGrime, uCableWires, uCableWireLay, uCableShine;`,
    code: /* glsl */`
  float turn = vCableUv.x * uCableStrands + vCableUv.y * uCableLay, blur = fwidth(turn), seen = 1.0 - smoothstep(0.2, 0.6, blur);
  float strand = floor(turn), across = (turn - strand) * 2.0 - 1.0, bow = sqrt(max(1.0 - across * across, 0.02));
  vec3 smoothNormal = normal, rise = finishSlope(turn, smoothNormal), strandNormal = normalize(smoothNormal * mix(1.0, bow, uCableRelief) + finishAlong(rise) * across * uCableRelief);
  normal = normalize(mix(smoothNormal, strandNormal, seen));
  float groove = mix(0.24, smoothstep(0.55, 1.0, abs(across)), seen), crown = 1.0 - groove;
  #ifdef CABLE_WIRES
  {
    // Counted along the strand's own arc, so they crowd toward the grooves as real wires do.
    float wire = asin(clamp(across, -0.98, 0.98)) * 0.31831 * uCableWires - vCableUv.y * uCableWireLay;
    float wireBlur = blur * uCableWires * 0.63662 / bow + fwidth(vCableUv.y) * uCableWireLay, wireSeen = seen * (1.0 - smoothstep(0.25, 0.7, wireBlur));
    float off = fract(wire) * 2.0 - 1.0;
    vec3 wireRise = rise * uCableWires * 0.63662 / bow - finishSlope(vCableUv.y, smoothNormal) * uCableWireLay;
    normal = normalize(normal + finishAlong(wireRise) * off * 0.75 * wireSeen);
    diffuseColor.rgb *= 1.0 - 0.55 * wireSeen * smoothstep(0.45, 1.0, abs(off));
    diffuseColor.rgb *= 1.0 + 0.22 * wireSeen * (hash12(vec2(floor(wire), strand)) - 0.5);
  }
  #endif
  // Dirt lies in the grooves and in patches along the cable.
  float dirt = uCableGrime * clamp(groove * 0.8 + 0.4 * smoothstep(0.45, 0.8, valueNoise(vec3(vCableUv.y * 2.3, vCableUv.x * 3.0, uCableStrands))), 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - 0.75 * groove;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.028, 0.022), 0.8 * dirt);
  metalnessFactor *= 1.0 - 0.7 * dirt;
  if (uCableShine >= 0.0) roughnessFactor = mix(max(roughnessFactor, 0.6), uCableShine, crown * (1.0 - dirt));
  // Strands too fine to see still scatter the light.
  roughnessFactor = mix(max(roughnessFactor, 0.5), roughnessFactor, seen);`,
  };
}
