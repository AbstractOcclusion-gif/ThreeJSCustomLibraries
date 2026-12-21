import {dampGrid,sampleDamp,wallAddress} from './damp.mjs'
import assert from 'node:assert/strict'
const f={nx:12,ny:10,cell:.16}
const history=new Float32Array(120),out=new Uint8ClampedArray(120)
history.fill(1,48)
dampGrid(f,history,out,true)
const at=y=>sampleDamp(out,12,10,wallAddress(.5,y))
assert.equal(at(.3),0)
assert.ok(at(.4)>0&&at(.4)<at(.5)&&at(.5)<at(.65))
const fresh=at(.65)
history.fill(.5,48)
dampGrid(f,history,out,true)
assert.ok(at(.65)<fresh)
dampGrid(f,history,out,false)
assert.ok(out.every(v=>v===0))
console.log('Wet edge, drying and toggle passed')
