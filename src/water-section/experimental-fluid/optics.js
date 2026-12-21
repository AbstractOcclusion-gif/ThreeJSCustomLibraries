// Optical geometry for an extruded XY liquid. Each uninterrupted vertical
// liquid interval has its own entry depth. The section ray pass never assumes
// the highest authored basin is the surface of another pool.
export const FLUID_OPTICS_DEFAULTS=Object.freeze({falloff:.55,index:1.333,step:.18,airProbe:.45,minimumIncidence:.12});
export function createLocalOptics(surface,domain,options={}){
 const s={...FLUID_OPTICS_DEFAULTS,...options},f=domain.fluid,{width:W,height:H,detail:D,field}=surface;
 if(!Number.isFinite(s.falloff)||s.falloff<0||!Number.isFinite(s.step)||s.step<=0||s.index<1)throw Error('Invalid fluid optics');
 const depth=new Float32Array(W*H),entry=new Uint8Array(W*H),lit=new Uint8Array(W*H);
 const at=(x,y)=>{const i=Math.round(x*D),j=Math.round(y*D);return i>=0&&i<W&&j>=0&&j<H?j*W+i:-1;};
 const liquid=(x,y)=>{const k=at(x,y);return k>=0&&field[k]>=0&&!f.blocked(x,y);};
 // A roof, including an opaque upper water interface, prevents *direct* sun.
 // Multiple refractions through upper pools are not modeled by this pass.
 function skyVisible(x,y,dx=0,dy=-1){const l=Math.hypot(dx,dy);if(!l||dy>=0)return false;dx=dx/l*s.step;dy=dy/l*s.step;const max=Math.ceil(Math.hypot(f.nx,f.ny)/s.step)+2;
  for(let i=0;i<max;i++){x+=dx;y+=dy;if(y<1)return true;if(x<1||x>=f.nx-1||f.blocked(x,y)||liquid(x,y))return false;}return false;}
 for(let x=0;x<W;x++){let start=-1,exposed=false,sky=true;
  for(let y=0;y<H;y++){const k=y*W+x,gx=x/D,gy=y/D,solid=gy>=1&&f.blocked(gx,gy);
   if(solid){sky=false;start=-1;continue;}if(field[k]>=0){if(start<0){start=y;exposed=sky;entry[k]=1;sky=false;}depth[k]=(y-start+.5)/D*f.cell;lit[k]=exposed?1:0;}else start=-1;}}
 function sample(x,y){const k=at(x,y);return k<0?{depth:0,lit:false,transmission:1}:{depth:depth[k],lit:!!lit[k],transmission:Math.exp(-s.falloff*depth[k])};}
 function trace(lightX=0,lightY=-1){const m=Math.hypot(lightX,lightY);if(!m||lightY>=0)return {lit:0,hits:[]};const lx=lightX/m,ly=lightY/m,eta=1/s.index,hits=new Map();let count=0;
  for(let k=0;k<surface.edges.length;k+=4){const [x,y,a,b]=surface.edges.subarray(k,k+4),length=Math.hypot(a-x,b-y);if(length<.06)continue;const nx=(b-y)/length,ny=-(a-x)/length,cos=nx*lx+ny*ly;if(cos<s.minimumIncidence)continue;const px=(x+a)/2,py=(y+b)/2,ax=px+nx*s.airProbe,ay=py+ny*s.airProbe;if(f.blocked(ax,ay)||liquid(ax,ay)||!skyVisible(ax,ay,lx,ly))continue;
   const bend=eta*cos-Math.sqrt(Math.max(0,1-eta*eta*(1-cos*cos))),tx=-eta*lx+bend*nx,ty=-eta*ly+bend*ny;count++;let entered=false,dry=0,lastX=px,lastY=py;
   for(let i=1;i<Math.ceil(Math.hypot(f.nx,f.ny)/s.step);i++){const xx=px+tx*s.step*i,yy=py+ty*s.step*i;if(f.blocked(xx,yy)){if(entered&&dry<=1&&xx>=1&&xx<f.nx-1&&yy>=1&&yy<f.ny-1){let u=0,v=1;for(let j=0;j<12;j++){const h=(u+v)/2;if(f.blocked(lastX+(xx-lastX)*h,lastY+(yy-lastY)*h))v=h;else u=h;}const hx=lastX+(xx-lastX)*u,hy=lastY+(yy-lastY)*u;
      // Closest crossed cell face. Normals point back into open space.
      const cx=Math.floor(xx),cy=Math.floor(yy),fx=Math.floor(lastX),fy=Math.floor(lastY);let bx=fx-cx,by=fy-cy;if(!bx&&!by){bx=-tx;by=-ty;}if(bx&&by){if(Math.abs(hx-Math.round(hx))<Math.abs(hy-Math.round(hy)))by=0;else bx=0;}const n=Math.hypot(bx,by)||1;bx/=n;by/=n;const path=i*s.step*f.cell,energy=length*cos*Math.exp(-s.falloff*path),key=`${Math.round(hx*2)}:${Math.round(hy*2)}:${Math.round(bx)}:${Math.round(by)}`;
      const old=hits.get(key);if(old)old.energy+=energy;else hits.set(key,{x:hx,y:hy,nx:bx,ny:by,energy,path});}break;}
    if(liquid(xx,yy)){entered=true;dry=0;}else if(entered&&++dry>1)break;else if(!entered&&i*s.step>1.4)break;lastX=xx;lastY=yy;}
  }return {lit:count,hits:[...hits.values()]};}
 return {depth,entry,lit,sample,trace,skyVisible};
}
// Actual XYZ strips on the illuminated terrain boundary, with a UV-like
// along/depth coordinate for a procedural caustic material. No cut-face dots.
export function buildBedCausticMesh(hits,domain,{width=.24,zSegments=8}={}){
 const f=domain.fluid,positions=[],normals=[],energy=[],uv=[];const half=f.thickness/2;
 for(const h of hits){const [x,y]=domain.toWorld(h.x,h.y),nx=h.nx,ny=-h.ny,tx=-ny,ty=nx,reach=width*f.cell,offset=.008*f.cell;
  const vertex=(a,z)=>[x+nx*offset+tx*a,y+ny*offset+ty*a,z];
  for(let j=0;j<zSegments;j++){const z0=-half+j*f.thickness/zSegments,z1=-half+(j+1)*f.thickness/zSegments;
   for(const [a,z] of [[-reach,z0],[reach,z0],[reach,z1],[-reach,z0],[reach,z1],[-reach,z1]]){positions.push(...vertex(a,z));normals.push(nx,ny,0);energy.push(h.energy);uv.push(a/reach,z/f.cell);}}}
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),energy:new Float32Array(energy),uv:new Float32Array(uv)};
}
