import {BufferAttribute, DataTexture, ShaderMaterial, Texture, Vector4} from 'three';
import bounds from './bounds.json' with {type: 'json'};
import {restoreIndex} from './geometry.js';

// Each rectangle is measured on the unpadded 112 px atlas cell. Retain
// three pixels around the silhouette for mip filtering at oblique angles.
export function fittedBounds() {
  const result = new Uint8Array(14 * 14 * 4);
  bounds.forEach(([left, bottom, right, top], i) => {
    result.set(
      [Math.max(0, left - 3), Math.max(0, bottom - 3), Math.min(112, right + 3), Math.min(112, top + 3)],
      4 * i,
    );
  });
  return result;
}

export const canopyLab = {
  measuring: false,
  selectionMs: 0,
  tint: {value: 0.7},
  photoUniforms(source) {
    const u = source.uniforms,
      live = !!u.localWet,
      photo = live ? null : u.ortho?.value;
    const horizon = !!source.defines?.HORIZON;
    const width = photo?.image?.width || 1;
    const px = horizon ? 512 : width;
    const metres = horizon ? 500 : 2000;
    const offset = horizon ? 2 / 516 : 0.5;
    return {
      canopyTint: this.tint,
      crownPhoto: {value: photo},
      crownGain: {value: new Vector4(1, 1, 1, photo ? 1 : 0)},
      crownTransform: {
        value: new Vector4(offset, offset, px / (width * metres), Math.max(0, Math.log2((px * 10) / metres))),
      },
    };
  },
  // Vector pages are separate from imagery. Use the same resident z14
  // photograph for OSM (z14) and its appropriate quadrant for IGN (z15).
  matchPhoto(mat, page, owner) {
    const u = mat.uniforms;
    const image = owner?.texture;
    const uniform = owner?.view?.uniforms;
    if (!image || !uniform || !page || !(page.span > 0)) {
      u.crownPhoto.value = null;
      u.crownGain.value.w = 0;
      return;
    }
    const n = 2 ** (page.z - 14),
      x = ((page.x % n) + 0.5) / n,
      y = ((page.y % n) + 0.5) / n;
    const width = image.image.width;
    const fill = width === 256 ? 1 : (width - 2) / width;
    const perMetre = fill / (n * page.span);
    u.crownTransform.value.set(
      0.5 + (x - 0.5) * fill,
      0.5 + (y - 0.5) * fill,
      perMetre,
      Math.max(0, Math.log2(10 * perMetre * width)),
    );
    u.crownPhoto.value = image;
    // The centre of each z14 or z15 area is a node on the existing 5 by 5 grid.
    const gain = uniform.gains?.needsUpdate ? uniform.gains.value[4 * x + 20 * y] : null;
    u.crownGain.value.set(gain?.x ?? 1, gain?.y ?? 1, gain?.z ?? 1, uniform.fade.value);
  },

  density: 70,
  cards: true,
  winter: {value: 0},
  atlas: {value: null},
  variants: new WeakMap(),
  // Stream records are page-local metres, unlike survey data in 1/32 m.
  // Keep the original buffers intact for physics, page reloads and Classic.
  fits: {value: null},
  streamSources: new WeakMap(),
  subsets: new WeakMap(),
  bind(mesh, classic, card) {
    const g = mesh.geometry;
    if (this.cards) {
      if (!this.quad) this.quad = new BufferAttribute(new Uint16Array([0, 1, 2, 2, 3, 0]), 1);
      if (g.index !== this.quad) g.setIndex(this.quad);
      g.setDrawRange(0, 6);
      mesh.material = card;
    } else {
      restoreIndex(g);
      g.setDrawRange(0, Infinity);
      mesh.material = classic;
    }
  },
  subset(records) {
    if (this.density === 100) return records;
    const prev = this.subsets.get(records);
    if (prev?.density === this.density) return prev.rows;
    const tmp = new Float32Array(records.length);
    let count = 0;
    for (let j = 0; j < records.length; j += 6) {
      if (!this.keep(records[j], records[j + 2], records[j + 1])) continue;
      for (let k = 0; k < 6; k++) tmp[count++] = records[j + k];
    }
    const rows = tmp.subarray(0, count);
    this.subsets.set(records, {density: this.density, rows});
    return rows;
  },
  stream(mesh, records, frustum, stats, page, owner, selectTrees) {
    const classic = this.streamSources.get(mesh);
    this.bind(mesh, classic, this.cards ? this.variant(classic) : null);
    if (this.cards) this.matchPhoto(mesh.material, page, owner);
    const rows = this.subset(records);
    if (!rows.length) return (mesh.geometry.instanceCount = 0);
    return selectTrees(mesh.geometry, rows, frustum, stats);
  },

  dispose() {
    this.atlas.value?.dispose();
    this.fits.value?.dispose();
    this.atlas.value = this.fits.value = null;
    this.variants = new WeakMap();
  },
  async init() {
    const img = new Image();
    img.src = new URL('./canopy.png', import.meta.url).href;
    await img.decode();
    const tex = new Texture(img);
    tex.premultiplyAlpha = true;
    tex.needsUpdate = true;
    this.atlas.value = tex;
    const limits = new DataTexture(fittedBounds(), 14, 14);
    limits.needsUpdate = true;
    this.fits.value = limits;
  },
  keep(x, z, y) {
    if (this.density === 100) return true;
    let h = Math.imul(x * 32, 73856093) ^ Math.imul(z * 32, 19349663) ^ Math.imul(y * 32, 83492791);
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return (h ^ (h >>> 16)) >>> 0 < 42949672.96 * this.density;
  },
  variant(source) {
    if (this.variants.has(source)) return this.variants.get(source);
    const read = `
uniform sampler2D canopyAtlas;
vec4 readCrown(vec2 at,float winter){
 vec2 span=fwidth(at)*1568.;
 float lod=clamp(log2(max(1.,max(span.x,span.y)))-.32,0.,4.);
 vec4 sampleTree=textureLod(canopyAtlas,at,lod);
 if(sampleTree.a<mix(.37-.032*lod,.16-.022*lod,winter))discard;
 return sampleTree;
}
`;
    const mat = new ShaderMaterial({
      defines: {...source.defines, CANOPY_CARD: 1, ...(source.uniforms.localWet ? {STREAM_CROWN: 1} : {})},
      uniforms: {
        ...source.uniforms,
        ...this.photoUniforms(source),
        canopyAtlas: this.atlas,
        canopyFits: this.fits,
        winterPreview: this.winter,
      },
      vertexShader: source.vertexShader,
      fragmentShader: read + source.fragmentShader,
      side: source.side,
      toneMapped: false,
    });
    mat.userData.depthStart =
      read +
      'varying vec3 relativePosition; varying vec2 tile; varying float kind; void main(){readCrown(tile,kind);';
    source.addEventListener('dispose', () => mat.dispose());
    this.variants.set(source, mat);
    return mat;
  },
};
