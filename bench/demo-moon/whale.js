import {Group, Matrix4, Quaternion, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {eastAt, northAt} from '../demo-earth/navigation.js';
import {MOON} from './body.js';
import {WHALE_UP} from './whale-place.js';
import {createWhaleBody, SCALE, SHADOW} from './whale-body.js';

const R = MOON.radius * 1000,
  UNITS = 0.01 * SCALE, // the model is in centimetres
  NEAR = 420, // m: how close the UFO has to be for the whale to matter
  TOUCH = 60,
  SKIN = 0.46,
  SHADOW_SPREAD = 1.14; // closes the gaps between the balls that stand in for its shadow
// Which part carries each bone of the model. Its fins hang from the chest and follow it.
const BONES = {joint1: 'head', joint2: 'chest', joint6: 'chest', joint7: 'chest', joint9: 'chest', joint10: 'chest', joint8: 'waist', joint3: 'tail', joint14: 'stem', joint4: 'fluke', joint5: 'fluke'};

export async function createWhale(scene, relief, dust) {
  const response = await fetch(new URL('./assets/killer-whale.glb', import.meta.url)),
    {scene: model} = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '');
  const site = new Group(), // metres around the spot, y up, -z north
    up = WHALE_UP,
    east = eastAt(up),
    north = northAt(up),
    spot = new Vector3();
  model.scale.setScalar(UNITS);
  site.add(model);
  site.updateMatrixWorld(true);
  let base = 0; // height of the spot above the mean sphere, m
  const height = (x, z) => relief.ground(spot.copy(up).addScaledVector(east, x / R).addScaledVector(north, -z / R).normalize()) * 1000 - base;
  const at = new Vector3();
  const body = createWhaleBody(height, (position, speed, mass) => {
    at.copy(position).applyMatrix4(site.matrix);
    dust.burst(at, speed, Math.min(1, mass / 20));
  });
  const links = [];
  model.traverse((node) => {
    if (node.isMesh) {
      node.frustumCulled = false;
      node.castShadow = node.receiveShadow = true;
      // Dried out, not wet.
      Object.assign(node.material, {metalness: 0, roughness: SKIN});
    }
    if (!node.isBone) return;
    const part = BONES[node.name.split('_')[0]];
    if (!part) return;
    // The bone as seen from the centre of its part, in the pose the model was made in.
    const offset = new Matrix4().makeTranslation(...body.rest[part].toArray()).invert().multiply(node.matrixWorld);
    links.push({node, part: body.parts[part], offset});
  });
  site.visible = false;
  scene.add(site);
  const pose = new Matrix4(),
    wanted = new Map(),
    one = new Vector3(1, 1, 1),
    turn = new Matrix4(),
    back = new Matrix4(),
    place = new Vector3(),
    q = new Quaternion(),
    craft = {position: new Vector3(), velocity: new Vector3(), power: 0},
    balls = SHADOW.map(([name, i]) => ({part: body.parts[name], i, position: new Vector3(), radius: body.parts[name].shapes[i].radius * SHADOW_SPREAD}));
  let state = 'waiting';
  function follow() {
    for (const {node, part, offset} of links) {
      const world = pose.compose(place.copy(part.position), q.copy(part.quaternion), one).multiply(offset).clone();
      wanted.set(node, world);
      // Parents come first in a traversal, so theirs is ready. The top bone hangs from the model itself.
      const parent = wanted.get(node.parent) ?? turn.copy(site.matrixWorld).invert().multiply(node.parent.matrixWorld);
      back.copy(parent).invert().multiply(world).decompose(node.position, node.quaternion, node.scale);
    }
  }
  return {
    body,
    balls,
    get near() {
      return site.visible;
    },
    // It falls again the next time the UFO is close.
    again() {
      state = 'waiting';
      site.visible = false;
    },
    // axes: the craft's east, up and north. metres: the craft's height above the mean sphere.
    update(dt, axes, metres, velocity, power) {
      if (state === 'waiting') base = relief.ground(up) * 1000;
      place.copy(up).multiplyScalar(R + base).addScaledVector(axes.up, -(R + metres));
      const far = place.length() > NEAR;
      if (far || (state === 'waiting' && !relief.finest(up))) {
        site.visible = false;
        return;
      }
      if (state === 'waiting') {
        body.drop();
        state = 'here';
      }
      site.visible = true;
      // From Moon axes to the craft's frame, then the spot's own turn within it.
      turn.makeBasis(axes.east, axes.up, at.copy(axes.north).negate()).invert();
      site.position.copy(place).applyMatrix4(turn);
      site.quaternion.setFromRotationMatrix(turn.multiply(back.makeBasis(east, up, at.copy(north).negate())));
      site.updateMatrix();
      site.updateMatrixWorld(true);
      back.copy(site.matrix).invert();
      craft.position.set(0, 0, 0).applyMatrix4(back);
      craft.velocity.copy(velocity).applyQuaternion(q.copy(site.quaternion).invert());
      craft.power = power;
      body.update(dt, craft.position.distanceTo(body.parts.waist.position) < TOUCH ? craft : null);
      follow();
      for (const b of balls) b.position.copy(b.part.pointToWorldFrame(b.part.shapeOffsets[b.i])).applyMatrix4(site.matrix);
    },
  };
}
