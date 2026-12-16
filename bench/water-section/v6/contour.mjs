// Inputs are signed node values in metres. Clip both triangles on a shared
// diagonal. The bilinear saddle decides whether diagonal positives connect.
export function contour({field,size:[w,h],cell}){
 const faces=[],edges=[],flags=[]
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const k=j*(w+1)+i, v=[field[k],field[k+1],field[k+w+2],field[k+w+1]]
  if(Math.max(...v)<=0)continue
  const p=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([x,y],n)=>[x*cell,y*cell,v[n]])
  if(Math.min(...v)>0){faces.push(p);continue}
  const [a,b,c,d]=v.map(x=>x>0), saddle=a===c&&b===d&&a!==b
  const ac=saddle?v[0]*v[2]>v[1]*v[3]:Math.abs(v[0]-v[2])<=Math.abs(v[1]-v[3])
  if(saddle)flags.push({i,j,ac})
  for(const ids of ac?[[0,1,2],[0,2,3]]:[[0,1,3],[1,2,3]]){
   const poly=[],cuts=[]
   for(let n=0;n<3;n++){
    const u=p[ids[n]],t=p[ids[(n+1)%3]]
    if(u[2]>0)poly.push(u)
    if((u[2]>0)!==(t[2]>0)){
     const f=u[2]/(u[2]-t[2]),q=[u[0]+f*(t[0]-u[0]),u[1]+f*(t[1]-u[1])]
     poly.push(q);cuts.push(q)
    }
   }
   if(poly.length>=3)faces.push(poly)
   if(cuts.length===2&&Math.hypot(cuts[0][0]-cuts[1][0],cuts[0][1]-cuts[1][1])>1e-9)edges.push(cuts)
  }
 }
 return {faces,edges,flags}
}
