// All light of the Moon page on one scale: sunlight on level ground with the sun overhead is 1.
// A white, matt surface under that sun has brightness 1 in the picture before exposure. Everything else is a share of it.
// `Real` holds the true shares. `Readable` lifts what would be too dark to play in, and nothing else differs between them.

const SUNLIGHT = 1361; // W/m² at the Moon
// Glenar et al. 2019, Icarus 321: a full Earth sends 0.15 W/m² to the Moon. About half is reflected sunlight; the rest is heat no eye sees.
export const EARTHLIGHT = 0.075 / SUNLIGHT;
// The brightest stars of the library's star picture, which holds about as many stars as a naked eye sees. Set by hand, not
// measured: they reach full white once the eye is fully open under a full Earth, and the film curve keeps them black beside
// sunlit ground. A star of magnitude 1 spread over one pixel of this page would be near 2e-5; an eye gathers it on a far smaller spot.
export const STARLIGHT = 4.2e-4;
// The Milky Way against those stars. Far above its true 1e-8: a screen cannot hold both.
export const GALAXY = STARLIGHT * 0.07;
// Stars are drawn no brighter than this in the picture, or they swell into blobs.
const STAR_MOST = 4;
// Lunar soil returns about this share of the light it receives.
export const SOIL = 0.12;

// Earth as a matt ball: its light by phase, 1 when full. sunEarth: cosine of the angle between sun and Earth, seen from the Moon.
export function earthPhase(sunEarth) {
  const angle = Math.acos(Math.max(-1, Math.min(1, -sunEarth)));
  return (Math.sin(angle) + (Math.PI - angle) * Math.cos(angle)) / Math.PI;
}
// Earth's light on level ground at a place, as a share of sunlight. sky: moonSky(). up: the place.
export const earthOnGround = (sky, up) => EARTHLIGHT * earthPhase(sky.sun.dot(sky.earth)) * Math.max(0, up.dot(sky.earth));

// The eye. It measures the ground in the middle of the picture and opens or closes for it, but not fully: night stays darker than day.
export const EYE = {
  target: 0.27, // brightness that sunlit soil is brought to
  toBright: 0.5, // seconds to close for bright light
  toDark: 5, // seconds to open in the dark
  ceiling: 4, // a pixel brighter than this in the picture counts as this: lamps and glints do not close the eye
  ground: 0.02, // share of ground in view below which the eye keeps its opening
  taps: [12, 8], // places of the picture that are measured
  centre: 0.3, // how far from the middle a place still counts well, as a share of the picture: sunlit ground at the rim hardly closes the eye
  probe: 0.25, // change of opening (natural log) after which the craft's reflections are taken again
};
// The invented fill of the readable mode fades as the sun sets, down to `night` of its strength. from, to: sine of the sun's height.
export const FILL = {night: 0.15, from: -0.1, to: 0.12};
export const fillShare = (sunHeight) => {
  const t = Math.max(0, Math.min(1, (sunHeight - FILL.from) / (FILL.to - FILL.from)));
  return Math.max(FILL.night, t * t * (3 - 2 * t));
};
// Exposure that brings sunlit soil to the target.
export const DAYLIGHT = EYE.target / SOIL;
// The film curve of the picture (ACES) shows black below this. Stars fainter than that are not drawn at all.
export const FAINTEST = 0.005;

export const MODES = {
  Readable: {
    bounce: 4, // light returned by sunlit ground, times real
    fill: 0.2, // invented: share of sunlight that reaches every shadow from the side of the sun, so that relief stays readable
    earth: 160, // earthlight, times real
    stars: 1,
    starGain: 2, // invented: stars gain on the ground by this power of the eye's opening, so that they show in a lifted shadow
    softbox: 0.5, // invented: soft light in the craft's reflections, as a black sky leaves metal black
    bigSky: true, // Earth and sun may be drawn as larger stand-ins
    eye: {adapt: 0.8, least: 0.4, most: 60}, // adapt: 1 would bring every scene to the same brightness. Limits: times daylight exposure
  },
  Real: {bounce: 1, fill: 0, earth: 1, stars: 1, starGain: 0, softbox: 0, bigSky: false, eye: {adapt: 0.8, least: 0.4, most: 6000}},
};
// Brightness of the brightest stars in the picture drawn with this exposure.
export const starBrightness = (mode, exposure) => Math.min(STAR_MOST, STARLIGHT * mode.stars * exposure * Math.pow(exposure / DAYLIGHT, mode.starGain));
// Exposure the eye wants for a scene whose measured ground has this brightness on the light scale.
export function wantedExposure(level, {adapt, least, most}) {
  return DAYLIGHT * Math.max(least, Math.min(most, Math.pow(Math.max(level, 1e-12) / SOIL, -adapt)));
}
