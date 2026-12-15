// Exact compact support queries using a cell-linked list. Rebuild only after
// the host advances or edits the particle positions. No approximate velocity.
export class FluidParticleIndex {
 constructor(fluid){this.fluid=fluid;this.head=new Int32Array(fluid.nx*fluid.ny);this.next=new Int32Array(0);this.dirty=true;this.count=-1;}
 invalidate(){this.dirty=true;}
 rebuild(){const f=this.fluid,p=f.particles;if(this.next.length<p.length)this.next=new Int32Array(Math.max(p.length,Math.ceil(this.next.length*1.5)));this.head.fill(-1);for(let i=0;i<p.length;i++){const k=Math.floor(p[i].y)*f.nx+Math.floor(p[i].x);if(k<0||k>=this.head.length)continue;this.next[i]=this.head[k];this.head[k]=i;}this.count=p.length;this.dirty=false;}
 visit(x,y,r,fn){const f=this.fluid;if(this.dirty||this.count!==f.particles.length)this.rebuild();for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(f.ny-1,Math.floor(y+r));j++)for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(f.nx-1,Math.floor(x+r));i++)for(let k=this.head[j*f.nx+i];k!==-1;k=this.next[k]){const p=f.particles[k],d=(p.x-x)**2+(p.y-y)**2;if(d<r*r)fn(p,d);}}
}
