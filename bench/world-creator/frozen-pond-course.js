import {createWorldDocument} from '../../src/worldkit/document.js';
import {SECTION_ICE} from '../../src/worldkit/ice-policy.js';
export function createFrozenPondCourse(){
 const doc=createWorldDocument();
 return {...doc,id:'frozen-pond-course',terrain:[[-12,1],[-9,1],[-8,-1.5],[3,-1.5],[5,1],[12,1]],digs:[],sculpt:[],objects:[],
 water:[{id:'frozen-pond',kind:'basin',x:[-9,5],level:1,ice:{frozen:true,breakEnergy:SECTION_ICE.breakEnergy}}],links:[],boundaries:[],
 environment:{surface:'earth',windSpeed:0,windHeading:0},surfaceZones:[],appearance:{theme:'frost',density:.12,depth:1,foreground:false,textures:false}};
}
