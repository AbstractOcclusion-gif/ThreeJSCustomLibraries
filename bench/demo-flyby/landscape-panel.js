// Fixed comparisons, in metres above the same graded ground as the aircraft.
export const landscapeViews = {
  verge: [-264, 1342, 2.4, -251, 1342, 0.25],
  vine: [-1113, 2124, 10, -1140, 2143, 0.6],
  pine: [2145, 2230, 24, 2184, 2214, 4],
  cove: [123, 704, 6.1, 115, 725, 0.1],
};
export function bindLandscape($, detail, scenery, inspect, reset) {
  for (const name of Object.keys(landscapeViews)) $(name + 'View').onclick = () => inspect(name);
  const panel = $('landPanel');
  const controls = [...panel.querySelectorAll('input')];
  const swap = $('swapLand');
  const original = () => controls.every((input) => !input.checked);
  swap.onclick = () => $(original() ? 'n06' : 't01').click();
  function apply() {
    swap.textContent = original() ? 'See N06' : 'See T01';
    for (const {id, checked} of controls) {
      if (id === 'shoalLight') scenery.shoalLight.value = checked;
      else if (detail.uniforms[id]) detail.uniforms[id].value = checked;
      else detail.cover[id] = checked;
    }
    $('t01').classList.toggle(
      'selected',
      controls.every((input) => !input.checked),
    );
    $('n06').classList.toggle(
      'selected',
      controls.every((input) => input.checked),
    );
  }
  for (const preset of ['t01', 'n06'])
    $(preset).onclick = () => {
      for (const input of controls) input.checked = preset === 'n06';
      apply();
      reset();
    };
  panel.onchange = () => {
    apply();
    reset();
  };
  apply();
}
