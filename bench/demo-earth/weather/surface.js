import {Vector2} from 'three';
// Move short wave texture and foam in metres. Macro displacement and the
// CPU height query keep their original shared phases and shoreline mask.
export function currentDrift(scene) {
  const offset = {value: new Vector2()};
  let found = false;
  scene.traverse(({material: m}) => {
    if (!m?.uniforms?.flightTiles || found) return;
    const point = 'vec2 p=vec2(dot(vSource,wind),dot(vSource,crosswind));';
    if (!m.fragmentShader.includes(point)) return;
    m.uniforms.currentOffset = offset;
    m.fragmentShader =
      'uniform vec2 currentOffset;\n' +
      m.fragmentShader.replace(point, point.replaceAll('vSource', '(vSource-currentOffset)'));
    m.needsUpdate = true;
    found = true;
  });
  if (!found) throw Error('Missing Flyby surface drift hook');
  return (velocity, dt) => {
    if (!velocity) return;
    offset.value.x += velocity[0] * dt;
    offset.value.y -= velocity[1] * dt;
  };
}
