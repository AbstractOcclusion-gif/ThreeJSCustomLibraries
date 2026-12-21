// Rate limiting belongs to the contact source, not the terrain geometry.
// Shared terrain rolling/impact thresholds; stationary contacts do not accumulate stamps.
import {TERRAIN_CONTACT} from '../core/contact-deformation.js';
export function createSurfaceContactTracker(emit){
 let last=null,elapsed=0,lastImpact=-Infinity;
 return {update(contact,dt=contact?.dt??0,reset=false){
  if(reset){last=null;elapsed=0;lastImpact=-Infinity;return false;}
  elapsed+=dt;
  if(!contact)return false;
  const impact=contact.impactSpeed>=TERRAIN_CONTACT.impactSpeed&&elapsed-lastImpact>=TERRAIN_CONTACT.cooldown;
  if(!impact&&last&&Math.hypot(contact.x-last.x,contact.z-last.z)<TERRAIN_CONTACT.printSpacing)return false;
  const accepted=emit({x:contact.x,y:contact.y,z:contact.z,radius:contact.radius,load:1,impact});
  if(accepted){last={x:contact.x,z:contact.z};if(impact)lastImpact=elapsed;}
  return accepted;
 }};
}
