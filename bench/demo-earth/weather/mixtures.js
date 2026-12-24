// Named combinations of existing Flyby profiles. Keep their transitions
// and replay snapshots on the original controller state names.
export const mixtures = Object.freeze({
  drizzle: {base: 'rainy', formation: 'closed', cover: .91, wet: .17, weights: {rainy:.26, overcast:.52, foggy:.22}},
  sunshower: {base: 'rainy', formation: 'open', cover: .44, wet: .39, weights: {rainy:.45, 'cloudy 2':.55}},
  flurries: {base: 'snowy', formation: 'streets', cover: .57, wet: .18, weights: {snowy:.28, 'cloudy 2':.72}},
  sleet: {base: 'rainy', formation: 'mixed', cover: .89, wet: .76, weights: {snowy:.48, rainy:.52}},
  squall: {base: 'stormy', formation: 'streets', cover: .8, wet: .93, weights: {stormy:.68, rainy:.32}},
});

export const basePreset = name => Object.hasOwn(mixtures, name) ? mixtures[name].base : name;
