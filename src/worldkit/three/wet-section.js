import {dampGrid,sampleDamp,wallAddress} from '../../water-section/v6/damp.mjs'
// Outline vertices are already in section coordinates. Rebind the dry
// palette when Creator replaces the ground geometry after a brush stroke.
export function wetSection(ground,domain,effects){
 const f=domain.fluid,grid=new Uint8ClampedArray(f.nx*f.ny)
 let last,dry
 return ()=>{
  const geo=ground.surface,{color,position}=geo.attributes
  if(geo!==last){last=geo;dry=color.array.slice()}
  dampGrid(f,effects.wet,grid,true)
  for(let i=0;i<position.count;i++){
   const u=(position.getX(i)-domain.left)/(f.cell*f.nx)
   const v=(domain.top-position.getY(i))/(f.cell*f.ny)
   if(u<0||u>1||v<0||v>1)continue
   const wet=sampleDamp(grid,f.nx,f.ny,wallAddress(u,v))
   color.setXYZ(i,dry[i*3]*(1-.39*wet),dry[i*3+1]*(1-.21*wet),dry[i*3+2]+.031*wet)
  }
  color.needsUpdate=true
 }
}
