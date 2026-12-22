import {
  Color,
  HalfFloatType,
  MathUtils,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import {createCloudFlight} from '../../../src/weather/three/cloud-flight.js';
import {updateFlightLight} from '../../demo-flyby/clock.js';
import {eastAt, northAt} from '../navigation.js';
import {flybyFrame, localCut} from './flyby-field.js';
import {convergence} from './near-flight.js';
import {chartPoint, chartVector} from './formations.js';

// Native Flyby reads hardware perspective depth. Convert the Earth occluder's
// log radial km on the GPU. A 1 km projection near plane preserves precision
// in R16F. Values below zero are valid here, including cockpit flight.
const projection = `
varying vec2 vUv;
uniform sampler2D radial;
uniform vec2 lens;
void main(){
 float km=exp2(dot(texture2D(radial,vUv).rg,vec2(256.,1.))*(8./257.))-1.;
 float z=km/length(vec3((vUv*2.-1.)*lens,1.));
 // Values beyond the projection far plane would invert the view ray.
 gl_FragColor=vec4(min(1.,(1.-1./max(z,.0001))*24./23.));
}`;
// The globe already uses all 16 fragment samplers on some tablets.
// Pack the two low-resolution layers side by side, preserving both alphas.
const pack = `
uniform highp sampler2D localLayer,farLayer;
uniform bool clipWeather;
void main(){
 ivec2 at=ivec2(gl_FragCoord.xy);
 int width=textureSize(farLayer,0).x;
 if(at.x<width)gl_FragColor=texelFetch(farLayer,at,0);
 else {
   // Suppress isolated bright/dark samples from under-resolved edges.
   // Preserve the original interior light and never mix across a ridge.
   ivec2 q=at-ivec2(width,0),hi=textureSize(localLayer,0)-1;
   vec4 centre=texelFetch(localLayer,q,0);
   vec4 sum=4.*centre;
   float z=texelFetch(farLayer,q,0).a, total=4.;
   for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
     if(x==0&&y==0)continue;
     ivec2 tap=clamp(q+ivec2(x,y),ivec2(0),hi);
     if(clipWeather&&abs(texelFetch(farLayer,tap,0).a-z)>.018)continue;
     float weight=float(2-abs(x))*float(2-abs(y));
     sum+=weight*texelFetch(localLayer,tap,0);
     total+=weight;
   }
   vec4 filtered=sum/total;
   float edge=smoothstep(.008,.11,abs(centre.a-filtered.a));
   gl_FragColor=mix(centre,filtered,.08+.87*edge);
 }
}`;
const look = {
  sunAbove: 1,
  insideVisibility: 105,
  insideExtinction: -Math.log(0.02) / 105,
  insideSunlight: 0.21,
  smoothing: convergence.history,
};
const uniform = (value) => ({value});
const target = () => new WebGLRenderTarget(1, 1, {depthBuffer: false, type: HalfFloatType});

export function flybyBridge(u, shore, vertexShader) {
  const frame = flybyFrame(),
    sun = new Vector3(),
    native = shore.flyby;
  const common = {
    fly17: uniform(false),
    axis17: uniform(frame.east),
    south17: uniform(frame.south),
    eye17: uniform(frame.centre),
    uCloudBottom: uniform(520),
    uCloudThickness: uniform(2304),
    uCloudDetail: uniform(0.319),
    uCloudOffset: uniform(frame.wind),
    uCloudMapScale: uniform(30000),
    tCloudWeather: native?.map ?? uniform(null),
    elapsed: uniform(0),
    cut: uniform(-5.41),
    amount: uniform(0.4),
    chart17: uniform(new Vector2()),
    chartEast17: uniform(new Vector2()),
    chartSouth17: uniform(new Vector2()),
  };
  Object.assign(u, common);
  const camera = new PerspectiveCamera(50, 1, 1000, 24000);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    moved = new Vector2();
  const volume = {
    fragmentShader: native?.shader,
    maxDistance: shore.volume.maxDistance,
    budget: {tier: {steps: 34, share: 0.34}},
    revision: 0,
    size: new Vector2(),
    horizon: uniform(new Color()),
    uniforms: {
      ...native?.uniforms,
      ...common,
      weatherCube: u.weatherCube,
      formation: u.formation,
      formationFrame: u.formationFrame,
      flightLight: uniform(new Vector4()),
      dusk: uniform(0),
      flash: uniform(0),
      front: uniform(new Vector4()),
      fogProfile: uniform(new Vector4()),
      zoneSteps: uniform(0),
      zoneSigma: uniform(0),
    },
  };
  const viewport = new Vector2();
  let resources;
  function allocate(renderer) {
    // Only the local pass sees this adapter. Never patch the shared renderer
    // or Flyby's material source.
    const stable = {
      // The coastal transition draws Earth into a smaller offscreen buffer.
      getDrawingBufferSize: (size) => size.copy(viewport),
      setRenderTarget: (target) => renderer.setRenderTarget(target),
      render: (scene, camera) => renderer.render(scene, camera),
    };
    const local = createCloudFlight({
      cumulus: volume,
      sunDirection: sun,
      cloudUniforms: {...common, uCloudDensity: uniform(0.016)},
      lightUniforms: {uCloudBrightness: uniform(5), uCloudAmbient: uniform(1)},
      skyUniforms: {},
    });
    const depth = target(),
      atlas = target(),
      scene = new Scene(),
      screen = new OrthographicCamera();
    depth.texture.format = RedFormat;
    const material = (fragmentShader, uniforms) =>
      new ShaderMaterial({vertexShader, fragmentShader, uniforms, depthWrite: false, depthTest: false});
    const convert = material(projection, {radial: uniform(null), lens: u.lens});
    const join = material(pack, {
      clipWeather: u.clipWeather,
      localLayer: uniform(null),
      farLayer: uniform(null),
    });
    const mesh = new Mesh(new PlaneGeometry(2, 2), join);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return {stable, local, depth, atlas, convert, join, mesh, scene, screen};
  }
  function project(v, out) {
    return out.set(frame.east.dot(v), u.vertical.value.dot(v), frame.south.dot(v));
  }
  return {
    prepare(s, enabled, share) {
      const time = u.clockSeconds.value;
      if (!enabled) {
        if (common.fly17.value) volume.revision++;
        common.fly17.value = false;
        return;
      }
      if (!common.fly17.value) volume.revision++;
      common.fly17.value = true;
      volume.budget.tier.share = share;
      volume.budget.tier.steps = shore.volume.budget.tier.steps;
      const wind = shore.atlas.vector(s.up, 1);
      if (frame.move(s.up, time, wind, s.cloudReplay)) volume.revision++;
      // variation.js places the distant columns with the same product.
      a.copy(eastAt(s.up)).multiplyScalar(wind[0]).addScaledVector(northAt(s.up), wind[1]);
      chartPoint(s.up, common.chart17.value).addScaledVector(chartVector(s.up, a, moved), -time * 0.001);
      chartVector(s.up, frame.east, common.chartEast17.value);
      chartVector(s.up, frame.south, common.chartSouth17.value);
      const cover = u.homeCover.value;
      const amount = s.flybyPass
        ? 0.4
        : cover >= 0
          ? MathUtils.clamp((cover - 0.05) * 0.8, 0, 0.98)
          : shore.atlas.coverage(s.up)[0];
      if (Math.abs(amount - common.amount.value) > 0.015) volume.revision++;
      common.amount.value = amount;
      common.cut.value = localCut(amount);
      common.elapsed.value = time;
      project(u.sun.value, sun);
      updateFlightLight({sunDir: sun}, volume);
      const lens = u.lens.value;
      camera.fov = MathUtils.radToDeg(2 * Math.atan(lens.y));
      camera.aspect = lens.x / lens.y;
      camera.updateProjectionMatrix();
      camera.matrixWorld.makeBasis(
        project(u.right.value, a),
        project(u.topDir.value, b),
        project(u.forward.value, c).negate(),
      );
      camera.matrixWorld.setPosition(frame.centre.x, s.km * 1000, frame.centre.y);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    },
    draw(renderer, radial, far, valid) {
      if (!valid) volume.revision++;
      const {stable, local, depth, atlas, convert, join, mesh, scene, screen} = (resources ??=
        allocate(renderer));
      const {width: w, height: h} = far;
      depth.setSize(radial ? w : 1, radial ? h : 1);
      renderer.setRenderTarget(depth);
      if (radial) {
        convert.uniforms.radial.value = radial;
        mesh.material = convert;
        renderer.render(scene, screen);
      } else {
        const old = renderer.getClearColor(new Color()),
          alpha = renderer.getClearAlpha();
        renderer.setClearColor(0xffffff, 1);
        renderer.clear();
        renderer.setClearColor(old, alpha);
      }
      viewport.set(w / volume.budget.tier.share, h / volume.budget.tier.share);
      local.draw(stable, camera, depth.texture, look);
      if (local.size.x !== w || local.size.y !== h) throw Error('Flyby and distance buffers disagree');
      atlas.setSize(w * 2, h);
      join.uniforms.farLayer.value = far.texture;
      join.uniforms.localLayer.value = local.texture;
      mesh.material = join;
      renderer.setRenderTarget(atlas);
      renderer.render(scene, screen);
      return atlas.texture;
    },
    dispose() {
      if (!resources) return;
      const {local, depth, atlas, convert, join, mesh} = resources;
      local.dispose();
      depth.dispose();
      atlas.dispose();
      convert.dispose();
      join.dispose();
      mesh.geometry.dispose();
      resources = null;
    },
  };
}
