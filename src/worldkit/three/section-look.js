// The photo-albedo textures already have color. Tint them gently in linear
// light rather than multiplying them by a second, nearly black soil color.
export const SECTION_LOOK=Object.freeze({textureTint:.35,untexturedLift:.08});
export function sectionGroundTint(color,textured){
 const amount=textured?SECTION_LOOK.textureTint:1-SECTION_LOOK.untexturedLift;
 return color.map(v=>1+(v-1)*amount);
}
// Keep the one-surface path for large worlds and for the canonical Wormer host.
// A small editor scene can use the existing independent basin projection.
export const SECTION_OPTICS=Object.freeze({maxSeparate:3});
export function groupSectionWater(parts,mode='shared'){
 if(!['shared','per-basin'].includes(mode))throw Error('Invalid water optics mode');
 return parts.length===0?[]:mode==='per-basin'&&parts.length<=SECTION_OPTICS.maxSeparate?parts.map(p=>[p]):[parts];
}
