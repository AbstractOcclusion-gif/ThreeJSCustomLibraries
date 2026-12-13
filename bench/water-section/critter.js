// The page's stand-in for a creature: a ball the visitor steers through the section. A Cannon body kept in the play
// plane, on the ground's own triangles; in the water it is the water module's Buoyancy that carries it and its
// Interactable that makes its wake, through the section probes. A game's creature would take the same three hooks.
import * as THREE from 'three';
import {Body, Box, Material, Sphere, Trimesh, Vec3, World} from 'cannon-es';
import {Buoyancy} from '../../src/water/ocean/buoyancy.js';
import {Interactable} from '../../src/water/ocean/interactable.js';
import {cannonBody} from '../kit/cannon-body.js';
import {SECTION} from './scene.js';

export const CRITTER_DEFAULTS = Object.freeze({
  radius: .28,              // m
  mass: 8,                  // kg
  swim: 6,                  // m/s2 a full push of the stick gives it: in the water any way (over the damping, its
                            // top speed), on dry ground along x only: enough to climb a bank of 30 degrees
  buoyancy: 1.2,            // lift as a share of its weight when it is all under: above 1 it floats
  waterLinearDamping: 2.5,  // drag of the water, per second
  wake: 1,                  // scale on the ripples it makes
  currentDrag: 3,           // per second: how fast running water brings it to its own speed
  currentGrip: 4,           // the share of that drag per share of the ball under water: shallow water still takes it
  start: [-4.4, 3.6],       // x, y it is dropped from, over the pond
});
// It leaves the section past these: then it is dropped again.
const LOST = Object.freeze({x: [SECTION.x[0] - .4, SECTION.x[1] + .4], y: -3});
// Hitting the water: no splash under minSpeed (m/s), a full one from fullSpeed; the splash is `radius` balls wide.
const ENTRY = Object.freeze({minSpeed: 1.2, fullSpeed: 7, weakest: .15, radius: 1.6});
// The wake: the Interactable drops heights (m) on a sim window; a ripple field takes splashes instead, of this much
// strength per m of height, over `radius` balls. One drop every `along` balls of travel and `plunge` balls of dive:
// wide enough apart that the wake depends on the distance covered, not on the frame rate.
// Deeper than `depth` balls under the level it leaves the surface alone: a long dive (down a dug shaft) would
// otherwise keep denting it, and the dent takes the ball's float away.
const WAKE = Object.freeze({splashPerMetre: 3, radius: 1.2, along: .5, plunge: .2, depth: 2});
const AIR_DAMPING = Object.freeze({linear: .01, angular: .35});   // Cannon dampings of the ball out of the water

// ground: the BufferGeometry of the slab's ground. probes: createSectionProbes(). onSplash(view, x, z, strength,
// radius): the page's splash. currentAt(x) -> m/s along x of the water at x (running water; 0 for still). Returns {mesh, settings, apply() (after a change of settings), drive: {x, y} (-1..1,
// set by the page), drop(), setGround(geometry) (the ground changed), position, step(dt) (one fixed step), update() (once per frame), dispose()}.
export function createCritter({scene, ground, probes, gravity, onSplash, currentAt = () => 0, limits = LOST, platforms = [], jumpSpeed = 0, surfaceAt = null, onTerrainContact = null, airForce = null, iceSupport = null, ...overrides}) {
  const unknown = Object.keys(overrides).filter(key => !(key in CRITTER_DEFAULTS));
  if (unknown.length) throw new Error('Unknown critter setting: ' + unknown.join(', '));
  const settings = {...CRITTER_DEFAULTS, ...overrides}, {radius} = settings;
  const world = new World({gravity: new Vec3(0, -gravity, 0)});
  const defaultFriction=world.defaultContactMaterial.friction;
  let floor = null;
  // The ground's triangles, turned over: Cannon pushes a ball out along a triangle's own side, and the ground's face up.
  function setGround(geometry) {
    const turned = Array.from(geometry.index.array);
    for (let i = 0; i < turned.length; i += 3) [turned[i + 1], turned[i + 2]] = [turned[i + 2], turned[i + 1]];
    if (floor) world.removeBody(floor);
    floor = new Body({mass: 0, shape: new Trimesh(Array.from(geometry.attributes.position.array), turned)});
    world.addBody(floor);
  }
  const body = new Body({...(iceSupport?.active?{material:new Material()}:{}),mass: settings.mass, shape: new Sphere(radius), linearDamping: AIR_DAMPING.linear, angularDamping: AIR_DAMPING.angular});
  body.linearFactor.set(1, 1, 0);    // it stays in the play plane
  body.angularFactor.set(0, 0, 1);   // and rolls about the axis across it
  world.addBody(body);
  setGround(ground);
  // Optional host-authored static boxes, separate from the dynamic soil collider.
  const staticBodies=platforms.map(({center,half})=>{
    if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||!Array.isArray(half)||half.length!==3||!half.every(v=>Number.isFinite(v)&&v>0))throw Error('Invalid platform box');
    const collider=new Body({mass:0,shape:new Box(new Vec3(...half)),position:new Vec3(...center)});
    world.addBody(collider);return collider;
  });

  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 1), new THREE.MeshStandardMaterial({color: 0xf1a240, roughness: .6, flatShading: true}));
  scene.add(mesh);
  const size = new THREE.Vector3().setScalar(radius * 2), half = new THREE.Vector3().setScalar(radius);
  const buoyancy = new Buoyancy(cannonBody(body), new THREE.Vector3(), size, {gravity}, 0, probes.factory);
  const apply = () => buoyancy.applySettings({buoyancy: settings.buoyancy, waterLinearDamping: settings.waterLinearDamping});
  apply();
  const interactable = new Interactable(mesh, new THREE.Vector3(), half, -radius,
    {rippleRadius: radius * WAKE.radius, horizontalEmitSpacing: radius * WAKE.along, verticalEmitSpacing: radius * WAKE.plunge});
  const push = new Vec3(), drive = {x: 0, y: 0, dig: false, jump: false};
  let wet = false, view = null, jumpHeld=false, grounded=false, terrainGrounded=false, activeSurface=null;
  // The Interactable's sim window, on the ripple field of the basin the ball is in.
  const wakeWindow = {addDrop(x, z, dropRadius, height) { view.ripples.splash(x, z, -height * WAKE.splashPerMetre * settings.wake, dropRadius); }};

  function drop() {
    body.position.set(settings.start[0], settings.start[1], 0);
    body.velocity.setZero(); body.angularVelocity.setZero();
    body.quaternion.set(0, 0, 0, 1);
    wet = false; grounded=false; terrainGrounded=false; activeSurface=null; jumpHeld=false; interactable.tracking = false;onTerrainContact?.(null,0,true);
  }
  drop();iceSupport?.attach(world,body.material);

  return {
    mesh, settings, apply, drive, drop, setGround,
    position: body.position,
    get submerged() { return buoyancy.submergedFraction; },
    get contactSurface() { return activeSurface; },
    get onIce(){return !!iceSupport?.active&&world.contacts.some(c=>(c.bi===body||c.bj===body)&&iceSupport.owns(c.bi===body?c.bj:c.bi)&&(c.bi===body?-c.ni.y>.5:c.ni.y>.5));},
    step(dt) {
      buoyancy.updateProbePoints();
      probes.update(dt);
      buoyancy.step();
      const swimming = buoyancy.submergedFraction > 0;
      if(jumpSpeed>0&&drive.jump&&!jumpHeld&&grounded&&!swimming)body.velocity.y=jumpSpeed;
      jumpHeld=drive.jump;
      const surface=!swimming&&terrainGrounded?surfaceAt?.(body.position.x,body.position.z):null;
      activeSurface=surface;
      if(surfaceAt)world.defaultContactMaterial.friction=surface?.friction??defaultFriction;
      body.applyForce(push.set(drive.x*(surface?.traction??1), swimming ? drive.y : 0, 0).scale(settings.mass * settings.swim, push));
      if(surface?.drag>0)body.applyForce(push.set(-body.velocity.x*settings.mass*surface.drag,0,0));
      // Host-supplied airborne force; legacy water-section has no callback.
      if(airForce&&!swimming&&!grounded){const p=body.position,v=body.velocity,f=airForce({x:p.x,y:p.y,z:p.z,velocity:[v.x,v.y,v.z],mass:settings.mass,area:Math.PI*radius*radius});if(f)body.applyForce(push.set(f[0],f[1],0));}
      // Running water takes it along.
      const current = swimming ? currentAt(body.position.x) : 0;
      if (current) body.applyForce(push.set((current - body.velocity.x) * settings.mass * settings.currentDrag * Math.min(1, buoyancy.submergedFraction * settings.currentGrip), 0, 0));
      // Into the water: a splash sized by how fast it came down.
      if (swimming && !wet && body.velocity.y < -ENTRY.minSpeed) {
        const speed = body.velocity.length(), hit = probes.viewAt(body.position.x, body.position.z);
        if (hit) onSplash(hit, body.position.x, body.position.z, THREE.MathUtils.clamp((speed - ENTRY.minSpeed) / (ENTRY.fullSpeed - ENTRY.minSpeed), ENTRY.weakest, 1), radius * ENTRY.radius);
      }
      wet = swimming;
      const incoming=Math.max(0,-body.velocity.y),wasTerrainGrounded=terrainGrounded;
      world.step(dt);
      const supports=c=>c.bi===body?-c.ni.y>.5:c.bj===body?c.ni.y>.5:false;
      grounded=world.contacts.some(supports);
      const groundContact=world.contacts.find(c=>(c.bi===floor||c.bj===floor)&&supports(c));
      terrainGrounded=!!groundContact;
      if(iceSupport&&incoming>0){const hit=world.contacts.find(c=>supports(c)&&iceSupport.owns(c.bi===body?c.bj:c.bi));if(hit){const other=hit.bi===body?hit.bj:hit.bi,offset=hit.bi===other?hit.ri:hit.rj;iceSupport.impact(other,{x:other.position.x+offset.x,z:other.position.z+offset.z,mass:settings.mass,speed:incoming});}}
      if(onTerrainContact){
        if(groundContact&&!swimming){const offset=groundContact.bi===floor?groundContact.ri:groundContact.rj;
          onTerrainContact({x:floor.position.x+offset.x,y:floor.position.y+offset.y,z:floor.position.z+offset.z,radius,dt,impactSpeed:wasTerrainGrounded?0:incoming});
        }else onTerrainContact(null,dt);
      }
      if (body.position.x < limits.x[0] || body.position.x > limits.x[1] || body.position.y < limits.y) drop();
    },
    update() {
      mesh.position.copy(body.position); mesh.quaternion.copy(body.quaternion);
      view = probes.viewAt(body.position.x, body.position.z);
      const surface = view?.surfaceAt(body.position.x);
      if (view && settings.wake > 0 && surface - body.position.y < radius * WAKE.depth) interactable.update(wakeWindow, surface);
      else interactable.tracking = false;
    },
    dispose() { iceSupport?.detach();buoyancy.dispose(); if(floor)world.removeBody(floor);world.removeBody(body);for(const platform of staticBodies)world.removeBody(platform); scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}
