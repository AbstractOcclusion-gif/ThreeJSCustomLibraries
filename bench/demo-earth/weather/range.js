// The valley pass reuses A for a premultiplied square-root distance.
// Bilinear filtering therefore ignores clear texels at the cloud fringe.
export const rangeGLSL = `
float cloudKm(vec4 samples){
 float d=samples.a/max(samples.g,.004);
 return 64.*d*d;
}
float inFront(vec4 samples,float surfaceKm){
 float d=cloudKm(samples);
 float band=max(.035,d*.085);
 return smoothstep(d-band,d+band,surfaceKm);
}
`;
