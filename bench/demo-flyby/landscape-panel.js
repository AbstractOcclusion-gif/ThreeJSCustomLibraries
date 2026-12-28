import {buildingOptions} from './district.js';
// Fixed comparisons relative to the N06 datum, even when relief changes.
export const landscapeViews = {
  oldTown: [69, 440, 48, -34, 344, 6],
  shops: [171, 745, 9.5, 198, 768, 5.3],
  yard: [1828, 1678, 68, 1778, 1730, 11],
  port: [2008, 1340, 49, 2065, 1469, 8],
  terrace: [-1591, 2067, 21, -1621, 2081, 0],
  slope: [-625, 2392, 28, -616, 2424, 0.5],
  grassClose: [-260.6, 1342, 1.07, -254, 1342, 0.08],
  rows: [-1607, 2073, 10, -1620, 2081, 0.6],
  verge: [-264, 1342, 2.4, -251, 1342, 0.25],
  vine: [-1113, 2124, 10, -1140, 2143, 0.6],
  pine: [2145, 2230, 24, 2184, 2214, 4],
  cove: [123, 704, 6.1, 115, 725, 0.1],
};
export function bindLandscape($, detail, scenery, inspect, reset) {
  for (const name of Object.keys(landscapeViews)) $(name + 'View').onclick = () => inspect(name);
  const panel = $('landPanel');
  const controls = [...panel.querySelectorAll('input')];
  const additions = controls.filter((input) => input.hasAttribute('data-n08'));
  const swap = $('swapLand');
  const presets = ['t01', 'n06', 'n07', 'n08'];
  function enabled(input, preset) {
    return (
      preset === 'n08' ||
      (preset !== 't01' && !additions.includes(input) && (preset === 'n07' || !input.hasAttribute('data-n07')))
    );
  }
  function apply() {
    swap.textContent = additions.some((i) => i.checked) ? 'See N07' : 'See N08';
    for (const input of additions) {
      if (buildingOptions.includes(input.id) && detail.district[input.id] !== input.checked) {
        detail.district[input.id] = input.checked;
        detail.district.version++;
      }
    }
    detail.relief.set($('lidarTerrain').checked, $('terraces').checked, $('stoneFaces').checked);
    for (const {id, checked} of controls) {
      if (id === 'shoalLight') scenery.shoalLight.value = checked;
      else if (detail.uniforms[id]) detail.uniforms[id].value = checked;
      if (id in detail.cover) detail.cover[id] = checked;
    }
    for (const preset of presets)
      $(preset).classList.toggle(
        'selected',
        controls.every((input) => input.checked === enabled(input, preset)),
      );
  }
  for (const preset of presets)
    $(preset).onclick = () => {
      saved = undefined;
      for (const input of controls) input.checked = enabled(input, preset);
      apply();
      reset();
    };
  // Compare just the new effects without losing a custom selection.
  let saved;
  swap.onclick = () => {
    if (controls.every((i) => !i.checked)) return $('n08').click();
    if (additions.some((i) => i.checked)) {
      saved = additions.map((i) => i.checked);
      for (const i of additions) i.checked = false;
    } else additions.forEach((input, i) => (input.checked = saved?.[i] ?? true));
    apply();
    reset();
  };
  panel.onchange = () => {
    apply();
    reset();
  };
  apply();
}
