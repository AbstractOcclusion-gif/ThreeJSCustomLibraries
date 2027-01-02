import * as T from 'three';

export function treeMesh(geometry,map,name,alphaTest){
  const material=new T.MeshStandardMaterial({map,side:T.DoubleSide,vertexColors:true,
    alphaTest,roughness:.86});
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}
