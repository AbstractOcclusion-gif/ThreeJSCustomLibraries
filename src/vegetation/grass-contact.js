// The contact of a grass with what passes through it, shared by the clump grass and the turf: the shader code that reads
// a track mask (core/track-mask.js) and the sweeps that fade on it.
import * as THREE from 'three';
import {createTrackMask} from '../core/track-mask.js';

export const RECOVERY_SECONDS = 0.9;   // a swept blade stands up again over this time
export const FLATTEN_FULL = 0.8;       // contact at which a blade lies fully down
export const FLATTEN_ANGLE = 1.48;     // rad a fully pressed blade turns about its root
const MASK_RESOLUTION = 512;           // texels a side of the mask a grass makes for its own sweeps

// grassContactAt(root, lean): how hard the blades at a root are pressed (0 to 1) and toward where they lie.
export const GRASS_CONTACT_GLSL = `
uniform sampler2D grassContact;
uniform vec4 grassContactBounds;
uniform bool grassContactActive;
uniform bool grassContactDirectional;
float grassContactAt(vec2 root, out vec2 lean) {
  float contact = 0.0;
  lean = vec2(1.0, 0.0);
  if (grassContactActive) {
    vec2 uv = (root - grassContactBounds.xy) / grassContactBounds.zw;
    if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)))) {
      vec4 track = texture2D(grassContact, uv);
      contact = track.r;
      if (grassContactDirectional) {
        lean = track.gb * 2.0 - track.r;
        if (length(lean) > 0.012) {
          lean = normalize(lean);
          if (contact > 0.05 && contact < 0.85) {
            vec2 texel = 1.0 / vec2(textureSize(grassContact, 0));
            vec2 side = vec2(-lean.y, lean.x);
            vec2 stepUV = side * texel;
            float falloff = texture2D(grassContact, uv - stepUV).r
                          - texture2D(grassContact, uv + stepUV).r;
            lean = normalize(lean + side * clamp(falloff * 1.5, -0.55, 0.55));
          }
        } else {
          lean = vec2(1.0, 0.0);
        }
      }
    }
  }
  return contact;
}`;

// contactTracks: a host's mask; with followTracks the host paints and clears it. Without a mask, the first sweep makes one
// over area() = {origin: [x, z], size: [w, d]} in metres; a grass without an area ignores its sweeps.
export function createGrassContact({contactTracks, followTracks = false, area}) {
  const uniforms = {
    grassContact: {value: contactTracks?.texture ?? null},
    grassContactBounds: {value: contactTracks?.bounds ?? new THREE.Vector4()},
    grassContactActive: {value: Boolean(followTracks && contactTracks)},
    grassContactDirectional: {value: Boolean(contactTracks?.directional)},
  };
  const sweeps = [];
  let contactMask = contactTracks;
  return {
    uniforms,
    get activeSweeps() { return sweeps.length; },
    addSweep({fromX, fromZ, toX, toZ, radius}) {
      if (followTracks) return;
      const bounds = contactMask ? null : area();
      if (!contactMask && !bounds) return;
      if (![fromX, fromZ, toX, toZ, radius].every(Number.isFinite) || radius <= 0) return;
      if (!contactMask) {
        contactMask = createTrackMask({...bounds, resolution: MASK_RESOLUTION, directional: true});
        uniforms.grassContact.value = contactMask.texture;
        uniforms.grassContactBounds.value.copy(contactMask.bounds);
        uniforms.grassContactDirectional.value = true;
      }
      sweeps.push({from: {x: fromX, z: fromZ}, to: {x: toX, z: toZ}, radius, age: 0});
    },
    clear() {
      sweeps.length = 0;
      if (!followTracks) {
        contactMask?.clear();
        uniforms.grassContactActive.value = false;
      }
    },
    update(dt, recoverySeconds = RECOVERY_SECONDS) {
      if (sweeps.length) {
        const recovery = Math.max(.01, Number.isFinite(recoverySeconds) ? recoverySeconds : RECOVERY_SECONDS);
        for (const sweep of sweeps) sweep.age += dt;
        let expired = 0;
        while (expired < sweeps.length && sweeps[expired].age >= recovery) expired++;
        if (expired) sweeps.splice(0, expired);
        contactMask.clear();
        for (const sweep of sweeps) {
          const strength = 1 - THREE.MathUtils.smoothstep(sweep.age, 0, recovery);
          contactMask.stamp(sweep.from, sweep.to, sweep.radius, strength);
        }
      }
      uniforms.grassContactActive.value = followTracks ? Boolean(contactMask) : sweeps.length > 0;
    },
    dispose() {
      if (contactTracks) {
        if (!followTracks) contactTracks.clear();
      }
      else contactMask?.dispose();
    },
  };
}
