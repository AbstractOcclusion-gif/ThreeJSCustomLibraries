import test from 'node:test';
import assert from 'node:assert/strict';
import {nav} from '../../bench/demo-earth/navigation.js';
import {yearSession} from '../../bench/demo-earth/flight/year-session.js';

test('Year exit restores the pose in place, route changes restore only the clock and controls', t => {
  const prior=globalThis.document, nodes=new Map();
  t.after(()=>{if(prior) globalThis.document=prior; else delete globalThis.document;});
  function get(id) {
    if(!nodes.has(id)) nodes.set(id,{matches:()=>false});
    return nodes.get(id);
  }
  globalThis.document={getElementById:get,body:{classList:{add(){},remove(){},toggle(){}}}};
  get('yearViews').children=[{dataset:{view:'ground'},setAttribute(){}}];
  get('yearSpeed').value=2920;
  get('clouds').checked=false;
  get('run').checked=get('freeze22').checked=true;
  const state=nav(), {up,east,north}=state;
  state.flow=2;
  state.zones=true;
  let utc=Date.UTC(2020,5,21,9), restores=0;
  const {annual,endYear}=yearSession(state,{
    manual:()=>endYear(),show(){},resetCycle(){},
    currentUTC:()=>utc,setUTC(value){utc=value;},
    selectFlow(flow,zones=false){Object.assign(state,{flow,zones});},
    refreshHUD(){restores++;},
  });
  for(let i=0;i<10;i++) {
    state.km=400+i;
    const saved=state.up.clone(), start=utc;
    get('yearStart').onclick();
    utc=annual.advance(.5);
    get('yearPause').onclick();
    get('yearViews').children[0].onclick();
    utc=annual.advance(.5);
    assert.equal(state.km,.025);
    assert.equal(get('clouds').checked,true);
    if(i%2===0) {
      get('yearExit').onclick();
      assert.deepEqual(state.up,saved);
      assert.equal(state.km,400+i);
    } else {
      endYear();
      assert.equal(state.km,.025);
    }
    endYear();
    assert.equal(restores,i+1);
    assert.equal(utc,start);
    assert.equal(state.year,null);
    assert.ok(state.up===up && state.east===east && state.north===north);
    assert.deepEqual([state.flow,state.zones,get('run').checked,get('freeze22').checked,get('clouds').checked],
      [2,true,true,true,false]);
  }
});
