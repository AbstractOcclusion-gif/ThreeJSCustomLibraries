import * as T from 'three';
export {makeLanding} from '../kit/flight/landing.js';

// Keep the original noon contrast on the two mapped receivers. Black absorbs
// light even at dusk. The former tint removed 9.50% against 10.47% for black.
const contactGain = 9.50 / 10.47;

export function makeContactShadow(scene, scenery) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {opacity: {value: 0}, contactGain: {value: contactGain}},
      vertexShader:
        'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'varying vec2 p;uniform float opacity,contactGain;void main(){gl_FragColor=vec4(0.,0.,0.,contactGain*opacity*pow(max(0.,1.-dot(p,p)),1.6));}',
    }),
  );
  scene.add(mesh);
  return {
    update(sim, id, agl, hide) {
      mesh.visible = !hide && agl < 26;
      if (!mesh.visible) return;
      const {x, z} = sim.pos,
        b = scenery.buildings?.surface(x, z);
      const y = b?.y ?? scenery.clearance(x, z);
      if (y <= 0 || b?.building.rise) {
        mesh.visible = false;
        return;
      }
      const width = {drone: 0.36, ufo: 6, jet: 6, helicopter: 3, cessna: 4}[id] ?? 3;
      const r = width + 0.17 * Math.max(0, agl);
      mesh.position.set(x, y + 0.075, z);
      mesh.scale.set(r, 1, r * (id === 'jet' ? 1.5 : 1));
      mesh.material.uniforms.opacity.value = 0.57 * Math.exp(-agl * 0.135);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
