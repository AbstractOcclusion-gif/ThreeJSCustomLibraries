// Section probes: the surface probes the water module's Buoyancy reads ({points, samples: [{valid, height, velocity}]}),
// taken from the basins of a water section as this page draws them. A point over a basin's water reads its level and
// its ripples, as ripple-probes.js does for one field; anywhere else it reads no water, and the body just falls.
import * as THREE from 'three';

// views: the basin views. z: [back, front] of the slab. rippleStrength(): the share of the ripples the surface shows.
// Returns {factory(count) -> probes, viewAt(x, z), update(dt)}: hand `factory` to the Buoyancy; call update(dt) once
// per step, after the probes' points are placed (Buoyancy.updateProbePoints).
export function createSectionProbes({views, z: [back, front], rippleStrength, sampleEnvironment}) {
  const sets = new Set();
  const viewAt = (x, z) => (z >= back && z <= front && views.find(view => view.contains(x))) || null;
  return {
    viewAt,
    factory(count) {
      const probes = {
        points: Array.from({length: count}, () => new THREE.Vector3()),
        samples: Array.from({length: count}, () => ({valid: false, height: 0, velocity: new THREE.Vector3(), view: null})),
        dispose: () => sets.delete(probes),
      };
      sets.add(probes);
      return probes;
    },
    update(dt) {
      const strength = rippleStrength();
      for (const {points, samples} of sets) points.forEach((point, index) => {
        const sample = samples[index], view = viewAt(point.x, point.z);
        const local=sampleEnvironment?.(point.x,point.y,point.z);
        if(local?.medium==='water' && !view){sample.valid=true;sample.height=point.y+local.depth;sample.velocity.set(local.flow??0,0,0);sample.view=null;return;}
        if(local?.medium==='ground'||local?.medium==='outside'||!view) { sample.valid = false; sample.view = null; sample.velocity.set(0, 0, 0); return; }
        const height = view.surfaceAt(point.x) + view.ripples.heightAt(point.x, point.z) * strength;
        // The surface's own rise and fall; none on the step a point passes from one basin to the other.
        sample.velocity.set(0, sample.view === view && dt > 0 ? (height - sample.height) / dt : 0, 0);
        sample.height = height; sample.valid = true; sample.view = view;
      });
    },
  };
}
