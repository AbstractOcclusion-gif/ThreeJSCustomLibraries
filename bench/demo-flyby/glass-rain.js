import {gtGlass} from './gt-windscreen.js';
import * as T from 'three';

const {clamp, smoothstep} = T.MathUtils;
const capacity = 1200;
const windscreen = {width: 1.13, height: 0.79};
const inverse = new T.Quaternion(),
  local = new T.Vector3(),
  gravity = new T.Vector3();

// Velocity is the precipitation renderer's wind + fall - aircraft velocity.
// In view space a positive z velocity is approaching the front of the lens.
// On the raked windshield, project onto its normal and upward tangent.
export function glassFlow(out, rotation, velocity, cockpit) {
  inverse.copy(rotation).invert();
  local.copy(velocity).applyQuaternion(inverse);
  gravity.set(0, -1, 0).applyQuaternion(inverse);
  const c = cockpit ? 0.56 : 1,
    s = cockpit ? 0.8285 : 0;
  out.hits = clamp((c * local.z - s * local.y) / 72, 0, 1.35);
  out.x = gravity.x * 0.18 + local.x * 0.004;
  out.y = (c * gravity.y + s * gravity.z) * 0.18 + (c * local.y + s * local.z) * 0.005;
  out.shear = clamp(local.z / 90, 0, 1.4);
  return out;
}

// A bounded pool. Coordinates are metres on the windscreen, or fractions
// of view height on the lens. One shared draw, no frame copy or dry pass.
export function createGlassRain(foreground, weatherMeshes) {
  const rain = weatherMeshes.find((o) => !o.material.uniforms.uSnow.value);
  for (const mesh of weatherMeshes) {
    // Do not let a 70 cm rain streak cross the near plane or enter the cabin.
    const material = mesh.material;
    material.vertexShader = material.vertexShader.replace(
      'if(p.y<uFloor)',
      'if(p.y<uFloor||distance(p,uCenter)<1.9)',
    );
  }
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const attr = (name, channels) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(capacity * channels), channels).setUsage(
      T.DynamicDrawUsage,
    );
    geo.setAttribute(name, a);
    return a;
  };
  const bead = attr('bead', 4),
    motion = attr('motion', 2);
  const uniforms = {carGlass: {value: false}, cabin: {value: false}, aspect: {value: 1}, light: {value: 1}};
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    toneMapped: false,
    vertexShader: `
    attribute vec4 bead;
    attribute vec2 motion;
    uniform bool carGlass;
    ${gtGlass}
    uniform bool cabin;
    uniform float aspect;
    varying vec2 uvDrop;
    varying float strength,stretch;
    void main(){
      vec2 p=position.xy;
      vec2 v=motion.xy;
      float speed=length(v);
      vec2 dir=speed<.0001?vec2(0.,1.):v/speed;
      stretch=clamp(speed*4.,0.,1.85);
      vec2 q=vec2(p.x,p.y*(1.+stretch)-stretch*.74);
      vec2 offset=vec2(dir.y,-dir.x)*q.x+dir*q.y;
      uvDrop=vec2(dir.y,-dir.x)*p.x*(1.+.23*stretch*(1.-p.y))+dir*p.y;
      strength=bead.w;
      vec2 xy=bead.xy+offset*bead.z;
      if(carGlass){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(gtSurface(vec2(-xy.x,xy.y+.28)),1.);
      }else if(cabin){
        // Fit the supplied model's curved glazing. Depth testing hides the
        // bottom edge behind the instrument panel and the sides behind pillars.
        float t=xy.y+.395;
        vec3 surface=vec3(xy.x,.36+.56*t-.14*xy.x*xy.x,-1.98+.8285*t+.44*xy.x*xy.x);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(surface,1.);
      }else gl_Position=vec4(2.*xy/vec2(aspect,1.),0.,1.);
    }`,
    fragmentShader: `
    uniform float light;
    varying vec2 uvDrop;
    varying float strength,stretch;
    void main(){
      float r=length(uvDrop);
      float aa=clamp(fwidth(r),.09,.52);
      float mask=1.-smoothstep(.88-aa,.95+aa,r);
      float edge=smoothstep(.35,.91,r);
      float glint=1.-smoothstep(.07,.53+aa*.35,length(uvDrop-vec2(-.21,.46)));
      float rim=edge*smoothstep(-.12,.28,-uvDrop.y);
      vec3 tint=mix(vec3(.016,.038,.06),vec3(.76,.91,1.)*light,max(glint,.63*rim));
      gl_FragColor=vec4(tint,mask*strength*(.18+.48*edge+.7*glint)*mix(1.,.63,stretch*.5));
      #include <colorspace_fragment>
    }`,
  });
  const drops = new T.Mesh(geo, material);
  drops.frustumCulled = false;
  drops.renderOrder = 12;
  foreground.add(drops);
  drops.visible = false;
  const pool = Array.from({length: capacity}, () => ({
    age: 0,
    life: 0,
    x: 0,
    y: 0,
    r: 0,
    delay: 0,
    mobility: 0,
  }));
  const flow = {};
  let activeScreen = null,
    cabin = false,
    cursor = 0,
    pending = 0,
    live = 0;
  function clear() {
    for (const d of pool) d.life = 0;
    live = pending = 0;
    drops.visible = false;
  }
  return {
    clear,
    get visible() {
      return drops.visible;
    },
    update(dt, camera, rig, cockpit, amount, enabled, daylight, screen = null) {
      if (activeScreen !== screen) {
        clear();
        activeScreen = screen;
        uniforms.carGlass.value = Boolean(screen);
        (screen?.body ?? foreground).add(drops);
        material.depthTest = !!screen || cockpit;
      }
      if (cabin !== cockpit) {
        clear();
        cabin = uniforms.cabin.value = cockpit;
        material.depthTest = cabin || !!screen;
      }
      if (!enabled) {
        if (live || pending) clear();
        return;
      }
      if (!live && !rain.visible) return;

      uniforms.aspect.value = camera.aspect;
      uniforms.light.value = 0.12 + 0.88 * daylight;
      if (screen) {
        drops.position.set(0, 0, 0);
        drops.quaternion.identity();
      } else {
        drops.position.copy(rig.position);
        drops.quaternion.copy(rig.quaternion);
      }
      if (!dt) return;
      glassFlow(
        flow,
        cabin ? rig.quaternion : camera.quaternion,
        rain.material.uniforms.uVelocity.value,
        cabin || !!screen,
      );
      const width = screen ? 1.16 : cabin ? windscreen.width : camera.aspect,
        height = screen ? 0.56 : cabin ? windscreen.height : 1;
      const flux = rain.visible ? Math.min(1, amount) * flow.hits : 0;
      pending += dt * flux * (screen ? 980 : cabin ? 1210 : 255 * width);
      while (pending >= 1) {
        pending--;
        const d = pool[cursor++ % capacity],
          size = Math.random() ** 2;
        d.age = -Math.random() * dt;
        d.x = (Math.random() - 0.5) * width;
        d.y = (Math.random() - 0.5) * height;
        d.r = (0.00155 + size * 0.0036) * (cabin ? 1.13 : 0.76);
        d.life = 0.46 + Math.random() * 0.94;
        d.delay = 0.055 + Math.random() ** 2 * 0.65;
        d.mobility = 0.12 + size * 1.14;
      }
      live = 0;
      for (const d of pool) {
        if (!d.life) continue;
        d.age += dt;
        if (d.age >= d.life) {
          d.life = 0;
          continue;
        }
        const slide = smoothstep(d.age, d.delay, d.delay + 0.14) * d.mobility;
        const vx = (flow.x + d.x * flow.shear * 0.52) * slide,
          vy = (flow.y + (cabin ? 0 : d.y * flow.shear * 0.48)) * slide;
        d.x += vx * dt;
        d.y += vy * dt;
        const border = Math.min(width * 0.5 - Math.abs(d.x), height * 0.5 - Math.abs(d.y));
        if (
          border < 0 ||
          (screen && (Math.abs(d.x) > 0.59 - 0.22 * (d.y + 0.28) || screen.clears(-d.x, d.y + 0.28)))
        ) {
          d.life = 0;
          continue;
        }
        const hit = smoothstep(d.age, 0, 0.052),
          fade = 1 - smoothstep(d.age / d.life, 0.67, 1);
        const size = d.r * (1 + 0.36 * (1 - smoothstep(d.age, 0.03, 0.13)));
        bead.setXYZW(live, d.x, d.y, size, hit * fade * smoothstep(border, 0, 0.022));
        motion.setXY(live, vx, vy);
        live++;
      }
      drops.visible = live > 0;
      geo.instanceCount = live;
      if (live) bead.needsUpdate = motion.needsUpdate = true;
    },
    dispose() {
      drops.removeFromParent();
      geo.dispose();
      material.dispose();
    },
  };
}
