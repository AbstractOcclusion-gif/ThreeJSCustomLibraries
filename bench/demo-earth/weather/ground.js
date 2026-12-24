// x is sqrt(mm of snow water equivalent), yz are red and green gains.
// Preserve texture contrast under the snow. The caller owns the water mask.
export const seasonalGround = `
uniform bool datedWeather;
uniform vec3 seasonalSurface;
vec3 seasonalPaint(vec3 photo, vec3 climate, float support){
  vec3 colour = photo * vec3(climate.yz,sqrt(climate.y*climate.z));
  float lightness = dot(photo,vec3(.27,.6,.13));
  float snow = smoothstep(.7,4.6,climate.x)*support;
  return mix(colour,vec3(.78,.83,.88)*(.67+.65*lightness),snow*.89);
}
`;
