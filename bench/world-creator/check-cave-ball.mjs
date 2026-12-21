import assert from 'node:assert/strict'
import {createWorldRuntime} from '../../src/worldkit/runtime.js'
import {createFluidCaveCourse} from './fluid-cave-course.js'
import {caveBall} from './cave-ball.js'
const doc=createFluidCaveCourse(),runtime=createWorldRuntime(doc)
let edits=0
const ball=caveBall(runtime,doc,()=>edits++,()=>false)
function drive(frames,x,y,dig=false){
 for(let i=0;i<frames;i++){
  for(let j=0;j<4;j++)runtime.step(1/120)
  ball.advance({x,y,dig})
  assert.ok(!runtime.soil.isGround(ball.p.x,ball.p.y))
  assert.ok(Math.abs(runtime.water.balance)<1e-8)
 }
}
drive(55,0,0)
assert.ok(ball.p.wet>.3&&ball.p.wet<1)
drive(22,0,-1)
assert.ok(ball.p.y<1)
drive(34,.8,-1,true)
drive(28,1,-.55,true)
assert.ok(ball.p.x>0&&ball.p.y<0&&edits>0)
drive(25,1,0,true)
// The depth after the horizontal dig varies with water transport. Check
// upward progress at the original checkpoint, then require a dry exit.
const startY=ball.p.y
drive(28,0,1,true)
assert.ok(ball.p.y-startY>2 && ball.p.vy>0)
const maxAscentSeconds=1.2, framesPerSecond=30
for(let i=28;i<maxAscentSeconds*framesPerSecond && ball.p.y<=0;i++)drive(1,0,1,true)
assert.ok(ball.p.y>0 && ball.p.wet<.12)
ball.reset()
assert.equal(ball.p.x,-3.6)
console.log('Swim, dig, resurface, respawn and volume passed')
