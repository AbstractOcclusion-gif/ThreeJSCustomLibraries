import {Vector4} from 'three';
import {createFluid, WIDTH, HEIGHT} from './fluid.js';
import {yearPair, YEAR_LAYERS, YEAR_SIDE, YEAR_ROWS} from './year.js';
import {FORMATIONS} from './formations.js';

const clamp=x=>Math.min(1,Math.max(0,x));
const ramp=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};

// Archive cloud fractions are a moisture *proxy* for the synthetic year.
// Resample only the upper strip of each template, once at tour startup.
export function moistureSeeds(data,first) {
  return Array.from({length:YEAR_LAYERS},(_,layer)=>
    Float32Array.from({length:WIDTH*HEIGHT},(_,i)=>{
      const x=Math.floor((i%WIDTH+.5)*YEAR_SIDE/WIDTH);
      const y=Math.round((Math.floor(i/WIDTH)+.5)*(YEAR_ROWS-1)/HEIGHT);
      const k=4*((first+layer)*YEAR_SIDE*YEAR_SIDE+y*YEAR_SIDE+x);
      return .29+.64*(.7*data[k]+.3*data[k+1])/255;
    }));
}
export function yearFlow(data,first) {
  return seasonalFluid(moistureSeeds(data,first));
}
export function seasonalFluid(seasons,wind) {
  const pair=new Vector4();
  return createFluid((seed,day)=>{
    const {x,y,z}=yearPair(pair,0,day),a=seasons[x],b=seasons[y];
    for(let i=0;i<seed.length;i++)seed[i]=a[i]+(b[i]-a[i])*z;
  },wind);
}

// Keep in sync with yearCloud. Local cumulus and the orbit shader share
// these column fractions, while fine structure stays in the renderer.
export function combineColumn(cover,[water,lift]) {
  const rise=lift-.5;
  cover[0]=clamp(.51*cover[0]+.82*water+.32*rise-.08);
  cover[1]=clamp(.72*cover[1]+.32*water+.25*rise-.03);
  cover[2]=clamp(cover[2]+.22*rise);
  return cover;
}

// Smoothly interpolate the existing Flyby organisation and base height
// instead of switching the ranked density tile at a weather threshold.
const profiles=[
  ['Fair','mixed',.58], ['Streets','streets',.37], ['Open cells','open',.21],
  ['Closed cells','closed',.08], ['Stratus','sea',-.09], ['Towers','mixed',.02],
];
export function cloudProfile(year,lift,u) {
  const [low,mid]=year.cover;
  const cells=ramp(.23,.52,low), closed=ramp(.42,.68,low);
  const sheet=ramp(.65,.94,low), convective=ramp(.56,.85,lift)*cells;
  const lane=ramp(.09,.32,low);
  const weights=[(1-lane)*(1-cells),lane*(1-cells),cells*(1-closed),
    closed*(1-sheet),sheet].map(x=>x*(1-convective));
  weights.push(convective);
  const shape=u.formation.value.setScalar(0);
  let base=0;
  profiles.forEach(([,key,km],i)=>{
    const [a,b,c,d]=FORMATIONS[key],w=weights[i];
    shape.x+=a*w;shape.y+=b*w;shape.z+=c*w;shape.w+=d*w;
    base+=km*w;
  });
  u.meteo.value=false;
  u.formationFrame.value.set(.8,.6,.36*weights[4],1/(1+shape.w));
  u.cloudLift.value=base;
  year.rain=ramp(.64,.94,low)*ramp(.3,.72,mid)*ramp(.54,.78,lift);
  year.gloom=.44*sheet+.34*year.rain;
  year.profile=year.rain>.35?'Rain front':profiles[weights.indexOf(Math.max(...weights))][0];
}
