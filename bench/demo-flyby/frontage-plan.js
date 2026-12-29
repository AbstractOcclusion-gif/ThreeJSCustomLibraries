// A small hand-checked sample. The location check also protects against
// reordered lots or a new outline. Observations are bay counts, not licences
// to draw generic residential windows across adjoining party walls.
// See COLLIOURE.md for Panoramax photo IDs, provenance and uncertainties.
export const quay = new Map([
  [
    2012,
    [
      [-58.1, 470, 1],
      [-50.9, 470.2, 3],
      [-46.4, 467.7, 2],
    ],
  ],
  [1999, [[-81.8, 469.5, 4]]],
  [2440, [[-30.6, 462, 1]]],
  [2214, [[-219, 394.8, 3]]],
  [2212, [[-227.5, 413.6, 3]]],
]);
// Wall colour, storeys and joinery colour read on the same photos.
// 2012 has four full levels on the canal and a small attic under the gable.
const painted = new Map([
  [2012, [238, 206, 161, 4, 91, 123, 150]],
  [1999, [236, 202, 144, 4, 51, 70, 113]],
  [2214, [226, 204, 140, 2, 42, 50, 95]],
  [2212, [215, 206, 186, 4, 160, 200, 186]],
]);
const roles = {house: 1, apartments: 2, mixed: 3, shop: 3, retail: 4, hall: 5, annex: 6, chapel: 7};
const spacing = [0, 3.55, 2.77, 3.18, 5.4, 7.6, 5.1, 3.9];

// Pick a likely entrance among the exposed edges. Use the existing
// enclosure values, with a bias toward substantial street-facing walls.
export function planFrontage(entry, paint, j, options) {
  const {id, hull, model} = entry;
  const observed = options.quayCounts && quay.get(id);
  const role = options.frontageUse ? roles[model] : 0;
  let best = -1,
    front;
  for (const e of hull.facades) {
    const score = e.span * (1 - (0.92 * paint[j + 12 + e.side]) / 255);
    if (score > best) {
      front = e;
      best = score;
    }
  }
  for (const e of hull.edges) {
    e.role = role;
    e.bays = 0;
    e.door = 0;
    if (role) {
      e.bays = Math.max(1, Math.round((2 * e.span) / (entry.type?.bay ?? spacing[role])));
      if (e === front && e.span > 1.3) e.door = role === 1 || role === 3 ? 1 : Math.ceil(e.bays / 2);
    }
    const match = observed && observed.find(([x, z]) => Math.hypot(x - e.x, z - e.z) < 0.25);
    if (match) {
      e.bays = match[2];
      if (id === 2440) {
        e.role = 8;
        e.door = 1;
      } else if (e.door) e.door = Math.min(e.door, e.bays);
    }
  }
  const seen = observed && painted.get(id);
  if (seen) paint.set(options.storeys ? seen : [...seen.slice(0, 3), paint[j + 7], ...seen.slice(4)], j + 4);
}

// Sills, door panels, shop transoms and arch heads use the existing wall
// draw. The window shader still handles the upper storeys of mixed uses.
export const streetGLSL = `
bool streetFinish(vec3 plan,vec2 cell,vec2 aa,float level,float depth,float height,
                  vec3 plaster,vec3 wood,float fine,out vec3 paint,out vec3 light){
 float role=plan.x;
 if(role<.5)return false;
 bool entry=abs(floor(cell.x)+1.-plan.y)<.25;
 float x=abs(fract(cell.x)-.5);
 float y=height-depth;
 float w=max(.014,aa.x);
 float edge=max(.025,aa.y*2.9);
 paint=plaster;
 light=vec3(0.);
 if(role>7.5){
   // Stone market gable: single high opening and one broad entrance.
   vec2 brick=metric*vec2(2.3,4.2);
   brick.x+=floor(brick.y)*.5;
   paint=vec3(.31,.245,.17)*(.78+.36*fract(dot(floor(brick),vec2(.713,.527))));
   float gap=max(abs(fract(brick.x)-.5),abs(fract(brick.y)-.5));
   paint+=vec3(.075)*smoothstep(.42,.49,gap)*fine;
   float high=band(x,.057,w)*band(abs(depth-1.6),.82,edge);
   float gate=band(x,.104,w)*band(abs(y-1.25),1.42,edge);
   paint=mix(paint,vec3(.04,.044,.036),max(gate,high));
   return true;
 }
 if(role>6.5){
   float t=depth/height;
   float lancet=length(vec2(x/.15,max(.0,.32-t)/.19));
   float pane=band(lancet,1.,w*4.)*band(abs(t-.38),.24,.014);
   paint=mix(plaster,vec3(.046,.065,.09),pane);
   light=vec3(.5,.23,.09)*pane;
   if(!entry||y>2.65)return true;
 }else if(role>4.5)return false;
 bool shop=role>2.5&&role<4.5;
 if((!entry&&!shop)||y>min(3.12,height)||y<-.18)return false;
 float wide=shop?.412:(role>1.5?.24:.183);
 float lintel=shop?2.54:2.33;
 if(shop&&role<3.5)lintel-=.47*pow(min(1.,x/wide),4.);
 float frame=band(x,wide+.036,w)*band(abs(y-lintel*.5),lintel*.5+.09,edge);
 float pane=band(x,wide,w)*band(abs(y-lintel*.5),lintel*.5,edge);
 vec3 leaf=mix(wood,vec3(.019,.04,.055),shop?.91:.16);
 if(shop){
   float mullion=band(abs(x-.205),.009,w);
   leaf+=vec3(.14,.126,.094)*max(mullion,band(abs(y-1.92),.045,edge));
   leaf+=vec3(.04,.064,.071)*smoothstep(.65,1.8,y);
   light=vec3(.75,.35,.13)*pane;
 }else{
   leaf*=.7+.3*band(abs(x-.09),.056,w);
   leaf=mix(leaf,vec3(.06,.085,.12),smoothstep(1.81,1.87,y));
 }
 if(entry)leaf+=vec3(.49,.31,.095)*band(abs(x-wide*.69),.019,w)*band(abs(y-1.07),.12,edge)*fine;
 paint=mix(plaster,vec3(.51,.42,.31),frame);
 paint=mix(paint,leaf,pane);
 paint*=.71+.29*smoothstep(.0,.36,y);
 return true;
}`;
