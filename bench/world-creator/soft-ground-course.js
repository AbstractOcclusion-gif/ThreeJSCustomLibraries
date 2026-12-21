// Authored calibration world, not a new physics scene. The ordinary editor,
// runtime, existing material profiles and Explore critter are used unchanged.
import {createWorldDocument} from '../../src/worldkit/document.js';
export function createSoftGroundCourse(){
 const doc=createWorldDocument();
 return {...doc,id:'soft-ground-course',terrain:[[-12,-1.5],[12,-1.5]],water:[],links:[],boundaries:[],objects:[],digs:[],sculpt:[],
  environment:{surface:'earth',windSpeed:0,windHeading:0},
  surfaceZones:[
   {id:'mud-course',kind:'surface',material:'mud',x:[-10,-5]},
   {id:'snow-course',kind:'surface',material:'snow',x:[-5,0]},
   {id:'sand-course',kind:'surface',material:'sand',x:[0,4]},
   {id:'ice-course',kind:'surface',material:'ice',x:[4,8]},
   {id:'rock-course',kind:'surface',material:'rock',x:[8,12]}
  ],appearance:{...doc.appearance,density:.12,foreground:false,textures:false}};
}
