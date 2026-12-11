// Regular dodecahedron: 20 vertices, 12 pentagonal faces, 20 edges.
// Vertices are the 8 corners of a cube (±1,±1,±1) plus 12 others at golden-ratio offsets.
// Layout: flat Float32Array(20*3) vertices, Uint16Array(12*5) face indices,
// Uint16Array(20*3) edge-neighbor indices (3 neighbors per vertex).

const PHI = 1.618033988749895; // golden ratio

export const DODEC_VERTICES = new Float32Array([
  -1, -1, -1,  // 0
  -1, -1,  1,  // 1
  -1,  1, -1,  // 2
  -1,  1,  1,  // 3
   1, -1, -1,  // 4
   1, -1,  1,  // 5
   1,  1, -1,  // 6
   1,  1,  1,  // 7
   0, -PHI, -1/PHI,  // 8
   0, -PHI,  1/PHI,  // 9
   0,  PHI, -1/PHI,  // 10
   0,  PHI,  1/PHI,  // 11
  -PHI, -1/PHI,  0,  // 12
  -PHI,  1/PHI,  0,  // 13
   PHI, -1/PHI,  0,  // 14
   PHI,  1/PHI,  0,  // 15
  -1/PHI,  0, -PHI,  // 16
  -1/PHI,  0,  PHI,  // 17
   1/PHI,  0, -PHI,  // 18
   1/PHI,  0,  PHI,  // 19
]);

// 12 pentagonal faces, 5 vertex indices each (CCW winding for outward normals).
export const DODEC_FACES = new Uint16Array([
   0,  8,  9,  1, 12,  // face 0
   0, 12, 13,  2, 16,  // face 1
   0, 16, 18,  4,  8,  // face 2
   1,  9,  5, 19, 17,  // face 3
   1, 17,  3, 13, 12,  // face 4
   2, 10,  6, 18, 16,  // face 5
   2, 13,  3, 11, 10,  // face 6
   3, 17, 19,  7, 11,  // face 7
   4, 14,  5,  9,  8,  // face 8
   4, 18,  6, 15, 14,  // face 9
   5, 14, 15,  7, 19,  // face 10
   6, 10, 11,  7, 15,  // face 11
]);

// Each vertex's 3 neighbors (used for edge-line rendering if needed).
export const DODEC_EDGES = new Uint16Array([
   8, 12, 16,  // 0
   9, 12, 17,  // 1
  10, 13, 16,  // 2
  11, 13, 17,  // 3
   8, 14, 18,  // 4
   9, 14, 19,  // 5
  10, 15, 18,  // 6
  11, 15, 19,  // 7
   0,  4,  9,  // 8
   1,  5,  8,  // 9
   2,  6, 11,  // 10
   3,  7, 10,  // 11
   0,  1, 13,  // 12
   2,  3, 12,  // 13
   4,  5, 15,  // 14
   6,  7, 14,  // 15
   0,  2, 18,  // 16
   1,  3, 19,  // 17
   4,  6, 16,  // 18
   5,  7, 17,  // 19
]);

export const DODEC_NUM_VERTICES = 20;
export const DODEC_NUM_FACES = 12;
export const DODEC_VERTS_PER_FACE = 5;
