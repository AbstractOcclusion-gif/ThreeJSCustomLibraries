import {buildingOptions} from './district.js';
// Fixed comparisons relative to the N06 datum, even when relief changes.
export const landscapeViews = {
  bayGlow: [1240, 40, 184, -280, 620, 368],
  portGlow: [2360, 220, 152, 1870, 1890, 410],
  lanterns: [-168, 724, 3.2, -126, 728, 2.5],
  townLights: [415, 745, 172, -210, 510, 5],
  seaCliff: [-350, -269, 22, -396, -199, 7],
  rockShelf: [-414, -232, 5.5, -383, -195, 5],
  alleys: [161, 552, 65, 56, 480, 3],
  wake: [390, 441, 24, 290, 479, 0],
  dock: [59, 493, 5.6, 79, 479, 1],
  lagoon: [201, 553, 118, 110, 579, 0],
  bottom: [201, 553, 118, 110, 579, 0],
  moorings: [284, 634, 9.5, 266, 600, 5.2],
  fleet: [366, 478, 61, 190, 538, 0],
  breakers: [-2823, -1845, 15, -2843, -1821, 0],
  headland: [-344, -250, 32, -369, -203, 0],
  quay: [-32, 494, 8.5, -60, 469, 6],
  line: [-611, 931, 12, -628, 925, 6],
  soil: [-625, 2392, 8, -621, 2397, 0],
  furrow: [-1134, 2132, 8, -1138, 2136, 0],
  edge: [-1100, 2374, 125, -1120, 2250, 0],
  join: [1884, 1440, 150, 1910, 1600, 0],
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
  const lift = $('viewLift');
  const label = $('liftValue');
  // A square law keeps fine control close to the vines. Only the inspection
  // camera moves, relative to the same fixed ground datum in both presets.
  let height;
  lift.oninput = () => {
    height = Math.round(10 * (2 + 238 * (lift.valueAsNumber / 1000) ** 2)) / 10;
    label.value = height + ' m';
  };
  for (const [name, view] of Object.entries(landscapeViews))
    $(name + 'View').onclick = () => {
      height = view[2];
      lift.value = String(Math.sqrt(Math.max(0, height - 2) / 238) * 1000);
      label.value = height + ' m';
      inspect(name);
    };
  const panel = $('landPanel');
  const controls = [...panel.querySelectorAll('input[type=checkbox]')];
  const additions = controls.filter((input) => input.hasAttribute('data-n13'));
  const opacity = $('wakeOpacity');
  opacity.oninput = () => {
    scenery.harbourOptions.wakeOpacity.value = opacity.valueAsNumber;
    $('wakeOpacityValue').value = Math.round(opacity.valueAsNumber * 100) + '%';
  };
  opacity.defaultValue = opacity.value = String(scenery.harbourOptions.wakeOpacity.value);
  opacity.oninput();
  const clarity = $('depthClarity');
  const strength = scenery.seabed.depthClarity;
  clarity.defaultValue = clarity.value = String(strength.value);
  clarity.oninput = () => {
    strength.value = clarity.valueAsNumber;
    $('depthClarityValue').value = strength.value.toFixed(2) + '×';
  };
  clarity.oninput();
  const scales = [$('grainReach'), $('farScale')];
  for (const slider of scales) {
    const uniform = detail.uniforms[slider.id];
    const output = $(slider.id + 'Value');
    slider.defaultValue = slider.value = String(uniform.value);
    slider.oninput = () => {
      uniform.value = slider.valueAsNumber;
      output.value = slider.value + (slider.id === 'grainReach' ? ' m' : '×');
    };
    slider.oninput();
  }
  const swap = $('swapLand');
  const presets = ['t01', 'n06', 'n07', 'n08', 'blend', 'n09', 'n10', 'n11', 'n12', 'n13'];
  function enabled(input, preset) {
    const since = additions.includes(input)
      ? 'n13'
      : input.hasAttribute('data-n12')
        ? 'n12'
        : input.hasAttribute('data-n11')
          ? 'n11'
          : input.hasAttribute('data-n10')
            ? 'n10'
            : input.hasAttribute('data-n09')
              ? 'n09'
              : input.hasAttribute('data-blend')
                ? 'blend'
                : input.hasAttribute('data-n08')
                  ? 'n08'
                  : input.hasAttribute('data-n07')
                    ? 'n07'
                    : 'n06';
    return presets.indexOf(preset) >= presets.indexOf(since);
  }
  function apply() {
    for (const slider of scales) slider.disabled = !$('distanceScale').checked;
    clarity.disabled = !$('clearWater').checked;
    opacity.disabled = !$('traffic').checked || !$('wakes').checked;
    swap.textContent = additions.some((i) => i.checked) ? 'See N12' : 'See N13';
    for (const input of controls) {
      if (buildingOptions.includes(input.id) && detail.district[input.id] !== input.checked) {
        detail.district[input.id] = input.checked;
        detail.district.version++;
      }
    }
    detail.relief.set($('lidarTerrain').checked, $('terraces').checked, $('stoneFaces').checked);
    for (const {id, checked} of controls) {
      if (id === 'shoalLight') scenery.shoalLight.value = checked;
      else if (scenery.lightingOptions?.[id]) scenery.lightingOptions[id].value = checked;
      else if (scenery.harbourOptions[id]) scenery.harbourOptions[id].value = checked;
      else if (scenery.seabed[id]) scenery.seabed[id].value = checked;
      else if (scenery.surfControls?.[id]) scenery.surfControls[id].value = checked;
      else if (Object.hasOwn(scenery.utilityOptions ?? {}, id)) scenery.utilityOptions[id] = checked;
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
      opacity.value = opacity.defaultValue;
      opacity.oninput();
      clarity.value = clarity.defaultValue;
      clarity.oninput();
      if (
        preset === 'blend' ||
        preset === 'n09' ||
        preset === 'n10' ||
        preset === 'n11' ||
        preset === 'n12' ||
        preset === 'n13'
      )
        for (const slider of scales) {
          slider.value = slider.defaultValue;
          slider.oninput();
        }
      for (const input of controls) input.checked = enabled(input, preset);
      apply();
      reset();
    };
  // Compare just the new effects without losing a custom selection.
  let saved;
  swap.onclick = () => {
    if (!saved && controls.every((i) => !i.checked)) return $('n13').click();
    if (additions.some((i) => i.checked)) {
      saved = additions.map((i) => i.checked);
      for (const i of additions) i.checked = false;
    } else additions.forEach((input, i) => (input.checked = saved?.[i] ?? true));
    apply();
    reset();
  };
  panel.onchange = ({target}) => {
    if (target.type === 'range') return;
    apply();
    reset();
  };
  apply();
  return () => height;
}
