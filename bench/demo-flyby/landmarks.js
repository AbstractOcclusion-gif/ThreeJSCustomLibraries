import * as T from 'three';
import outlines from './assets/landmarks.json' with {type: 'json'};

// One static batch for the irregular BD TOPO footprints around the harbour.
// The rooflines, parapets and bell tower are authored at flight scale.
export function createLandmarks(world, uniforms, lighting, buildings) {
  const positions = [],
    normals = [],
    swatches = [];
  const stone = [0.34, 0.214, 0.134],
    brick = [0.42, 0.125, 0.05],
    trim = [0.64, 0.48, 0.31];
  function add(g, x, y, z, color, angle = 0) {
    g.rotateY(angle).translate(x, y, z);
    const a = g.attributes;
    for (let i = 0; i < (g.index?.count ?? a.position.count); i++) {
      const j = g.index ? g.index.getX(i) : i;
      positions.push(a.position.getX(j), a.position.getY(j), a.position.getZ(j));
      normals.push(a.normal.getX(j), a.normal.getY(j), a.normal.getZ(j));
      swatches.push(...color);
    }
    g.dispose();
  }
  for (const {kind, wall, outline} of outlines) {
    const shape = new T.Shape(outline.map(([x, z]) => new T.Vector2(x, -z)));
    const heights = outline.map(([x, z]) => world.heightAt(x, z)).sort((a, b) => a - b);
    const top = (kind === 'fort' ? Math.min(11, heights[heights.length >> 1]) : heights[heights.length >> 1]) + wall;
    const bottom = Math.min(heights[0] - 5, top - 5);
    buildings?.block(outline, top, bottom);
    const body = new T.ExtrudeGeometry(shape, {depth: top - bottom, bevelEnabled: false}).rotateX(-Math.PI / 2);
    add(body, 0, bottom, 0, kind === 'block' ? [0.54, 0.365, 0.249, 1] : [...stone, 2]);
  }
  function box(x, z, base, w, h, d, yaw, color) {
    buildings?.box(x, z, base, w, h, d, yaw);
    add(new T.BoxGeometry(w, h, d), x, base + h / 2, z, color, yaw);
  }
  // Fortified seaward bastions and a tiled hall behind the curtain wall.
  for (const [x, z, yaw, top] of [
    [-18, 519, -0.51, 40],
    [29, 549, -0.46, 33],
    [-6, 604, 1.05, 39],
  ]) {
    box(x, z, 1, 16, top - 1, 13, yaw, [...stone, 2]);
    box(x, z, top, 17, 1, 14, yaw, [...trim, 0]);
    for (let i = -2; i <= 2; i++) {
      box(x + Math.cos(yaw) * i * 3.4, z - Math.sin(yaw) * i * 3.4, top + 1, 2.1, 1.3, 14, yaw, [...stone, 0]);
    }
  }
  box(-13, 546, 16, 51, 21, 15, -0.18, [0.47, 0.31, 0.19, 2]);
  box(-13, 546, 37, 52, 1, 16, -0.18, [...brick, 0]);
  // Church by the jetty. The cylindrical tower sits at the tip of its footprint.
  const nave = new T.Shape([new T.Vector2(-10, 0), new T.Vector2(10, 0), new T.Vector2(0, 5)]);
  const roof = new T.ExtrudeGeometry(nave, {depth: 38, bevelEnabled: false}).translate(0, 0, -19);
  buildings?.box(115, 343, 13, 16, 4, 38, Math.PI / 2 - 0.55);
  buildings?.box(124, 369, -5, 10.6, 35, 10.6, 0);
  add(roof, 115, 13, 343, [...brick, 0], Math.PI / 2 - 0.55);
  function tower(y, h, a, b, color) {
    add(new T.CylinderGeometry(a, b, h, 16), 124, y + h / 2, 369, [...color, 0]);
  }
  tower(-5, 25, 5.3, 6.6, [0.52, 0.278, 0.154]);
  tower(18, 1, 5.8, 5.8, trim);
  tower(19, 5.5, 5, 5, [0.68, 0.481, 0.296]);
  for (let j = 0; j < 10; j++) {
    const t = (j * Math.PI) / 5;
    box(124 + 4.9 * Math.sin(t), 369 + 4.9 * Math.cos(t), 19.6, 1.44, 3.8, 0.51, t, [0.027, 0.017, 0.013, 0]);
  }
  tower(24, 1, 5.7, 5.7, trim);
  add(new T.SphereGeometry(5.2, 16, 6, 0, 2 * Math.PI, 0, Math.PI / 2), 124, 25, 369, [0.78, 0.245, 0.031, 0]);
  tower(30, 2, 0.14, 0.33, trim);
  const geo = new T.BufferGeometry();
  for (const [name, arr, width] of [
    ['position', positions, 3],
    ['normal', normals, 3],
    ['swatch', swatches, 4],
  ])
    geo.setAttribute(name, new T.Float32BufferAttribute(arr, width));
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
 attribute vec4 swatch;
 varying vec3 site,slope;
 varying vec4 pigment;
 void main(){
  site=position; slope=normal; pigment=swatch;
  site.y-=smoothstep(1850.,2650.,distance(cameraPosition,position))*90.;
  gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
 }`,
    fragmentShader: `
 varying vec3 site,slope;
 varying vec4 pigment;
 ${lighting}
 uniform bool surveyOnly;
 ${uniforms.trueColours ? 'uniform bool trueColours;uniform sampler2D wearMap;' : ''}
 void main(){
  vec3 base=pigment.rgb;
  if(pigment.a>.5){
   float u=dot(site.xz,vec2(slope.z,-slope.x));
   vec2 masonry=vec2(u,site.y)*vec2(.91,2.4);
   masonry.x+=.5*mod(floor(masonry.y),2.);
   float block=fract(dot(floor(masonry),vec2(.382,.736)));
   float closeUp=1.-smoothstep(85.,380.,distance(cameraPosition,site));
   base*=1.+closeUp*.31*(block-.5);
   if(slope.y>.5)base=pigment.a>1.5?vec3(.39,.27,.162):vec3(.39,.135,.071);
   else{
    vec2 grid=abs(fract(vec2(u,site.y)/(pigment.a>1.5?vec2(6.7,7.):vec2(4.,3.45)))-.5);
    float slit=1.-smoothstep(.08,.15,max(grid.x,grid.y*.68));
    base*=1.-slit*(.45+.46*closeUp);
   }
  }
  ${
    uniforms.trueColours
      ? `
  if(trueColours && pigment.a>.5){
   // Weathered harbour stone and alternating brick repairs, kept in the
   // landmark batch. Limewashed waterfront blocks use paler plaster.
   vec2 surface=slope.y>.5?site.xz:vec2(dot(site.xz,vec2(slope.z,-slope.x)),site.y);
   float wear=texture2D(wearMap,surface*.084).g-.5;
   if(pigment.a>1.5){
     float course=abs(fract(site.y*.24)-.5);
     float brick=(1.-smoothstep(.035,.075,course))*(1.-smoothstep(80.,290.,distance(cameraPosition,site)));
     base*=vec3(.92,.97,1.14)*(1.+wear*1.23);
     if(slope.y<.5)base*=mix(vec3(1.),vec3(.88,.52,.45),brick);
     base*=.69+.31*smoothstep(3.,16.,site.y);
   }else if(slope.y>.5){
     base*=.48+.85*texture2D(wearMap,surface/vec2(1.84,2.88)).r;
   }else{
     base*=vec3(1.31,1.27,1.23)*(1.+wear*.75);
   }
  }`
      : ''
  }
  if(surveyOnly&&slope.y<.5)base=vec3(.54,.51,.46);
  gl_FragColor=vec4(illuminate(site,slope,base,vec3(0.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.renderOrder = -3;
  return {
    mesh,
    update(camera) {
      const p = camera.position;
      mesh.visible = p.x * p.x + p.y * p.y + (p.z - 450) ** 2 < 3700 ** 2;
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
