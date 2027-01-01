// Dimensions in metres, linear RGB. A vertex carries two local coordinates and a tissue code.
export const TAU=2*Math.PI, GOLDEN=Math.PI*(3-Math.sqrt(5)), O=[0,0,0];
export const tint=(c,s)=>c.map(x=>x*s);
export const move=([x,y,z],a,r,h,w=0)=>[x+Math.cos(a)*r-Math.sin(a)*w,y+h,z+Math.sin(a)*r+Math.cos(a)*w];
export const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export const bell=t=>Math.max(0,Math.sin(Math.PI*t));
export const leaf=[.074,.211,.021],stem=[.24,.375,.047],sun=[1,.72,.012],honey=[.92,.293,.003];
export const tissue={stalk:0,blade:1,petal:2,pollen:3,clover:4,dry:5,husk:6,silk:7,ribbon:8,sheet:9,fan:10};
export function build(){
  const position=[],color=[],surface=[],joins=[];
  let joined=0;
  let organ=tissue.stalk;
  const set=value=>{organ=value};
  // Preserve the unindexed triangle list for groundScatterLayer. Store grid adjacency
  // so the viewer can share vertices and smooth normals without welding distinct leaves.
  const vertex=(p,c,u,v,key=joined++)=>{
    joins.push(key);position.push(...p);color.push(...c);surface.push(u,v,organ);
  };
  function tri(a,b,c,ca,cb=ca,cc=cb){
    vertex(a,ca,-1,0);vertex(b,cb,0,1);vertex(c,cc,1,0);
  }
  function quad([a,b,c,d]){
    for(const v of [a,b,c,c,b,d])vertex(...v);
  }
  function strip(rows){
    for(let i=1;i<rows.length;i++){
      const [a,b,m]=rows[i-1],[c,d,n]=rows[i],s=(i-1)/(rows.length-1),t=i/(rows.length-1);
      const side=organ===tissue.blade?0:-1;
      quad([[a,m,side,s],[c,n,side,t],[b,m,1,s],[d,n,1,t]]);
    }
  }
  function grid(n,m,kind,point,shade){
    set(kind);
    let previous;
    for(let j=0;j<=n;j++){
      const t=j/n,row=[];
      for(let i=0;i<=m;i++){
        const u=2*i/m-1;
        row.push([point(t,u),shade(t,u),u,t,joined++]);
        if(i&&j)quad([previous[i-1],row[i-1],previous[i],row[i]]);
      }
      previous=row;
    }
  }
  // Sweep a tapered tube along an arbitrary bent stem. Transport a frame between samples.
  const norm=a=>tint(a,1/(Math.hypot(...a)||1));
  const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
  function tube(path,radius,shade,n=9,sides=6){
    let axis=[1,0,0],x,z,p,r;
    grid(n,sides,tissue.stalk,(t,u)=>{
      if(u===-1){
        p=path(t);r=radius(t);
        const b=path(Math.min(1,t+.001));
        const dir=norm(path(Math.max(0,t-.001)).map((a,i)=>b[i]-a));
        if(Math.abs(dir[0])>.98&&t===0)axis=[0,0,1];
        z=norm(cross(axis,dir));axis=norm(cross(dir,z));x=axis;
      }
      return p.map((a,i)=>a+r*(x[i]*Math.cos(u*Math.PI)+z[i]*Math.sin(u*Math.PI)));
    },shade);
  }
  return {tri,strip,grid,tube,set,model:(sway,extra={})=>({position,color,surface,sway,joins,joined,...extra})};
}
