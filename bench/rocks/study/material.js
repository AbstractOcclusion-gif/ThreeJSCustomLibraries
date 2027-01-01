import {finish,bump} from './optics.js';
import * as T from 'three';
import {finishes} from './shape.js';

// Shared by the colour and shadow passes. Each instance has its own phase,
// edge blend and growth. Scale happens at the root before it enters the scene.
function vertex(shader,lit){
  shader.vertexShader='attribute vec3 parentPosition,parentNormal,stage; varying vec3 vStone,vStage;\n'+shader.vertexShader
    .replace('#include <begin_vertex>',`
      vec3 transformed=mix(parentPosition,position,stage.x);
      vStone=transformed;vStage=stage;`);
  if(lit)shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',
    'vec3 objectNormal=mix(parentNormal,normal,stage.x);');
}
const noise=`
varying vec3 vStone,vStage;
uniform float water,grainScale,relief;
uniform vec3 pigment;
float rnd(vec3 p){
  p=fract(p*vec3(.1031,.103,.0973));p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
// Trilinear value field with analytic partials. Finite screen differences
// of fine noise would give the same slopes to adjacent pairs of pixels.
vec4 fieldAt(vec3 p){
  vec3 i=floor(p),f=fract(p),df=6.*f*(1.-f);f=f*f*(3.-2.*f);
  vec3 x=vec3(1,0,0),y=x.zxy,z=x.yzx;
  vec4 a=vec4(rnd(i),rnd(i+y),rnd(i+z),rnd(i+y+z));
  vec4 b=vec4(rnd(i+x),rnd(i+x+y),rnd(i+x+z),rnd(i+x+y+z));
  vec4 c=mix(a,b,f.x),d=b-a;
  vec2 e=mix(c.xz,c.yw,f.y);
  float gx=mix(mix(d.x,d.y,f.y),mix(d.z,d.w,f.y),f.z);
  return vec4(mix(e.x,e.y,f.z),df*vec3(gx,mix(c.y-c.x,c.w-c.z,f.z),e.y-e.x));
}
float rockNoise(vec3 p){return fieldAt(p).x;}
float band(float x,float w,float blur){return 1.-smoothstep(w,w+blur,abs(x));}
`;
// Coordinates refer to the unscaled rock. All grain is solid in three dimensions.
const setup=`
  vec3 p=vStone+vec3(vStage.y,0.,vStage.y*.63);
  float large=rockNoise(p*3.3);
  vec3 stone=pigment*(.61+large*.78);
  float shine=.81,amount=water,heightRelief=0.,mineral=0.;
  float quality=smoothstep(2.,3.,vStage.z);
  // Two noise scales in the far material. Retain the identity
  // of the largest vein, sediment bed or moss patch before finer noise enters.
  float chips=rockNoise(p*16.);
  float coarse=large*.7+chips*.3;
  float depth=p.y+.21*p.x-.15*p.z+(large-.5)*.084;
  #if KIND == 0
    stone=mix(vec3(.146,.119,.099),vec3(.397,.284,.221),coarse);
    stone+=.14*band(depth-.11,.008,.028);
  #elif KIND == 1
    stone*=.91+.14*sin(82.*(p.y+.18*p.x-.07*p.z+large*.021));
  #elif KIND == 2
    float fissure=p.x-.19*p.y+.4*p.z+.125+(large-.5)*.084;
    float fold=depth+.021*sin(6.*p.x+2.*p.z)-.038+.019*smoothstep(-.003,.003,fissure);
    stone=vec3(.048,.059,.068)*(.51+.84*large);
    stone+=vec3(.41,.37,.31)*(band(fold,.009,.021)+.4*band(fissure,.003,.018));
  #elif KIND == 4
    float traceQuartz=p.x+.27*p.z+.11*sin(8.*p.z+5.*p.y)+.046*sin(17.*p.y+4.*p.x);
    stone+=vec3(.69,.66,.63)*band(traceQuartz+.08,.012,.028);
  #elif KIND == 5
    stone=mix(stone,vec3(.85,.67,.39),smoothstep(.42,.67,coarse));
  #elif KIND == 6
    stone*=.77+.19*cos(61.*(p.y+.071*p.x));
    stone=mix(stone,vec3(.105,.119,.021),band(p.y+.017,.018,.036)*chips);
  #elif KIND == 3
    stone=mix(vec3(.158,.133,.105),vec3(.144,.225,.022),smoothstep(.42,.64,.36*coarse+.32+p.y*.41));
    stone*=.69+large*.65;
  #endif
  stone*=.56+.86*chips;
`;
const detail=`
  // Rotate the finer octaves to mask any common grid direction.
  mat3 turn=mat3(.8,0.,-.6, -.36,.8,-.48, .48,.6,.64);
  vec3 q=turn*p*grainScale;
  vec4 stoneA=fieldAt(q*9.1),stoneB=fieldAt(q*21.),stoneC=fieldAt(q*59.);
  float mid=stoneA.x,chip=stoneB.x,grit=stoneC.x;
  float px=max(length(dFdx(q)),length(dFdy(q)));
  vec4 stoneD=mix(vec4(.5,0.,0.,0.),fieldAt(q*168.),1.-smoothstep(.002,.009,px));
  vec4 stoneE=mix(vec4(.5,0.,0.,0.),fieldAt(turn*q*369.),1.-smoothstep(.0012,.0058,px));
  float dust=stoneD.x,pore=stoneE.x;
  vec3 slope=stoneA.yzw*.15+stoneB.yzw*.14+stoneC.yzw*.13+stoneD.yzw*.21+transpose(turn)*stoneE.yzw*.26;
  float grain=grit*.23+dust*.41+pore*.36;
  float warp=(large-.5)*.084+(mid-.5)*.039+(chip-.5)*.014+(grit-.5)*.006+(dust-.5)*.002;
  float joint=p.y+.21*p.x-.15*p.z+warp;
  float slit=abs(fract((p.x-.61*p.z+.32*p.y+warp*2.35)*2.65+.65)-.5);
  float split=band(slit,.002,.006+px*2.)*smoothstep(.28,.65,mid);
  float cavity=1.-smoothstep(.18,.39,dust*.67+chip*.33);
  vec3 paint=stone;
  heightRelief=0.;
  #if KIND == 0
    // Feldspar, dark mica and milky quartz lenses.
    float mica=smoothstep(.52,.68,grit*.34+dust*.48+pore*.18);
    float quartz=smoothstep(.51,.68,mid*.22+grit*.25+dust*.17+pore*.36);
    float blush=smoothstep(.34,.66,chip*.46+mid*.54);
    paint=mix(vec3(.29,.284,.265),vec3(.52,.249,.174),blush);
    paint=mix(paint,vec3(.69,.65,.585),quartz);
    paint=mix(paint,vec3(.028,.021,.022),mica);
    mineral=band(joint-.11,.006+.012*chip,.005+px);
    paint=mix(paint,vec3(.81,.75,.66),mineral*.73);
    paint*=.36+.44*large+.72*grain;
    shine=.76-.31*quartz-.18*mica;
    heightRelief=.0012*mineral; slope*=1.24;
  #elif KIND == 1
    float layer=p.y+.18*p.x-.07*p.z+warp*.45+.045*sin(p.x*4.+p.z*2.);
    float sweep=rockNoise(vec3(p.x*1.9,layer*38.,p.z*2.1));
    float bed=rockNoise(vec3(p.x*3.,layer*96.,p.z*3.));
    float line=sin(layer*298.+chip*1.4)*.5+.5;
    paint=mix(vec3(.235,.051,.019),vec3(.85,.478,.222),sweep);
    paint=mix(paint,vec3(.88,.636,.37),smoothstep(.63,.71,bed)*.68);
    paint*=(.61+.56*grain+.21*line)*(.67+.55*large);
    heightRelief=.004*sweep+.0005*line+.0007*bed;
    shine=.92;
  #elif KIND == 2
    // A broad, buckled calcite vein with subsidiary seams in a dark host.
    float seam=joint+.021*sin(6.*p.x+2.*p.z)-.038;
    float cut=p.x-.19*p.y+.4*p.z+.125+warp;
    seam+=.019*smoothstep(-.003,.003,cut);
    mineral=band(seam,.008+.014*mid,.003+px);
    mineral=max(mineral,.88*band(seam+.037+warp*.43,.0016,.0015+px));
    mineral=max(mineral,.96*band(cut,.003+.002*chip,.0019+px));
    mineral=max(mineral,.78*band(joint-.124+.24*p.x,.002,.001+px));
    paint=mix(vec3(.024,.031,.042),vec3(.118,.136,.14),.52*mid+.48*large);
    paint*=.42+grain*1.09;
    paint+=.12*smoothstep(.72,.86,grain)*vec3(.9,.85,.75);
    paint=mix(paint,vec3(.85,.784,.641)*(.57+.59*grain),mineral);
    slope*=.54; heightRelief=.0013*mineral;
    shine=.59-.16*mineral;
  #elif KIND == 4
    // Fold in solid coordinates, continuing around both sides of the hull.
    float fold=p.x+.27*p.z+.11*sin(8.*p.z+5.*p.y)+.046*sin(17.*p.y+4.*p.x);
    float seam=fold+.08+.46*warp;
    float foliated=sin(214.*(p.y+.07*p.x+.38*warp));
    float lens=band(seam,.009+.019*mid,.002+px);
    mineral=max(lens,.82*band(seam-.056+.023*sin(14.*p.z),.0025,.001+px));
    mineral=max(mineral,.76*band(fold-.26+.76*warp,.005,.002+px));
    paint=mix(vec3(.016,.019,.027),vec3(.098,.122,.143),coarse);
    paint*=.35+1.23*grain+.105*foliated;
    paint=mix(paint,vec3(.91,.886,.788)*(.46+.72*grain+.19*chip),mineral);
    slope*=.36;shine=.51-.19*mineral;heightRelief=.00069*mineral+.00011*foliated;
  #elif KIND == 5
    float pits=1.-smoothstep(.16,.33,chip*.63+grit*.28+dust*.09);
    float rim=smoothstep(.52,.75,.49*mid+.32*chip+.19*grit);
    paint=mix(vec3(.31,.142,.042),vec3(.88,.592,.244),coarse);
    paint=mix(paint,vec3(.96,.834,.56),rim*.87);
    paint*= (.57+.87*grain)*(1.-.72*pits);
    heightRelief=.0011*rim-.0034*pits;shine=.77+.14*pits-.21*rim;
    slope*=.57+pits;
  #elif KIND == 6
    float bed=p.y+.071*p.x+.24*warp;
    float gap=band(fract(9.71*bed+.5)-.5,.026,.046+px*6.);
    float breakage=band(p.x-.18+.32*p.z+1.2*warp,.004,.012+px);
    float crack=max(gap,breakage);
    float film=band(bed+.017,.016,.029)*smoothstep(.32,.68,.44*mid+.36*chip+.2*grain);
    paint=mix(vec3(.081,.054,.042),vec3(.395,.353,.296),chip);
    paint*=.61+.82*grain+.14*sin(278.*bed);
    paint=mix(paint,vec3(.10,.125,.018)*(.66+grain),film);
    paint*=1.-.78*crack;
    shine=.82-.36*crack+.07*film;heightRelief=.0016*film-.0035*crack;
  #elif KIND == 3
    float lich=large*.36+mid*.25+chip*.21+grit*.12+dust*.06+p.y*.41;
    float moss=smoothstep(.49,.545,lich);
    float rim=band(lich-.51,.009,.014);
    paint=mix(vec3(.066,.06,.044),vec3(.30,.262,.194),mid);
    vec3 grove=mix(vec3(.034,.064,.006),vec3(.296,.377,.034),smoothstep(.32,.68,grain*.71+chip*.29));
    paint=mix(paint,grove,moss);
    paint=mix(paint,vec3(.59,.626,.354),rim*.62);
    float fleck=smoothstep(.65,.72,grit*.44+chip*.23+dust*.33);
    paint=mix(paint,vec3(.76,.433,.056),fleck*.82);
    paint*=.52+.91*grain;
    slope*=1.+moss*.87; heightRelief=.0032*moss+.0006*rim;
    shine=.83+.15*moss;amount*=1.-.78*moss;
  #endif
  paint*=1.-.7*split-.51*cavity;
  heightRelief=(heightRelief-.002*split)*quality*relief;
  stone=mix(stone,paint,quality);shine=mix(.81,shine,quality);
`;
export function materials(environment){
  const water={value:0},relief={value:1},grainScale={value:1};
  const pigment={value:new T.Color(finishes[environment].color)};
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
  depth.onBeforeCompile=s=>vertex(s,false);
  function rock(fine){
    const m=new T.MeshStandardMaterial({roughness:.8});
    m.defines={KIND:finishes[environment].id,COARSE:fine?0:1};
    m.onBeforeCompile=s=>{
      vertex(s,true);
      Object.assign(s.uniforms,{water,relief,grainScale,pigment});
      s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\n'+noise)
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+setup+(fine?detail:'')+finish)
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+(fine?bump:''));
    };
    return m;
  }
  const near=rock(true),far=rock(false);
  return {near,far,depth,water,grainScale,relief,dispose(){near.dispose();far.dispose();depth.dispose()}};
}

// Export the colour calculation without the lighting or view-space normal.
export const mineralPaint={declarations:noise,shading:setup+detail+finish};
