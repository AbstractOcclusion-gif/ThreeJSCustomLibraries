import test from 'node:test';
import assert from 'node:assert/strict';
import {assetDragPosition,moveWorldAsset,extendBrushStroke} from '../../bench/world-creator/edit-commands.js';
import {mountWorldInteraction} from '../../bench/world-creator/interaction.js';
const fixture=()=>({bounds:{x:[-2,2],y:[-1,3]},settings:{cell:.25},objects:[{id:'a',position:[0,1,-4],params:{size:2}},{id:'b',position:[1,0,0],params:{}}]});
test('asset drag previews are pure, quantized and depth preserving',()=>{
 const d=fixture(),before=JSON.stringify(d);
 assert.deepEqual(assetDragPosition(d,d.objects[0].position,.63,1.14),[.75,1.25,-4]);
 assert.equal(JSON.stringify(d),before);
 assert.deepEqual(moveWorldAsset(d,'a',5,-3),[2,-1,-4]);
 assert.deepEqual(d.objects[0].params,{size:2});assert.deepEqual(d.objects[1],fixture().objects[1]);
 assert.throws(()=>moveWorldAsset(d,'missing',0,0));assert.throws(()=>moveWorldAsset(d,'a',NaN,0));
});
test('brush stroke keeps bounded continuous stamps and final endpoint',()=>{
 const p=[[0,0]];extendBrushStroke(p,[1,0],.25);extendBrushStroke(p,[1.1,0],.25,{end:true});
 assert.deepEqual(p.at(-1),[1.1,0]);assert.ok(p.every((v,i)=>i===0||Math.hypot(v[0]-p[i-1][0],v[1]-p[i-1][1])<=.250001));
 extendBrushStroke(p,[100,0],.25,{max:8});assert.equal(p.length,8);
});
test('captured object drag commits once; cancellation restores preview',()=>{
 const doc=fixture(),handlers={},preview=[],commits=[],selection=[],errors=[];let captured=null;
 const canvas={clientWidth:100,addEventListener(t,f){handlers[t]=f;},removeEventListener(t){delete handlers[t];},setPointerCapture(id){captured=id;},hasPointerCapture(id){return captured===id;},releasePointerCapture(){captured=null;}};
 const ui=mountWorldInteraction({canvas,view:{pickAsset:()=>({id:'a',position:[...doc.objects[0].position]}),pick:e=>[e.clientX/100,e.clientY/100],previewAsset:(id,p)=>preview.push([...p])},editor:{tool:()=> 'select',selectObject:id=>selection.push(id),moveAsset:(id,x,y)=>{commits.push(id);moveWorldAsset(doc,id,x,y);}},getDoc:()=>doc,mode:()=> 'edit',loading:()=>false,camera:{},simulate(){},report:e=>errors.push(e)});
 const event=(x,y)=>({pointerId:1,isPrimary:true,button:0,clientX:x,clientY:y});
 handlers.pointerdown(event(0,0));handlers.pointermove(event(60,0));assert.equal(commits.length,0);assert.deepEqual(preview.at(-1),[.5,1,-4]);
 handlers.pointercancel(event(60,0));assert.deepEqual(preview.at(-1),[0,1,-4]);assert.equal(commits.length,0);
 handlers.pointerdown(event(0,0));handlers.pointermove(event(80,0));handlers.pointerup(event(80,0));
 assert.deepEqual(doc.objects[0].position,[.75,1,-4]);assert.equal(commits.length,1);assert.equal(captured,null);assert.equal(errors.length,0);ui.dispose();
});
