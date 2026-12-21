import * as T from 'three';

// Stylised houses at red-roof clusters in the ortho. Sink foundations into
// hillsides and fade geometry back into the photo at long range.
export function createVillage(points, world, shared, lighting) {
  const geometry = new T.BoxGeometry();
  const material = new T.ShaderMaterial({
    uniforms: shared,
    vertexShader: `
 varying vec3 site,slope,tint;
 varying vec2 facade;
 void main(){
  vec3 center=instanceMatrix[3].xyz;
  float t=1.-smoothstep(1450.,2750.,distance(cameraPosition,center));
  site=(instanceMatrix*vec4(position,1.)).xyz;
  site.y-=24.*(1.-t);
  slope=normalize(mat3(instanceMatrix)*normal);
  tint=instanceColor;
  facade=uv;
  gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
 }`,
    fragmentShader: `
 varying vec3 site,slope,tint;
 varying vec2 facade;
 ${lighting}
 void main(){
  bool roof=slope.y>.5;
  vec3 color=roof?tint:vec3(.77,.60,.44)*(.3+tint.r);
  vec2 pane=abs(fract(facade*vec2(4.,5.))-.5);
  float window=roof?0.:1.-smoothstep(.12,.24,max(pane.x,pane.y));
  vec3 glow=window*vec3(1.7,.73,.19);
  gl_FragColor=vec4(illuminate(site,slope,color*(1.-window*.83),glow),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.InstancedMesh(geometry, material, points.length / 2);
  const house = new T.Object3D(),
    color = new T.Color();
  let count = 0;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i],
      z = points[i + 1],
      y = world.heightAt(x, z);
    if (y < 1.6 || y > 240) continue;
    const seed = Math.abs(Math.sin(x * 93 + z * 13));
    house.scale.set(10 + seed * 4, 10 + seed * 6, 11);
    house.position.set(x, y + house.scale.y / 2 - 5, z);
    house.rotation.y = Math.round(Math.sin(x * 0.006 + z * 0.007) * 4) * 0.31;
    house.updateMatrix();
    mesh.setMatrixAt(count, house.matrix);
    mesh.setColorAt(count++, color.setRGB(0.37 + 0.25 * seed, 0.12 + 0.14 * seed, 0.055 + 0.09 * seed));
  }
  mesh.count = count;
  mesh.renderOrder = -3;
  return mesh;
}
