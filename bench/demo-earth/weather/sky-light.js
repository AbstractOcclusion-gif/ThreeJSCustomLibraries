import {MathUtils} from 'three';

// Colours of the clear and the covered sky, by day and by night. The water mirrors them in
// its shader and the clouds take their ambient light from them, so both stay one sky.
const NIGHT = [0.0026, 0.0048, 0.012],
  DAY = [0.41, 0.56, 0.74],
  DUSK = [0.62, 0.24, 0.055],
  ZENITH = [0.26, 0.46, 0.84], // of the horizon
  COVERED_NIGHT = [0.002, 0.003, 0.006],
  COVERED_DAY = [0.4, 0.45, 0.52];
const RISE = [-0.093, 0.27], // sine of the sun's elevation from night to day
  DUSK_IN = [-0.12, 0.025],
  DUSK_OUT = [0.025, 0.31],
  CLIMB = [0, 0.55], // sine of the view's elevation from the horizon colour to the zenith's
  COVER = 0.8,
  GLOOM = 0.5;
// Away from the sun the dome keeps this share of its glow at dusk.
const MEAN_DUSK = 0.22;
const v = (c) => `vec3(${c.join(',')})`,
  s = ([a, b]) => `${a},${b}`;

// Radiance of the sky in one direction. The same haze as in valleyAir.
export const seaSkyGLSL = `
vec3 seaSky(vec3 r,float height,float mu){
 float day=smoothstep(${s(RISE)},mu);
 float dusk=smoothstep(${s(DUSK_IN)},mu)*(1.-smoothstep(${s(DUSK_OUT)},mu));
 vec3 horizon=mix(${v(NIGHT)},${v(DAY)},day);
 float toward=max(0.,dot(r,sun));
 horizon+=dusk*${v(DUSK)}*pow(toward,5.);
 vec3 clear=mix(horizon,horizon*${v(ZENITH)},smoothstep(${CLIMB[0]}.,${CLIMB[1]},height));
 vec3 grey=mix(${v(COVERED_NIGHT)},${v(COVERED_DAY)},day);
 clear=mix(clear,grey,${COVER}*seaCover);
 return clear*mix(1.,${GLOOM},skyGloom);
}
`;

const {smoothstep, lerp} = MathUtils;
// The same sky away from the sun, for light that arrives from the whole dome.
export function skyLight(out, height, mu, cover, gloom) {
  const day = smoothstep(mu, ...RISE),
    dusk = smoothstep(mu, ...DUSK_IN) * (1 - smoothstep(mu, ...DUSK_OUT)),
    up = smoothstep(height, ...CLIMB);
  const channel = (c) => {
    const horizon = lerp(NIGHT[c], DAY[c], day) + MEAN_DUSK * dusk * DUSK[c],
      clear = horizon * lerp(1, ZENITH[c], up);
    return lerp(clear, lerp(COVERED_NIGHT[c], COVERED_DAY[c], day), COVER * cover) * lerp(1, GLOOM, gloom);
  };
  return out.set(channel(0), channel(1), channel(2));
}
