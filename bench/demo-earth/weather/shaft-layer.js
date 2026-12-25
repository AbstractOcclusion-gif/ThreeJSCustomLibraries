import {MathUtils} from 'three';
import {localBase} from './flyby-field.js';
import {RULES} from './regime.js';

const {clamp, smoothstep, lerp} = MathUtils;
// Optical proxy, not a meteorological estimate of boundary-layer thickness.
// Above the smoothed basin floor, let moist haze fill part of the clear
// space to cloud base. Cap the extra thickness even for very high bases.
const MAX_LIFT_KM = .65, MAX_FLOOR_KM = 3;
const DRY_SHARE = .18, DAMP_SHARE = .68;
const BROKEN_COVER = [.03, .32], FADE_KM = [5, 9];

export function shaftBaseKm(baseKm, floorMetres, cloudBaseKm, wetness) {
  const floorKm = Number.isFinite(floorMetres) ? clamp(floorMetres * .001, 0, MAX_FLOOR_KM) : 0;
  const bottom = floorKm + baseKm;
  const gap = Math.max(0, cloudBaseKm - bottom);
  return bottom + Math.min(MAX_LIFT_KM, gap * lerp(DRY_SHARE, DAMP_SHARE, wetness));
}

// Both the light integral and its final composite must see this frame's medium,
// including the first frame after travel and the direct (post disabled) path.
export function setShaftLayer(u, light, s, floorMetres, sky) {
  const base = light.baseKm;
  const cover = s.year?.cover[0] ?? sky.amount ?? sky.localLow ?? 0;
  const share = light.terrainAir && !s.marine57 && !s.flybyPass
    ? smoothstep(cover, ...BROKEN_COVER) * (1 - smoothstep(s.km, ...FADE_KM)) : 0;
  u.terrainAir.value = share;
  let height = base;
  if (share > 0) {
    // Presets and Ground Year supply cover and rain, not a dew point.
    const spread = s.year ? undefined : sky.dewSpreadC;
    const wet = Number.isFinite(spread) ? 1 - smoothstep(spread, ...RULES.mistSpread) : cover;
    const moisture = clamp(Math.max(wet, u.skyRain.value), 0, 1);
    const top = shaftBaseKm(base, floorMetres, localBase + u.cloudLift.value, moisture);
    height = lerp(base, top, share);
  }
  u.airMedium.value.set(light.density, height, light.scaleKm, light.anisotropy);
}
