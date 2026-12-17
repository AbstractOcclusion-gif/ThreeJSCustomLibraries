import {createFluidCaveCourse} from './fluid-cave-course.js'

// Same emitter, same paired rate. Only the initial head and the sink's
// location change. No transfer link bypasses the lip or the falling jet.
export function createFlowCourse(mode='steady',rate=.4){
 const doc=createFluidCaveCourse()
 const cascade=mode==='cascade',atRim=mode==='rim',rim=atRim?.38:.4
 doc.id='fluid-flow-'+mode
 doc.terrain=[[-6,1.8],[-5,1.8],[-3.8,-1],[-.6,-1],[.6,rim],[1,rim],
  [2.2,-2.5],[3.6,-2.5],[5,1.8],[6,1.8]]
 doc.digs=[]
 for(const o of doc.objects){
  o.position[1]=1.8
  if(o.id==='tree-right')o.position[0]=5.65
 }
 doc.water[0].x=[-5,.6]
 doc.water[0].level=atRim||cascade?.4:mode==='dry'?-1.1:0
 if(cascade){
  doc.water.push({id:'catch',kind:'basin',x:[1,5],level:-1.35})
  doc.boundaries.find(b=>b.id==='drain').target='catch'
 }
 doc.fluidAnchors={spring:{x:-2.95,y:2.6,radius:.12},
  drain:cascade?{x:3,y:-2.15,radius:.32}:{x:-.75,y:-.62,radius:.34}}
 if(mode==='puddles'){
  doc.terrain=[[-6,1.8],[-5,1.8],[-4.4,-.96],[4.4,-.96],[5,1.8],[6,1.8]]
  doc.water=[{id:'reservoir',kind:'basin',x:[-3.2,-2.79],level:-.8},
   {id:'film',kind:'basin',x:[-.3,.3],level:-.8},
   {id:'shallow',kind:'basin',x:[2.6,3.4],level:-.8}]
  doc.fluidAnchors.drain={x:-3,y:-.88,radius:.34}
 }
 for(const b of doc.boundaries){b.open=atRim||mode==='puddles'?0:1;b.rate=rate}
 return doc
}
