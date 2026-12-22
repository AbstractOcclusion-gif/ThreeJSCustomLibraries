import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {deckGeometry, DeckLookup} from './decks.js';
import {conductorSpans, supportFrames, latticeGeometry, WireBuilder, wireMaterial} from './conductors.js';

function tint(geometry, hex) {
  const color = new T.Color(hex);
  const values = new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
  for (let i = 0; i < values.count; i++) values.setXYZ(i, color.r, color.g, color.b);
  geometry.setAttribute('tint', values);
  geometry.deleteAttribute('uv');
  return geometry;
}
function batch(parts, material) {
  const mesh = new T.Mesh(mergeGeometries(parts), material);
  for (const part of parts) part.dispose();
  return mesh;
}
function decks(pack, ground) {
  const parts = [];
  for (const deck of pack.bridges) {
    // Fill the small grade gap where the survey meets a filtered 7.8 m grid.
    const path = deck.points;
    const join = (p, next) => {
      const dx = p[0] - next[0],
        dz = p[2] - next[2],
        len = Math.hypot(dx, dz) || 1;
      const reach = Math.min(18, 3 + Math.max(0, p[1] - ground(p[0], p[2])) * 3);
      const x = p[0] + (reach * dx) / len,
        z = p[2] + (reach * dz) / len,
        y = ground(x, z) - 0.15;
      return [x, y, z, y - 0.8];
    };
    deck.points = [join(path[0], path[1]), ...path, join(path.at(-1), path.at(-2))];
    parts.push(deckGeometry(deck, pack.parapetWidthM, pack.parapetHeightM));
    let length = 0;
    const lengths = path.map((a, i) => {
      if (i) length += Math.hypot(a[0] - path[i - 1][0], a[2] - path[i - 1][2]);
      return length;
    });
    const spans = Math.ceil(length / 42);
    for (let k = 1; k < spans; k++) {
      const s = (k * length) / spans,
        j = lengths.findIndex((v) => v >= s);
      const a = path[j - 1],
        b = path[j],
        t = (s - lengths[j - 1]) / (lengths[j] - lengths[j - 1]);
      const [x, , z, top] = a.map((v, i) => T.MathUtils.lerp(v, b[i], t));
      const base = ground(x, z) - 3;
      if (top < base + 2) continue;
      const angle = Math.atan2(b[0] - a[0], b[2] - a[2]);
      for (const [w, h, d, y] of [
        [deck.widthM * 0.43, top - base, 1.9, (top + base) / 2],
        [deck.widthM * 0.91, 1.3, 2.4, top - 0.56],
      ]) {
        const pier = new T.BoxGeometry(w, h, d).toNonIndexed().rotateY(angle).translate(x, y, z);
        parts.push(tint(pier, 0xaaa18f));
      }
    }
  }
  return parts;
}
export function createStructures(scene, pack, ground, uniforms, lighting) {
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
    attribute vec3 tint;
    varying vec3 vTint,vNormal,vWorld;
    void main(){
      vTint=tint; vNormal=normal; vWorld=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    ${lighting}
    varying vec3 vTint,vNormal,vWorld;
    void main(){
      gl_FragColor=vec4(illuminate(vWorld,normalize(vNormal),vTint,vec3(0.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const bridge = batch(decks(pack, ground), material);
  const pylons = [],
    builder = new WireBuilder();
  for (const line of pack.lines) {
    supportFrames(line).forEach(({x, z, acrossX, acrossZ}, i) => {
      const g = latticeGeometry(line.supports[i].heightM);
      g.rotateY(Math.atan2(acrossX, acrossZ) - Math.PI / 2);
      g.translate(x, ground(x, z), z);
      pylons.push(tint(g, 0x889395));
    });
    for (const {points, wire} of conductorSpans(line, ground))
      builder.polyline(points, wire === 'earth' ? 0.012 : 0.024, new T.Color(0x8d959a));
  }
  const towers = batch(pylons, material);
  const cable = wireMaterial(1.45, uniforms.flightLight);
  const wires = new T.Mesh(builder.toGeometry(), cable);
  wires.renderOrder = 10;
  wires.onBeforeRender = (renderer) => renderer.getDrawingBufferSize(cable.uniforms.uResolution.value);
  scene.add(bridge, towers, wires);
  return {
    lookup: new DeckLookup(pack),
    update({position: p}, spans, power) {
      bridge.visible = spans && p.y < 3200;
      const near = Math.hypot(p.x + 2950, p.z - 3800, p.y - 330);
      towers.visible = power && near < 3900;
      wires.visible = power && near < 2600;
    },
    dispose() {
      for (const mesh of [bridge, towers, wires]) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      }
      material.dispose();
      cable.dispose();
    },
  };
}
