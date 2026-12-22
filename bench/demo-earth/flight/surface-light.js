// Adapt Flyby 17's seaLight cache at the E11 integration boundary.
// Keep the original shade, fog and lightning calculations in Flyby.
export function bindSurfaceLight(scene) {
  const scale = {value: 1};
  const touched = new Set();
  const receivers = new Set();
  scene.traverse(({material}) => {
    for (const m of Array.isArray(material) ? material : [material]) {
      if (!m?.uniforms?.seaLight || touched.has(m)) continue;
      const code = m.fragmentShader;
      const land = code.includes('vec3 illuminate(');
      const hook = land ? 'float facing=max(0.,dot(n,light));' : 'float daylight=visible*lit';
      if (!code.includes(hook)) continue;
      touched.add(m);
      receivers.add(land ? 'land' : 'water');
      m.uniforms.cloudShadowFactor = scale;
      const adjust = 'lit=mix(1.,lit,cloudShadowFactor);' + (land ? '' : 'openSky=mix(1.,openSky,cloudShadowFactor);');
      m.fragmentShader = 'uniform float cloudShadowFactor;\n' + code.replace(hook, adjust + '\n ' + hook);
      m.needsUpdate = true;
    }
  });
  if (receivers.size !== 2) throw Error('Missing local land or ocean light binding');
  return (enabled) => {
    scale.value = Number(enabled);
  };
}
