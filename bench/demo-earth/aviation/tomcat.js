import * as T from 'three';

// Model faces +X. Centre its measured bounds, then align its nose with flight -Z.
const length = 19.1;
const nozzles = [
  [1.452, -0.971, 8.96],
  [-1.427, -0.982, 8.96],
];
function exhaust(model) {
  const uniforms = {seconds: {value: 0}, heat: {value: 0}, burn: {value: 0}};
  const plume = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms,
    vertexShader: `
    varying vec2 coord;
    uniform float burn,seconds;
    void main(){
      coord=uv;
      float t=1.-uv.y;
      vec3 p=position;
      float band=sin(26.*t-seconds*5.);
      p.xz*=1.+.085*band*t;
      p.y=-t*(.55+burn*(6.25+.23*sin(seconds*74.)));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `
    varying vec2 coord;
    uniform float seconds,heat,burn;
    void main(){
      float t=1.-coord.y;
      float rings=pow(max(0.,cos(27.*t-.45*sin(seconds*12.))),3.);
      float rays=sin(81.68*coord.x+seconds*12.-t*12.);
      float fade=pow(1.-t,.87)*(.87+.13*rays);
      vec3 flame=mix(vec3(.12,.38,1.),vec3(1.,.26,.025),smoothstep(.04,.44,t));
      gl_FragColor=vec4(flame+vec3(.39,.2,.08)*rings,fade*(.04*heat+burn*(.30+.32*rings)));
    }`,
  });
  const glow = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 coord;uniform float heat,burn,seconds;
   void main(){
     float r=2.*length(coord-.5);
     float k=1.-smoothstep(.55,1.,r);
     float a=exp(-r*r*10.)+.36*exp(-abs(r-.31)*19.);
     gl_FragColor=vec4(mix(vec3(1.,.23,.035),vec3(1.,.48,.06),burn*.88),k*a*(.26+.34*heat+burn*.68)*(.96+.04*sin(seconds*58.)));
   }`,
  });
  const cone = new T.CylinderGeometry(0.425, 0.075, 1, 16, 24, true);
  const halo = new T.PlaneGeometry(2.2, 2.2);
  for (const xyz of nozzles) {
    const stream = new T.Mesh(cone, plume),
      disc = new T.Mesh(halo, glow);
    stream.rotation.x = -Math.PI * 0.5;
    stream.position.set(...xyz);
    disc.position.copy(stream.position);
    disc.position.z += 0.04;
    stream.frustumCulled = false;
    model.add(stream, disc);
  }
  return (dt, sim) => {
    uniforms.seconds.value = (uniforms.seconds.value + dt) % 500;
    uniforms.heat.value = sim.rpm;
    uniforms.burn.value = sim.burn;
  };
}
export function prepareTomcat(asset) {
  const model = new T.Group(),
    body = new T.Group();
  const bounds = new T.Box3().setFromObject(asset, true);
  asset.position.sub(bounds.getCenter(new T.Vector3()));
  body.add(asset);
  body.rotation.y = Math.PI / 2;
  body.scale.setScalar(length / (bounds.max.x - bounds.min.x));
  model.add(body);
  return {model, update: exhaust(model)};
}
