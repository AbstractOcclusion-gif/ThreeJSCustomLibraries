export const finish=`
  diffuseColor.rgb*=stone*(1.-amount*.48);
  roughnessFactor=mix(shine,.233,amount);
`;
export const bump=`
  vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
  vec3 rx=cross(sy,normal),ry=cross(normal,sx);
  float det=dot(sx,rx);
  vec2 change=vec2(dot(slope,dFdx(q)),dot(slope,dFdy(q)))*relief*quality;
  vec3 grad=(rx*(dFdx(heightRelief)+change.x)+ry*(dFdy(heightRelief)+change.y))*sign(det)/max(1.e-13,abs(det));
  normal=normalize(normal-grad/max(1.,length(grad)*1.32));
`;
