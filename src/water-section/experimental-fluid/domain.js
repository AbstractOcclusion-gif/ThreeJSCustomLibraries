import {FluidParticleIndex} from './particle-index.js';
// Renderer-independent adapter. Fluid coordinates are cell units, y down;
// public world coordinates are metres, y up, matching WorldKit soil.
export const DOMAIN_DEFAULTS=Object.freeze({density:1000,particleRadius:.12,sourceCapacity:6,lightStep:.35,lightMaxSteps:4096});
export class FluidDomain {
  constructor(fluid,{left=0,top=fluid.ny*fluid.cell,settings={}}={}){
    this.fluid=fluid;this.left=left;this.top=top;this.settings={...DOMAIN_DEFAULTS,...settings};this.boundaries=new Map();this.rejectedEdits=0;this.terrainVersion=0;this.particleIndex=new FluidParticleIndex(fluid);
  }
  toGrid(x,y){return [(x-this.left)/this.fluid.cell,(this.top-y)/this.fluid.cell];}
  toWorld(x,y){return [this.left+x*this.fluid.cell,this.top-y*this.fluid.cell];}
  // Validate candidate solid mask before changing the simulation. A caller must
  // commit the authoritative soil edit only if this transaction succeeds.
  setSolid(candidate){const f=this.fluid;if(candidate.length!==f.solid.length)throw Error('Invalid solid mask');const r=this.settings.particleRadius;for(const p of f.particles)for(const [dx,dy] of [[0,0],[r,0],[-r,0],[0,r],[0,-r]]){const x=Math.floor(p.x+dx),y=Math.floor(p.y+dy);if(x<0||y<0||x>=f.nx||y>=f.ny||candidate[y*f.nx+x]){this.rejectedEdits++;return false;}}f.solid.set(candidate);this.terrainVersion++;return true;}
  // Map WorldKit's positive-inside signed soil field to the diagnostic grid.
  // Cell-centre sampling is a first-order boundary approximation, not cut cells.
  syncSoil(soil){const f=this.fluid,mask=new Uint8Array(f.solid.length);for(let y=0;y<f.ny;y++)for(let x=0;x<f.nx;x++){const [wx,wy]=this.toWorld(x+.5,y+.5);mask[y*f.nx+x]=x===0||y===0||x===f.nx-1||y===f.ny-1||soil.valueAt(wx,wy)>0?1:0;}return this.setSolid(mask);}
  digGrid(x,y,r){const n=this.fluid.dig(x,y,r);if(n)this.terrainVersion++;return n;}
  fillGrid(x,y,r){const f=this.fluid,mask=f.solid.slice();let n=0;for(let j=Math.max(1,Math.floor(y-r));j<=Math.min(f.ny-2,Math.ceil(y+r));j++)for(let i=Math.max(1,Math.floor(x-r));i<=Math.min(f.nx-2,Math.ceil(x+r));i++)if((i+.5-x)**2+(j+.5-y)**2<r*r&&!mask[j*f.nx+i]){mask[j*f.nx+i]=1;n++;}return n===0||this.setSolid(mask);}
  addBoundary({id,kind,x,y,radius,rate,enabled=true}){if(!id||this.boundaries.has(id)||!['source','sink'].includes(kind)||![x,y,radius,rate].every(Number.isFinite)||radius<=0||rate<0)throw Error('Invalid fluid boundary');const b={id,kind,x,y,radius,rate,enabled,carry:0,volume:0,serial:0};this.boundaries.set(id,b);return b;}
  // Under refined rest, an anchor in rock closes the port. A brush
  // radius cannot reach through a partition into the next reservoir.
  portPath(cx,cy,x,y){
    const f=this.fluid;
    if(f.restPolicy!=='refined-rest')return true;
    const dx=x-cx,dy=y-cy,steps=Math.ceil(Math.hypot(dx,dy)*4);
    for(let i=1;i<steps;i++)if(f.blocked(cx+dx*i/steps,cy+dy*i/steps))return false;
    return true;
  }
  applyBoundaries(dt){
    const f=this.fluid,unit=f.unit;
    for(const b of this.boundaries.values()){
      if(!b.enabled){b.carry=0;continue;}
      b.carry+=b.rate*dt/unit;
      // Do not bank missed requests on a dry or obstructed port.
      const quota=Math.floor(b.carry);
      b.carry-=quota;
      if(!quota)continue;
      const [cx,cy]=this.toGrid(b.x,b.y),r=b.radius/f.cell;
      if(f.restPolicy==='refined-rest'&&f.blocked(cx,cy))continue;
      let moved=0;
      if(b.kind==='sink'){
        for(let i=f.particles.length-1;i>=0&&moved<quota;i--){
          const p=f.particles[i];
          if((p.x-cx)**2+(p.y-cy)**2>r*r||!this.portPath(cx,cy,p.x,p.y))continue;
          f.particles[i]=f.particles.at(-1);f.particles.pop();moved++;
        }
        f.output+=moved*unit;
      }else{
        const counts=new Map();
        for(const p of f.particles){
          const k=Math.floor(p.y)*f.nx+Math.floor(p.x);
          counts.set(k,(counts.get(k)||0)+1);
        }
        const attempts=Math.min(quota,Math.ceil(Math.PI*r*r*this.settings.sourceCapacity))*24;
        for(let j=0;j<attempts&&moved<quota;j++){
          const k=b.serial++,a=k*2.399963229728653,d=r*Math.sqrt((k*.618033988749895)%1);
          const x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d,i=Math.floor(y)*f.nx+Math.floor(x),pr=this.settings.particleRadius;
          if(f.blocked(x,y)||f.blocked(x-pr,y)||f.blocked(x+pr,y)||f.blocked(x,y-pr)||f.blocked(x,y+pr)||
             (counts.get(i)||0)>=this.settings.sourceCapacity||!this.portPath(cx,cy,x,y))continue;
          if(f.add(x,y,0,0)){counts.set(i,(counts.get(i)||0)+1);moved++;}
        }
        f.input+=moved*unit;
      }
      b.volume+=moved*unit;
    }
  }
  step(dt=this.fluid.dt){if(!Number.isFinite(dt)||dt<=0||dt>1/30)throw Error('Invalid dt');this.applyBoundaries(dt);this.fluid.step(dt);this.particleIndex.invalidate();}
  get ledger(){const f=this.fluid;return {initial:f.initial,stored:f.volume,input:f.input,output:f.output,balance:f.error};}
  // Compact-support fraction estimate; not exact geometric volume.
  sampleGrid(x,y){const f=this.fluid;if(f.blocked(x,y))return {medium:'ground',fraction:0,vx:0,vy:0};let mass=0,vx=0,vy=0;this.particleIndex.visit(x,y,1,(p,d)=>{const w=(1-d)**2;mass+=w;vx+=p.vx*w;vy+=p.vy*w;});const fraction=Math.min(1,mass/(f.ppc*Math.PI/3));return {medium:fraction>.13?'water':'air',fraction,vx:mass?vx/mass*f.cell:0,vy:mass?-vy/mass*f.cell:0};}
  sample(x,y,z=0){if(Math.abs(z)>this.fluid.thickness/2)return {medium:'outside',fraction:0,vx:0,vy:0};return this.sampleGrid(...this.toGrid(x,y));}
  // Direction points from surface toward light. Outside the upper boundary is sky.
  lightVisibleGrid(x,y,dx=0,dy=-1){const f=this.fluid,n=Math.hypot(dx,dy);if(!n||dy>=0)return false;dx=dx/n*this.settings.lightStep;dy=dy/n*this.settings.lightStep;for(let k=0;k<this.settings.lightMaxSteps;k++){x+=dx;y+=dy;if(y<1)return true;if(x<1||x>=f.nx-1||f.blocked(x,y))return false;}return false;}
  // One-way quadrature for a sphere (volume weighted cross-sections); this
  // computes forces, but the diagnostic body is not yet a fluid solid.
  sphereForces({x,y,z=0,radius,mass,vx=0,vy=0,drag=2,samples=9}){if(![x,y,z,radius,mass,vx,vy,drag].every(Number.isFinite)||radius<=0||mass<=0||drag<0||!Number.isInteger(samples)||samples<3)throw Error('Invalid sphere');const f=this.fluid;let all=0,wet=0,flowX=0,flowY=0;for(let j=0;j<samples;j++)for(let i=0;i<samples;i++){const dx=((i+.5)/samples*2-1)*radius,dy=((j+.5)/samples*2-1)*radius,d=radius*radius-dx*dx-dy*dy;if(d<=0)continue;const half=Math.sqrt(d),weight=2*half;all+=weight;const overlap=Math.max(0,Math.min(z+half,f.thickness/2)-Math.max(z-half,-f.thickness/2));if(!overlap)continue;const s=this.sample(x+dx,y+dy,0),w=overlap*s.fraction;wet+=w;flowX+=s.vx*w;flowY+=s.vy*w;}const fraction=all?wet/all:0,volume=4/3*Math.PI*radius**3,displaced=volume*fraction,buoyancy=this.settings.density*f.gravity*f.cell*displaced;return {fraction,displaced,buoyancy,fx:mass*drag*fraction*((wet?flowX/wet:0)-vx),fy:buoyancy+mass*drag*fraction*((wet?flowY/wet:0)-vy)};}
}
