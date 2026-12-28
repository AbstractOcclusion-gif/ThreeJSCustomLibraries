import {createSeaCliffs} from './sea-cliffs.js';
import {createLocalLight, directLightGLSL} from './direct-light.js';
import {createQuayside} from './quayside.js';
import {movingBoats} from './traffic.js';
import {mooredBoats} from './moorings.js';
import {floorGLSL} from './seabed.js';
import {saveSupports} from './overhead.js';
import {showerSurface} from './shower-shader.js';
import {limitBreakers} from './waterline.js';
import {bankShader} from './bank-shader.js';
import {shelfGLSL} from './surf.js';
import {makeTerrain} from './terrain-view.js';
import {createSeaLight} from './sea-light.js';
import {seaTargets, advanceSea} from './sea-state.js';
import {APERIODIC_GLSL} from '../../src/water/ocean/aperiodic.js';
import {tileSizes} from './spectrum.js';
import {bindWaves} from './waves.js';
import * as T from 'three';
import {createOceanSurface, OCEAN_PRESETS} from '../../src/water/ocean-surface.js';
import {skyFromWeather} from '../../src/water/sky-binding.js';

// Keep kit displacement and replace its close-range shading with four bands of
// band-limited slope data. The broad bands stay legible from above cloud base.
const surface = (local) => `
  // Apply the signed mask after horizontal displacement as well. Coarse
  // triangles can span a spit even when all three vertices lie offshore.
  vec4 bed=shoreField(vWorld.xz);
  if(bed.x<=0.||(exposeBed&&distance(cameraPosition.xz,vWorld.xz)<cutRadius))discard;
  vec2 p=vec2(dot(vSource,wind),dot(vSource,crosswind));
  vec2 largeUv=p/flightTiles.w;
  vec4 d=texture2D(waves,largeUv-vec2(clock*12./flightTiles.w,0.))-.5;
  vec2 driftUV=vec2(clock,0.);
  vec2 uv=(mat2(.96,-.28,.28,.96)*p-driftUV*7.5)/flightTiles.z;
  vec4 c;
  vec2 mid=(mat2(.91,.42,-.42,.91)*p-driftUV*4.)/flightTiles.y;
  vec2 fine=(p-driftUV*1.6)/flightTiles.x;
  vec4 b;
  if(breakTiling){
    // Three taps on one band. Use the resulting slope to displace the finer
    // patterns instead of taking three taps per band. Keep the lattice still.
    vec2 grid=p/flightTiles.z;
    OceanAperiodicTriangle tri=oceanAperiodicTriangleAt(grid,1.42);
    vec3 w=oceanAperiodicVarianceWeights(tri.weights);
    vec2 dx=dFdx(uv)*.74,dy=dFdy(uv)*.74;
    c=tile(uv,tri.vertex0,dx,dy)*w.x+tile(uv,tri.vertex1,dx,dy)*w.y+tile(uv,tri.vertex2,dx,dy)*w.z;
    mid+=.057*(c.ba+d.rg);
  }else c=texture2D(waves,uv,-.55)-.5;
  b=texture2D(waves,mid,-.72)-.5;
  if(breakTiling)fine+=.089*(b.ba+c.rg);
  vec4 a=texture2D(waves,fine,-.72)-.5;
  float sea=min(1.38,sqrt(chop*.94))*smoothstep(0.,.16,chop);
  // Long steep faces need to stay readable through fine wind ripples.
  float ridge=smoothstep(.35,4.6,vWorld.y);
  float exposed=clamp(.65+.25*ridge+.3*dot(n.xz,wind),.33,1.);
  sea*=mix(1.,exposed,breakingSea);
  vec2 s=sea*(.48*a.rg+.38*b.rg+.22*c.rg+.13*d.rg);
  ${
    local
      ? `float rainRing=0.;
  s+=windPulse*sea*(a.rg*.26+b.rg*.19);
  if(stormFX.y>0. && range<58.){
    float rain=rainAt(vWorld.xz);
    if(rain>.01){
      rainRing=impactRing(vWorld.xz,showerTime)*(1.-smoothstep(20.,58.,range))*rain;
      s+=rainRing*vec2(.18,-.21);
    }
  }`
      : ''
  }
  vec2 slope=s.x*wind+s.y*crosswind;
  n=normalize(n+vec3(slope.x,0.,slope.y));
  vec3 R=reflect(-V,n);R.y=abs(R.y);
  // Project only direct light along the same ray as throughCloud().
  // Grazing reflections see the surrounding sky even in a sun shadow.
  vec2 cloudUv=(vWorld.xz-flightWind)/8960.+.5;
  vec3 source=flightLight.w>.5?uSkySun:uMoonDir;
  vec2 drift=source.xz*((520.-vWorld.y)/max(.08,source.y));
  float openSky=texture2D(seaLight,cloudUv).r;
  float lit=cloudBeam(cloudUv+drift/8960.,flightLight.xyz);
  float direct=castLight(vWorld,vec3(0.,1.,0.));
  // Fade both direct shading and glints to zero as the source switches.
  float visible=smoothstep(.01,.13,source.y)*smoothstep(0.,.55,abs(2.*flightLight.w-1.));
  float daylight=visible*lit*(guardGlints?1.:1.+dusk*(1.-lit))*(1.-.91*stormFront.x)*direct;
  float skylight=mix(.76,.58,dusk)+mix(.24,.09,dusk)*openSky;
  skylight=mix(mix(1.,skylight,smoothstep(0.,.32,amount)),.58,stormFront.x);
  float fresnel=.025+.82*pow(1.-clamp(dot(n,V),0.,1.),4.5);
  vec3 reflected=sky(R,0.);
  vec3 skyHue=mix(vec3(.16,.42,.8),vec3(.18,.18,.38),dusk);
  float nearSun=pow(max(0.,dot(R,uSkySun)),10.)*direct*(guardGlints?lit:1.);
  vec3 rim=mix(seaHorizon,vec3(1.9,.63,.18),nearSun*dusk*flightLight.w);
  reflected=mix(mix(rim,skyHue,smoothstep(.03,.58,R.y)),min(reflected,vec3(2.)),.24);
  reflected=mix(reflected,vec3(.095,.147,.21),.89*stormFront.x);
  if(cloudReflections && amount>0. && R.y>.01 && range<2500.){
    vec2 reflectedUv=cloudUv+R.xz*(520.-vWorld.y)/(8960.*max(.10,R.y));
    float cloud=1.-textureLod(seaLight,reflectedUv,0.).r;
    vec3 silver=mix(vec3(.10,.12,.17),vec3(.69,.75,.83),flightLight.w)*(1.-.74*stormFront.x);
    reflected=mix(reflected,silver,.6*cloud*(1.-smoothstep(1400.,2500.,range))*smoothstep(.01,.12,R.y));
  }
  float height=mix(.42,.24,breakingSea)*vWorld.y+min(1.,sea)*(c.b*.7+d.b*.65+b.b);
  vec3 blue=mix(vec3(.004,.064,.125),vec3(.011,.026,.067),dusk);
  vec3 body=blue+vec3(.008,.094,.084)*smoothstep(-.8,1.5,height);
  ${
    local
      ? `float shade=showerShade(vWorld.xz);
  daylight*=1.-.94*shade;
  skylight*=1.-.55*shade;`
      : ''
  }
  vec3 col=mix(body*(.32+.15*openSky+.65*daylight),reflected*skylight,fresnel);
  // Backlit crests and blue-black troughs under heavy sky.
  float flank=clamp(.46+dot(n.xz,vec2(-.73,.69))*.85+.07*vWorld.y,.0,1.);
  vec3 deep=mix(vec3(.002,.012,.027),vec3(.024,.158,.185),flank*flank);
  col=mix(col,deep+reflected*fresnel*.47,.82*breakingSea);

  float footprint=max(length(dFdx(vWorld.xz)),length(dFdy(vWorld.xz)));
  float nearCoast=(1.-smoothstep(6.,235.,abs(bed.x)+22.*d.x))*(1.-smoothstep(1050.,3900.,range));
  nearCoast*=smoothstep(-36.,0.,bed.x);
  col=mix(col,vec3(.014,.32,.29)*(.25+.86*daylight),nearCoast*(1.-fresnel)*.76);
  float bottomDepth;
  col=shallows(col,vWorld,V,n,footprint,range,bed.x,fresnel,reflected*skylight,daylight,lace,bottomDepth);
  float flecks=texture2D(lace,p*vec2(.13,.21)-vec2(.17*clock,0.)+b.rg*.14).r;
  float spray=.71*crest+.13*smoothstep(1.,1.95,chop)*smoothstep(20.,96.,range)+.73*a.a+.48*b.a+.29*c.a+.21*d.a+.48*(flecks-.5);
  float foam=whitecaps*smoothstep(.33,.85,spray)*(.44+.51*flecks);
  foam+=smoothstep(.41,.69,b.a+.63*c.a+.4*d.a)*.34*whitecaps;
  ${local ? 'foam+=windPulse*whitecaps*smoothstep(.22,.74,spray+.48*a.r)*(.23+.35*flecks);' : ''}
  // Keep the foam on compressed crests, with torn leeward streaks.
  // Reuse the four slope samples. No extra water passes or particle emitters.
  float torn=.36*a.a+.44*b.a+.33*c.a+.27*(flecks-.5);
  float curl=smoothstep(.36,.88,crest*.73+ridge*.39+torn);
  float streak=smoothstep(.29,.64,c.a*.78+b.b*.52+d.a*.39+torn*.51);
  float wash=breakingSea*whitecaps*(curl*(.44+.56*flecks)+streak*.56);
  foam=clamp(foam*(1.-.52*breakingSea)+wash,0.,1.);
  float shore=shoreFoam(bed,vWorld.xz,range,footprint,c.ba+d.rg,flecks,lace);
  // A weak wave should die over the shoal before the 66 m surf cutoff.
  if(bottomDepth>=0.){
    float reach=min(10.,1.9+uSurfAmplitude*1.6);
    shore*=1.-smoothstep(reach,reach+2.6,bottomDepth);
    shore*=1.-smoothstep(39.,66.,bed.x);
  }
  foam=max(foam,shore);
  col=mix(col,vec3(.80,.96,1.)*(.23+daylight*.73+.44*breakingSea),foam);
  if(brightSurf)col+=vec3(.11,.105,.094)*shore*(.52+.48*daylight);
  // A low-cost, shallow-water approximation. Use the existing spectral
  // slopes for the moving folds, and the coast field for optical depth.
  // The bed is synthetic. No extra pass, sampler or readback.
  if(shoalLight && nearCoast>.01 && daylight>0. && footprint<.34){
    float depth=bottomDepth>=0.?bottomDepth:max(0.,bed.x)*clamp(bed.w*.45,.055,.23);
    float open=(1.-foam)*(1.-fresnel)*daylight*flightLight.w;
    float clear=smoothstep(.08,.38,depth)*(1.-smoothstep(1.2,4.2,depth));
    float focused=1.-smoothstep(.006,.058+footprint*.15,abs(a.x+.55*b.y));
    float crossing=1.-smoothstep(.006,.072+footprint*.15,abs(a.w-.72*b.x));
    float caustic=.45*focused+.33*crossing+.51*focused*crossing-.18;
    col+=vec3(.11,.245,.178)*caustic*clear*open*(1.-smoothstep(.055,.34,footprint));
  }
  vec3 halfVector=normalize(V+source);
  float spec=max(dot(n,halfVector),0.);
  float sparkle=pow(spec,1050.)*9.+pow(spec,115.)*.48;
  float shine=pow(max(dot(R,source),0.),150.)*.53;
  vec3 sunTint=mix(vec3(1.,.92,.74),vec3(1.,.46,.136),dusk);
  vec3 nightSea=col*vec3(.13,.21,.34)+vec3(.004,.012,.029);
  col=mix(nightSea,col,flightLight.w);
  float lunar=visible*(1.-abs(2.*uMoonPhase-1.))*lit*direct;
  vec3 glitter=flightLight.w>.5 ? sunTint*daylight : vec3(.045,.073,.12)*lunar;
  col+=glitter*(sparkle+shine)*glint;
  ${
    local
      ? `if(stormHit.w>0.){
    vec3 toBolt=normalize(stormHit.xyz+vec3(0.,145.,0.)-vWorld);
    float path=pow(max(0.,dot(normalize(R.xz),normalize(toBolt.xz))),48.);
    col+=vec3(.25,.43,.98)*strikeLight(vWorld)*(.29+path*(.57+2.6*abs(a.x)));
  }`
      : ''
  }
  ${local ? 'col+=rainRing*vec3(.19,.28,.35)*(.2+flightLight.w);' : ''}
  col+=lightning*vec3(.14,.21,.38)*(.5+fresnel);
  float haze=1.-exp(-range*.000092)*(1.-smoothstep(10000.,19400.,range));
  vec3 mist=mix(seaHorizon,vec3(.044,.075,.137)*mix(.2,1.,flightLight.w),stormFront.z);
  col=bankColour(mix(col,mist,haze),cameraPosition,vWorld-cameraPosition);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`;
export async function createScenery(
  scene,
  view,
  volume,
  wind,
  weather,
  fog,
  networks,
  landing = false,
  colours,
  detail,
  oak,
  renderer,
) {
  const bytes = await fetch(new URL('./assets/spectrum.rgba', import.meta.url)).then((r) => r.arrayBuffer());
  const slopes = new T.DataTexture(new Uint8Array(bytes), 256, 256, T.RGBAFormat);
  slopes.wrapS = slopes.wrapT = T.RepeatWrapping;
  slopes.generateMipmaps = true;
  slopes.minFilter = T.LinearMipmapLinearFilter;
  slopes.magFilter = T.LinearFilter;
  slopes.needsUpdate = true;
  const sea = createOceanSurface({
    sky: skyFromWeather(view, {celestial: false, water: true}),
    fft: false,
    clipmap: {gridResolution: 40, finestCellMeters: 0.72, outerRadiusMeters: 25000},
    settings: {...OCEAN_PRESETS.rolling, swellLength: 76},
  });
  const {material} = sea;
  const {shadeGrid, cut, dusk, amount, front, flash} = volume.uniforms;
  const sunlight = createLocalLight(renderer);
  const light = createSeaLight(shadeGrid.value.image);
  const heights = {wind: 0, swell: 0};
  const waves = {significantWaveHeight: 1.5, swellHeight: 2.4, aperiodic: true};
  fog.uniforms.fogLight.value = light.texture;
  Object.assign(material.uniforms, fog.uniforms, sunlight.uniforms, {
    flightTiles: {value: new T.Vector4(...tileSizes)},
    breakTiling: {value: true},
    shoalLight: {value: false},
    breakingSea: {value: 0},
    seaLight: {value: light.texture},
    flightLight: volume.uniforms.flightLight,
    ...(volume.uniforms.shower
      ? {
          shower: volume.uniforms.shower,
          showerTime: volume.uniforms.showerTime,
          stormHit: volume.uniforms.stormHit,
          stormFX: volume.uniforms.stormFX,
        }
      : {}),
    dusk,
    amount,
    flightWind: {value: wind},
    waves: {value: slopes},
    seaHorizon: volume.horizon,
    stormFront: front,
    lightning: flash,
  });
  material.vertexShader = material.vertexShader
    .replace('float range = length(vSource);', 'float range = distance(cameraPosition.xz,vSource);')
    .replace(
      'max(distance(vSource, cameraPosition.xz) * .032, range * .047)',
      'max(cameraPosition.y*.042, range*.172)',
    );
  const field = bindWaves(material);
  material.vertexShader = limitBreakers(material.vertexShader);
  const base = material.fragmentShader.split('  float fold =')[0];
  if (base === material.fragmentShader) throw Error('Ocean shader version');
  material.fragmentShader =
    base.replace(
      'uniform float clock, heading, chop, whitecaps;',
      `
 uniform float clock, heading, chop, whitecaps, dusk, amount, lightning;
 #define seaLight fogLight
 uniform vec4 flightLight;
 uniform vec2 flightWind;
 uniform vec3 seaHorizon;
 uniform vec4 stormFront;
 uniform sampler2D waves;
 uniform vec4 flightTiles;
 uniform bool breakTiling,shoalLight;
 uniform float breakingSea;
 ${volume.uniforms.shower ? showerSurface + 'varying float windPulse;' : ''}
 ${bankShader}
 ${directLightGLSL}
 ${shelfGLSL}
 ${floorGLSL}
 ${APERIODIC_GLSL}
 vec4 tile(vec2 q,ivec2 cell,vec2 dx,vec2 dy){
  return textureGrad(waves,oceanAperiodicSampleUv(q,cell),dx,dy)-.5;
 }`,
    ) + surface(volume.uniforms.shower);
  const terrain = await makeTerrain(
    scene,
    material.uniforms,
    fog.uniforms,
    networks,
    landing,
    colours,
    detail,
    oak,
    sunlight,
  );
  Object.assign(terrain.seabed, {boats: {value: true}, boatMotion: {value: true}});
  const cliffs = await createSeaCliffs(scene, terrain, sunlight);
  const fleet = mooredBoats(scene, terrain.shared, terrain.illumination, field.height, terrain.seabed);
  const harbourOptions = {
    traffic: {value: true},
    wakes: {value: true},
    wakeOpacity: {value: 0.95},
    quayDecks: {value: true},
    bollards: {value: true},
    fenders: {value: true},
    ladders: {value: true},
    lifeRings: {value: true},
    tenders: {value: true},
    breakwater: {value: true},
  };
  const traffic = movingBoats(renderer, scene, terrain, material.uniforms, field, harbourOptions);
  const quay = createQuayside(scene, terrain, harbourOptions);
  sea.setEnvironment(view.environment);
  scene.add(sea.mesh);
  const controls = {foam: 1, glint: 1};
  return {
    controls,
    saveSupports,
    traffic,
    harbourOptions,
    streets: terrain.streets,
    lightingOptions: {...sunlight.options, ...terrain.streets.options, ...cliffs.options},
    moonBeam: sunlight.uniforms.moonBeam,
    seabed: terrain.seabed,
    utilityOptions: terrain.utilityOptions,
    surfControls: {
      beachWash: material.uniforms.beachWash,
      brightSurf: material.uniforms.brightSurf,
      returnFlow: material.uniforms.returnFlow,
      coastDrift: material.uniforms.coastDrift,
    },
    shoalLight: material.uniforms.shoalLight,
    waves,
    mode: 'auto',
    heights,
    dispose() {
      cliffs.dispose();
      sunlight.dispose();
      traffic.dispose();
      quay.dispose();
      fleet.dispose();
      terrain.dispose();
      sea.dispose();
      slopes.dispose();
      light.texture.dispose();
    },
    setMode(name) {
      this.mode = name;
    },
    roadSurface: terrain.roadSurface,
    roadLighting: {shared: terrain.shared, illumination: terrain.illumination},
    surveyOnly:terrain.shared.surveyOnly,
    buildings: terrain.buildings,
    get drains() {
      return terrain.drains;
    },
    ground: terrain.heightAt,
    referenceGround: terrain.referenceHeight,
    clearance: terrain.clearance,
    height(p, camera) {
      // Wave sampling can early-out above 24 m. Terrain never does.
      return Math.max(terrain.clearance(p.x, p.z), field.height(p, camera));
    },
    update(camera, dt, instant) {
      light.update(cut.value, sunlight.options.earthClouds.value);
      const speed = view.environment.wind.speed;
      seaTargets(this.mode, speed, waves);
      advanceSea(heights, waves, dt, instant);
      const roughness = heights.wind / 1.875;
      sea.apply({
        swell: heights.swell,
        chop: roughness,
        choppiness: 0.58 + 0.15 * heights.breakers,
        whitecaps: controls.foam * T.MathUtils.smoothstep(heights.wind, 0.26, 2.1),
        glint: controls.glint,
      });
      material.uniforms.breakTiling.value = waves.aperiodic;
      material.uniforms.breakingSea.value = heights.breakers;
      // Use the weather adapter's wind directly for small-scale chop. Fixed
      // sea states and manual heights deliberately bypass that multiplier.
      sea.update(dt, this.mode === 'auto' ? undefined : 0, camera.position, weather.windHeading);
      if (material.uniforms.windAuto) material.uniforms.windAuto.value = this.mode === 'auto';
      field.sync(heights);
      traffic.update(camera, dt);
      quay.update(camera);
      fleet.update(camera);
      terrain.update(camera, heights, controls.foam, dt);
      terrain.streets.update(
        camera,
        material.uniforms.uSkySun.value.y,
        volume.budget.level,
        renderer.domElement.height,
      );
      cliffs.update(camera);
      terrain.cliffsOn = cliffs.options.seaCliffs.value && !terrain.seabed.exposeBed.value;
      sunlight.update(camera, material.uniforms, terrain, detail);
    },
  };
}
