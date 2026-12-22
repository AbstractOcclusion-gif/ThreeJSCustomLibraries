import * as T from 'three';
import {parts} from './airframe.js';

// Local contact cues for the six pieces in a single draw. Align each
// footprint to the heightfield gradient, fading rapidly above the surface.
export function makeShadows(layer, ground) {
  const quad = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    vertexShader: `
      varying vec2 local; varying float opacity;
      void main(){
        local=uv*2.-1.;
        opacity=instanceColor.r;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 local; varying float opacity;
      void main(){
        float fade=max(0.,1.-dot(local,local));
        gl_FragColor=vec4(.018,.014,.025,opacity*fade*fade);
      }`,
  });
  const mesh = new T.InstancedMesh(quad, material, Object.keys(parts).length);
  mesh.frustumCulled = false;
  mesh.setColorAt(0, new T.Color());
  mesh.count = 0;
  layer.add(mesh);
  const transform = new T.Object3D(),
    color = new T.Color(),
    up = new T.Vector3(0, 1, 0),
    normal = new T.Vector3(),
    axis = new T.Vector3();
  return {
    update(groups, layout = parts) {
      let count = 0;
      for (const [key, group] of Object.entries(groups)) {
        const {x, y, z} = group.position,
          h = ground(x, z);
        const clearance = Math.max(0, y - h);
        if (h <= 0 || clearance > 7) continue;
        normal.set(ground(x - 1, z) - ground(x + 1, z), 2, ground(x, z - 1) - ground(x, z + 1)).normalize();
        axis.set(0, 0, 1).applyQuaternion(group.quaternion);
        transform.position.set(x, h + 0.055, z);
        transform.quaternion.setFromUnitVectors(up, normal);
        transform.rotateY(Math.atan2(axis.x, axis.z));
        const [width, , length] = layout[key].half;
        transform.scale.set(2.6 * width + 1.7 + clearance, 1, 2.6 * length + 1.7 + clearance);
        transform.updateMatrix();
        mesh.setMatrixAt(count, transform.matrix);
        mesh.setColorAt(count++, color.setScalar(0.58 * Math.exp(-0.4 * clearance)));
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}
