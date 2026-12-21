// The field and front triangles describe a dynamic liquid cross-section;
// the contour can be extruded across the actual WorldKit slab thickness.
// This reconstruction is renderer-neutral and cannot change fluid mass.
export function reconstructSurface(fluid,{detail=2,threshold=.24,radius=.95}={}){
  const {nx,ny,solid,particles}=fluid,W=nx*detail+1,H=ny*detail+1,field=new Float32Array(W*H),r=radius*detail;
  for(const p of particles){const x=p.x*detail,y=p.y*detail;for(let j=Math.max(0,Math.ceil(y-r));j<=Math.min(H-1,Math.floor(y+r));j++)for(let i=Math.max(0,Math.ceil(x-r));i<=Math.min(W-1,Math.floor(x+r));i++){const d=((i-x)**2+(j-y)**2)/(r*r);if(d<1)field[j*W+i]+=(1-d)**2;}}
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){const x=i/detail,y=j/detail,k=j*W+i;field[k]=x>=nx||y>=ny||solid[Math.floor(y)*nx+Math.floor(x)]?-threshold:field[k]-threshold;}
  return triangulateSurface(field,W,H,detail);
}
export function triangulateSurface(field,W,H,detail){
  const front=[],edges=[];
  // Snap both coordinates together if a crossing is within one Float32
  // spacing of the node. Rounding just X on a diagonal reverses tiny
  // triangles on upload. Adjacent triangles must choose the same point.
  const snap=Math.max(W,H)*2**-23;
  const cross=(a,b)=>{
    const t=a[2]/(a[2]-b[2]);
    if(t<snap)return [a[0],a[1]];
    if(1-t<snap)return [b[0],b[1]];
    return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  };
  function triangle(a,b,c){const poly=[],cuts=[];for(const [p,q] of [[a,b],[b,c],[c,a]]){if(p[2]>=0)poly.push(p);if((p[2]>=0)!==(q[2]>=0)){const k=cross(p,q);poly.push(k);cuts.push(k);}}for(let i=1;i+1<poly.length;i++)front.push(...poly[0].slice(0,2),...poly[i].slice(0,2),...poly[i+1].slice(0,2));if(cuts.length===2){let [a,b]=cuts;const inside=[...poly].find(p=>p.length===3&&p[2]>=0);if(inside&&((b[0]-a[0])*(inside[1]-a[1])-(b[1]-a[1])*(inside[0]-a[0]))<0)[a,b]=[b,a];edges.push(...a,...b);}}
  for(let j=0;j<H-1;j++)for(let i=0;i<W-1;i++){const k=j*W+i,a=[i/detail,j/detail,field[k]],b=[(i+1)/detail,j/detail,field[k+1]],c=[(i+1)/detail,(j+1)/detail,field[k+W+1]],d=[i/detail,(j+1)/detail,field[k+W]];if(Math.max(a[2],b[2],c[2],d[2])<0)continue;triangle(a,b,c);triangle(a,c,d);}
  return {field,width:W,height:H,front:new Float32Array(front),edges:new Float32Array(edges),detail};
}
export function extrudeSurface(surface,{cell,thickness,left=0,top=0}){const {front,edges}=surface,z=thickness/2,positions=[],normals=[];const vertex=(x,y,d)=>[left+x*cell,top-y*cell,d];const tri=(a,b,c,n)=>{positions.push(...a,...b,...c);normals.push(...n,...n,...n);};for(let k=0;k<front.length;k+=6){const [x,y,a,b,c,d]=front.subarray(k,k+6);tri(vertex(x,y,z),vertex(c,d,z),vertex(a,b,z),[0,0,1]);tri(vertex(x,y,-z),vertex(a,b,-z),vertex(c,d,-z),[0,0,-1]);}for(let k=0;k<edges.length;k+=4){const [x,y,a,b]=edges.subarray(k,k+4),l=Math.hypot(a-x,b-y);if(l<1e-8)continue;const n=[(b-y)/l,(a-x)/l,0],p=vertex(x,y,z),q=vertex(a,b,z),r=vertex(a,b,-z),s=vertex(x,y,-z);tri(p,q,r,n);tri(p,r,s,n);}return {positions:new Float32Array(positions),normals:new Float32Array(normals)};}
// Diagnostic geometric-optics pass in the section plane. Sunlight must reach
// an air-facing interface; Snell refraction is traced to the first solid.
// This is not a full 3D caustic/shadow pass.
export function traceCaustics(surface,domain,{lightX=.25,lightY=-1,index=1.333,step=.24}={}){
  const f=domain.fluid,{edges,field,width,height,detail}=surface,n=Math.hypot(lightX,lightY);if(!n||lightY>=0||index<1||step<=0)throw Error('Invalid light');const lx=lightX/n,ly=lightY/n,eta=1/index,hits=new Map();
  const liquid=(x,y)=>{const i=Math.round(x*detail),j=Math.round(y*detail);return i>=0&&j>=0&&i<width&&j<height&&field[j*width+i]>-.10;};
  let lit=0;for(let k=0;k<edges.length;k+=4){const [x,y,a,b]=edges.subarray(k,k+4),len=Math.hypot(a-x,b-y);if(len<.08)continue;const nx=(b-y)/len,ny=-(a-x)/len,cos=nx*lx+ny*ly;if(cos<.18)continue;let px=(x+a)/2,py=(y+b)/2;if(f.blocked(px+nx*.4,py+ny*.4)||!domain.lightVisibleGrid(px+nx*.4,py+ny*.4,lx,ly))continue;lit++;
    const bend=eta*cos-Math.sqrt(Math.max(0,1-eta*eta*(1-cos*cos))),tx=-eta*lx+bend*nx,ty=-eta*ly+bend*ny;let entered=false,dryRun=0;for(let i=1;i<Math.max(f.nx,f.ny)*4;i++){const xx=px+tx*step*i,yy=py+ty*step*i;if(f.blocked(xx,yy)){if(entered&&i>2&&xx>=1&&yy>=1&&xx<f.nx-1&&yy<f.ny-1){const ix=Math.floor(xx*2),iy=Math.floor(yy*2),key=iy*f.nx*2+ix,old=hits.get(key)??{x:(ix+.5)/2,y:(iy+.5)/2,energy:0};old.energy+=len*cos/(1+i*step*.045);hits.set(key,old);}break;}if(liquid(xx,yy)){entered=true;dryRun=0;}else if(++dryRun>4&&i>4)break;}
  }return {lit,hits:[...hits.values()]};
}
