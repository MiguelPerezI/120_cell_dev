// Build an ASCII STL file from the current polytope snapshot (position +
// normal buffers after 4D→3D projection). Hidden cells are skipped so the
// STL reflects only what's visible on screen.
//
// Format matches the reference C++ STL class in stl.hpp / stl.cpp:
//   solid <name>
//   facet normal nx ny nz
//     outer loop
//       vertex v1x v1y v1z
//       vertex v2x v2y v2z
//       vertex v3x v3y v3z
//     endloop
//   endfacet
//   ...
//   endsolid <name>

export interface SnapshotData {
  positions: Float32Array;
  normals: Float32Array;
  hiddenCells: ReadonlySet<number>;
  numCells: number;
  facesPerCell: number;
  trisPerFace: number;
}

export function buildSTL(data: SnapshotData, solidName: string): string {
  const { positions, normals, hiddenCells, numCells, facesPerCell, trisPerFace } = data;
  const vertsPerFaceTri = trisPerFace * 3;
  const out: string[] = [`solid ${solidName}`];

  for (let cellId = 0; cellId < numCells; cellId++) {
    if (hiddenCells.has(cellId)) continue;
    for (let k = 0; k < facesPerCell; k++) {
      const faceId = cellId * facesPerCell + k;
      const faceBase = faceId * vertsPerFaceTri * 3;
      for (let t = 0; t < trisPerFace; t++) {
        const b = faceBase + t * 9;
        const nx = normals[b];
        const ny = normals[b + 1];
        const nz = normals[b + 2];
        out.push(
          `facet normal ${nx} ${ny} ${nz}`,
          `  outer loop`,
          `    vertex ${positions[b]} ${positions[b + 1]} ${positions[b + 2]}`,
          `    vertex ${positions[b + 3]} ${positions[b + 4]} ${positions[b + 5]}`,
          `    vertex ${positions[b + 6]} ${positions[b + 7]} ${positions[b + 8]}`,
          `  endloop`,
          `endfacet`,
        );
      }
    }
  }
  out.push(`endsolid ${solidName}`);
  return out.join('\n');
}

export function downloadSTL(stlContent: string, filename: string): void {
  const blob = new Blob([stlContent], { type: 'application/sla' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
