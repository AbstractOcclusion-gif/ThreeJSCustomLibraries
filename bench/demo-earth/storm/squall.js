import {Vector3} from 'three';
import {LAYER, STORM_DEPTH, STORM_CUT} from './field.js';
import {CUMULUS_CUT} from '../flight/cover.js';

const hits = [
  [-495, 655],
  [660, 110],
  [-250, 960],
  [420, -290],
];
export function squall({field, weather, view, volume, scenery, air}) {
  const {front, flash, cut, amount} = volume.uniforms;
  const strike = new Vector3();
  const result = {rain: 0, shade: 0, thunder: 0, energy: 0, cover: 0};
  let mode = '',
    remaining = 1.6,
    index = 0;
  function set(on, keepPreset = false) {
    const next = on ? (field.cell && field.cell.body < 0.15 ? 'clear' : field.active ? 'rainy' : 'cloudy 2') : 'clear';
    if (mode === next) return false;
    mode = next;
    if (!keepPreset) weather.transitionTo(next, {seconds: 0});
    view.configure({sky: {thickness: (field.active ? STORM_DEPTH : LAYER) / 1.35}});
    air.cut = cut.value = on ? (field.active ? STORM_CUT : CUMULUS_CUT) : 434;
    air.amount = amount.value = on ? (field.active ? 0.76 : 0.4) : 0;
    remaining = 1.6;
    return true;
  }
  function prepare(position, dt, strikes) {
    result.thunder = 0;
    if (!field.active) {
      result.rain = result.shade = result.energy = result.cover = 0;
      front.value.set(0, 0, 0, 0);
      weather.setScales({wind: 1, rain: 0});
      return result;
    }
    const cell = field.sample(position);
    const age = field.cell?.age;
    const step = age == null ? dt : Math.min(0.1, Math.max(0, age - (result.age ?? age)));
    result.age = age;
    const {shade, rain} = cell;
    Object.assign(result, {energy: cell.energy, cover: cell.cover, shade, rain});
    // The aircraft is above most of the rain while entering the tower.
    const frontWeight = 0.76 * shade;
    front.value.set(frontWeight, 0.00029 * rain + 0.000045 * shade, frontWeight, 0);
    weather.setScales({wind: 1 + cell.energy * 0.54, rain: rain / 0.65});
    if (strikes && position.y < 2100 && cell.energy > 0.29 && (remaining -= step) <= 0) {
      const [x, z] = hits[index++ % hits.length];
      strike.set(x, Math.max(0, scenery.ground(x, z)), z);
      if (view.strikeLightning(strike)) result.thunder = position.distanceTo(strike) / 343;
      remaining = 5.1 + 1.8 * Math.sin(index * 2.7);
    }
    return result;
  }
  return {
    set,
    invalidate() { mode = ''; },
    prepare,
    light(strikes) {
      flash.value = field.active && strikes ? Math.min(0.94, Math.max(view.lightningFlash, field.cell?.flash ?? 0)) : 0;
      return flash.value;
    },
  };
}
