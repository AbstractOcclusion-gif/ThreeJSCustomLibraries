import * as T from 'three';
import {PAINT} from './road-surface.js';

// Tiled, fixed-seed aggregate. Each octave samples this single mip chain.
// Red is chip brightness, green and blue perturb the surface normal.
function aggregate() {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 814;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed >>> 24;
  }
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = noise();
    pixels[i + 1] = noise();
    pixels[i + 2] = noise();
    pixels[i + 3] = 255;
  }
  const grain = new T.DataTexture(pixels, size, size);
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.minFilter = T.LinearMipmapLinearFilter;
  grain.magFilter = T.LinearFilter;
  grain.generateMipmaps = true;
  grain.needsUpdate = true;
  return grain;
}
const vertexShader = `
attribute vec4 roadCoord;
attribute float curb;
varying vec4 lane;
varying vec3 site,slope;
varying float stone;
void main(){
 lane=roadCoord;
 site=position;
 // Let the terrain paint take over ahead of the rotating index window.
 site.y-=smoothstep(80.,101.,distance(cameraPosition,position))*.82;
 slope=normal;
 stone=curb;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`;
const fragmentShader = (lighting) => `
uniform sampler2D chips;
uniform float rainfall;
uniform vec4 lamps;
uniform float beamPower;
uniform vec3 crossings;
varying vec4 lane;
varying vec3 site,slope;
varying float stone;
${lighting}
float stripe(float d,float halfWidth,float aa){
 return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(d));
}
void main(){
 vec2 uv=lane.xy;
 float along=lane.y;
 float across=abs(lane.x);
 float edge=lane.z-across;
 float dist=distance(cameraPosition,site);
 float pixel=max(.004,fwidth(lane.x));
 float stretch=max(.01,fwidth(lane.y));
 vec3 chip=texture2D(chips,uv*.32).rgb-.5;
 float grit=texture2D(chips,site.xz*.045).r-.5;
 float mottle=texture2D(chips,uv*vec2(.004,.0016)).g-.5;
 float wear=texture2D(chips,site.xz*.012).b-.5;
 float closeUp=1.-smoothstep(25.,57.,dist);
 vec3 base;
 float wet=clamp(rainfall+wetAt(site.xz),0.,1.);
 if(stone>.5){
   float outside=-edge;
   float kerb=1.-smoothstep(.225-pixel,.225+pixel,outside);
   float course=mix(.47,1.12,step(.225,outside));
   float joint=min(abs(fract(along/course+.5)-.5)*course,
              min(abs(outside-.225),abs(outside-.55)));
   float seams=stripe(joint,.009,max(pixel,stretch*.35))*closeUp;
   float block=fract(floor(along/course)*.618+step(.55,outside)*.31);
   base=mix(vec3(.245,.211,.17),vec3(.39,.363,.315),kerb);
   base*=.91+.14*block+.21*grit+.31*chip.x-.45*seams;
   base*=.52+.48*smoothstep(.00,.09,outside);
 }else{
   // Repeated distances are arc lengths in metres, independent of bends.
   float track=abs(abs(across-lane.z*.5)-min(.74,lane.z*.28));
   float polish=(1.-smoothstep(.02,.31,track))*(.6+.5*mottle);
   float gutter=1.-smoothstep(.12,.22,edge);
   float seam=stripe(edge-.17,.011,pixel);
   float repair=stripe(lane.x+.36,.49,pixel)*stripe(mod(along+13.,47.)-6.,1.04,stretch);
   float crack=stripe(edge-.51-.038*grit-.12*mottle,.009,pixel)*smoothstep(.04,.3,mottle);
   float shade=.95+.44*chip.x+.22*grit+.20*mottle+.14*wear-.13*polish-.2*repair;
   base=vec3(.122,.129,.135)*shade;
   base=mix(base,vec3(.203,.19,.161)*shade,gutter);
   base*=1.-closeUp*(.32*seam+.67*crack);
   // Dark grate in the channel, with narrow transverse slots.
   float grate=gutter*stripe(mod(along+step(0.,lane.x)*8.,23.)-2.,.32,stretch);
   base*=1.-closeUp*grate*(.55+.24*cos(112.*along));
   float dash=stripe(mod(along+2.,${PAINT.dash[1].toFixed(1)})-3.,${(PAINT.dash[0] / 2).toFixed(2)},stretch);
   float line=max(stripe(lane.x,.068,pixel)*dash,stripe(edge-.32,.052,pixel));
   float ink=line*lane.w*(1.-smoothstep(.075,.26,pixel))*(.82+.24*chip.x+.23*wear);
   vec3 gap=abs(vec3(along)-crossings);
   float walk=stripe(min(gap.x,min(gap.y,gap.z)),1.62,stretch);
   float zebra=stripe(fract(lane.x+.5)-.5,.245,pixel)*smoothstep(.1,.4,edge);
   ink=mix(ink,zebra*.92,walk*step(.01,lane.w));
   base=mix(base,vec3(.68,.655,.566),ink);
   base*=1.-wet*(.21+.21*gutter+.11*polish+.12*mottle);
 }
 vec3 n=normalize(slope+vec3(chip.g,0.,chip.b)*.085*closeUp);
 vec3 colour=illuminate(site,n,base,vec3(0.));
 // Twin dipped beams on the local road mesh only. No extra light or shadow pass.
 if(beamPower>0.){
   vec2 delta=site.xz-lamps.xy;
   float ahead=dot(delta,lamps.zw);
   float across=abs(dot(delta,vec2(lamps.w,-lamps.z)));
   float spread=.74+.175*max(0.,ahead);
   float cone=1.-smoothstep(spread*.29,spread,abs(across-.52));
   float reach=smoothstep(1.7,3.8,ahead)*(1.-smoothstep(6.,38.,ahead));
   colour+=base*vec3(1.,.86,.59)*beamPower*reach*cone*1.35;
 }
 if(wet>.01 && stone<.5){
   vec3 V=normalize(cameraPosition-site);
   vec3 R=reflect(-V,n);
   float gloss=pow(1.-clamp(dot(n,V),0.,1.),4.);
   float film=wet*smoothstep(-.5,.38,mottle+.36*wear+.27);
   colour+=film*gloss*mix(vec3(.015,.021,.038),vec3(.16,.19,.235),flightLight.w);
 }
 gl_FragColor=vec4(colour,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;

export function showRoad(layer, scene, {shared, illumination}, walks = [-20, -20, -20]) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(layer.positions.flat(), 3));
  const coords = new T.InterleavedBuffer(Float32Array.from(layer.coordinates), 5);
  geometry.setAttribute('roadCoord', new T.InterleavedBufferAttribute(coords, 4, 0));
  geometry.setAttribute('curb', new T.InterleavedBufferAttribute(coords, 1, 4));
  const full = (layer.positions.length > 65535 ? Uint32Array : Uint16Array).from(layer.indices);
  const index = new T.BufferAttribute(full.slice(), 1).setUsage(T.DynamicDrawUsage);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const chips = {value: aggregate()},
    rainfall = {value: 0};
  const material = new T.ShaderMaterial({
    uniforms: {
      ...shared,
      chips,
      rainfall,
      lamps: {value: new T.Vector4()},
      beamPower: {value: 0},
      crossings: {value: new T.Vector3(...walks)},
    },
    vertexShader,
    fragmentShader: fragmentShader(illumination),
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Living Roads';
  mesh.renderOrder = -4;
  scene.add(mesh);
  const focus = new T.Vector3(Infinity, 0, 0);
  return {
    mesh,
    update(position, rain, nose, power = 0) {
      material.uniforms.beamPower.value = power;
      if (power) material.uniforms.lamps.value.set(position.x, position.z, nose.x, nose.z);
      rainfall.value = rain;
      if (focus.distanceToSquared(position) < 10 ** 2) return;
      focus.copy(position);
      let count = 0;
      for (const s of layer.sections) {
        if ((s.x - position.x) ** 2 + (s.z - position.z) ** 2 > 122 ** 2) continue;
        for (let i = 0; i < s.count; i++) index.array[count++] = full[s.offset + i];
      }
      index.clearUpdateRanges();
      index.addUpdateRange(0, count);
      index.needsUpdate = true;
      geometry.setDrawRange(0, count);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      chips.value.dispose();
    },
  };
}
