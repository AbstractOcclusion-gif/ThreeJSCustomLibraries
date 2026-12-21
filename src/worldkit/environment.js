// WK08a: renderer-independent authored physical surface regions. A region is a
// full-width section interval, not a second terrain mesh or a fluid simulation.
// Coefficients are gameplay defaults, independent of the artistic appearance theme.
export const WORLD_SURFACES=Object.freeze(Object.fromEntries(Object.entries({
 earth:{label:'Earth',friction:.52,traction:1,drag:0,diggable:true,color:0x947451},
 rock:{label:'Rock',friction:.8,traction:1,drag:0,diggable:false,color:0x8c9395},
 mud:{label:'Mud',friction:.65,traction:.55,drag:3.2,diggable:true,color:0x67452e},
 sand:{label:'Sand',friction:.55,traction:.72,drag:1.6,diggable:true,color:0xc9ae73},
 snow:{label:'Snow',friction:.36,traction:.75,drag:1.2,diggable:true,color:0xd9e8ef},
 ice:{label:'Ice',friction:.035,traction:.26,drag:0,diggable:false,color:0x86c8dd}
}).map(([id,value])=>[id,Object.freeze(value)])));
export const WORLD_ENVIRONMENT_DEFAULTS=Object.freeze({surface:'earth',windSpeed:0,windHeading:0});
export const SURFACE_ZONE_LIMIT=64;
export function resolveWorldEnvironment(settings={}){
 if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Invalid environment settings');
 const result={...WORLD_ENVIRONMENT_DEFAULTS,...settings};
 if(!Object.hasOwn(WORLD_SURFACES,result.surface)||!Number.isFinite(result.windSpeed)||result.windSpeed<0||result.windSpeed>30||!Number.isFinite(result.windHeading)||result.windHeading<0||result.windHeading>360)throw Error('Invalid environment surface or wind');
 return result;
}
export function validateSurfaceZones(zones=[],bounds,cell){
 if(!Array.isArray(zones)||zones.length>SURFACE_ZONE_LIMIT)throw Error('Invalid surface zones');
 for(const zone of zones){
  if(!zone||typeof zone.id!=='string'||!zone.id||zone.kind!=='surface'||!Object.hasOwn(WORLD_SURFACES,zone.material)||!Array.isArray(zone.x)||zone.x.length!==2||!zone.x.every(Number.isFinite)||zone.x[0]<bounds[0]||zone.x[1]>bounds[1]||zone.x[1]-zone.x[0]<cell-1e-8)throw Error('Invalid surface zone');
 }
 return zones;
}
export function createEnvironmentQueries({document,bed,soil,sample}){
 const options=resolveWorldEnvironment(document.environment),zones=(document.surfaceZones??[]).map(z=>({...z,x:[...z.x]})),[left,right]=document.bounds.x,half=document.settings.thickness/2;
 const heading=options.windHeading*Math.PI/180,wind=Object.freeze({x:Math.cos(heading)*options.windSpeed,z:Math.sin(heading)*options.windSpeed,speed:options.windSpeed,gust:0});
 function materialAt(x,z=0){
  if(![x,z].every(Number.isFinite)||x<left||x>right||Math.abs(z)>half)return null;
  let zone=null;for(let i=zones.length-1;i>=0;i--)if(x>=zones[i].x[0]&&x<=zones[i].x[1]){zone=zones[i];break;}
  return {material:zone?.material??options.surface,zoneId:zone?.id??null};
 }
 function surfaceAt(x,z=0){
  const local=materialAt(x,z);if(!local)return null;
  const {material,zoneId}=local,height=bed.bedAt(x),normal={x:0,y:0};
  soil.outward(x,height,normal);
  return {material,zoneId,height,normal:[normal.x,normal.y,0],...WORLD_SURFACES[material]};
 }
 function queryEnvironment(x,y,z=0){
  if(![x,y,z].every(Number.isFinite))throw Error('Invalid environment coordinates');
  const medium=sample(x,y,z),surface=surfaceAt(x,z);
  return {...medium,surface,gravity:[0,-document.settings.gravity,0],wind:medium.medium==='air'?wind:null,current:medium.medium==='water'?(medium.current??[medium.flow??0,0,0]):null};
 }
 return {materialAt,surfaceAt,queryEnvironment,environment:options,wind};
}
