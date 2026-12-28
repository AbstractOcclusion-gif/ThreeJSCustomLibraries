import * as T from 'three';

// Approximate centre, axis and length of isolated hulls in harbour.webp.
// IGN BD ORTHO observations, in the same metre frame as the shoreline.
// Type and trim are illustrative. No live tracking or vessel identifiers.
export const anchorage = [
  [224, 442, 3.01, 9.3, 'cabin', 0x1d5068],
  [196.9, 468.6, -2.58, 10.6, 'sloop', 0x254872],
  [157.6, 503.2, 2.97, 8.4, 'cabin', 0xb64323],
  [351.6, 507.5, 2.54, 8.1, 'skiff', 0x0b7a82],
  [316.1, 529, 2.73, 8.9, 'sloop', 0x174960],
  [134.2, 534.3, 2.9, 6.6, 'skiff', 0xd77a24],
  [342.3, 553.6, 2.81, 10.1, 'sloop', 0x293d63],
  [215.8, 567.1, 3.02, 5.6, 'skiff', 0x327174],
  [259.4, 573.4, 2.18, 8.7, 'cabin', 0x274876],
  [310.7, 573.3, 2.88, 7.9, 'skiff', 0xb42e23],
  [231.7, 591.2, 2.57, 10.5, 'sloop', 0x2a6672],
  [270.6, 605.1, 2.55, 15.7, 'sloop', 0x164264],
  [151.3, 614.2, 2, 5.5, 'skiff', 0xd76924],
];

// Each template is ten metres long in local +X. Stack cross sections from
// the keel to the coaming, leaving an open well for the seats and cabin.
export function hull(type) {
  const points = [],
    colours = [],
    trim = [];
  const white = 0xefe9d8,
    dark = 0x213341,
    timber = 0xa56339,
    glass = 0x193a4c;
  const powered = type === 'launch';
  const sail = type === 'sloop',
    open = type === 'skiff' || type === 'tender';
  function triangle(a, b, c, colour) {
    const paint = new T.Color(colour ?? white);
    for (const p of [a, b, c]) {
      points.push(...p);
      colours.push(paint.r, paint.g, paint.b);
      trim.push(colour == null ? 1 : 0);
    }
  }
  function quad(a, b, c, d, colour) {
    triangle(a, b, c, colour);
    triangle(c, d, a, colour);
  }
  function solid(g, colour) {
    const pos = g.attributes.position;
    const at = (i) => new T.Vector3().fromBufferAttribute(pos, g.index ? g.index.getX(i) : i).toArray();
    for (let i = 0; i < (g.index?.count ?? pos.count); i += 3) triangle(at(i), at(i + 1), at(i + 2), colour);
    g.dispose();
  }
  function box(x, y, z, l, h, w, c) {
    solid(new T.BoxGeometry(l, h, w).translate(x, y, z), c);
  }
  function spar(a, b, r, c) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b),
      dir = end.clone().sub(start);
    const g = new T.CylinderGeometry(r * 0.8, r, dir.length(), 5, 1, true);
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
    solid(g.applyQuaternion(q).translate(...start.lerp(end, 0.5).toArray()), c);
  }
  const sections = [
    [-5, open ? 0.12 : 1, 0.88],
    [-4, 1.22, 0.81],
    [-2, 1.49, 0.74],
    [0, 1.51, 0.76],
    [2, 1.28, 0.88],
    [3.6, 0.81, 1.04],
    [4.6, 0.33, 1.22],
    [5, 0.025, 1.33],
  ];
  const colour = [dark, null, white, null, open ? timber : white, dark, white];
  let previous;
  for (const [x, w, h] of sections) {
    const section = [
      [0, -0.7],
      [0.78, -0.16],
      [0.88, 0.11],
      [0.96, h - 0.23],
      [1, h - 0.11],
      [1, h],
      [0.89, h],
      [0.79, 0.44],
    ];
    const side = (sign) => section.map(([scale, y]) => [x, y, sign * w * scale]);
    const pair = [side(-1), side(1)];
    if (previous) {
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < colour.length; i++)
          quad(previous[j][i], previous[j][i + 1], pair[j][i + 1], pair[j][i], colour[i]);
      quad(previous[0][7], previous[1][7], pair[1][7], pair[0][7], timber);
      if (x >= 3.6 || x <= -4) quad(previous[0][6], previous[1][6], pair[1][6], pair[0][6], white);
    }
    if (!previous || x === 5)
      for (let i = 0; i < 5; i++) quad(pair[0][i], pair[1][i], pair[1][i + 1], pair[0][i + 1], white);
    previous = pair;
  }
  if (open) {
    for (const x of [-2.7, -1, 0.7, 2.4]) box(x, 0.71, 0, 0.4, 0.11, x > 2 ? 1.95 : 2.39, white);
    if (type !== 'tender') {
      spar([-0.8, 0.58, -0.34], [0.4, 4.1, -0.34], 0.069, timber);
      spar([-3, 1.04, -0.35], [2.5, 3.71, -0.35], 0.087, white);
    }
  } else {
    const ht = sail ? 1.44 : 2.03;
    box(0.23, 0.76, 0, 3.77, 0.63, 2.21, white);
    box(0.12, (1.06 + ht) / 2, 0, 3.3, ht - 1.06, 1.97, glass);
    for (const x of [-1.52, -0.37, 0.9, 1.74]) box(x, (1.06 + ht) / 2, 0, 0.088, ht - 1.06, 2.01, white);
    box(0.12, ht, 0, 3.6, 0.13, 2.22, white);
    box(0.56, ht + 0.08, 0, 0.65, 0.054, 0.78, glass);
    for (const z of [-0.87, 0.87]) box(-2.74, 0.71, z, 2, 0.52, 0.45, white);
    if (sail) {
      const peak = [0.72, 12.4, 0];
      spar([0.72, 1.46, 0], peak, 0.071, white);
      spar([0.69, 2.18, 0], [-3.65, 2.28, 0], 0.17, null);
      for (const a of [
        [4.7, 1.24, 0],
        [-4.7, 0.91, 0],
        [0.6, 0.84, -1.42],
        [0.6, 0.84, 1.42],
      ])
        spar(a, peak, 0.015, dark);
      spar([0.7, 8.35, -1.08], [0.7, 8.35, 1.08], 0.04, white);
      triangle([0.71, 12.36, 0], [-0.13, 12.18, 0], [0.71, 11.98, 0], 0xd0442a);
    } else {
      box(-2.45, 2.06, 0, 1.7, 0.1, 2.28, null);
      for (const z of [-1, 1]) spar([-3, 0.7, z], [-3, 2.04, z], 0.04, white);
      spar([0.1, ht, 0], [0.1, 3.15, 0], 0.048, white);
    }
  }
  if (powered) {
    for (const z of [-0.54, 0.54]) {
      box(-5.14, 0.42, z, 0.62, 0.85, 0.57, dark);
      box(-5.2, 0.79, z, 0.48, 0.12, 0.58, null);
      box(-5.14, -0.28, z, 0.3, 0.85, 0.27, dark);
    }
    box(0.25, 2.18, 0, 0.66, 0.23, 0.55, white);
    for (const sign of [-1, 1]) {
      spar([1.93, 1.35, sign * 1.16], [4.67, 1.58, sign * 0.15], 0.04, white);
      spar([1.93, 0.84, sign * 1.16], [1.93, 1.35, sign * 1.16], 0.036, white);
      spar([4.67, 1.19, sign * 0.15], [4.67, 1.58, sign * 0.15], 0.036, white);
    }
  } else if (type === 'tender') {
    spar([4.75, 1.22, 0], [6.85, 2.52, 0], 0.035, timber);
  } else {
    // Bow pennant line, floating pickup and side fenders.
    spar([4.74, 1.25, 0], [6.68, 0.1, 0], 0.024, timber);
    solid(new T.SphereGeometry(0.21, 7, 5).translate(6.7, 0.1, 0), 0xe56929);
    for (const sign of [-1, 1])
      for (const x of [-1.6, 0.42]) spar([x, 0.72, sign * 1.52], [x, 0.25, sign * 1.54], 0.116, white);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('paint', new T.Float32BufferAttribute(colours, 3));
  g.setAttribute('trim', new T.Float32BufferAttribute(trim, 1));
  g.computeVertexNormals();
  return g;
}

export function hullMaterial(shared, light) {
  return new T.ShaderMaterial({
    uniforms: shared,
    side: T.DoubleSide,
    vertexShader: `
    attribute float trim;
    attribute vec3 paint;
    varying vec3 site,slope,finish;
    void main(){
      site=(instanceMatrix*vec4(position,1.)).xyz;
      slope=normalize(mat3(instanceMatrix)*normal);
      finish=mix(paint,instanceColor,trim);
      gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
    }`,
    fragmentShader: `
    varying vec3 site,slope,finish;
    ${light}
    void main(){
      vec3 normal=normalize(slope)*(gl_FrontFacing?1.:-1.);
      gl_FragColor=vec4(illuminate(site,normal,finish,vec3(0.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}

// One reusable pose per batch. Three copies the matrix at setMatrixAt.
export function floatingPose(height) {
  const pose = new T.Object3D(),
    probe = new T.Vector3();
  const sample = (x, z, camera) => height(probe.set(x, 0, z), camera);
  return (x, z, axis, length, eye, motion) => {
    const c = Math.cos(axis),
      s = Math.sin(axis);
    const mid = sample(x, z, eye);
    let roll = 0,
      pitch = 0;
    if (motion) {
      const l = length * 0.34,
        w = length * 0.13;
      const fore = sample(x + c * l, z + s * l, eye),
        aft = sample(x - c * l, z - s * l, eye);
      const port = sample(x + s * w, z - c * w, eye),
        starboard = sample(x - s * w, z + c * w, eye);
      pitch = T.MathUtils.clamp(Math.atan2(fore - aft, 2 * l), -0.26, 0.26);
      roll = T.MathUtils.clamp(Math.atan2(port - starboard, 2 * w), -0.32, 0.32);
    }
    pose.position.set(x, mid, z);
    pose.rotation.set(roll, -axis, pitch, 'YZX');
    pose.scale.setScalar(length / 10);
    pose.updateMatrix();
    return pose.matrix;
  };
}

export function mooredBoats(scene, shared, light, height, settings) {
  const material = hullMaterial(shared, light);
  const groups = ['skiff', 'sloop', 'cabin'].map((type) => {
    const boats = anchorage.filter((b) => b[4] === type);
    const mesh = new T.InstancedMesh(hull(type), material, boats.length);
    mesh.name = 'Collioure ' + type;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.boundingSphere = new T.Sphere(new T.Vector3(240, 0, 530), 192);
    boats.forEach((b, i) => mesh.setColorAt(i, new T.Color(b[5])));
    scene.add(mesh);
    return {mesh, boats};
  });
  const pose = floatingPose(height);
  return {
    update(camera) {
      const eye = camera.position;
      const distance = Math.hypot(eye.x - 240, eye.y, eye.z - 530);
      const visible = settings.boats.value && !settings.exposeBed.value && distance < 1250;
      for (const {mesh, boats} of groups) {
        mesh.visible = visible;
        if (!visible) continue;
        let i = 0;
        for (const [x, z, axis, length] of boats) {
          mesh.setMatrixAt(i++, pose(x, z, axis, length, eye, settings.boatMotion.value && distance < 550));
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const {mesh} of groups) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.dispose();
      }
      material.dispose();
    },
  };
}
