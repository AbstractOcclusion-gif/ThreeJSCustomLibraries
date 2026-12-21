import * as T from 'three';

const {clamp, lerp} = T.MathUtils;
const tau = Math.PI * 2;
const cm = 0.01;
// The supplied model has a paired elevator and a swept fin. Positive pitch
// raises the trailing edge. A left yaw command moves the rudder to port.
const sweptHinge = new T.Vector3(0, 1, 0.54).normalize();
const travel = T.MathUtils.degToRad;
const limits = {up: travel(23), down: travel(17), yaw: travel(22), wheel: travel(42)};
export function propRPM(power) {
  return lerp(840, 2700, clamp(power, 0, 1));
}

// Keep the opaque spinner and textured blades of this GLB. The two blade
// islands precede the spinner in its index buffer. A transparent sweep
// integrates the pair over a short shutter interval without drawing copies.
function rotor(node) {
  const mesh = node.getObjectByName('xtras_3_xtra_0');
  const firstHub = 272 * 3;
  if (!mesh || mesh.geometry.index?.count !== 640 * 3) throw Error('Unexpected propeller geometry');
  const g = mesh.geometry,
    hub = mesh.material;
  const blades = hub.clone();
  blades.transparent = true;
  blades.depthWrite = false;
  blades.forceSinglePass = true;
  g.clearGroups();
  g.addGroup(0, firstHub, 1);
  g.addGroup(firstHub, g.index.count - firstHub, 0);
  mesh.material = [hub, blades];
  const shader = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: {shutter: {value: 1}, light: {value: 1}},
    vertexShader: `
    varying vec2 disc;
    void main(){
      disc=position.xy/130.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    varying vec2 disc;
    uniform float shutter,light;
    void main(){
      float r=length(disc);
      float arc=atan(disc.y,disc.x);
      float a=mod(arc-.5*shutter+1.5707963,3.14159265)-1.5707963;
      float width=.065/max(.16,r);
      float cover=1.-smoothstep(.5*shutter-width,.5*shutter+width,abs(a));
      float tips=smoothstep(.89,.94,r);
      float feather=smoothstep(.105,.18,r)*(1.-smoothstep(.965,1.,r));
      float opacity=feather*(.021+cover*min(.31,width*1.35/shutter));
      vec3 color=mix(vec3(.021,.027,.035),vec3(.86,.64,.27),tips)*light;
      gl_FragColor=vec4(color,opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const blur = new T.Mesh(new T.RingGeometry(14, 130, 64), shader);
  blur.position.z = 34;
  blur.name = 'Propeller exposure';
  node.add(blur);
  return (dt, rpm, daylight) => {
    const omega = (tau * rpm) / 60;
    node.rotation.z = (node.rotation.z - dt * omega) % tau;
    // At high RPM the angular exposure carries the blade instead of a
    // hard silhouette that would appear to reverse at common frame rates.
    const shutter = Math.min(3.12, omega / 88);
    shader.uniforms.shutter.value = shutter;
    shader.uniforms.light.value = 0.07 + 0.93 * daylight;
    blades.opacity = lerp(0.19, 0.035, T.MathUtils.smoothstep(shutter, 1, 2.85));
  };
}

export function prepareCessna(scene) {
  const body = scene.getObjectByName('plane');
  const part = (name) => {
    const node = body?.getObjectByName(name);
    if (!node) throw Error('Missing Cessna part ' + name);
    return node;
  };
  const elevator = part('haleror'),
    rudder = part('halerorvert'),
    wheel = part('Null_1');
  const engine = part('frontting'),
    shaft = part('propelting');
  // Discard the Sketchfab presentation transform and the looping FBX
  // flight track. Inside "plane" the axes already match the simulator.
  body.removeFromParent();
  body.position.set(0, 0, 0);
  body.quaternion.identity();
  body.scale.setScalar(cm);
  // Move each pivot to the hinge line without moving the neutral geometry.
  function pivot(node, x, y, z) {
    const at = new T.Vector3(x, y, z);
    for (const child of node.children) child.position.add(node.position).sub(at);
    node.position.copy(at);
    node.quaternion.identity();
  }
  pivot(elevator, 0, -5, 421.5);
  pivot(rudder, 0, 0, 449.2);
  engine.position.set(0, 0, engine.position.z);
  const spin = rotor(shaft);
  const glass = part('xtras_2_windows_0').material;
  glass.depthWrite = false;
  glass.forceSinglePass = true;
  glass.opacity = 0.62;
  return {
    model: body,
    glass,
    sound: new T.Vector3(0, 0, engine.position.z * cm),
    update(dt, controls, light) {
      const {elevator: pitch, rudder: yaw, aileron: roll, rpm} = controls;
      elevator.rotation.x = -pitch * (pitch > 0 ? limits.up : limits.down);
      // Couple a little rudder to roll so touchscreen pilots can see it too.
      rudder.quaternion.setFromAxisAngle(sweptHinge, limits.yaw * clamp(-yaw + 0.32 * roll, -1, 1));
      wheel.rotation.z = -limits.wheel * roll;
      spin(dt, propRPM(rpm), light);
    },
  };
}
