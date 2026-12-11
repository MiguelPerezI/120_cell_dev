// Cube (hexahedron): 8 vertices, 6 quadrilateral faces, 12 edges.
// Vertices are the 8 corners of a cube at (±1, ±1, ±1).
// Layout: flat Float32Array(8*3) vertices, Uint16Array(6*4) face indices
// with CCW winding for outward normals.

import type { PolyhedronSpec } from '../scene/DodecScene';
import { computeEdgePairsFromFaces } from '../scene/dodecEdges';

export const CUBE_VERTICES = new Float32Array([
   1,  1,  1,  // 0
   1,  1, -1,  // 1
   1, -1,  1,  // 2
   1, -1, -1,  // 3
  -1,  1,  1,  // 4
  -1,  1, -1,  // 5
  -1, -1,  1,  // 6
  -1, -1, -1,  // 7
]);

// 6 quadrilateral faces, 4 vertex indices each (CCW winding for outward normals).
export const CUBE_FACES = new Uint16Array([
  0, 2, 3, 1,  // +X face (right)
  0, 4, 6, 2,  // +Y face (top)
  0, 1, 5, 4,  // +Z face (front)
  7, 5, 1, 3,  // -Y face (bottom)
  7, 3, 2, 6,  // -Z face (back)
  7, 6, 4, 5,  // -X face (left)
]);

export const CUBE_NUM_VERTICES = 8;
export const CUBE_NUM_FACES = 6;
export const CUBE_VERTS_PER_FACE = 4;

const CUBE_EDGE_PAIRS = computeEdgePairsFromFaces(CUBE_FACES, CUBE_VERTS_PER_FACE);

export const CUBE_SPEC: PolyhedronSpec = {
  vertices: CUBE_VERTICES,
  faces: CUBE_FACES,
  numFaces: CUBE_NUM_FACES,
  vertsPerFace: CUBE_VERTS_PER_FACE,
  edgePairs: CUBE_EDGE_PAIRS,
  numEdges: CUBE_EDGE_PAIRS.length,
  facePalette: [
    '#5fc8ff',
    '#ff5de8',
    '#b877ff',
    '#9bff7e',
  ],
};
