// Authored frozen-basin policy. Values are gameplay calibration, not ice safety ratings.
export const SECTION_ICE=Object.freeze({breakEnergy:40,minEnergy:1,maxEnergy:10000,breachRadius:.8,maxFrozenBasins:4,maxCells:4096});
export function validateBasinIce(ice){
 if(!ice||typeof ice!=='object'||Array.isArray(ice)||typeof ice.frozen!=='boolean'||!Number.isFinite(ice.breakEnergy)||ice.breakEnergy<SECTION_ICE.minEnergy||ice.breakEnergy>SECTION_ICE.maxEnergy)throw Error('Invalid frozen basin settings');
 return ice;
}
export function impactEnergy(mass,speed){
 if(!Number.isFinite(mass)||mass<=0||!Number.isFinite(speed)||speed<0)throw Error('Invalid ice impact');
 return .5*mass*speed*speed;
}
export function createIceBodyBridge(){
 const bodies=new Set();let world=null;
 return {
  addBody(body){bodies.add(body);world?.addBody(body);},
  removeBody(body){if(bodies.delete(body))world?.removeBody(body);},
  attach(next){if(world===next)return;if(world)for(const b of bodies)world.removeBody(b);world=next;if(world)for(const b of bodies)world.addBody(b);},
  clear(){if(world)for(const b of bodies)world.removeBody(b);bodies.clear();world=null;},
  get size(){return bodies.size;}
 };
}
