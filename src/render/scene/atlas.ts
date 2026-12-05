import { CanvasTexture, InstancedBufferAttribute, SRGBColorSpace, type BufferGeometry, type MeshStandardMaterial, type Texture } from 'three';

/** Gap around each cell, as a share of the cell, so mipmaps never bleed one picture into the next. */
const PAD = 1 / 32;

export interface Atlas {
  texture: Texture;
  cols: number;
  rows: number;
  /** Cell for the picture at `index` in the list given to makeAtlas (col, row counted from the bottom). */
  cell(index: number): [number, number];
}

/**
 * Packs several canvas textures (token faces, port signs) into one, so every
 * copy can be drawn by a single instanced mesh instead of one mesh each.
 */
export function makeAtlas(sources: Texture[]): Atlas {
  const cols = Math.ceil(Math.sqrt(sources.length));
  const rows = Math.ceil(sources.length / cols);
  const size = Math.max(...sources.map((t) => (t.image as HTMLCanvasElement).width));
  const c = document.createElement('canvas');
  c.width = cols * size;
  c.height = rows * size;
  const ctx = c.getContext('2d')!;
  const pad = size * PAD;
  sources.forEach((t, i) => {
    const x = (i % cols) * size;
    const y = Math.floor(i / cols) * size;
    ctx.drawImage(t.image as HTMLCanvasElement, x + pad, y + pad, size - 2 * pad, size - 2 * pad);
  });
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, cols, rows, cell: (i) => [i % cols, rows - 1 - Math.floor(i / cols)] };
}

/** Gives `geometry` a per-instance atlas cell (fill it with setCell). */
export function withCells(geometry: BufferGeometry, count: number): BufferGeometry {
  const g = geometry.clone();
  g.setAttribute('aCell', new InstancedBufferAttribute(new Float32Array(count * 2), 2));
  return g;
}

export function setCell(geometry: BufferGeometry, i: number, cell: [number, number]): void {
  const a = geometry.getAttribute('aCell') as InstancedBufferAttribute;
  a.setXY(i, cell[0], cell[1]);
  a.needsUpdate = true;
}

/** Makes a material read its map (and emissive map) from each instance's atlas cell. */
export function atlasMaterial(material: MeshStandardMaterial, atlas: Atlas, key: string): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCellSize = { value: [1 / atlas.cols, 1 / atlas.rows] };
    const remap = (v: string) => `${v} = ((${v} * ${(1 - 2 * PAD).toFixed(6)} + ${PAD.toFixed(6)}) + aCell) * uCellSize;`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nuniform vec2 uCellSize;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_MAP
          ${remap('vMapUv')}
        #endif
        #ifdef USE_EMISSIVEMAP
          ${remap('vEmissiveMapUv')}
        #endif`,
      );
  };
  material.customProgramCacheKey = () => `atlas:${key}`;
  return material;
}
