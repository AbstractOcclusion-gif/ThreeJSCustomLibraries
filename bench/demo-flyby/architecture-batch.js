import * as T from 'three';

// The same programs and storage serve the entire bay. Sizes are in metres,
// and each instance has a local frame, a tilt, a finish and an sRGB pigment.
export const finish = {
  plain: 0,
  louvre: 1,
  rail: 2,
  awning: 3,
  solar: 4,
  glass: 5,
  fan: 6,
  lamp: 7,
  coping: 8,
  planter: 9,
  brick: 10,
};
const vertexShader = `
attribute vec4 origin,extent,rotationCS,paint;
varying vec3 site,slope,base;
varying vec2 tex;
varying vec4 surface;
void main(){
  vec3 right=vec3(rotationCS.x,0.,-rotationCS.y);
  vec3 front=vec3(rotationCS.y,0.,rotationCS.x);
  vec3 up=vec3(0.,1.,0.);
  mat3 frame=mat3(right,up*rotationCS.z+front*rotationCS.w,front*rotationCS.z-up*rotationCS.w);
  site=origin.xyz+frame*(position*extent.xyz);
  slope=frame*normal;
  base=paint.rgb*paint.rgb;
  tex=uv;
  surface=vec4(origin.w,extent.xy,paint.a);
  gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;

function fragmentShader(lighting) {
  return `
varying vec3 site,slope,base;
varying vec2 tex;
varying vec4 surface;
${lighting}
float edgeAt(float width,float x,float aa){return 1.-smoothstep(width-aa,width+aa,abs(x));}
void main(){
  if(surface.w<1. && fract(dot(floor(gl_FragCoord.xy),vec2(.75487766,.56984029)))>surface.w) discard;
  float mode=floor(surface.x+.5);
  vec3 n=normalize(slope);
  if(!gl_FrontFacing)n=-n;
  vec3 colour=base, glow=vec3(0.);
  vec2 q=abs(tex-.5);
  vec2 scale=surface.yz;
  vec2 metric=tex*scale;
  vec2 aa=clamp(fwidth(metric),vec2(.001),vec2(.18));
  float rim=max(q.x,q.y);
  if(mode==${finish.rail}.){
    // Cutout balusters avoid hundreds of separate rods per frontage.
    float spacing=scale.x/max(3.,floor(scale.x/.14));
    float bar=abs(fract(metric.x/spacing+.5)-.5)*spacing;
    float height=min(tex.y,1.-tex.y)*scale.y;
    float cap=min(tex.x,1.-tex.x)*scale.x;
    float ring=abs(length(vec2(bar,metric.y-scale.y*.71))-.054);
    float threshold=min(.042,.013+.18*aa.x);
    if(cap>.033 && bar>threshold && height>.043 && abs(height-.16)>.014 && ring>.009)discard;
    colour*=.74+.49*tex.y;
  }else if(mode==${finish.louvre}.){
    float inlay=step(.045,min((.5-q.x)*scale.x,(.5-q.y)*scale.y));
    float slat=fract(metric.y*12.);
    colour*=mix(.67,1.,inlay)*(1.+inlay*(slat-.5)*.8*(1.-smoothstep(.02,.10,aa.y)));
    colour*=1.-.52*smoothstep(.43,.5,q.x);
  }else if(mode==${finish.awning}.){
    float stripe=step(.5,fract(tex.x*floor(scale.x*1.72)+.25));
    colour=mix(colour,vec3(.92,.82,.59),stripe);
    colour*=.78+.22*smoothstep(.0,.13,tex.y);
  }else if(mode==${finish.solar}.){
    vec2 grid=abs(fract(tex*vec2(12.,6.)+.5)-.5);
    float line=1.-smoothstep(.012,.036,min(grid.x,grid.y));
    colour+=vec3(.05,.085,.126)*tex.y+line*.11;
    if(rim>.478)colour=vec3(.43,.45,.46);
  }else if(mode==${finish.glass}.){
    float bars=max(edgeAt(.018,tex.x-.5,.012),edgeAt(.014,tex.y-.64,.012));
    colour+=vec3(.07,.13,.18)*tex.y;
    colour=mix(colour,vec3(.74,.67,.53),max(bars,smoothstep(.455,.47,rim)));
    glow=vec3(1.38,.68,.22)*step(.53,fract(base.r*170.))*(1.-bars);
  }else if(mode==${finish.fan}.){
    vec2 p=tex-.5;
    float r=length(p);
    if(r<.422)colour*=.19+.23*step(.5,fract(r*20.))+.16*cos(atan(p.y,p.x)*6.+r*7.);
    if(r<.071)colour=vec3(.23);
  }else if(mode==${finish.lamp}.){
    glow=vec3(3.2,.26,.055);
  }else if(mode==${finish.coping}.){
    colour*=.86+.14*smoothstep(.0,.08,fract(metric.x*3.1));
  }else if(mode==${finish.planter}.){
    // Trailing leaves and clusters of geraniums along the planter lip.
    vec2 p=tex*vec2(14.,5.);
    p.y+=.39*sin(2.4*p.x);
    float seed=fract(dot(floor(p),vec2(.4523,.6897)));
    float rad=length(fract(p)-.5);
    if(rad>.62 || (tex.y>.65 && seed<.46))discard;
    colour=mix(colour,vec3(.045,.22,.038),step(.35,seed));
    colour*=.65+.65*seed;
  }else if(mode==${finish.brick}.){
    vec2 p=metric*vec2(4.,12.);
    p.x+=.5*mod(floor(p.y),2.);
    colour*=.78+.34*fract(dot(floor(p),vec2(.23,.71)));
    if(fract(p.y)<.085 || fract(p.x)<.035)colour*=1.33;
  }
  gl_FragColor=vec4(illuminate(site,n,colour,glow),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
}

// A single pass of local contact shadows. No shadow map or per-house lights.
const contactShader = `
varying vec2 tex;
varying vec4 surface;
void main(){
  float edge=smoothstep(.35,.5,abs(tex.x-.5));
  float falloff=tex.y*tex.y*(1.-edge)*surface.w;
  gl_FragColor=vec4(.048,.029,.022,falloff*.52);
}`;
const stride = 16;
function batch(parent, template, capacity, material) {
  const geo = new T.InstancedBufferGeometry();
  geo.index = template.index;
  for (const [name, attr] of Object.entries(template.attributes)) geo.setAttribute(name, attr);
  const buffer = new T.InstancedInterleavedBuffer(new Float32Array(stride * capacity), stride).setUsage(
    T.DynamicDrawUsage,
  );
  for (const [i, name] of ['origin', 'extent', 'rotationCS', 'paint'].entries())
    geo.setAttribute(name, new T.InterleavedBufferAttribute(buffer, 4, i * 4));
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -2;
  geo.instanceCount = 0;
  parent.add(mesh);
  return {
    buffer,
    geo,
    capacity,
    count: 0,
    mesh,
    upload() {
      geo.instanceCount = this.count;
      mesh.visible = this.count > 0;
      if (!this.count) return;
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, this.count * stride);
      buffer.needsUpdate = true;
    },
  };
}

export function detailBatches(uniforms, lighting) {
  const group = new T.Group();
  group.name = 'Living Architecture';
  const material = new T.ShaderMaterial({uniforms, vertexShader, fragmentShader: fragmentShader(lighting)});
  const panels = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: material.fragmentShader,
    side: T.DoubleSide,
  });
  const solid = batch(group, new T.BoxGeometry(), 3800, material);
  const sheet = batch(group, new T.PlaneGeometry(), 1700, panels);
  const round = batch(group, new T.CylinderGeometry(0.5, 0.46, 1, 8), 320, material);
  const shadow = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: contactShader,
    transparent: true,
    depthWrite: false,
  });
  const contact = batch(group, new T.PlaneGeometry(), 610, shadow);
  const batches = [solid, sheet, round, contact];
  const drains = {data: new Float32Array(512 * 3), count: 0, version: 0};
  function drip(x, y, z) {
    if (fade < 0.8 || drains.count * 3 >= drains.data.length) return;
    const i = drains.count++ * 3;
    drains.data[i] = ox + c * x + s * z;
    drains.data[i + 1] = oy + y;
    drains.data[i + 2] = oz - s * x + c * z;
  }
  let ox, oy, oz, c, s, fade;
  // X goes along a wall, Y is up, and positive Z projects out from it.
  function frame(x, y, z, cos, sin, amount = 1) {
    ox = x;
    oy = y;
    oz = z;
    c = cos;
    s = sin;
    fade = amount;
  }
  function put(b, x, y, z, w, h, d, colour, kind = 0, pitch = 0, turn = 0) {
    if (b.count >= b.capacity) return;
    const a = b.buffer.array,
      i = b.count++ * stride;
    a[i] = ox + c * x + s * z;
    a[i + 1] = oy + y;
    a[i + 2] = oz - s * x + c * z;
    a[i + 3] = kind;
    a[i + 4] = w;
    a[i + 5] = h;
    a[i + 6] = d;
    const ct = Math.cos(turn),
      st = Math.sin(turn);
    a[i + 8] = c * ct - s * st;
    a[i + 9] = s * ct + c * st;
    a[i + 10] = Math.cos(pitch);
    a[i + 11] = Math.sin(pitch);
    a[i + 12] = (colour >>> 16) / 255;
    a[i + 13] = ((colour >> 8) & 255) / 255;
    a[i + 14] = (colour & 255) / 255;
    a[i + 15] = fade;
  }
  return {
    group,
    frame,
    batches,
    drip,
    drains,
    box: put.bind(null, solid),
    shadow: (x, y, w, h) => put(contact, x, y - h / 2, 0.016, w, h, 1, 0),
    panel: (x, y, z, w, h, colour, kind, pitch = 0, turn = 0) =>
      put(sheet, x, y, z, w, h, 1, colour, kind, pitch, turn),
    pot: (x, y, z, d, h, colour) => put(round, x, y, z, d, h, d, colour),
    reset() {
      drains.version++;
      drains.count = 0;
      for (const b of batches) b.count = 0;
    },
    upload() {
      for (const b of batches) b.upload();
    },
    dispose() {
      for (const b of batches) b.geo.dispose();
      material.dispose();
      panels.dispose();
      shadow.dispose();
      group.removeFromParent();
    },
  };
}
