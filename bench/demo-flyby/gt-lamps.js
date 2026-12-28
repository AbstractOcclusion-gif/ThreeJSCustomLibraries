import {Vector2} from 'three';
// The GT's outer rear lenses share a texture with the stop lamps. Mask in
// baked body coordinates so a turn never changes the dash or front headlights.
export function gtSignals(body) {
  const lens = body.children.find((n) => n.material.name === 'bodyMAT').material;
  const lamps = {value: new Vector2()};
  lens.onBeforeCompile = (shader) => {
    shader.uniforms.gtSignal = lamps;
    shader.vertexShader =
      'varying vec3 gtPanel;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n gtPanel=position;');
    shader.fragmentShader =
      'varying vec3 gtPanel; uniform vec2 gtSignal;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
    vec3 loc=vec3(abs(gtPanel.x),gtPanel.yz);
    float rear=1.-smoothstep(.043,.051,distance(loc,vec3(.50,.628,-1.974)));
    float front=1.-smoothstep(.055,.078,length((loc-vec3(.602,.505,1.839))*vec3(1.,1.9,.63)));
    float signalLit=gtPanel.x>0.?gtSignal.x:gtSignal.y;
    totalEmissiveRadiance=mix(totalEmissiveRadiance,vec3(5.,1.45,.036),max(rear,front)*signalLit);`,
      );
  };
  return (flash) => lamps.value.set(Number(flash === -1 || flash === 2), Number(flash === 1 || flash === 2));
}
