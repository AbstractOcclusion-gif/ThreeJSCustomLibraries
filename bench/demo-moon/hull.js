import {CanvasTexture, CatmullRomCurve3, Group, LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, Vector2, Vector3} from 'three';

// Brushed, lacquered metal. Kept from the model: its own colour, normal and roughness maps.
const METAL = {metalness: 0.82, roughness: 0.36, clearcoat: 0.55, clearcoatRoughness: 0.16, anisotropy: 0.55, envMapIntensity: 1.1};
const COLOUR = 0xc3cace;
const PANELS = {size: 1024, spokes: 24, rings: [0.2, 0.34, 0.5, 0.66, 0.8], line: 3, bump: 1.1};

// Plates, seams and wear: brightness is height for the bump map and roughness for the finish.
function panels() {
  const canvas = Object.assign(document.createElement('canvas'), {width: PANELS.size, height: PANELS.size / 2}),
    pen = canvas.getContext('2d'),
    {width, height} = canvas;
  pen.fillStyle = '#b4b4b4';
  pen.fillRect(0, 0, width, height);
  const rows = [0, ...PANELS.rings, 1];
  for (let r = 1; r < rows.length; r++)
    for (let i = 0; i < PANELS.spokes; i++) {
      const tone = 160 + ((i * 7919 + r * 104729) % 61);
      pen.fillStyle = `rgb(${tone},${tone},${tone})`;
      pen.fillRect((i * width) / PANELS.spokes, rows[r - 1] * height, width / PANELS.spokes, (rows[r] - rows[r - 1]) * height);
    }
  pen.fillStyle = '#383838';
  for (const v of PANELS.rings) pen.fillRect(0, v * height, width, PANELS.line);
  for (let i = 0; i < PANELS.spokes; i++) pen.fillRect((i * width) / PANELS.spokes, 0, PANELS.line, height);
  const map = new CanvasTexture(canvas);
  map.wrapS = RepeatWrapping;
  map.anisotropy = 4;
  return map;
}
// A saucer of the UFO's size, for builds without the private model. Radius 1.
export function standInHull() {
  const curve = (points) => new CatmullRomCurve3(points.map(([x, y]) => new Vector3(x, y, 0)), false, 'centripetal').getPoints(72).map((p) => new Vector2(Math.max(0, p.x), p.y));
  const map = panels(),
    scene = new Group();
  const skin = new MeshStandardMaterial({color: COLOUR, bumpMap: map, bumpScale: PANELS.bump, roughnessMap: map});
  const dome = new MeshPhysicalMaterial({color: 0x0a1216, metalness: 0.1, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03});
  dome.name = 'glass';
  scene.add(
    new Mesh(new LatheGeometry(curve([[0, -0.2], [0.22, -0.2], [0.36, -0.185], [0.6, -0.15], [0.9, -0.108], [0.99, -0.088], [0.985, -0.068], [0.86, -0.028], [0.6, 0.03], [0.42, 0.075], [0.345, 0.115]]), 128), skin),
    new Mesh(new LatheGeometry(curve([[0.345, 0.11], [0.33, 0.165], [0.28, 0.225], [0.17, 0.27], [0, 0.285]]), 96), dome),
  );
  return {scene};
}
// Gives every metal part of a craft the finish above. Glass and unlit lamps stay as they are.
export function finishHull(model) {
  model.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.material.isMeshStandardMaterial) return;
    // Its round shape shades itself. A shadow map would only add teeth to that edge.
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    if (mesh.material.name === 'glass') return;
    const metal = new MeshPhysicalMaterial();
    MeshStandardMaterial.prototype.copy.call(metal, mesh.material);
    metal.defines = {STANDARD: '', PHYSICAL: ''};
    Object.assign(metal, METAL);
    mesh.material.dispose();
    mesh.material = metal;
  });
}
