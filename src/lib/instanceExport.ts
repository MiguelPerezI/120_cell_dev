// Build a SnapshotData structure from a single DodecInstance, suitable for
// passing to buildSTL() / showStlDialog(). Produces world-space positions by
// applying the instance's matrixWorld to its local vertices.

import * as THREE from 'three';
import type { SnapshotData } from './stlExport';
import type { DodecInstance } from '../scene/DodecScene';
import { DODEC_NUM_FACES, DODEC_VERTS_PER_FACE } from '../data/dodec';

const TRIS_PER_FACE = DODEC_VERTS_PER_FACE - 2; // 3 (fan triangulation)
const VERTS_PER_FACE_TRI = TRIS_PER_FACE * 3;    // 9

export function buildFamilySnapshotData(instances: readonly DodecInstance[]): SnapshotData {
  const totalVerts = instances.length * DODEC_NUM_FACES * VERTS_PER_FACE_TRI;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);

  const v = new THREE.Vector3();
  let offset = 0;

  for (const inst of instances) {
    const wm = inst.group.matrixWorld;
    const localVerts = inst.data.verticesLocal;
    const faces = inst.data.faces;

    for (let faceId = 0; faceId < DODEC_NUM_FACES; faceId++) {
      // Gather world-space polygon vertices.
      const poly: THREE.Vector3[] = [];
      for (let j = 0; j < DODEC_VERTS_PER_FACE; j++) {
        const vi = faces[faceId * DODEC_VERTS_PER_FACE + j];
        v.set(localVerts[vi * 3], localVerts[vi * 3 + 1], localVerts[vi * 3 + 2]);
        v.applyMatrix4(wm);
        poly.push(v.clone());
      }

      // Fan triangulation (vertex 0, t+1, t+2).
      for (let t = 0; t < TRIS_PER_FACE; t++) {
        const i0 = 0;
        const i1 = t + 1;
        const i2 = t + 2;

        const ab = new THREE.Vector3().subVectors(poly[i1], poly[i0]);
        const ac = new THREE.Vector3().subVectors(poly[i2], poly[i0]);
        const n = new THREE.Vector3().crossVectors(ab, ac).normalize();

        const base = offset + (faceId * VERTS_PER_FACE_TRI + t * 3) * 3;
        for (let k = 0; k < 3; k++) {
          const src = k === 0 ? poly[i0] : k === 1 ? poly[i1] : poly[i2];
          const b = base + k * 3;
          positions[b] = src.x;
          positions[b + 1] = src.y;
          positions[b + 2] = src.z;
          normals[b] = n.x;
          normals[b + 1] = n.y;
          normals[b + 2] = n.z;
        }
      }
    }
    offset += DODEC_NUM_FACES * VERTS_PER_FACE_TRI * 3;
  }

  return {
    positions,
    normals,
    hiddenCells: new Set<number>(),
    numCells: instances.length,
    facesPerCell: DODEC_NUM_FACES,
    trisPerFace: TRIS_PER_FACE,
  };
}

export function buildSnapshotDataFromInstance(inst: DodecInstance): SnapshotData {
  const totalVerts = DODEC_NUM_FACES * VERTS_PER_FACE_TRI;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);

  const wm = inst.group.matrixWorld;
  const localVerts = inst.data.verticesLocal;
  const faces = inst.data.faces;
  const v = new THREE.Vector3();

  for (let faceId = 0; faceId < DODEC_NUM_FACES; faceId++) {
    // Gather world-space polygon vertices.
    const poly: THREE.Vector3[] = [];
    for (let j = 0; j < DODEC_VERTS_PER_FACE; j++) {
      const vi = faces[faceId * DODEC_VERTS_PER_FACE + j];
      v.set(localVerts[vi * 3], localVerts[vi * 3 + 1], localVerts[vi * 3 + 2]);
      v.applyMatrix4(wm);
      poly.push(v.clone());
    }

    // Fan triangulation (vertex 0, t+1, t+2), matching buildInstanceGeometry().
    for (let t = 0; t < TRIS_PER_FACE; t++) {
      const i0 = 0;
      const i1 = t + 1;
      const i2 = t + 2;

      const ab = new THREE.Vector3().subVectors(poly[i1], poly[i0]);
      const ac = new THREE.Vector3().subVectors(poly[i2], poly[i0]);
      const n = new THREE.Vector3().crossVectors(ab, ac).normalize();

      const base = (faceId * VERTS_PER_FACE_TRI + t * 3) * 3;
      for (let k = 0; k < 3; k++) {
        const src = k === 0 ? poly[i0] : k === 1 ? poly[i1] : poly[i2];
        const b = base + k * 3;
        positions[b] = src.x;
        positions[b + 1] = src.y;
        positions[b + 2] = src.z;
        normals[b] = n.x;
        normals[b + 1] = n.y;
        normals[b + 2] = n.z;
      }
    }
  }

  return {
    positions,
    normals,
    hiddenCells: new Set<number>(),
    numCells: 1,
    facesPerCell: DODEC_NUM_FACES,
    trisPerFace: TRIS_PER_FACE,
  };
}
