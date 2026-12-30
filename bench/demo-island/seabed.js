// The sand the island stands on: it fills the low places of the shelf and falls away past its edge, so the sea around has a ground.
import * as THREE from 'three';
import {valueNoise} from '../../src/core/value-noise.js';

const {smoothstep, lerp} = THREE.MathUtils;

// radius: m, of the island's mesh. Returns heightAt(x, z), with still water at 0.
export function createSeabed(radius, {edge, outer, depth, deep, swell, dune, seed}) {
  const noise = valueNoise(seed);
  return (x, z) => {
    const away = smoothstep(Math.hypot(x, z) / radius, edge, outer);
    return -lerp(depth, deep, away) + swell * noise(x / dune, z / dune);
  };
}
export function createSeabedMesh(radius, heightAt, {inner, outer, rings, segments, color, roughness}) {
  const geometry = new THREE.RingGeometry(inner * radius, outer * radius, segments, rings).rotateX(-Math.PI / 2), {position} = geometry.attributes;
  for (let i = 0; i < position.count; i++) position.setY(i, heightAt(position.getX(i), position.getZ(i)));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({color, roughness}));
}
