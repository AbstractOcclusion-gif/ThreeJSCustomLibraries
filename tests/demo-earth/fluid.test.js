import test from 'node:test';
import assert from 'node:assert/strict';
import {direction} from '../../bench/demo-earth/navigation.js';
import {circulation,createFluid,STEPS,WIDTH as W,HEIGHT as H,centres} from '../../bench/demo-earth/weather/fluid.js';
import {yearShot} from '../../bench/demo-earth/weather/year.js';

test('East of a low, flow is inward and turns north in the north and south in the south',()=>{
  for(const sign of [-1,1]){
    for(const pressure of [-1,1]){
      const [u,v]=circulation(1,0,sign*.67,pressure);
      assert.equal(Math.sign(u),pressure);
      assert.equal(Math.sign(v),-sign*pressure);
      const [x,y]=circulation(0,1,sign*.67,pressure);
      assert.equal(x,-v);
      assert.equal(y,u);
    }
  }
  assert.equal(circulation(1,0,0,-1)[1],0);
});

test('Seeking matches the running fluid byte for byte across handoffs and New Year',()=>{
  const seed=(a,d)=>a.fill(.5+.1*Math.sin(d*.1));
  const live=createFluid(seed), jump=createFluid(seed);
  const bytes=sim=>sim.texture.image.data;
  assert.equal(bytes(live).byteLength,102400);
  for(let i=-21;i<=23;i++){
    const day=(i+.375)/STEPS;
    assert.equal(live.update(day),.375);
    if(![-21,-9,-8,-1,0,1,12,16,19,20,23].includes(i))continue;
    jump.update(122);
    jump.update(day+365);
    assert.ok(bytes(jump).every((v,k)=>v===bytes(live)[k]),'step '+i);
    for(const lat of [-90,-45,0,45,90]){
      const a=live.sample(direction(lat,-180)), b=live.sample(direction(lat,180));
      assert.ok(a.every((v,k)=>Number.isFinite(v)&&Math.abs(v-b[k])<1e-10));
    }
  }
  const version=live.texture.version;
  live.update(23.9/STEPS);
  assert.equal(live.texture.version,version);
  live.update(39/STEPS);
  jump.update(39/STEPS);
  assert.deepEqual(bytes(jump),bytes(live));
  live.dispose();jump.dispose();
});

test('Day/night playback advances six hours each quarter day at a fixed pin',()=>{
  const pin={lat:-40,lon:123}, start=yearShot(19.25,pin,.25);
  assert.equal(start.utc,yearShot(19,pin).utc);
  for(const q of [1,2,3,4]){
    const shot=yearShot(19.25+q*.25,pin,.25);
    assert.equal(shot.utc-start.utc,q*6*3600000);
  }
});

test('Circulation in the evolved wind field reverses for lows, highs and hemispheres',()=>{
  const wind=new Float32Array(W*H*4);
  const sim=createFluid(seed=>seed.fill(.5),wind);
  // A positive mean tangential speed on the east/north plane is CCW.
  // Average around a ring to remove translation of the weather system.
  for(const d of [0,1.25,4.75,5,45,91,182,273,364.75]){
    sim.update(d);
    for(const c of centres(d*STEPS)){
      const stretch=Math.cos((c.y+.5-H/2)/H*Math.PI);
      let tangential=0;
      for(let i=0;i<32;i++){
        const a=i/32*Math.PI*2;
        const x=Math.round(c.x+Math.cos(a)*4/stretch),y=Math.round(c.y+Math.sin(a)*4);
        const k=4*((x+W)%W+W*y);
        tangential+=(-Math.sin(a)*wind[k]+Math.cos(a)*wind[k+1])/32;
      }
      assert.equal(Math.sign(tangential),c.high?-c.sign:c.sign);
    }
  }
  sim.dispose();
});

test('Packed orbital wind follows the map at cell centres, between steps and across the seam',()=>{
  const wind=new Float32Array(W*H*4);
  const sim=createFluid(seed=>seed.fill(.45),wind);
  for(const d of [0,.17,.25,1.3,36.4,364.93,365]){
    const f=sim.update(d);
    for(const j of [0,14,39,65,H-1])for(const i of [0,20,78,112,W-1]){
      const normal=direction((j+.5)*180/H-90,(i+.5)*360/W-180);
      const air=sim.sample(normal);
      for(const ch of [0,1]){
        const k=4*(j*W+i)+ch;
        const expected=(1-f)*wind[k]+f*wind[k+2];
        assert.ok(Math.abs(air[2+ch]-expected)<.016);
      }
    }
  }
  sim.dispose();
});
