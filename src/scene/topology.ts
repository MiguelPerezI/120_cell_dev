// Loads a polytope's topology (vertex coords + face/cell incidence tables)
// and pre-computes per-cell 4D data used by every frame.
//
// Generalised over PolytopeSpec so the same builder serves both the 120-cell
// (pentagons, dodecahedral cells) and the 24-cell (triangles, octahedral
// cells). Math stays as in the legacy 120-cell constructor
// (120_cell_legacy/MainOpenGL.cpp:684-760):
// - each cell's 4D normal = mean of its facesPerCell face centroids (each
//   face centroid = mean of its vertsPerFace vertices)
// - polytope center = mean of all cell normals.

import type { PolytopeSpec } from './polytopes/types';

export interface Topology {
  /** Flat numVertices × 4 floats, already scaled by `r`. */
  readonly vertices4D: Float32Array;
  /** Flat numFaces × vertsPerFace vertex indices. */
  readonly faceIndices: Uint16Array;
  /** Flat numCells × 4 floats — each cell's un-rotated 4D centroid. */
  readonly cellNormals4D: Float32Array;
  /** The polytope's un-rotated 4D center (≈ origin for centered specs). */
  readonly polytopeCenter4D: Float32Array;
  /** For each face record, the id of its owning cell. */
  readonly faceCellId: Uint8Array;
  /** Scale factor applied to the base vertex literals. */
  readonly r: number;
  /** Mean 4D distance from cell-0's centroid to its face centroids. */
  readonly cellRadius: number;
  /** Polytope structural numbers, copied from the spec for convenience. */
  readonly numVertices: number;
  readonly numCells: number;
  readonly numFaces: number;
  readonly vertsPerFace: number;
  readonly facesPerCell: number;
}

export function buildTopology(spec: PolytopeSpec, r: number): Topology {
  const {
    numVertices,
    numCells,
    numFaces,
    vertsPerFace,
    facesPerCell,
    vertices4D: srcVerts,
    faces: facesTable,
    cells: cellsTable,
  } = spec;

  const vertices4D = new Float32Array(numVertices * 4);
  for (let i = 0; i < numVertices; i++) {
    const v = srcVerts[i];
    vertices4D[i * 4] = v[0] * r;
    vertices4D[i * 4 + 1] = v[1] * r;
    vertices4D[i * 4 + 2] = v[2] * r;
    vertices4D[i * 4 + 3] = v[3] * r;
  }

  const faceIndices = new Uint16Array(numFaces * vertsPerFace);
  for (let i = 0; i < numFaces; i++) {
    const row = facesTable[i];
    for (let j = 0; j < vertsPerFace; j++) {
      faceIndices[i * vertsPerFace + j] = row[j];
    }
  }

  // Both 120-cell and 24-cell tables are laid out as cellId * facesPerCell + [0..n-1],
  // so face i belongs to cell floor(i / facesPerCell). We still record the
  // mapping explicitly so non-trivial layouts could be plugged in later.
  const faceCellId = new Uint8Array(numFaces);
  for (let i = 0; i < numFaces; i++) {
    faceCellId[i] = Math.floor(i / facesPerCell);
  }

  const cellNormals4D = new Float32Array(numCells * 4);
  for (let cellId = 0; cellId < numCells; cellId++) {
    const cellFaces = cellsTable[cellId];
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let cw = 0;
    for (let k = 0; k < facesPerCell; k++) {
      const faceId = cellFaces[k];
      let fx = 0;
      let fy = 0;
      let fz = 0;
      let fw = 0;
      for (let j = 0; j < vertsPerFace; j++) {
        const vIdx = faceIndices[faceId * vertsPerFace + j];
        fx += vertices4D[vIdx * 4];
        fy += vertices4D[vIdx * 4 + 1];
        fz += vertices4D[vIdx * 4 + 2];
        fw += vertices4D[vIdx * 4 + 3];
      }
      cx += fx / vertsPerFace;
      cy += fy / vertsPerFace;
      cz += fz / vertsPerFace;
      cw += fw / vertsPerFace;
    }
    cellNormals4D[cellId * 4] = cx / facesPerCell;
    cellNormals4D[cellId * 4 + 1] = cy / facesPerCell;
    cellNormals4D[cellId * 4 + 2] = cz / facesPerCell;
    cellNormals4D[cellId * 4 + 3] = cw / facesPerCell;
  }

  const polytopeCenter4D = new Float32Array(4);
  for (let cellId = 0; cellId < numCells; cellId++) {
    polytopeCenter4D[0] += cellNormals4D[cellId * 4];
    polytopeCenter4D[1] += cellNormals4D[cellId * 4 + 1];
    polytopeCenter4D[2] += cellNormals4D[cellId * 4 + 2];
    polytopeCenter4D[3] += cellNormals4D[cellId * 4 + 3];
  }
  polytopeCenter4D[0] /= numCells;
  polytopeCenter4D[1] /= numCells;
  polytopeCenter4D[2] /= numCells;
  polytopeCenter4D[3] /= numCells;

  // Mean radius from cell 0's centroid to its face centroids.
  let radiusSum = 0;
  const cell0 = cellsTable[0];
  const c0x = cellNormals4D[0];
  const c0y = cellNormals4D[1];
  const c0z = cellNormals4D[2];
  const c0w = cellNormals4D[3];
  for (let k = 0; k < facesPerCell; k++) {
    const faceId = cell0[k];
    let fx = 0;
    let fy = 0;
    let fz = 0;
    let fw = 0;
    for (let j = 0; j < vertsPerFace; j++) {
      const vIdx = faceIndices[faceId * vertsPerFace + j];
      fx += vertices4D[vIdx * 4];
      fy += vertices4D[vIdx * 4 + 1];
      fz += vertices4D[vIdx * 4 + 2];
      fw += vertices4D[vIdx * 4 + 3];
    }
    fx /= vertsPerFace;
    fy /= vertsPerFace;
    fz /= vertsPerFace;
    fw /= vertsPerFace;
    radiusSum += Math.hypot(fx - c0x, fy - c0y, fz - c0z, fw - c0w);
  }
  const cellRadius = radiusSum / facesPerCell;

  return {
    vertices4D,
    faceIndices,
    cellNormals4D,
    polytopeCenter4D,
    faceCellId,
    r,
    cellRadius,
    numVertices,
    numCells,
    numFaces,
    vertsPerFace,
    facesPerCell,
  };
}
