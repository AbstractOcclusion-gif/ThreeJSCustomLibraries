// Explicit opt-in course using the standard WorldKit authored terrain and asset library.
import {createWorldDocument} from '../../src/worldkit/document.js';
function line(a,b,r,spacing=.22){const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/spacing);return Array.from({length:n+1},(_,i)=>[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n,r]);}
export const FLUID_CAVE_STAMPS=Object.freeze({
 tunnel:[...line([-2.8,.85],[-1.4,-.8],.43),...line([-1.4,-.8],[.45,-1.7],.43)],
 skylight:line([2.6,-1.2],[2.6,2.1],.55)
});
export function createFluidCaveCourse(){
 const doc=createWorldDocument();
 return {...doc,id:'fluid-cave-course',waterBackend:'experimental-fluid',bounds:{x:[-6,6],y:[-4,4]},settings:{cell:.2,thickness:2,gravity:9.81,digRadius:.43},
 terrain:[[-6,2.2],[-5,2.2],[-4.3,.35],[-2.8,.35],[-1.8,2.1],[0,2.1],[2,1.9],[4,2.2],[6,2.1]],
 digs:[...line([.15,-1.65],[3.85,-1.65],.95,.32),...line([1.25,-2.35],[3.3,-2.35],.8,.32)],sculpt:[],
 water:[{id:'reservoir',kind:'basin',x:[-5,-1.8],level:1.55}],links:[],
 boundaries:[{id:'spring',kind:'source',target:'reservoir',rate:.35,open:0},{id:'drain',kind:'sink',target:'reservoir',rate:.35,open:0}],
 fluidAnchors:{spring:{x:-3.6,y:1.8,radius:.4},drain:{x:2.5,y:-2.6,radius:.5}},
 objects:[{id:'tree-left',assetId:'nature.tree',position:[-5.5,2.2,-2.1],params:{seed:3,size:1.25}},{id:'tree-right',assetId:'nature.tree',position:[4.8,2.2,-2.4],params:{seed:7,size:1.5}},{id:'rock-right',assetId:'nature.rock',position:[5.3,2.1,-.4],params:{seed:5,size:.55,environment:'woodland',mode:'boulder'}}],
 surfaceZones:[],environment:{surface:'earth',windSpeed:1.5,windHeading:0},appearance:{...doc.appearance,theme:'woodland',density:.4,foreground:false,textures:true}};
}
