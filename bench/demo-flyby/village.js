import {evidenceGLSL} from './frontage-evidence.js';
import {surveyVillage} from './district.js';
import {createArchitecture} from './architecture.js';
import {bindStyles, paintVaryings, paintVertex, paintFragment} from './true-colours.js';
import {viewCone} from './visibility.js';
import * as T from 'three';

// Template in local metres before the per-building dimensions are applied.
// The two short roof faces shrink to gables when the inset goes to zero.
function houseGeometry() {
  const rows = [];
  const a = [-1, 0, 1],
    b = [1, 0, 1],
    c = [1, 0, -1],
    d = [-1, 0, -1];
  const bottom = ([x, , z]) => [x, -1, z];
  const left = [-1, 1, 0],
    right = [1, 1, 0];
  function tri(p, q, r, side) {
    for (const v of [p, q, r]) rows.push(...v, side);
  }
  for (const [p, q, k] of [
    [a, b, 0],
    [b, c, 1],
    [c, d, 2],
    [d, a, 3],
  ]) {
    tri(bottom(p), bottom(q), q, k);
    tri(bottom(p), q, p, k);
  }
  tri(a, b, right, 4);
  tri(a, right, left, 4);
  tri(b, c, right, 5);
  tri(c, d, left, 6);
  tri(c, left, right, 6);
  tri(d, a, left, 7);
  const g = new T.InstancedBufferGeometry();
  const buf = new T.InterleavedBuffer(new Float32Array(rows), 4);
  g.setAttribute('position', new T.InterleavedBufferAttribute(buf, 3, 0));
  g.setAttribute('side', new T.InterleavedBufferAttribute(buf, 1, 3));
  return g;
}

const vertexShader = (paint) => `
${
  paint
    ? `attribute vec4 roofPaint,wallPaint,woodPaint,enclosure;
${paintVaryings}`
    : ''
}
attribute float side;
attribute vec4 lot,shape;
varying vec3 site,slope,facade;
varying vec2 detail;
void main(){
 float seed=fract(dot(lot.xz,vec2(.03138,.1627)));
 float roof=step(3.5,side);
 float setback=mix(.035,.72,step(.49,seed))*shape.y;
 vec3 local=vec3(position.x*(shape.x-max(0.,position.y)*setback),position.y*shape.w,position.z*shape.y);
 local.y+=position.y<0.?-shape.z-6.:0.;
 float cs=cos(lot.w),sn=sin(lot.w);
 mat2 toWorld=mat2(cs,-sn,sn,cs);
 site=lot.xyz+vec3(0.,local.y,0.);
 site.xz+=toWorld*local.xz;
 float reach=clamp(920.+shape.z*70.+shape.y*30.,1120.,2450.);
 float range=distance(cameraPosition,lot.xyz);
 site.y-=smoothstep(.72*reach,reach,range)*(shape.z+shape.w+11.);
 float k=mod(side,4.);
 vec2 n=k<.5?vec2(0.,1.):k<1.5?vec2(1.,0.):k<2.5?vec2(0.,-1.):vec2(-1.,0.);
 slope.xz=toWorld*n;slope.y=roof*mix(shape.y,setback,abs(n.x))/max(.001,shape.w);
 float span=abs(n.x)>.5?shape.y:shape.x;
 float u=abs(n.x)>.5?local.z:local.x;
 facade=vec3((u/span*.5+.5)*max(1.,floor(2.*span/(3.2+seed*1.1))),local.y,roof);
 detail=vec2(seed,range);
 ${paint ? paintVertex : ''}
 gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;

function fragmentShader(lighting, paint) {
  return `
varying vec3 site,slope,facade;
varying vec2 detail;
${lighting}
${paint ? paintFragment + evidenceGLSL : ''}
uniform bool surveyOnly;
${paint ? '' : 'const vec2 wallRelief=vec2(0.);'}
void main(){
 float r=detail.x;
 float closeUp=1.-smoothstep(220.,690.,detail.y);
 vec3 glow=vec3(0.);
 vec3 base;
 if(surveyOnly && facade.z<.5){
   base=${paint ? 'surveyedWall(evidence.x,vec2(evidence.y,metric.y))' : 'vec3(.54,.51,.46)'};
 }else ${paint ? 'if(trueColours) villagePaint(detail,facade,base,glow); else' : ''}
 if(facade.z>.5){
   // Weathered Mediterranean clay with courses, the occasional slate roof and a ridge cap.
   base=mix(vec3(.33,.085,.033),vec3(.69,.296,.14),r);
   if(slope.y>100.)base=vec3(.08,.095,.105);else if(r<.084)base=vec3(.21,.185,.165);
   float row=.5+.5*cos(facade.y*28.);
   float flute=.5+.5*cos(84.*facade.x);
   float resolve=1.-smoothstep(.05,.21,fwidth(facade.y));
   base*=1.-resolve*closeUp*(.16*row+.11*flute);
   base*=.74+.26*smoothstep(.0,.18,facade.y);
 }else{
   vec3 ochre=mix(vec3(.83,.53,.26),vec3(.9,.38,.225),fract(r*7.7));
   base=mix(ochre,vec3(.91,.814,.65),fract(r*3.1))*(.62+.31*fract(17.*r));
   float level=-facade.y/(3.08+.36*r);
   vec2 pane=abs(fract(vec2(facade.x,level))-.5);
   float edge=.016+.09*(1.-closeUp);
   float sash=1.-smoothstep(.17-edge,.17+edge,pane.x);
   float opening=1.-smoothstep(.241-edge,.241+edge,pane.y);
   float shutters=step(.24,fract(r*22.3+floor(facade.x)*.37))*opening*(1.-smoothstep(.3,.34,pane.x))*closeUp;
   vec3 trim=mix(vec3(.044,.12,.14),vec3(.19,.084,.046),step(.51,r));
   base=mix(base,trim,shutters*.91);
   float sill=(1.-smoothstep(.02,.055,abs(fract(level)-.77)))*step(pane.x,.3);
   base+=vec3(.18)*sill*closeUp;
   float window=sash*opening*(.33+.67*step(.14,fract(53.*r+floor(facade.x)*.93+floor(level)*.27)));
   base=mix(base,vec3(.022,.035,.043),window*(.32+.68*closeUp));
   base*=.45+.55*smoothstep(.0,.47,-facade.y);
   float on=step(.49,fract(r*61.+floor(facade.x)*.71+floor(level)*.37));
   glow=vec3(2.6,1.22,.39)*window*on;
 }
 gl_FragColor=vec4(illuminate(site,normalize(normalize(slope)+vec3(slope.z*wallRelief.x,wallRelief.y,-slope.x*wallRelief.x)),base,glow),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
}

export function createVillage(data, world, shared, lighting, buildings, colours) {
  if (data.length % 8) throw Error('Invalid building records');
  const geometry = houseGeometry();
  const styles = colours && bindStyles(geometry, colours.data, data.length / 8);
  const material = new T.ShaderMaterial({
    uniforms: shared,
    vertexShader: vertexShader(styles),
    fragmentShader: fragmentShader(lighting, styles),
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  const lots = new Float32Array(data.length),
    colliders = [];
  const active = new T.InstancedInterleavedBuffer(new Float32Array(data.length), 8).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('lot', new T.InterleavedBufferAttribute(active, 4, 0));
  geometry.setAttribute('shape', new T.InterleavedBufferAttribute(active, 4, 4));
  let length = 0;
  for (let i = 0; i < data.length; i += 8) {
    const x = data[i] / 4,
      z = data[i + 1] / 4,
      ground = world.heightAt(x, z);
    if (ground < 0.5) continue;
    const wall = data[i + 4] / 10,
      base = Math.max(ground - 1.6, Math.min(ground + 0.3, data[i + 7] / 10));
    lots.set(
      [x, base + wall, z, data[i + 6] / 10000, data[i + 2] / 20, data[i + 3] / 20, wall, data[i + 5] / 10],
      length,
    );
    colliders.push(buildings?.record(lots, length));
    if (styles) styles.indices[length / 8] = i / 8;
    length += 8;
  }
  const options = colours?.district;
  const district =
    options &&
    surveyVillage(
      options,
      lots,
      length,
      styles.indices,
      colliders,
      colours.data,
      buildings,
      shared,
      fragmentShader(lighting, true),
      world,
    );
  const group = district ? new T.Group() : mesh;
  if (district) group.add(mesh, district.mesh);
  const architecture =
    colours?.architecture &&
    createArchitecture(
      lots,
      length,
      styles.indices,
      colours,
      shared,
      lighting,
      buildings?.pads,
      district?.entries,
      world.roadGap,
    );
  if (architecture) group.add(architecture.group);
  const previous = new T.Vector3(Infinity, 0, 0),
    look = new T.Vector3(),
    forward = new T.Vector3();
  let lastCone, lastReach;
  return {
    mesh: group,
    // Preserve hidden casters when the colour pass culls a street behind us.
    // Survey and template depth shaders use the same roof vertices as the colour pass.
    castInto(parent, material) {
      const batches = [];
      function batch(g, vertexShader, uniforms = {}) {
        const m = new T.Mesh(g, material);
        m.customDepthMaterial = new T.ShaderMaterial({
          vertexShader,
          uniforms,
          side: T.DoubleSide,
          fragmentShader: 'void main(){gl_FragColor=vec4(1.);}',
        });
        m.frustumCulled = false;
        m.castShadow = true;
        parent.add(m);
        batches.push(m);
        return m;
      }
      const basic = houseGeometry();
      const poses = new T.InstancedInterleavedBuffer(new Float32Array(length), 8);
      basic.setAttribute('lot', new T.InterleavedBufferAttribute(poses, 4, 0));
      basic.setAttribute('shape', new T.InterleavedBufferAttribute(poses, 4, 4));
      const blocks = batch(basic, vertexShader(false).replace(/site\.y-=smoothstep[^;]+;/, ''));
      let survey, indices;
      if (district) {
        const original = district.mesh;
        const g = new T.BufferGeometry();
        for (const [name, attribute] of Object.entries(original.geometry.attributes))
          g.setAttribute(name, attribute);
        indices = new T.BufferAttribute(new Uint32Array(district.source.length), 1);
        g.setIndex(indices);
        survey = batch(g, original.material.vertexShader, {lotTable: original.material.uniforms.lotTable});
      }
      return {
        update(p, polygons) {
          let used = 0,
            n = 0;
          for (let i = 0; i < length; i += 8) {
            if (Math.abs(lots[i] - p.x) > 1420 || Math.abs(lots[i + 2] - p.z) > 1420) continue;
            const entry = polygons && district?.entries[i / 8];
            if (entry) {
              indices.array.set(district.source.subarray(entry.first, entry.last), used);
              used += entry.last - entry.first;
            } else {
              for (let j = 0; j < 8; j++) poses.array[n++] = lots[i + j];
            }
          }
          basic.instanceCount = n / 8;
          blocks.visible = n > 0;
          if (n) {
            poses.clearUpdateRanges();
            poses.addUpdateRange(0, n);
            poses.needsUpdate = true;
          }
          if (survey) {
            survey.visible = used > 0;
            survey.geometry.setDrawRange(0, used);
            if (used) {
              indices.clearUpdateRanges();
              indices.addUpdateRange(0, used);
              indices.needsUpdate = true;
            }
          }
        },
        dispose() {
          for (const m of batches) {
            m.customDepthMaterial.dispose();
            m.geometry.dispose();
            m.removeFromParent();
          }
        },
      };
    },
    get drains() {
      return shared.surveyOnly?.value ? null : architecture?.drains;
    },
    update(camera) {
      const p = camera.position,
        cone = viewCone(camera);
      camera.getWorldDirection(forward);
      if (district?.apply()) {
        architecture?.refresh();
        lastCone = undefined;
      }
      if (architecture && shared.surveyOnly?.value) architecture.group.visible = false;
      else architecture?.update(p, forward, cone);
      const reach = options?.footprints ? (colours.architecture.budget.level < 2 ? 280 : 480) : 0;
      if (
        lastReach === reach &&
        cone === lastCone &&
        previous.distanceToSquared(p) < 40 * 40 &&
        look.dot(forward) > 0.99
      )
        return;
      previous.copy(p);
      look.copy(forward);
      lastCone = cone;
      // Near and far representations are mutually exclusive. Retain the
      // instanced N07 silhouettes outside the local architecture range.
      lastReach = reach;
      district?.begin();
      let count = 0;
      for (let i = 0; i < length; i += 8) {
        const dx = lots[i] - p.x,
          dy = lots[i + 1] - p.y,
          dz = lots[i + 2] - p.z;
        const limit = T.MathUtils.clamp(920 + lots[i + 6] * 70 + lots[i + 5] * 30, 1120, 2450) + 55;
        const d = dx * dx + dy * dy + dz * dz;
        if (
          d > limit * limit ||
          dx * forward.x + dy * forward.y + dz * forward.z < cone * Math.sqrt(d) - 70 - lots[i + 4]
        )
          continue;
        if (reach && d < (reach + lots[i + 4]) ** 2 && district.add(i / 8)) continue;
        for (let j = 0; j < 8; j++) active.array[count * 8 + j] = lots[i + j];
        styles?.copy(i / 8, count);
        count++;
      }
      district?.upload();
      mesh.visible = count > 0;
      geometry.instanceCount = count;
      if (count) {
        active.clearUpdateRanges();
        active.addUpdateRange(0, count * 8);
        active.needsUpdate = true;
        styles?.upload(count);
      }
    },
    dispose() {
      architecture?.dispose();
      district?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
