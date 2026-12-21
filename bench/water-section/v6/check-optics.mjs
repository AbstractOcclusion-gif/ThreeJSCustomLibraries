import {waterBudget,lightGrid} from './optics.mjs'
import {experiment} from './experiment.mjs'
import assert from 'node:assert/strict'
const budget=waterBudget()
const run=(frames,dt)=>{for(let i=0;i<frames;i++)budget.observe(dt)}
assert.equal(budget.scale,.8)
run(20,.05);assert.equal(budget.scale,.8)
run(200,.05);assert.equal(budget.scale,.56)
run(120,1/60);assert.equal(budget.scale,.56)
run(1000,1/60);assert.equal(budget.scale,1)
budget.reset();assert.equal(budget.scale,.8)
const e=experiment('cave',.16),pool={}
const initial=e.f.volume
e.step()
const grid=lightGrid(e,pool)
const read=(x,y,k)=>grid[(Math.floor((8-y)/e.f.cell)*e.f.nx+Math.floor(x/e.f.cell))*4+k]
assert.ok(read(2,5.8,2)>100)
assert.equal(read(9.7,1.3,2),0)
assert.ok(read(2,5.8,3)<100)
assert.equal(read(9.7,1.3,3),255)
e.fx.vx.fill(-10);e.fx.vy.fill(12)
assert.equal(grid,lightGrid(e,pool))
assert.equal(read(2,5.8,0),108);assert.equal(read(2,5.8,1),152)
assert.equal(initial,e.f.volume)
console.log('Adaptive scale, light occlusion, surface height, signed velocity and volume passed')
