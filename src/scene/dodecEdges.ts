import { DODEC_FACES, DODEC_VERTS_PER_FACE } from '../data/dodec';

export function computeEdgePairsFromFaces(
  faces: Uint16Array,
  vertsPerFace: number,
): ReadonlyArray<[number, number]> {
  const seen = new Set<string>();
  const pairs: Array<[number, number]> = [];
  const numFaces = faces.length / vertsPerFace;
  for (let f = 0; f < numFaces; f++) {
    const base = f * vertsPerFace;
    for (let e = 0; e < vertsPerFace; e++) {
      const v0 = faces[base + e];
      const v1 = faces[base + ((e + 1) % vertsPerFace)];
      const key = `${Math.min(v0, v1)},${Math.max(v0, v1)}`;
      if (!seen.has(key)) {
        seen.add(key);
        pairs.push([v0, v1]);
      }
    }
  }
  return pairs;
}

export const DODEC_EDGE_PAIRS: ReadonlyArray<[number, number]> = computeEdgePairsFromFaces(DODEC_FACES, DODEC_VERTS_PER_FACE);
export const NUM_DODEC_EDGES = 30;
