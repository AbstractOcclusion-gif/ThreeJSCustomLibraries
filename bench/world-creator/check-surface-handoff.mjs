// Exercise the real Creator geometry, material hooks and XZ solver.
// No GPU is involved. Check the complementary weights independently
// of the displaced heights, which can return to zero at any time.
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera,ShaderLib} from 'three'
import {createWorldRuntime} from '../../src/worldkit/index.js'
import {createFlowCourse} from './flow-course.js'
import {createExperimentalFluidView} from '../../src/worldkit/three/experimental-fluid-view.js'
import {restingPools} from '../../src/worldkit/three/resting-pools.js'

const doc={...createFlowCourse('rim'),fluidRest:'refined-rest'}
const runtime=createWorldRuntime(doc),fluid=runtime.experimentalFluid
const scene=new Scene(),camera=new PerspectiveCamera(33,1,.1,500)
const renderer=new Proxy({getDrawingBufferSize:s=>s.set(480,320),xr:{enabled:false},
 shadowMap:{autoUpdate:false},getRenderTarget:()=>null},{get:(target,key)=>target[key]??(()=>{})})
const sky={uniforms:{uSkySun:{value:{x:0,y:1,z:0}}},glsl:'',defines:{}}
const view=createExperimentalFluidView({domain:fluid.domain,scene,effects:fluid.effects,settings:{refreshHz:24}})
const pools=restingPools({renderer,scene,camera,sky,z:[-1,1],fluid,view})
function frame(){
 for(let n=0;n<4;n++)runtime.step(1/120)
 view.update(1/30)
 pools.update(1/30)
 assert.ok(!pools.state.failed)
 return view.coveredTops[2]
}
try{
 let last=0
 for(let k=0;k<65;k++){
  const weight=frame()
  assert.ok(weight>=last&&weight-last<.09)
  last=weight
 }
 assert.equal(last,1)
 const shader={uniforms:{},vertexShader:ShaderLib.physical.vertexShader,fragmentShader:ShaderLib.physical.fragmentShader}
 view.shell.material.onBeforeCompile(shader)
 assert.equal(shader.uniforms.coveredTops.value,view.coveredTops)
 assert.ok(shader.vertexShader.includes('ribbonWeight=span.z'))
 assert.ok(shader.fragmentShader.includes('gl_FragColor.a=1.-ribbonWeight'))
 const fit=view.surface.fits[0]
 assert.ok(pools.tap(-2,fit.level,0,1))
 for(let i=0;i<320;i++)assert.equal(frame(),1)
 assert.ok(runtime.dig(.75,.4,.36))
 view.refresh()
 pools.update(1/30)
 assert.ok(view.coveredTops.every(v=>v===0))
 assert.ok(Math.abs(fluid.balance)<1e-8)
 console.log('Smooth lid handoff, wave expiry and immediate invalidation passed')
}finally{
 pools.dispose()
 view.dispose()
}
