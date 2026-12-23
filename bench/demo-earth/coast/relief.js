import {DataTexture, LinearFilter, LinearMipmapLinearFilter} from 'three';
import {BAY, SOUTH} from '../../demo-flyby/coast.js';
import {BANK_GLSL} from '../../../src/water/ocean/bank.js';
import {JERLOV} from '../../../src/water/jerlov.js';

const side = 1024;
const field = `
uniform sampler2D shoalMap;
uniform float waterView,waterClarity;
vec3 bedColour(vec2 p,vec4 m,float grain){
 float sand=smoothstep(.23,.71,m.g+.35*(m.b-.5)+.11*(grain-.5));
 vec3 base=mix(vec3(.091,.084,.063),vec3(.63,.48,.29),sand);
 float grass=(1.-smoothstep(.24,.53,m.g))*(1.-smoothstep(.42,.64,grain));
 base=mix(base,vec3(.034,.083,.05),grass*.76);
 float relief=clamp(.49+.85*m.b+.27*(grain-.5),.4,1.25);
 return base*relief;
}`;
const extinction = JERLOV['Open ocean II'].extinction;
const transmission = `
  // Approximate a refracted bottom sample in the existing water pass.
  // Never transmit a dry texel across a quay. Restore deep water at grazing angles.
  vec2 bedUV=detailUV(vWorld.xz);
  float inset=detailWeight(bedUV);
  if(waterView>.5 && inset>0. && range<2500. && bed.x<288.){
    vec4 m=textureLod(shoalMap,bedUV,0.);
    float depth=max(.12,m.r*42.+vWorld.y);
    vec3 through=refract(-V,n,.7519);
    vec2 bottom=vWorld.xz+through.xz*depth/max(.56,-through.y);
    vec4 q=textureLod(shoalMap,detailUV(bottom),0.);
    if(q.r>.001)m=q;
    depth=max(.12,m.r*42.+vWorld.y);
    float path=depth*(1.06+1./max(.56,-through.y))/waterClarity;
    vec3 trans=exp(-vec3(${extinction.join(',')})*path);
    float fineBed=1.-smoothstep(1.,5.,footprint);
    float grain=.5;
    if(fineBed>.01 && depth<19.){
      grain=textureLod(lace,bottom*vec2(.026,.034)+m.bg*.71+c.xy*.04,clamp(log2(max(.05,footprint)*9.),0.,5.)).r;
      grain=mix(.5,grain,fineBed);
    }
    vec3 floorLight=bedColour(bottom,m,grain)*(.21+.74*daylight);
    float focus=1.-smoothstep(.012,.145,abs(a.x*.5+b.y+c.x*.75));
    floorLight*=1.+.25*daylight*focus*fineBed*exp(-depth*.2);
    vec3 volume=mix(vec3(.008,.066,.136),vec3(.009,.17,.164),exp(-depth*.096));
    vec3 below=mix(volume*(.32+.74*daylight),floorLight,trans);
    vec3 shallow=mix(below,reflected*skylight,fresnel);
    float blend=inset*(1.-smoothstep(950.,2500.,range))*(1.-smoothstep(17.,34.,depth));
    col=mix(col,shallow,blend*(1.-.86*breakingSea));
  }
`;

// Preserve the exact waterline, dry land, terrain outside the pack and collision
// height of the moving sea. Only modify fully submerged height samples.
export function carveShelf(base, bytes) {
  if (bytes.length !== 4 * side * side) throw Error('Incorrect coastal relief field');
  return (x, z) => {
    const y = base(x, z);
    if (y >= -0.4) return y;
    const u = (x / BAY + 0.5) * side - 0.5,
      v = ((z - SOUTH) / BAY + 0.5) * side - 0.5;
    if (u < 0 || v < 0 || u >= side - 1 || v >= side - 1) return y;
    const i = Math.floor(u),
      j = Math.floor(v),
      k = 4 * (i + j * side),
      step = side * 4;
    if (!bytes[k] || !bytes[k + 4] || !bytes[k + step] || !bytes[k + step + 4]) return y;
    const row = (a) => bytes[a] + (u - i) * (bytes[a + 4] - bytes[a]);
    const depth = ((row(k) * (1 - v + j) + row(k + step) * (v - j)) * 42) / 255;
    const edge = Math.min(u, v, side - 1 - u, side - 1 - v);
    return y + (-depth - y) * Math.min(1, edge / 62, (-y - 0.4) / 1.6);
  };
}
export function attachShelf(scene, data, bankTime) {
  const map = new DataTexture(data, side, side);
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const mode = {value: 1},
    clarity = {value: 1.55};
  const seen = new Set(),
    rings = [];
  let sea = false;
  scene.traverse(({material: m}) => {
    if (!m?.uniforms?.bayShelf || seen.has(m)) return;
    const land = m.uniforms.terrainMorph;
    const hook = land ? 'if(site.y<=0. && shoreField(site.xz).x>0.)discard;' : 'float spray=.71*crest';
    if (!m.fragmentShader.includes(hook)) return;
    seen.add(m);
    Object.assign(m.uniforms, {shoalMap: {value: map}, waterView: mode, waterClarity: clarity});
    if (land) {
      rings.push(m);
      const sand = 'float urban=smoothstep';
      if (!m.fragmentShader.includes(sand)) throw Error('Missing beach surface');
      m.fragmentShader = m.fragmentShader.replace(
        sand,
        `
        if(waterView>.5&&waterView<1.5&&site.y<1.65&&site.y>=0.&&slope.y>.89){
          vec4 edge=shoreField(site.xz);
          if(edge.x> -8.&&edge.x<=0.){
            float pixel=max(.07,distance(cameraPosition,site)*.0014);
            vec3 wash=bankWash(site.xz,edge.x,routeTime,4.6,pixel);
            float beach=(1.-smoothstep(.52,1.65,site.y))*(1.-smoothstep(1.2,4.,pixel));
            albedo*=1.-beach*wash.z*.37;
            albedo=mix(albedo,albedo*vec3(.57,.84,.92)+vec3(.021,.055,.061),wash.x*beach);
            albedo=mix(albedo,vec3(.75,.82,.78),wash.y*beach);
          }
        }
        ` + sand,
      );
      m.fragmentShader =
        field +
        m.fragmentShader.replace(
          hook,
          `
        if(waterView>2.5 && detailWeight(detailUV(site.xz))>.01){
          vec3 coastPhoto=texture2D(bayPhoto,detailUV(site.xz)).rgb;
          gl_FragColor=vec4(coastPhoto*coastPhoto,1.);
          return;
        }
        if(site.y<=0. && shoreField(site.xz).x>0.){
          if(waterView<1.5 || detailWeight(detailUV(site.xz))<.01)discard;
          vec4 m=texture2D(shoalMap,detailUV(site.xz));
          float grain=channelNoise(site.xz*.19)*.64+.36*channelNoise(site.xz*.67);
          vec3 mineral=bedColour(site.xz,m,grain);
          vec3 normalBed=normalize(cross(dFdx(site),dFdy(site)));
          float shadeBed=.49+.59*max(0.,dot(normalBed,normalize(vec3(.45,.7,.56))));
          float lines=abs(fract(site.y/5.+.5)-.5);
          float contour=1.-smoothstep(.0,.034+fwidth(site.y)*.15,lines);
          vec3 ink=mix(mineral,vec3(.021,.068,.107),smoothstep(0.,38.,-site.y)*.77);
          gl_FragColor=vec4(ink*shadeBed*(1.-.36*contour),1.);
          return;
        }`,
        );
    } else {
      sea = true;
      m.uniforms.bankTime = bankTime;
      m.fragmentShader =
        field +
        BANK_GLSL +
        'uniform float bankTime;\n' +
        m.fragmentShader
          .replace(
            'if(bed.x<=0.)discard;',
            'if(bed.x<=0. || (waterView>1.5 && detailWeight(detailUV(vWorld.xz))>.01))discard;',
          )
          .replace(hook, transmission + hook)
          .replace(
            'col=mix(col,vec3(.80,.96,1.)',
            `
             if(waterView>.5&&waterView<1.5&&bed.x<13.&&range<1400.){
               vec3 wash=bankWash(vWorld.xz,bed.x,bankTime,4.6,footprint);
               foam=max(foam,wash.y*(1.-smoothstep(450.,1400.,range)));
             }
             col=mix(col,vec3(.80,.96,1.)`,
          );
    }
    m.needsUpdate = true;
  });
  if (!sea || !rings.length) throw Error('Coast shader hooks missing');
  return {mode, clarity, dispose: () => map.dispose()};
}
