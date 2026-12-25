import test from 'node:test';
import assert from 'node:assert/strict';
import {fastFlight, regionalDetail, leadMetres} from '../../bench/demo-earth/france/prediction.js';

test('Jet detail hysteresis holds at both speed boundaries and clears when Auto is disabled', () => {
  const f={jet:true,sim:{pos:{y:6500}}};
  let fast;
  for (const [speed,expected] of [[255,undefined],[255.001,true],[255,true],[235.001,true],
    [235,true],[234.999,false],[235,false],[254.999,false]]) {
    f.sim.speed=speed;
    fast=fastFlight(f,true,fast);
    assert.equal(fast,expected);
  }
  assert.equal(fastFlight(f,false,true),false);
  for(const height of [6499.999,6500,6500.001]) {
    f.sim.pos.y=height;
    assert.equal(regionalDetail(f,{adapt:true},false),height>6500);
  }
  f.jet=false;
  assert.equal(fastFlight(f,true,true),false);
  assert.equal(regionalDetail(f,{saver:true},false),true);
});

test('Flight lead uses p95 latency in milliseconds and adds descent only up to the aircraft cap', () => {
  const f={jet:false,sim:{speed:100,vel:{y:10}}};
  assert.equal(leadMetres(f,0),720);
  f.sim.vel.y=-10;
  assert.equal(leadMetres(f,500),530);
  f.sim.speed=500;
  assert.equal(leadMetres(f,10000),1050);
  f.jet=true;
  assert.equal(leadMetres(f,10000),4200);
});
