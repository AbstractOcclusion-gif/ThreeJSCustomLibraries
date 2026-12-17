// The same contact history feeds the software view and both GPU passes.
// Narrow vertical seams retain moisture longer as the wall dries.
export function dampGrid(f,history,out,enabled){
 if(!enabled){out.fill(0);return}
 const {nx,ny,cell}=f
 for(let x=0;x<nx;x++){
  const seam=Math.sin((x+.5)*cell*13.7)+.63*Math.sin((x+.5)*cell*6.3)
  for(let y=0,k=x;y<ny;y++,k+=nx){
   const wet=history[k]
   if(!wet){out[k]=0;continue}
   const above=y?history[k-nx]:wet
   const retention=.69+.19*seam+.1*Math.sin(y*cell*4.6+x)
   const fade=.35+.35*above+.3*(y>1?history[k-2*nx]:above)
   const stain=wet*fade*(retention+.18*above)
   out[k]=255*Math.min(1,stain)*(.55+.45*wet)
  }
 }
}
// Normalized wall hit coordinates allow filtering across the old cell
// steps. The first byte reserves 255 for rays missing the terrain.
export function wallAddress(x,y){
 return Math.round(x*254)+256*Math.round(y*255)
}
export function sampleDamp(grid,nx,ny,addr){
 const x=Math.max(0,Math.min(nx-1,(addr&255)*nx/254-.5))
 const y=Math.max(0,Math.min(ny-1,(addr>>8)*ny/255-.5))
 const i=Math.floor(x),j=Math.floor(y),k=i+j*nx,r=i+1<nx?1:0,d=j+1<ny?nx:0
 const a=x-i,b=y-j
 return ((grid[k]*(1-a)+grid[k+r]*a)*(1-b)+(grid[k+d]*(1-a)+grid[k+d+r]*a)*b)/255
}
export const dampShader=`
vec3 dampRock(vec3 base,vec2 addr){
 if(addr.x==1.)return base;
 vec2 p=addr*vec2(255./254.,1.);
 float wet=texture(damp,p).r;
 return base*vec3(1.-.39*wet,1.-.21*wet,1.)+vec3(0.,0.,.031*wet);
}`
