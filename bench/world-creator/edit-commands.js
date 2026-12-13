// Pure authoring helpers. World coordinates remain authoritative; a drag
// commits one document edit and preserves the existing object's depth.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function assetDragPosition(doc,position,x,y){
 if(![x,y,...position].every(Number.isFinite))throw Error('Invalid asset drag');
 const {cell}=doc.settings,[left,right]=doc.bounds.x,[bottom,top]=doc.bounds.y;
 return [clamp(Math.round(x/cell)*cell,left,right),clamp(Math.round(y/cell)*cell,bottom,top),position[2]];
}
export function moveWorldAsset(doc,id,x,y){
 const object=doc.objects.find(o=>o.id===id);if(!object)throw Error('Missing asset '+id);
 object.position=assetDragPosition(doc,object.position,x,y);return object.position;
}
export function extendBrushStroke(points,point,spacing,{max=500,end=false}={}){
 if(!(spacing>0)||!point.every(Number.isFinite))throw Error('Invalid brush stroke');
 if(points.length>=max)return;
 if(!points.length){points.push([...point]);return;}
 const last=points.at(-1),distance=Math.hypot(point[0]-last[0],point[1]-last[1]);
 if(distance<spacing){if(end&&distance>1e-8)points.push([...point]);return;}
 const count=Math.max(1,Math.ceil(distance/spacing));
 for(let i=1;i<=count&&points.length<max;i++)points.push([last[0]+(point[0]-last[0])*i/count,last[1]+(point[1]-last[1])*i/count]);
}
