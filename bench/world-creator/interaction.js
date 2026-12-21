// The editor owns one captured pointer. Preview transforms never mutate the
// authored document or live colliders; release is a single undoable commit.
import {assetDragPosition,extendBrushStroke} from './edit-commands.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const DRAG=Object.freeze({threshold:5,brushShare:.45,wheelZoom:.0015});
export function mountWorldInteraction({canvas,view,editor,getDoc,mode,loading,camera,simulate,report,liveBrush=()=>false,simulateStroke=()=>{}}){
 let active=null;
 const edit=()=>mode()==='edit';
 function restore(a){if(a?.asset)view.previewAsset(a.asset.id,a.asset.position);}
 function cancel(){const a=active;active=null;restore(a);if(a&&canvas.hasPointerCapture(a.id))canvas.releasePointerCapture(a.id);}
 function down(e){
  if(loading()||active||!e.isPrimary||e.button!==0||editor.tool()==='ripple'&&!['explore'].includes(mode()))return;
  const tool=editor.tool(),a={id:e.pointerId,x:e.clientX,y:e.clientY,tool,mode:mode(),moved:false};active=a;
  try{
   canvas.setPointerCapture(e.pointerId);
   if(edit()&&tool==='navigate')a.pan=camera.pan();
   else if(edit()&&tool==='select'){
    const asset=view.pickAsset(e);editor.selectObject(asset?.id??'');
    if(asset){const p=view.pick(e,asset.position[2]);if(p)a.asset={...asset,offset:[asset.position[0]-p[0],asset.position[1]-p[1]]};}
   }else if(edit()&&['dig','fill'].includes(tool)){const p=view.pick(e);if(p)a.stroke=[p];}
   else if(a.mode==='simulate'&&liveBrush()){const p=view.pick(e);if(p){a.liveStroke=[p];simulateStroke([p]);}}
  }catch(error){cancel();report(error.message);}
 }
 function move(e){
  const a=active;if(!a||e.pointerId!==a.id)return;
  if(loading()||mode()!==a.mode||editor.tool()!==a.tool){cancel();return;}
  a.moved||=Math.hypot(e.clientX-a.x,e.clientY-a.y)>DRAG.threshold;
  try{
   if(a.pan!==undefined){const w=Math.max(1,canvas.clientWidth);camera.set(clamp(a.pan-(e.clientX-a.x)/w/camera.zoom(),0,1),camera.zoom());}
   else if(a.asset&&a.moved){const p=view.pick(e,a.asset.position[2]);if(p){a.destination=assetDragPosition(getDoc(),a.asset.position,p[0]+a.asset.offset[0],p[1]+a.asset.offset[1]);view.previewAsset(a.asset.id,a.destination);}}
   else if(a.stroke){const p=view.pick(e);if(p)extendBrushStroke(a.stroke,p,Math.max(getDoc().settings.cell,editor.digRadius()*DRAG.brushShare));}
   else if(a.liveStroke){const p=view.pick(e);if(p){const n=a.liveStroke.length;extendBrushStroke(a.liveStroke,p,Math.max(getDoc().settings.cell,editor.digRadius()*DRAG.brushShare));if(a.liveStroke.length>n){simulateStroke(a.liveStroke.slice(n));a.liveStroke=[a.liveStroke.at(-1)];}}}
  }catch(error){cancel();report(error.message);}
 }
 function up(e){
  const a=active;if(!a||e.pointerId!==a.id)return;
  move(e);if(active!==a)return;active=null;
  try{
   if(a.asset){restore(a);if(a.destination&&a.destination.some((v,i)=>v!==a.asset.position[i]))editor.moveAsset(a.asset.id,a.destination[0],a.destination[1]);return;}
   if(a.mode==='edit'&&['select','navigate'].includes(a.tool))return;
   if(a.liveStroke)return;
   if(a.stroke){const p=view.pick(e);if(p)extendBrushStroke(a.stroke,p,Math.max(getDoc().settings.cell,editor.digRadius()*DRAG.brushShare),{end:true});editor.stroke(a.stroke);return;}
   if(a.moved)return;
   const p=view.pick(e);if(!p)return;const [x,y]=p,doc=getDoc();
   if(x<doc.bounds.x[0]||x>doc.bounds.x[1]||y<doc.bounds.y[0]||y>doc.bounds.y[1])return;
   if(a.mode==='edit')editor.place(x,y);else simulate(x,y,a.mode);
  }catch(error){report(error.message);}
  finally{if(canvas.hasPointerCapture(a.id))canvas.releasePointerCapture(a.id);}
 }
 function lost(e){if(active?.id===e.pointerId)cancel();}
 function wheel(e){if(!edit()||active||loading())return;e.preventDefault();camera.set(camera.pan(),clamp(camera.zoom()*Math.exp(-e.deltaY*DRAG.wheelZoom),1,4));}
 const handlers={pointerdown:down,pointermove:move,pointerup:up,pointercancel:lost,lostpointercapture:lost,wheel};
 for(const [type,fn] of Object.entries(handlers))canvas.addEventListener(type,fn,type==='wheel'?{passive:false}:undefined);
 return {cancel,dispose(){cancel();for(const [type,fn] of Object.entries(handlers))canvas.removeEventListener(type,fn);}};
}
