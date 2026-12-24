import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector4} from 'three';
import {nav,direction} from '../../bench/demo-earth/navigation.js';
import {globePoint,yearCamera} from '../../bench/demo-earth/flight/year.js';
import {yearColumn,yearPair,yearShot} from '../../bench/demo-earth/weather/year.js';

test('An annual camera cut pins the same daylight column until the tour resumes', () => {
  for (const day of [0,147.01,182.5,220,364.99]) {
    const s=nav(), y=yearCamera();
    y.day=day;
    const shot=y.place(s), up=s.up.clone();
    for(const [view,km] of [['high',15],['ground',.025],['orbit',13600]]) {
      y.select(view);
      assert.equal(y.place(s).utc,shot.utc);
      assert.ok(s.up.distanceTo(up)<1e-12);
      assert.equal(s.km,km);
    }
    y.day+=10;
    y.place(s);
    assert.ok(s.up.distanceTo(up)<1e-12);
    y.select('tour');
    assert.deepEqual(y.place(s),yearShot(day+10));
  }
});

test('Touch rays hit the visible globe, sky taps miss and close drags only aim the camera', () => {
  const s=nav(),y=yearCamera();
  y.place(s);
  for(const aspect of [.6,1,1.6]) {
    const centre=globePoint(s,.5,.5,aspect);
    assert.ok(direction(centre.lat,centre.lon).distanceTo(s.up)<1e-10);
    assert.ok(globePoint(s,.61,.5,aspect).lon>0);
    assert.equal(globePoint(s,.01,.01,aspect),null);
  }
  y.drag(1260,2000,600);
  assert.equal(y.view,'orbit');
  assert.ok(Math.abs(y.pin.lon)<=180 && y.pin.lat<90);
  y.select('ground');
  y.place(s);
  const old=s.up.clone();
  y.drag(38,40,600);
  y.place(s);
  assert.ok(y.heading!==0 && y.tilt>103);
  assert.ok(old.equals(s.up));
});

test('Annual column samples wrap at the meridian, never bleeding into the land strip', () => {
  const n=193, data=new Uint8Array(5*n*n*4).fill(255);
  for(let i=0;i<5;i++) data.fill(30*i,4*i*n*n,4*(i*n+96)*n);
  for(const d of [0,10,78,171,229,260,354,365]) {
    const t=yearPair(new Vector4(),0,d);
    const c=30*(t.x+(t.y-t.x)*t.z)/255;
    for(const lat of [-90,-35,0,45,90]){
      const a=yearColumn(data,t,direction(lat,-180));
      assert.deepEqual(a,yearColumn(data,t,direction(lat,180)));
      for(const [k,v] of a.entries()){
        const centre=[.44,.31,.32][k];
        assert.ok(Math.abs(v-Math.max(0,centre+(c-centre)*[1.38,1.31,1.27][k]))<1e-10);
      }
    }
  }
});

test('Low tracking stays north up, wraps the year and releases the pin on a camera change',()=>{
  for(const view of ['north','south']){
    const s=nav(), y=yearCamera();
    y.select(view);
    const first=y.place(s);
    assert.equal(Math.sign(first.lat),view==='north'?1:-1);
    assert.equal(y.heading,0);
    assert.equal(s.km,4800);
    y.day=365;
    assert.deepEqual(y.place(s),first);
    y.day=1.5;
    const second=y.place(s);
    assert.notEqual(first.lon,second.lon);
    y.select('ground');
    y.day=4;
    assert.equal(y.place(s).lon,second.lon);
    y.select(view);
    y.drag(12,0,500);
    assert.equal(y.view,'orbit');
  }
});

test('Moving template coordinates close at each trace boundary and New Year',()=>{
  const data=Uint8Array.from({length:5*193*193*4},(_,i)=>(i*31)%251);
  const sample=(n,d)=>yearColumn(data,yearPair(new Vector4(),0,d),n,[],[0,0,-1.34,.73]);
  for(const lat of [-58,-20,0,23,41,88]){
    const n=direction(lat,179);
    for(const d of [0,.5,45,171,364.5]){
      const l=sample(n,d-1e-8),r=sample(n,d+1e-8);
      assert.ok(l.every((v,k)=>Math.abs(v-r[k])<1e-5));
    }
  }
});
