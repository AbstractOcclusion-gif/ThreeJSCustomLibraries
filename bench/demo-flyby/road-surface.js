// The look of a road or track bed, shared by the ground paint in the
// terrain shader and by bridge decks.

// Surface levels of a kind, from bare earth to painted asphalt.
export const LEVEL = {dirt: 0.25, gravel: 0.5, asphalt: 0.75, marked: 1};
// Linear albedo before the aerial photo's own light and shadow is applied.
const LOOK = {
  dirt: [0.33, 0.27, 0.2],
  gravel: [0.3, 0.28, 0.25],
  asphalt: [0.12, 0.122, 0.128],
  fresh: [0.085, 0.087, 0.093], // resurfaced main roads
  ballast: [0.2, 0.175, 0.155],
  rail: [0.62, 0.6, 0.58], // polished running surface
  sleepers: 0.72, // darkening of the bed under each track
  paint: [0.72, 0.72, 0.68],
};
export const PAINT = {
  dirtCover: 0.55, // share of a footpath that hides the photo
  photoGrey: 0.16, // photo luminance treated as evenly lit ground
  shade: [0.45, 1.5], // how far photographed shadow and glare may push a surface
  dust: 0.22, // paler verges on asphalt
  dustFrom: 0.55, // share of the half width where the verge starts to pale
  softness: 0.12, // m, narrowest edge blur
  fade: [2.2, 4.2], // m per pixel over which the photo takes over again
  line: 0.075, // m, half width of a painted line
  lineInset: 0.28, // m from the carriageway edge to its edge line
  dash: [3, 13], // m of centre line, then m from one dash to the next (the bake's DASH_PERIOD)
  lineFade: [0.16, 0.55], // m per pixel over which paint and rails vanish
  sharpest: 0.01, // m per pixel, keeps a line's edge finite right under the camera
  grain: 0.8, // share of the ground texture's grain on tracks, paths and ballast
  aggregate: [3, 0.35], // asphalt: repeats of the gravel grain per tile, and its strength
  trackGauge: 0.7175, // m from a track's axis to each rail
  trackSpacing: 0.42, // share of the half width from the bed's axis to a track
  doubleTrack: 3.4, // m of half width from which the bed carries two tracks
  railHead: 0.06, // m, half width of a rail's running surface
  sleeper: 1.25, // m from a track's axis to the ends of its sleepers
};
export const LUMA = 'vec3(.2126,.7152,.0722)'; // Rec. 709 weights
export const float = (n) => n.toFixed(4);
const vec3 = (c) => `vec3(${c.map(float).join(',')})`;

// under: what the surface replaces. span: metres from the centreline.
// kind: half width, level, rail flag. shade: photographed light on the
// ground, 1 for evenly lit. soft: edge blur in metres. footprint: metres per
// pixel. along: metres travelled along the road, or below 0 for an unbroken centre line.
export const roadSurfaceGLSL = `
vec3 roadSurface(vec3 under,float span,vec3 kind,float shade,float soft,float footprint,float along){
 float fine=1.-smoothstep(${float(PAINT.lineFade[0])},${float(PAINT.lineFade[1])},footprint);
 float thin=max(footprint,${float(PAINT.sharpest)});
 if(kind.z>.5){
  float axis=kind.x>${float(PAINT.doubleTrack)}?kind.x*${float(PAINT.trackSpacing)}:0.;
  float track=abs(span-axis),off=abs(track-${float(PAINT.trackGauge)});
  vec3 bed=${vec3(LOOK.ballast)}*shade;
  bed*=mix(1.,${float(LOOK.sleepers)},clamp(.5+(${float(PAINT.sleeper)}-track)/soft,0.,1.));
  return mix(bed,${vec3(LOOK.rail)},fine*clamp(.5+(${float(PAINT.railHead)}-off)/thin,0.,1.));
 }
 if(kind.y<${float((LEVEL.dirt + LEVEL.gravel) / 2)})return mix(under,${vec3(LOOK.dirt)}*shade,${float(PAINT.dirtCover)});
 if(kind.y<${float((LEVEL.gravel + LEVEL.asphalt) / 2)})return ${vec3(LOOK.gravel)}*shade;
 float marked=step(${float((LEVEL.asphalt + LEVEL.marked) / 2)},kind.y);
 vec3 road=mix(${vec3(LOOK.asphalt)},${vec3(LOOK.fresh)},marked)*shade;
 road*=1.+${float(PAINT.dust)}*smoothstep(${float(PAINT.dustFrom)},1.,span/kind.x);
 float dash=along<0.?1.:step(fract(along/${float(PAINT.dash[1])}),${float(PAINT.dash[0] / PAINT.dash[1])});
 float centre=dash*clamp(.5+(${float(PAINT.line)}-span)/thin,0.,1.);
 float verge=clamp(.5+(${float(PAINT.line)}-abs(span-kind.x+${float(PAINT.lineInset)}))/thin,0.,1.);
 return mix(road,${vec3(LOOK.paint)},marked*fine*max(centre,verge));
}`;
