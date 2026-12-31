// A tornado under the storm: AllWeatherJS's, by Max Liebscher (../allweatherjs), as Flyby flies it. Its controller, its wind
// and its ray march are used as they are. Only the place of the march changes: it runs in the pass of the clouds, at their
// resolution and with their blend of frames, so that the funnel hangs from them and a tablet can draw it. Its axis is the
// snake of tornado-spine.js, and a slow noise pushes its walls about, so that no side looks like the other.
import {Color, MathUtils, Vector3, Vector4} from 'three';
import {createTornado as createStorm, volume as marchGLSL} from '../allweatherjs/tornado.js';
import {createVortex} from '../allweatherjs/weather/vortex.js';
import {volumeWidth} from '../allweatherjs/clouds/noise.js';
import {CLOUD_SOURCES} from './cloud-light.js';
import {frontAir} from './cloud-cover.js';
import {createSpine, NODES} from './tornado-spine.js';

const SHAPE = {lean: {x: -190, z: -80}, sway: 0.55, seed: 3};
// From a lowered cloud to a funnel on the water, in seconds. wind in m/s, radius in m.
const LIFE = [
  {time: 0, wind: 9, radius: 46},
  {time: 9, wind: 58, radius: 52},
  {time: 20, wind: 96, radius: 62},
];
const INTO_CLOUD = 60; // m, from the base of the clouds up to its top
const GROWN = LIFE.at(-1).time;
const SPRAY = 0xc3c7ca; // over water, in place of dust
const TOUCHES = [6, 16], // s of its life, over which the water under it rises
  SUNK = 3; // m, its foot below that water: no gap shows under it
const DRIFT = 11; // m/s, with the wind
const AHEAD = 2100, // m in front of the aircraft where it forms
  AHEAD_SECONDS = 14, // or this long, for a fast one
  LOST = 5000, // m away, where it dissolves to form ahead again
  JUMP = 400; // m in one frame: the aircraft has started elsewhere
const STEPS = 64; // of the cloud march, at which its own steps are as fine as in AllWeatherJS
const MARCH = {most: 72, near: 0.35, farther: 0.0022, grain: 46}; // steps, their shortening near the eye, their growth per metre, cloud steps from which the fine grain shows
const HIDES = 0.96; // opacity that counts as whole: the day's sky would shine through the rest, and nothing behind is drawn
const WARP = {scale: 0.2, base: 0.45, top: 1.5}; // of the walls: share of the noise's scale, then radii at the foot and at the cloud
// level: height in the cloud layer whose light its foot gets. closed, open, aloft: of the sky, seen from inside, from its
// folds near the water, and from those near the clouds. veil: share of the storm's air before it, at its foot and at the
// clouds, whose own share it meets there. front: share of the storm's dark that is left on its foot.
const LIGHT = {level: 0.55, closed: 0.12, open: 0.95, aloft: 0.4, front: 0.62, spray: 1.7, veil: [0.55, 1.15]};
// The clouds turn round its top. reach in m, rate in radians a second at the middle, period in s of their two drifting
// copies, one fading in as the other winds up.
const TURN = {reach: 1100, rate: 0.17, period: 22, size: 620, dark: 0.5, bright: 1.45};
const BOLT_HEIGHT = 500; // m, of a flash seen from the funnel

const f = (x) => x.toFixed(4);
// p: in the frame that drifts with the clouds. h: 0 at their base, 1 at their top. The noise turns the way the funnel does.
const turnGLSL = `
uniform vec4 foot,form;
uniform vec2 snake[${NODES}];
float cloudTurn(vec3 p,float h){
 vec2 rel=p.xz+uCloudOffset-snake[${NODES - 1}];
 float q=length(rel)/${f(TURN.reach)};
 float near=exp(-2.*q*q-5.*h)*smoothstep(20.,80.,form.x);
 if(near<.02)return 1.;
 float beat=foot.w/${f(TURN.period)},rate=${f(TURN.rate * TURN.period)}/(1.+5.*q*q);
 float seen=0.;
 for(int i=0;i<2;i++){
  float at=beat+.5*float(i),age=fract(at),a=rate*(age-.5);
  vec2 turned=vec2(rel.x*cos(a)-rel.y*sin(a),rel.x*sin(a)+rel.y*cos(a));
  seen+=(1.-abs(2.*age-1.))*textureLod(eddy,vec3(turned.x,p.y*.6+floor(at)*190.,turned.y)/${f(TURN.size)},0.).w;
 }
 float arms=.5+.5*sin(2.*atan(rel.y,rel.x)+3.2*log(q+.12)+foot.w*${f(TURN.rate)});
 float light=.62*smoothstep(.34,.66,seen)+.38*arms;
 return mix(1.,mix(${f(TURN.dark)},${f(TURN.bright)},light),min(1.,near*1.3));
}
`;
function attach(volume, uniforms) {
  const patch = (source, a, b) => {
    if (!source.includes(a)) throw Error('Missing tornado hook: ' + a);
    return source.replace(a, b);
  };
  // The ray and its end are those of the cloud pass.
  let march = patch(marchGLSL, 'vec3 aim=planeCentre+planeX*screen.x+planeY*screen.y;', '');
  march = patch(march, 'vec3 ray=normalize(aim-eye);', 'vec3 ray=lowDir;');
  march = patch(march, 'float stop=100000.;', 'float stop=lowLimit;');
  march = patch(
    march,
    'float grain=fract(52.9829189*fract(dot(floor(screen*look.zw),vec2(.06711056,.00583715))));',
    'float grain=fract(dither(floor(gl_FragCoord.xy))+ditherShift*.11059);',
  );
  march = patch(march, 'float fine=form.y*.085;', `float fine=form.y*.085*max(1.,${f(STEPS)}/flightSteps);`);
  march = patch(march, 'for(int i=0;i<150;i++)', `for(int i=0;i<${MARCH.most};i++)`);
  march = patch(march, 'clear<.012', 'clear<.03');
  march = patch(march, 'float pace=fine*(1.-.8*close);', `float pace=fine*(1.-${f(MARCH.near)}*close+t*${f(MARCH.farther)});`);
  // Grain finer than the pixels of a low quality only costs time.
  march = patch(
    march,
    'vec2 high=textureLod(noiseMap,p*3.1+.37,0.).rg;',
    `if(flightSteps<${f(MARCH.grain)})return low;\n  vec2 high=textureLod(noiseMap,p*3.1+.37,0.).rg;`,
  );
  march = patch(march, 'float swing=bend.z*s*(1.35-.5*s);', 'vec2 at=spineAt(s);');
  march = patch(march, 'float bow=s*(.35+.65*s);', '');
  march = patch(march, 'float x=foot.x+bend.x*bow+swing*sin(3.1*s+.37*foot.w+bend.w);', 'float x=at.x;');
  march = patch(march, 'float z=foot.z+bend.y*bow+swing*sin(2.6*s-.29*foot.w+1.7*bend.w+1.2);', 'float z=at.y;');
  march = patch(
    march,
    'float r=length(rel);\n    float s=h/span;',
    `float s=h/span;
    vec2 push=textureLod(noiseMap,vec3(rel.x,h*.7-foot.w*7.,rel.y)*look.x*${f(WARP.scale)},0.).rg-.5;
    rel+=push*form.y*mix(${f(WARP.base)},${f(WARP.top)},min(1.,s));
    float r=length(rel);`,
  );
  march =
    `
vec3 lowDir; // the ray of this pixel
float lowLimit; // m along it, to what stands there
vec2 spineAt(float s){
 float at=clamp(s,0.,1.)*${f(NODES - 1)};
 int i=min(int(at),${NODES - 2});
 return mix(snake[i],snake[i+1],at-float(i));
}` + march;
  march = patch(march, 'uniform vec4 foot,form,bend,bounds;', 'uniform vec4 bend,bounds;'); // foot and form: in turnGLSL
  // The light of our own clouds, darkened by the same front: where the funnel meets them, both have one colour.
  march = patch(
    march,
    'vec3 light=vec3(0.);',
    `vec3 light=vec3(0.);
  float cloudShare=cloudLook.y*flightLight.w,sunward=dot(ray,sunDirection);
  vec3 lobes=cloudPhase(sunward);
  ${CLOUD_SOURCES}
  vec3 night=mix(vec3(.065,.106,.205),vec3(1.),flightLight.w);`,
  );
  const from = march.indexOf('float forward='),
    to = march.indexOf('vec3 white=');
  if (from < 0 || to < from) throw Error('Missing tornado light');
  march =
    march.slice(0, from) +
    `float inside=clamp((axis.w-r)/form.y,0.,1.);
        // Folds and the rim see the sky all round the storm. Towards the clouds less and less of it is left.
        float open=exp(-3.*inside)*.45+smoothstep(.36,.68,ragged)*.55;
        float air=1.-smoothstep(.1,1.,s);
        float level=${f(LIGHT.level)}*air;
        vec3 shade=cloudSky(cloudAir,${f(LIGHT.closed)}+open*mix(${f(LIGHT.aloft)},${f(LIGHT.open)},air),level,cloudShare);
        shade+=cloudSun*cloudScatter(direct,.8,level,pow(max(0.,sunward),8.),lobes,cloudShare)*mix(vec3(1.),cloudWarmth(level),cloudShare);
        shade*=night*mix(vec3(1.),vec3(.16,.204,.30),front.x*mix(1.,${f(LIGHT.front)},air));
        shade+=vec3(.21,.32,.56)*flash;
        float veiled=(1.-exp(-t*front.y))*mix(${f(LIGHT.veil[0])},${f(LIGHT.veil[1])},smoothstep(.35,.95,s));
` +
    march.slice(to);
  march = patch(march, 'vec3 white=ambient+bright*.8;', `float inBolt=0.;
        if(flashRadiance.w>.0005){
          vec3 toFlash=flashAt.xyz-p;
          float m=length(toFlash);
          float block=chord(rel,normalize(toFlash.xz+vec2(.00001,0.)),max(1.,axis.w));
          inBolt=flashRadiance.w*(exp(-block*.03)+.12)*(.3+1.3*ragged)/(1.+m*m/(flashAt.w*flashAt.w));
        }
        vec3 white=mix(shade,airColour,min(1.,veiled))+flashRadiance.xyz*inBolt*.8;`);
  march = patch(march, 'vec3 earth=dustColour*(ambient*3.+bright);', `vec3 earth=dustColour*white*${f(LIGHT.spray)};`);
  // The noise of our own clouds in place of its own, with the mean and the contrast that it expects.
  march = patch(march, 'uniform sampler3D noiseMap;', 'vec2 cloudNoise(vec3 p){return (textureLod(eddy,p,0.).wx-.5)*.85+vec2(.47,.5);}');
  march = march.replace(/textureLod\(noiseMap,(.*),0\.\)\.rg/g, 'cloudNoise($1)');
  if (march.includes('noiseMap')) throw Error('Missing tornado noise');
  Object.assign(volume.uniforms, uniforms);
  let clouds = patch(volume.fragmentShader, 'void main(){', 'void drawStorm(){');
  clouds = patch(clouds, 'vec4 lookup(vec3 p){', turnGLSL + 'vec4 lookup(vec3 p){');
  clouds = patch(clouds, 'float aerial=airVeil(eye.y,p.y,at);', 'if(form.x>8.)shade*=cloudTurn(p,h);\n   float aerial=airVeil(eye.y,p.y,at);');
  volume.fragmentShader =
    clouds +
    march +
    `
  void main(){
   float alpha=0.,share=0.;
   vec3 light;
   if(form.x>8.){
    float depth=texture2D(sceneDepth,screenUV).r;
    vec4 v=inverseProjection*vec4(screenUV*2.-1.,depth*2.-1.,1.);
    vec3 ray=mat3(cameraWorld)*(v.xyz/v.w);
    lowDir=normalize(ray);
    lowLimit=depth>=infinityDepth?range:min(range,length(ray));
    vec4 seen=march(vec2(0.));
    alpha=min(1.,fract(seen.a)/.999/${f(HIDES)});
    share=floor(seen.a)/1023.*farthest/${f(volume.maxDistance)};
    light=seen.rgb*alpha;
    // Under the clouds nothing stands before it, and it hides them.
    if(alpha>=1.&&cameraWorld[3].y<uCloudBottom){
     gl_FragColor=vec4(light,0.);
     hit=vec4(share,0.,0.,1.);
     return;
    }
   }
   drawStorm();
   if(alpha<=.002)return;
   if(share<hit.r){
    gl_FragColor=vec4(light+(1.-alpha)*gl_FragColor.rgb,(1.-alpha)*gl_FragColor.a);
    hit.r=mix(hit.r,share,alpha);
   }else gl_FragColor=vec4(gl_FragColor.rgb+gl_FragColor.a*light,gl_FragColor.a*(1.-alpha));
  }`;
}

// Call after createOpenSky, and before the volume's first picture. cloudBase: m, the sky's `bottom`.
export async function createTornado(scene, renderer, volume, {cloudBase}) {
  const storm = await createStorm({scene, renderer, debris: 0, shadows: false, fields: {noise: new Uint8Array(2 * volumeWidth ** 3)}, dustColor: SPRAY, cloudBase: cloudBase + INTO_CLOUD, ...SHAPE}),
    spine = createSpine(cloudBase + INTO_CLOUD, SHAPE.lean),
    life = createVortex({life: LIFE}),
    [funnel] = storm.group.children;
  const {noiseMap, ...inputs} = funnel.material.uniforms; // blank, and never drawn
  attach(volume, {...inputs, snake: {value: spine.nodes}});
  const grown = {},
    veil = new Color(),
    source = new Vector3(),
    last = new Vector3(),
    sky = {sun: null, charge: 0, strike: {source}},
    air = {color: veil, density: 0}; // the air before it is counted at each step
  const foot = new Vector4(0, 0, LIFE[0].radius, 0), // x, z, radius, how far it has grown
    under = {x: 0, y: 0, z: 0};
  let age = 0,
    clock = 0,
    level = 0;
  return {
    foot,
    // on: whether the storm carries one. sun: the day's lightDir. p, vel, heading: of the aircraft; it forms ahead of it.
    // windHeading: degrees. water(point, eye): m, the level under it. bolt: x and z of a flash of lightning, its strength in w.
    update(dt, on, camera, sun, {p, vel, heading, windHeading, water = () => 0, bolt}) {
      const far = Math.hypot(spine.nodes[0] - p.x, spine.nodes[1] - p.z) > LOST;
      if (last.distanceTo(p) > JUMP) age = 0;
      last.copy(p);
      if (on && age <= 0) {
        const ahead = Math.max(AHEAD, Math.hypot(vel.x, vel.z) * AHEAD_SECONDS);
        spine.place(p.x - Math.sin(heading) * ahead, p.z - Math.cos(heading) * ahead);
      }
      age = MathUtils.clamp(age + (on && (!far || age <= 0) ? dt : -2 * dt), 0, GROWN);
      clock += dt;
      const way = MathUtils.degToRad(windHeading);
      spine.step(dt, Math.cos(way) * DRIFT, Math.sin(way) * DRIFT);
      const [x, z] = spine.nodes;
      const {wind, radius, dust} = life.at(age, grown);
      foot.set(x, z, radius, MathUtils.smoothstep(age, ...TOUCHES));
      // It stands on the water, in the low between two waves rather than on their tops.
      Object.assign(under, {x, z});
      level = MathUtils.damp(level, Math.min(0, water(under, camera.position)) - SUNK, 2, dt);
      Object.assign(storm.setTime(clock), {x, y: level, z, wind: age > 0 ? wind : 0, radius, dust, sway: SHAPE.sway * radius});
      frontAir(veil, volume.uniforms);
      sky.sun = sun;
      sky.charge = bolt?.w ?? 0;
      if (bolt) source.set(bolt.x, BOLT_HEIGHT, bolt.z);
      storm.update(camera, sky, {air});
      funnel.visible = false; // drawn with the clouds
    },
    dispose: storm.dispose,
  };
}
