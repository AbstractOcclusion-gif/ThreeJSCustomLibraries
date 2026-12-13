// Opt-in aerodynamic force for a host-supplied exposed area and drag coefficient.
// Wind and body velocity are world-space m/s; mass/area belong to the host.
// Gameplay acceleration cap prevents extreme impulses on small creatures.
export const WORLD_AIR=Object.freeze({density:1.225,maxAcceleration:12});
export function airDragForce({wind,velocity,mass,area,coefficient=1,exposure=1}){
 if(!wind||!Array.isArray(velocity)||velocity.length!==3||![wind.x,wind.z,...velocity,mass,area,coefficient,exposure].every(Number.isFinite)||mass<=0||area<0||coefficient<0||exposure<0||exposure>1)throw Error('Invalid aerodynamic body');
 const dx=wind.x-velocity[0],dy=-velocity[1],dz=wind.z-velocity[2],speed=Math.hypot(dx,dy,dz);
 const factor=Math.min(.5*WORLD_AIR.density*coefficient*area*exposure*speed,mass*WORLD_AIR.maxAcceleration/Math.max(1e-9,speed));
 return [dx*factor,dy*factor,dz*factor].map(v=>v===0?0:v);
}
