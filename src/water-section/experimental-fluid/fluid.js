// Standalone diagnostic: equal-volume 2D PIC/FLIP particles on a MAC grid.
// Coordinates in cells, positive y down. No dependencies or renderer coupling.
export class Fluid {
  constructor(nx=96,ny=60,cell=.18,thickness=1){
    if(!Number.isInteger(nx)||!Number.isInteger(ny)||nx<4||ny<4||nx*ny>250000||!Number.isFinite(cell)||cell<=0||!Number.isFinite(thickness)||thickness<=0)throw new RangeError("Invalid fluid domain");
    Object.assign(this,{nx,ny,cell,thickness,gravity:9.81/cell,dt:1/120,flip:.86,iterations:32,ppc:4,particles:[],input:0,output:0,initial:0});
    this.solid=new Uint8Array(nx*ny);this.kind=new Uint8Array(nx*ny);this.rho=new Float32Array(nx*ny);
    this.u=new Float32Array((nx+1)*ny);this.v=new Float32Array(nx*(ny+1));this.u0=new Float32Array(this.u.length);this.v0=new Float32Array(this.v.length);this.wu=new Float32Array(this.u.length);this.wv=new Float32Array(this.v.length);this.ou=new Uint8Array(this.u.length);this.ov=new Uint8Array(this.v.length);
    this.head=new Int32Array(nx*ny);this.next=new Int32Array(0);this.sourceCarry=0;this.sinkCarry=0;this.pressure=new Float32Array(nx*ny);this.maxDivergence=0;
  }
  get unit(){return this.cell**2*this.thickness/this.ppc;}
  get volume(){return this.particles.length*this.unit;}
  get error(){return this.volume-this.initial-this.input+this.output;}
  blocked(x,y){return x<0||y<0||x>=this.nx||y>=this.ny||!!this.solid[Math.floor(y)*this.nx+Math.floor(x)];}
  add(x,y,vx=0,vy=0){if(this.blocked(x,y))return false;this.particles.push({x,y,vx,vy});return true;}
  sealInitial(){this.initial=this.volume;this.input=this.output=0;}
  dig(x,y,r){let n=0;for(let j=Math.max(1,Math.floor(y-r));j<=Math.min(this.ny-2,Math.ceil(y+r));j++)for(let i=Math.max(1,Math.floor(x-r));i<=Math.min(this.nx-2,Math.ceil(x+r));i++)if((i+.5-x)**2+(j+.5-y)**2<r*r&&this.solid[j*this.nx+i]){this.solid[j*this.nx+i]=0;n++;}return n;}
  source(x,y,rate,dt){this.sourceCarry+=rate*dt/this.unit;while(this.sourceCarry>=1){if(!this.add(x,y,0,2))break;this.sourceCarry--;this.input+=this.unit;}}
  sink(x,y,r,rate,dt){this.sinkCarry=Math.min(this.sinkCarry+rate*dt/this.unit,rate/this.unit);let n=Math.floor(this.sinkCarry);for(let i=this.particles.length-1;i>=0&&n>0;i--){let p=this.particles[i];if((p.x-x)**2+(p.y-y)**2<r*r){this.particles[i]=this.particles.at(-1);this.particles.pop();n--;this.sinkCarry--;this.output+=this.unit;}}}
  // Bilinear transfer onto face lattices (or cell-center density lattice).
  splat(a,w,W,H,x,y,value,open){let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;for(let j=0;j<2;j++)for(let i=0;i<2;i++){let X=ix+i,Y=iy+j;if(X<0||Y<0||X>=W||Y>=H)continue;let k=Y*W+X;if(open&&!open[k])continue;let q=(i?fx:1-fx)*(j?fy:1-fy);a[k]+=q*value;if(w)w[k]+=q;}}
  sample(a,valid,W,H,x,y){let ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,sum=0,weight=0;for(let j=0;j<2;j++)for(let i=0;i<2;i++){let X=ix+i,Y=iy+j;if(X<0||Y<0||X>=W||Y>=H)continue;let k=Y*W+X;if(!valid[k])continue;let q=(i?fx:1-fx)*(j?fy:1-fy);sum+=a[k]*q;weight+=q;}return weight>1e-8?sum/weight:0;}
  move(p,dx,dy){const r=.12;let x=p.x+dx,y=p.y;if(!this.blocked(x+r,y)&&!this.blocked(x-r,y)&&!this.blocked(x,y+r)&&!this.blocked(x,y-r))p.x=x;else p.vx=0;x=p.x;y=p.y+dy;if(!this.blocked(x+r,y)&&!this.blocked(x-r,y)&&!this.blocked(x,y+r)&&!this.blocked(x,y-r))p.y=y;else p.vy=0;}
  // Head insertion keeps each list in descending index order. Stop at k.
  separate(){const {nx,ny,particles,head}=this;if(this.next.length<particles.length)this.next=new Int32Array(particles.length*2+16);head.fill(-1);for(let k=0;k<particles.length;k++){let p=particles[k],i=Math.floor(p.y)*nx+Math.floor(p.x);this.next[k]=head[i];head[i]=k;}for(let k=0;k<particles.length;k++){let p=particles[k],x=Math.floor(p.x),y=Math.floor(p.y);for(let j=Math.max(0,y-1);j<=Math.min(ny-1,y+1);j++)for(let i=Math.max(0,x-1);i<=Math.min(nx-1,x+1);i++)for(let l=head[j*nx+i];l>k;l=this.next[l]){let q=particles[l],dx=p.x-q.x,dy=p.y-q.y;
    // Most candidates in the nine buckets are too far apart. Keep the
    // original hypot for interacting pairs to preserve trajectory rounding.
    if(dx*dx+dy*dy>.185)continue;
    let d=Math.hypot(dx,dy);if(d>=.43)continue;if(d<1e-6){dx=.001;dy=0;d=.001;}let f=(.43-d)*.48/d;this.move(p,dx*f,dy*f);this.move(q,-dx*f,-dy*f);}}}
  step(dt=this.dt){const {nx:N,ny:M,u,v,u0,v0,wu,wv,ou,ov,rho,solid,kind,particles}=this;const U=N+1;
    if(!Number.isFinite(dt)||dt<=0||dt>1/30)throw new RangeError("Invalid fluid timestep");
    for(let i=0;i<kind.length;i++)kind[i]=solid[i]?2:0;rho.fill(0);u.fill(0);v.fill(0);wu.fill(0);wv.fill(0);ou.fill(0);ov.fill(0);
    for(const p of particles){kind[Math.floor(p.y)*N+Math.floor(p.x)]=1;this.splat(rho,null,N,M,p.x-.5,p.y-.5,1,null);}
    for(let y=0;y<M;y++)for(let x=1;x<N;x++){let a=kind[y*N+x-1],b=kind[y*N+x];ou[y*U+x]=a!==2&&b!==2&&(a===1||b===1)?1:0;}
    for(let y=1;y<M;y++)for(let x=0;x<N;x++){let a=kind[(y-1)*N+x],b=kind[y*N+x];ov[y*N+x]=a!==2&&b!==2&&(a===1||b===1)?1:0;}
    for(const p of particles){this.splat(u,wu,U,M,p.x,p.y-.5,p.vx,ou);this.splat(v,wv,N,M+1,p.x-.5,p.y,p.vy,ov);}
    for(let k=0;k<u.length;k++)if(wu[k]>0)u[k]/=wu[k];for(let k=0;k<v.length;k++)if(wv[k]>0)v[k]/=wv[k];u0.set(u);v0.set(v);if(!this.project)this.pressure.fill(0);for(let k=0;k<v.length;k++)if(ov[k])v[k]+=this.gravity*dt;
    // In-place pressure projection. Solid faces are impermeable, air pressure is zero.
    if(this.project)this.project(this,dt);
    else for(let it=0;it<this.iterations;it++)for(let y=1;y<M-1;y++)for(let x=1;x<N-1;x++){let k=y*N+x;if(kind[k]!==1)continue;let l=y*U+x,r=l+1,t=k,b=k+N,s=ou[l]+ou[r]+ov[t]+ov[b];if(!s)continue;let div=u[r]-u[l]+v[b]-v[t];let excess=Math.max(0,rho[k]-this.ppc);let target=.025*excess/dt;let corr=1.65*(div-target)/s;this.pressure[k]-=corr/dt;u[l]+=corr*ou[l];u[r]-=corr*ou[r];v[t]+=corr*ov[t];v[b]-=corr*ov[b];}
    for(const p of particles){
      if(this.freeFlight?.(this,p))p.vy+=this.gravity*dt;
      else{let a=this.sample(u,ou,U,M,p.x,p.y-.5),b=this.sample(v,ov,N,M+1,p.x-.5,p.y);let olda=this.sample(u0,ou,U,M,p.x,p.y-.5),oldb=this.sample(v0,ov,N,M+1,p.x-.5,p.y);p.vx=(1-this.flip)*a+this.flip*(p.vx+a-olda);p.vy=(1-this.flip)*b+this.flip*(p.vy+b-oldb);}
      const speed=Math.hypot(p.vx,p.vy),limit=.45/dt;if(speed>limit){p.vx*=limit/speed;p.vy*=limit/speed;}this.move(p,p.vx*dt,p.vy*dt);}this.separate();
    this.maxDivergence=0;for(let y=1;y<M-1;y++)for(let x=1;x<N-1;x++){let k=y*N+x;if(kind[k]===1)this.maxDivergence=Math.max(this.maxDivergence,Math.abs(u[y*U+x+1]-u[y*U+x]+v[k+N]-v[k]));}
  }
}

