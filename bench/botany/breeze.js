// Add one common displacement to the lit and depth passes. Every vertex
// on a junction follows the same wave, including the adjoining branch.
export function breeze(material,time){
  const original=material.onBeforeCompile,cache=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>cache+'-hedgerow';
  material.onBeforeCompile=(shader,renderer)=>{
    original.call(material,shader,renderer);
    shader.uniforms.bushWind=time;
    shader.vertexShader='uniform vec3 bushWind;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 point=(instanceMatrix*vec4(position,1.)).xyz;
      float sway=max(0.,position.y);
      float wave=sin(bushWind.z*1.3+point.x*.8+point.z*.6);
      float flutter=sin(bushWind.z*3.1+dot(point,vec3(7.,9.,5.)));
      vec2 bend=bushWind.xy*sway*(.004*wave+.00088*flutter);
      transformed += transpose(mat3(instanceMatrix))*vec3(bend.x,0.,bend.y);`);
  };
}
