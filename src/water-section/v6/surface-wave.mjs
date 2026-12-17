// Display-only XZ wave field. Height in metres and its two analytical
// derivatives share phase. Cache spatial terms to avoid per-pixel trig.
const trains=[
 // x and z wave numbers (rad/m), angular frequency, amplitude (m)
 [3.4,1.7,3.65,.015],[-5.7,3.8,4.7,.010],
 [8.8,-4.7,6.2,.0048],[2.4,12.3,7.6,.0032],[-13.,-2.8,8.2,.0027]
]
export function waveMap(width=12,depth=1.6){
 const w=192,h=32,pixels=new Uint8ClampedArray(w*h*4)
 const field=new Float32Array(w*h*3)
 const modes=trains.map(([kx,kz,rate,a])=>{
  const sin=new Float32Array(w),cos=new Float32Array(w)
  for(let i=0;i<w;i++){
   const x=(i+.5)*width/w
   sin[i]=a*Math.sin(kx*x);cos[i]=a*Math.cos(kx*x)
  }
  return {sin,cos,kx,kz,rate}
 })
 let time=-1
 function update(t){
  if(t===time)return false
  time=t;field.fill(0)
  for(const {sin,cos,kx,kz,rate} of modes){
   for(let j=0,k=0;j<h;j++){
    const p=kz*(j+.5)*depth/h-rate*t,s=Math.sin(p),c=Math.cos(p)
    for(let i=0;i<w;i++,k+=3){
     const slope=cos[i]*c-sin[i]*s
     field[k]+=sin[i]*c+cos[i]*s
     field[k+1]+=kx*slope;field[k+2]+=kz*slope
    }
   }
  }
  for(let k=0,i=0;k<field.length;k+=3,i+=4){
   pixels[i]=128+field[k]*3000
   pixels[i+1]=128+field[k+1]*360
   pixels[i+2]=128+field[k+2]*360
   pixels[i+3]=255
  }
  return true
 }
 // Sample the floating point modes at texel centres. The packed texture
 // remains available for GPU consumers.
 function sample(u,v,out){
  const x=Math.max(0,Math.min(w-1,u*w-.5)),z=Math.max(0,Math.min(h-1,v*h-.5))
  const i=Math.min(w-2,Math.floor(x)),j=Math.min(h-2,Math.floor(z))
  const a=x-i,b=z-j
  for(let c=0,k=(i+j*w)*3;c<3;c++,k++){
   const l=k+3*w
   out[c]=(1-b)*((1-a)*field[k]+a*field[k+3])+b*((1-a)*field[l]+a*field[l+3])
  }
 }
 return {update,pixels,w,h,sample}
}
