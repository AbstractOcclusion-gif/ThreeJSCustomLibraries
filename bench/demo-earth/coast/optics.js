import {JERLOV} from '../../../src/water/jerlov.js';
import {MAX_DEPTH} from './shelf.js';

// Both the baked bay and World use one optical model. The two projections
// supply different UV transforms and normal fields to the refracted ray.
export const shelfGLSL = `
uniform sampler2D shoalMap;
uniform float waterClarity;
const float shelfLimit=${MAX_DEPTH.toFixed(1)};
vec3 bedColour(vec2 p,vec4 m,float grain){
 float sand=smoothstep(.23,.71,m.g+.35*(grain-.5)+.11*(m.b-.5));
 vec3 base=mix(vec3(.091,.084,.063),vec3(.63,.48,.29),sand);
 float grass=(1.-smoothstep(.24,.53,m.g+.35*(grain-.5)))*smoothstep(.42,.64,grain);
 base=mix(base,vec3(.035,.076,.031),grass*.76);
 float relief=clamp(.49+.85*m.b+.35*(grain-.5),.4,1.25);
 return base*relief;
}
vec3 shelfLight(vec3 floorLight,float depth,float down){
 float path=depth*(1.06+1./max(.56,down))/waterClarity;
 vec3 trans=exp(-vec3(${JERLOV['Open ocean II'].extinction.join(',')})*path);
 vec3 volume=mix(vec3(.008,.066,.136),vec3(.009,.17,.164),exp(-depth*.096));
 return mix(volume,floorLight,trans);
}
vec3 washSand(vec3 base,vec3 wash,float beach){
 base*=1.-beach*wash.z*.37;
 base=mix(base,base*vec3(.57,.84,.92)+vec3(.021,.055,.061),wash.x*beach);
 return mix(base,vec3(.75,.82,.78),wash.y*beach);
}
`;

// Called inside seaSurface, after the normal spectrum has been filtered.
// Distance and optical thickness use metres even on the spherical renderer.
export const liveShelfGLSL = `
${shelfGLSL}
uniform vec2 shelfTile; // inverse span and blend
uniform bool showBed;
vec2 bedUV(vec2 q){return (clamp(q,0.,1.)*128.+.5)/129.;}
vec2 shorePoint(vec3 rel){
 return fogEye+1000.*vec2(dot(rel,fogAxis),dot(rel,fogSouth));
}
float shelfGrain(vec2 p,float pixel){
 float grain=.5;
 if(pixel<4.)grain=mix(.5,bankNoise(p*.047)*.66+.34*bankNoise(p*.35),1.-smoothstep(.7,4.,pixel));
 return grain;
}
vec3 shelfBody(vec3 body,vec3 ray,vec3 up,vec3 n,vec3 rel,float pixel){
 float weight=shelfTile.y*(1.-smoothstep(.95,2.5,length(rel)));
 weight*=1.-smoothstep(165.,277.,bankMetres);
 if(weight<=.001||bankMetres< -6.)return body;
 vec4 m=textureLod(shoalMap,bedUV(tile),0.);
 if(m.r<=.001||m.r>.83)return body;
 vec3 through=refract(ray,n,.7519);
 float down=max(.56,-dot(up,through));
 vec2 offset=vec2(dot(through,franceEast),dot(through,franceSouth))*m.r*shelfLimit/down;
 vec4 q=textureLod(shoalMap,bedUV(tile+offset*shelfTile.x),0.);
 if(q.r>.001)m=q;
 float depth=max(.12,m.r*shelfLimit);
 vec2 p=shorePoint(rel)+offset;
 vec3 floorLight=bedColour(p,m,shelfGrain(p,pixel));
 float focus=1.-smoothstep(.012,.145,abs(dot(n-up,fogAxis+fogSouth)));
 floorLight*=1.+.25*focus*exp(-depth*.2);
 return mix(body,shelfLight(floorLight,depth,down),weight*(1.-smoothstep(17.,34.,depth)));
}
`;
