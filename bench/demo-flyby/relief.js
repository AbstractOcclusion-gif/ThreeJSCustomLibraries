import {loadPacked} from './coast.js';

// Mirrors scripts/bake-flyby-relief.py. Each coarser ring is on this same
// lattice. Keep the two channels independent for testing at a fixed camera.
const STEP = 1.5,
  WIDTH = 3335,
  HEIGHT = 2668,
  AREA = WIDTH * HEIGHT;
export const reliefBounds = {minX: -2001, minZ: -1000.5, maxX: 3000, maxZ: 3000};
function index(x, z) {
  const i = Math.round(x / STEP) + 1334,
    j = Math.round(z / STEP) + 667;
  return i < 0 || j < 0 || i >= WIDTH || j >= HEIGHT ? -1 : i + j * WIDTH;
}
export function decodeRelief(buffer) {
  if (buffer.byteLength !== AREA * 2) throw Error('Invalid Collioure relief');
  const hills = new Int8Array(buffer, 0, AREA),
    benches = new Int8Array(buffer, AREA);
  const faces = {value: true};
  let hill = true,
    terrace = true;
  return {
    faces,
    version: 0,
    set(terrainOn, terraceOn, facesOn) {
      faces.value = facesOn;
      if (hill === terrainOn && terrace === terraceOn) return;
      hill = terrainOn;
      terrace = terraceOn;
      this.version++;
    },
    active(x, z) {
      return (hill || terrace) && index(x, z) >= 0;
    },
    // Called at clipmap vertices only. Dampen sub-grid features at distance.
    offset(x, z, cell) {
      if (cell >= 12 || !(hill || terrace)) return 0;
      const k = index(x, z);
      if (k < 0) return 0;
      return (
        (hill ? hills[k] * 0.05 * (cell <= STEP ? 1 : cell <= 3 ? 0.7 : 0.27) : 0) +
        (terrace ? (benches[k] >> 2) * 0.04 * (cell <= STEP ? 1 : cell <= 3 ? 0.25 : 0) : 0)
      );
    },
    steep(x, z) {
      const k = index(x, z);
      return terrace && k >= 0 && (benches[k] & 3) >= 2;
    },
    tint(x, z, paint, color) {
      const k = index(x, z);
      color.r = k < 0 ? 0 : (benches[k] & 3) / 3;
    },
  };
}

export async function loadRelief() {
  return decodeRelief(await loadPacked(new URL('./assets/relief.gz', import.meta.url)));
}

// Confidence is derived from local slope contrast in mapped vineyard
// parcels. Stone and seams are inferred shading, not surveyed masonry.
export const stoneGLSL = `
varying float riser;
uniform bool stoneFaces;
vec3 stoneSurface(vec3 base, vec3 p, vec3 n, float footprint){
 float weight=smoothstep(.18,.79,riser)*(1.-smoothstep(42.,117.,groundRange));
 if(!stoneFaces || weight<.01)return base;
 float steep=1.-smoothstep(.77,.97,n.y);
 vec3 rock=vec3(.143,.118,.098);
 float closeUp=1.-smoothstep(.035,.17,footprint);
 if(closeUp>0.){
   float jitter=valueNoise(p*6.);
   float seam=p.y*7.4+valueNoise(p*.85)*1.6+.68*jitter;
   vec2 along=abs(n.x)>abs(n.z)?p.zx:p.xz;
   vec2 block=vec2(along.x*2.9+.67*jitter+hash12(vec2(floor(seam),8.))*4.,seam);
   vec2 edge=abs(fract(block)-.5);
   float joint=smoothstep(.40,.50,max(edge.x,edge.y));
   float grain=hash12(floor(block));
   rock*=1.+closeUp*(.69*(grain-.5)-.55*joint);
 }
 return mix(base,rock,weight*(.34+.44*steep));
}`;
