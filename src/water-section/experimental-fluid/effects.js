// XY visual fields follow the actual liquid, not authored basin IDs or an XZ
// height map. Foam, turbidity and spray are cosmetic: never create liquid.
export const FLUID_EFFECT_DEFAULTS=Object.freeze({foamDecay:.8,sedimentDecay:.14,wetDecay:.065,foamThreshold:.75,foamGain:1.6,impactSpeed:1.4,particleLimit:320,sprayRate:18,sedimentGain:2});
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
export class FluidEffects {
  constructor(domain,settings={}){
    this.domain=domain;this.settings={...FLUID_EFFECT_DEFAULTS,...settings};
    const {nx,ny}=domain.fluid;this.nx=nx;this.ny=ny;this.n=nx*ny;
    for(const k of ['mass','vx','vy','foam','sediment','wet','scratch','interface'])this[k]=new Float32Array(this.n);
    this.spray=[];this.serial=0;this.carry=0;this.lastTerrain=domain.terrainVersion;this.rebuild();
  }
  index(x,y){const i=Math.floor(x),j=Math.floor(y);return i>=0&&j>=0&&i<this.nx&&j<this.ny?j*this.nx+i:-1;}
  rebuild(){const {fluid:f}=this.domain,{mass,vx,vy}=this;mass.fill(0);vx.fill(0);vy.fill(0);
    for(const p of f.particles){const k=this.index(p.x,p.y);if(k<0)continue;mass[k]++;vx[k]+=p.vx;vy[k]+=p.vy;}
    for(let k=0;k<this.n;k++)if(mass[k]){vx[k]/=mass[k];vy[k]/=mass[k];}
  }
  sampleField(field,x,y){const i=Math.floor(x-.5),j=Math.floor(y-.5),u=x-.5-i,v=y-.5-j;let sum=0,w=0;
    for(let b=0;b<2;b++)for(let a=0;a<2;a++){const k=this.index(i+a,j+b),q=(a?u:1-u)*(b?v:1-v);if(k>=0&&this.mass[k]>0){sum+=field[k]*q;w+=q;}}
    return w?sum/w:0;
  }
  sample(x,y){return {foam:this.sampleField(this.foam,x,y),sediment:this.sampleField(this.sediment,x,y),vx:this.sampleField(this.vx,x,y),vy:this.sampleField(this.vy,x,y)};}
  deposit(x,y,radius,amount=1,field='foam'){
    if(!['foam','sediment'].includes(field)||![x,y,radius,amount].every(Number.isFinite)||radius<=0||amount<0)throw Error('Invalid visual deposit');
    for(let j=Math.max(0,Math.floor(y-radius));j<Math.min(this.ny,Math.ceil(y+radius));j++)for(let i=Math.max(0,Math.floor(x-radius));i<Math.min(this.nx,Math.ceil(x+radius));i++){const k=j*this.nx+i,d=Math.hypot(i+.5-x,j+.5-y)/radius;if(d<1&&this.mass[k])this[field][k]=clamp(this[field][k]+amount*(1-d));}
  }
  advect(field,dt,decay){const f=this.domain.fluid;for(let k=0;k<this.n;k++){if(!this.mass[k]||f.solid[k]){this.scratch[k]=0;continue;}const x=k%this.nx+.5,y=Math.floor(k/this.nx)+.5;const dx=this.vx[k]*dt,dy=this.vy[k]*dt;let sx=x,sy=y;const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)*2));for(let i=1;i<=n;i++){const a=x-dx*i/n,b=y-dy*i/n;if(f.blocked(a,b))break;sx=a;sy=b;}this.scratch[k]=clamp(this.sampleField(field,sx,sy)*Math.exp(-decay*dt));}field.set(this.scratch);}
  step(dt){if(!Number.isFinite(dt)||dt<=0||dt>.1)throw Error('Invalid effects dt');const f=this.domain.fluid,s=this.settings,N=this.nx;this.rebuild();this.advect(this.foam,dt,s.foamDecay);this.advect(this.sediment,dt,s.sedimentDecay);this.interface.fill(0);const candidates=[];let total=0;
    for(let k=0;k<this.n;k++){const x=k%N,y=Math.floor(k/N),m=this.mass[k];this.wet[k]=Math.max(0,this.wet[k]-s.wetDecay*dt);if(!m||f.solid[k])continue;let air=0,wall=0,shear=0,normalX=0,normalY=0;for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){const j=this.index(x+dx,y+dy);if(j<0||f.solid[j]){wall++;if(j>=0)this.wet[j]=1;}else if(!this.mass[j]){air++;normalX+=dx;normalY+=dy;}else shear=Math.max(shear,Math.hypot(this.vx[k]-this.vx[j],this.vy[k]-this.vy[j])*f.cell);}
      this.wet[k]=1;const speed=Math.hypot(this.vx[k],this.vy[k])*f.cell;if(wall&&speed>.4)this.sediment[k]=clamp(this.sediment[k]+dt*s.sedimentGain*Math.min(1,speed*.2));if(!air)continue;this.interface[k]=1;const energy=clamp((shear+.35*speed-s.foamThreshold)*s.foamGain);this.foam[k]=clamp(this.foam[k]+energy*dt);if(wall&&speed>s.impactSpeed&&energy>.1){const strength=energy*Math.min(2,speed/s.impactSpeed);candidates.push({k,x:x+.5,y:y+.5,normalX,normalY,strength});total+=strength;}}
    this.carry=Math.min(s.particleLimit,this.carry+Math.min(s.sprayRate,total)*dt);while(this.carry>=1&&candidates.length&&this.spray.length<s.particleLimit){this.carry--;const a=candidates[this.serial++%candidates.length],n=Math.hypot(a.normalX,a.normalY)||1,jitter=Math.sin(this.serial*12.9898),kick=(2+2*a.strength)/f.cell;this.spray.push({x:a.x,y:a.y,vx:this.vx[a.k]*.4+a.normalX/n*kick+jitter,vy:this.vy[a.k]*.3+a.normalY/n*kick-2,life:.45+.2*Math.abs(jitter),z:(Math.sin(this.serial*4.57)*.48)*f.thickness});}
    for(let i=this.spray.length-1;i>=0;i--){const p=this.spray[i];p.life-=dt;p.vy+=f.gravity*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;const k=this.index(p.x,p.y);if(p.life<=0||k<0||f.blocked(p.x,p.y)||(this.mass[k]&&p.vy>0)){if(k>=0&&this.mass[k])this.foam[k]=clamp(this.foam[k]+.12);this.spray.splice(i,1);}}
  }
}
