import * as T from 'three';

export const lights={
  day:[[-2,5,3],0xfff2d6,2.38,0xe6f1ff,1.15,1.33,'#365343'],
  sunset:[[-4,1.6,1],0xffb05a,3.8,0xffdb9c,1.1,.94,'#604533'],
  rim:[[1,1,-3],0xffe6ae,4.7,0xf6f8ff,.46,1.17,'#244553'],
  side:[[4,1,-1.8],0xffedcc,3.12,0xffefd7,.59,.93,'#424b40'],
};

export function prepare(model){
  const g=new T.BufferGeometry();
  const indexed=model.joined<model.position.length/3 && !model.fruits;
  if(indexed)g.setIndex(model.joins);
  for(const key of ['position','color','surface']){
    const vertices=model[key]??new Float32Array(model.position.length);
    if(!indexed){g.setAttribute(key,new T.Float32BufferAttribute(vertices,3));continue}
    const attribute=new T.BufferAttribute(new Float32Array(3*model.joined),3);
    for(let i=0;i<model.joins.length;i++)attribute.setXYZ(model.joins[i],vertices[3*i],vertices[3*i+1],vertices[3*i+2]);
    g.setAttribute(key,attribute);
  }
  g.computeVertexNormals();g.computeBoundingBox();
  return g;
}
