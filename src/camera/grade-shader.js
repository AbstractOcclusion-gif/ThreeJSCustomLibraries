// Final colour transform, optionally composed with a host's own HDR sampling.
// uEncode (a uniform the host may give, false without it): the frame goes into a buffer for one more pass, such as
// antialiasing, which wants it as the screen shows it. It is then written display-encoded; on the screen Three does that.
export function gradeShader(source = 'texture2D(tDiffuse,vUv).rgb', declaration = 'uniform sampler2D tDiffuse;') {
  return `${declaration}uniform int uMode;uniform bool uEncode;uniform float uExposure,uContrast,uSaturation,uVignette;varying vec2 vUv;
   #include <tonemapping_pars_fragment>
   vec3 NeutralTM(vec3 c){const float K=.76,D=.15;float x=min(c.r,min(c.g,c.b));c-=x<.08?x-6.25*x*x:.04;float pk=max(c.r,max(c.g,c.b));if(pk<K)return c;float d=1.0-K,np=1.0-d*d/(pk+d-K);c*=np/pk;return mix(c,vec3(np),1.0-1.0/(D*(pk-np)+1.0));}
   void main(){vec3 c=max(${source},vec3(0.0))*uExposure;
    if(uMode==1)c=AgXToneMapping(c);else if(uMode==2)c=NeutralTM(c);else if(uMode==3)c=ACESFilmicToneMapping(c);else if(uMode==4)c=ReinhardToneMapping(c);
    c=max(.18*pow(max(c/.18,vec3(0.0)),vec3(uContrast)),vec3(0.0));c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,uSaturation),vec3(0.0));
    c*=mix(1.0,1.0-smoothstep(.2,.75,length(vUv-.5)),uVignette);gl_FragColor=vec4(c,1.0);
    if(uEncode)gl_FragColor=sRGBTransferOETF(gl_FragColor);
    #include <colorspace_fragment>
   }`;
}
