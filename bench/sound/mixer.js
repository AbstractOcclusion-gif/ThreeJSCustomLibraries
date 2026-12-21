export const MIX = {master: 0.65, world: 1, music: 0.25, ambience: 0.55, sfx: 0.6, ui: 0.6};
export const RANGE = {min: 0, max: 1, step: 0.01};

export function slider(input, range, value, change) {
  Object.assign(input, {...range, value});
  input.oninput = () => change(input.valueAsNumber);
}
