// How lunar soil reflects sunlight. Angles as cosines, phase in degrees. Values are relative to a surface seen
// from straight above with the sun 30 degrees high, the geometry the LROC colour is normalised to.
export const MODELS = ['Lunar mix', 'Lommel-Seeliger', 'Lambert'];
// Phase curves fitted to Allen's lunar magnitudes, within 16% for the mix and 4% for Lommel-Seeliger.
// The opposition surge is added: that law has none.
const MIX = [0.3585, 0.6415, 34.05],
  SEELIGER = [0.9126, 66.64, 0.0874, 8.92],
  SURGE = [0.46, 1.65];
const REFERENCE = {sun: 0.5, view: 1, phase: 60};
// McEwen 1996: the share of Lommel-Seeliger falls as the phase grows.
const SHARE = [1, -0.019, 0.242e-3, -1.46e-6];

export function reflect(model, sun, view, phase) {
  if (sun <= 0) return 0;
  const seeliger = (2 * sun) / (sun + Math.max(view, 0.001)),
    surge = 1 + SURGE[0] * Math.exp(-phase / SURGE[1]);
  if (model === 2) return sun;
  if (model === 1) return seeliger * (SEELIGER[0] * Math.exp(-phase / SEELIGER[1]) + SEELIGER[2] * Math.exp(-phase / SEELIGER[3])) * surge;
  const share = Math.min(1, Math.max(0, SHARE[0] + phase * (SHARE[1] + phase * (SHARE[2] + phase * SHARE[3]))));
  return (share * seeliger + (1 - share) * sun) * (MIX[0] + MIX[1] * Math.exp(-phase / MIX[2])) * surge;
}
const scale = MODELS.map((_, i) => 1 / reflect(i, REFERENCE.sun, REFERENCE.view, REFERENCE.phase));
export const relative = (model, ...angles) => reflect(model, ...angles) * scale[model];

const f = (x) => x.toFixed(8);
export const reflectanceGLSL = `
float reflectance(int model,float sunCos,float viewCos,float phase){
  if(sunCos<=0.)return 0.;
  if(model==2)return sunCos*${f(scale[2])};
  float seeliger=2.*sunCos/(sunCos+max(viewCos,.001));
  float surge=1.+${f(SURGE[0])}*exp(-phase/${f(SURGE[1])});
  if(model==1)return seeliger*(${f(SEELIGER[0])}*exp(-phase/${f(SEELIGER[1])})+${f(SEELIGER[2])}*exp(-phase/${f(SEELIGER[3])}))*surge*${f(scale[1])};
  float share=clamp(1.+phase*(${f(SHARE[1])}+phase*(${f(SHARE[2])}+phase*(${f(SHARE[3])}))),0.,1.);
  return mix(sunCos,seeliger,share)*(${f(MIX[0])}+${f(MIX[1])}*exp(-phase/${f(MIX[2])}))*surge*${f(scale[0])};
}`;
