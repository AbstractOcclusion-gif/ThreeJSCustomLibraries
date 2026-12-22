// The visual march and aircraft probe must agree on the shape of the cloud.
export const densityGLSL = `
float cloudMass(inout vec3 pos,float h,float cut,out vec4 cell,out vec4 curl){
  cell=textureLod(tower,pos,0.);
  if(cell.r<cut-.13)return 0.;
  curl=textureLod(eddy,pos*vec3(9.,9.,2.)+vec3(.11,.37,.09),0.)-.5;
  pos+=curl.xyz*vec3(.024,.024,.059);
  cell=textureLod(tower,pos,0.);
  float d=cell.r-cut+.065*curl.w;
  return smoothstep(-.032,.094,d)*smoothstep(0.,.05,h)*(1.-smoothstep(.88,1.,h));
}
`;
