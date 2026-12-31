import * as THREE from 'three';
// The bottom row of the light volume supplies cloud shadows over the sea.
function plainSea(volume, wind) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(46000, 46000).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: {...volume, wind: {value: wind}},
      vertexShader:
        'varying vec3 world;void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}',
      fragmentShader: `varying vec3 world;
 uniform highp sampler3D tower;uniform vec2 wind;uniform float dusk;
 void main(){

 vec2 shift=mix(vec2(-.775,.353),vec2(-.8,-.59),dusk)*vec2(520.)/mix(.6,.135,dusk);
 vec4 value=textureLod(tower,vec3((world.xz-wind+shift)/8960.+.5,.5/72.),0.);
 float cover=mix(value.b,value.a,dusk);
 vec3 water=mix(vec3(.015,.125,.18),vec3(.045,.07,.155),dusk)*(.45+.65*cover);
 vec3 mist=mix(vec3(.47,.697,1.04),vec3(.96,.41,.26),dusk);
 gl_FragColor=vec4(mix(water,mist,1.-exp(-.00015*distance(world,cameraPosition))*(1.-smoothstep(12000.,19000.,distance(world,cameraPosition)))),1.);
 }`,
    }),
  );
}
// sea: another one, for the open sky.
export function createScenery(scene, volume, wind, sea = plainSea(volume, wind)) {
  function mesh(geometry, color, x, y, z) {
    const object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({color, roughness: 0.85}));
    object.position.set(x, y, z);
    return object;
  }
  scene.add(sea);
  const guides = new THREE.Group();
  scene.add(guides);
  function balloon(x, y, z, r) {
    const stripeCount = 12,
      geo = new THREE.SphereGeometry(r, 36, 24).toNonIndexed(),
      pos = geo.attributes.position;
    const colors = [],
      paint = new THREE.Color();
    for (let i = 0; i < pos.count; i += 3) {
      const u = geo.attributes.uv;
      const stripe = Math.floor(((u.getX(i) + u.getX(i + 1) + u.getX(i + 2)) * stripeCount) / 3);
      paint.set(stripe % 2 === 0 ? 0xdb491e : 0xffe6aa);
      for (let j = i; j < i + 3; j++) {
        const h = pos.getY(j) / r,
          s = 1 - 0.19 * Math.max(0, -h);
        pos.setXYZ(j, pos.getX(j) * s, pos.getY(j) * (h < 0 ? 1.36 : 1), pos.getZ(j) * s);
        colors.push(paint.r, paint.g, paint.b);
      }
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const orb = mesh(geo, 0xffffff, x, y, z);
    orb.material.vertexColors = true;
    orb.castShadow = false;
    const tie = mesh(new THREE.CylinderGeometry(0.13 * r, 0.1 * r, 0.32 * r, 8), 0x6d4231, x, y - 1.42 * r, z);
    tie.castShadow = false;
    const box = mesh(new THREE.BoxGeometry(r * 0.29, r * 0.21, r * 0.29), 0x985e29, x, y - 1.65 * r, z);
    box.castShadow = false;
    guides.add(orb, tie, box);
  }
  balloon(-440, 1450, 2070, 62);
  balloon(295, 1630, 1360, 38);
  balloon(-128, 1530, 550, 19);
  balloon(7, 1510, -29, 3.8);
  balloon(-182, 1970, -2650, 32);

  return {
    guides,
    update(camera, day) {
      sea.userData.update?.(day);
      guides.position.set(wind.x, 0, wind.y);
      sea.position.set(camera.position.x, 0, camera.position.z);
    },
    dispose() {
      for (const obj of [sea, ...guides.children]) {
        obj.geometry.dispose();
        obj.material.dispose();
      }
      scene.remove(sea, guides);
    },
  };
}
