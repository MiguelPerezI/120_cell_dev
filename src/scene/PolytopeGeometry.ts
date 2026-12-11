// Builds + drives a single merged BufferGeometry for all faces of a
// regular convex 4-polytope (120-cell pentagons or 24-cell triangles),
// fanned into triangles, plus a sibling LineSegments geometry that outlines
// every face with one segment per edge.
//
// Mirrors the legacy 120-cell pipeline (see legacy MainOpenGL.cpp:861-929):
// per-cell explode offset + contract toward cell centroid + ZW rotation +
// perspective divide. Generalised over any face-vertex count via a fan
// triangulation.

import * as THREE from 'three';
import type { Topology } from './topology';
import type { PolytopeSpec } from './polytopes/types';
import { projectShiftedTo3D, rotateInPlane, rotateInTwoPlanes } from './projection';
import { VISUALS, hexToVec3 } from '../config/visuals';

export interface DriveParams {
  /** ZW-plane rotation (legacy `rot` / `phi`), radians. */
  angleZW: number;
  /** Secondary 4D rotation — toddler mode uses this. */
  extraPlane: { a: 0 | 1 | 2 | 3; b: 0 | 1 | 2 | 3 };
  extraAngle: number;
  /** Explode factor (legacy `rotAxe` / `iC2`). 0 = unchanged. */
  explode: number;
  /** Contract toward cell centroid (legacy `rotSpeed` / `iC`). 0..1. */
  contract: number;
  /** Multiplier on the perspective focal length (light-bulb distance).
   *  1.0 = legacy default, lower = closer/wider warp, higher = flatter. */
  focalMultiplier: number;
}

/** Fan an n-gon (n≥3) into (n-2) triangles. For n=3 → 1 tri,
 *  for n=5 → 3 tris matching legacy drawPentagon4D ordering. */
function buildFan(n: number): ReadonlyArray<readonly [number, number, number]> {
  const fan: Array<readonly [number, number, number]> = [];
  for (let i = 1; i < n - 1; i++) {
    fan.push([0, i + 1, i]);
  }
  return fan;
}

export class PolytopeGeometry {
  readonly geometry: THREE.BufferGeometry;
  readonly edgeGeometry: THREE.BufferGeometry;
  readonly trisPerFace: number;
  readonly vertsPerFaceTri: number;
  private readonly topology: Topology;
  private readonly fan: ReadonlyArray<readonly [number, number, number]>;

  // Preallocated scratch buffers (no per-frame GC).
  private readonly rotatedVerts: Float32Array;
  private readonly rotatedNormals: Float32Array;
  private readonly rotatedCenter: Float32Array;
  private readonly vTmpA: Float32Array;
  private readonly vTmpB: Float32Array;
  private readonly faceVerts3D: Float32Array;
  private readonly positionAttr: THREE.BufferAttribute;
  private readonly normalAttr: THREE.BufferAttribute;
  private readonly edgePositionAttr: THREE.BufferAttribute;
  private hiddenCells: ReadonlySet<number> = new Set();

  setHiddenCells(s: ReadonlySet<number>): void {
    this.hiddenCells = s;
  }

  constructor(topology: Topology, spec: PolytopeSpec) {
    this.topology = topology;

    const { numCells, numFaces, vertsPerFace, facesPerCell } = topology;
    this.fan = buildFan(vertsPerFace);
    this.trisPerFace = this.fan.length; // n-2
    this.vertsPerFaceTri = this.trisPerFace * 3;

    const totalVerts = numFaces * this.vertsPerFaceTri;
    const edgesPerFace = vertsPerFace; // closed polygon
    const edgeEndpoints = edgesPerFace * 2;
    const totalEdgeVerts = numFaces * edgeEndpoints;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const edgePositions = new Float32Array(totalEdgeVerts * 3);

    // Per-vertex RGB. A small set of cells get accent colours; the rest get
    // the default cell tone. Colours come from src/config/visuals.ts so they
    // can be tuned in one place.
    const colors = new Float32Array(totalVerts * 3);
    const GRAY = hexToVec3(VISUALS.cells.default);
    for (let cellId = 0; cellId < numCells; cellId++) {
      const overrideHex = spec.specialCellColors.get(cellId);
      const [r, g, b] = overrideHex ? hexToVec3(overrideHex) : GRAY;
      const cellTriBase = cellId * facesPerCell * this.vertsPerFaceTri * 3;
      const cellTriEnd = cellTriBase + facesPerCell * this.vertsPerFaceTri * 3;
      for (let off = cellTriBase; off < cellTriEnd; off += 3) {
        colors[off] = r;
        colors[off + 1] = g;
        colors[off + 2] = b;
      }
    }

    const geometry = new THREE.BufferGeometry();
    this.positionAttr = new THREE.BufferAttribute(positions, 3);
    this.positionAttr.setUsage(THREE.DynamicDrawUsage);
    this.normalAttr = new THREE.BufferAttribute(normals, 3);
    this.normalAttr.setUsage(THREE.DynamicDrawUsage);
    const colorAttr = new THREE.BufferAttribute(colors, 3);

    geometry.setAttribute('position', this.positionAttr);
    geometry.setAttribute('normal', this.normalAttr);
    geometry.setAttribute('color', colorAttr);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10 * topology.r);
    this.geometry = geometry;

    const edgeGeometry = new THREE.BufferGeometry();
    this.edgePositionAttr = new THREE.BufferAttribute(edgePositions, 3);
    this.edgePositionAttr.setUsage(THREE.DynamicDrawUsage);
    edgeGeometry.setAttribute('position', this.edgePositionAttr);
    edgeGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10 * topology.r);
    this.edgeGeometry = edgeGeometry;

    this.rotatedVerts = new Float32Array(topology.vertices4D.length);
    this.rotatedNormals = new Float32Array(topology.cellNormals4D.length);
    this.rotatedCenter = new Float32Array(4);
    this.vTmpA = new Float32Array(4);
    this.vTmpB = new Float32Array(4);
    this.faceVerts3D = new Float32Array(vertsPerFace * 3);
  }

  dispose(): void {
    this.geometry.dispose();
    this.edgeGeometry.dispose();
  }

  /**
   * One-shot projection for a single cell's 3D centroid, using the
   * rotation state from the most recent `update()`. Cheap enough to
   * call once per pointer-hover frame.
   *
   * `out` is filled with [x, y, z]. Returns it for chaining.
   */
  project3DCenterFor(
    cellId: number,
    params: DriveParams,
    out: Float32Array,
  ): Float32Array {
    const focal = 1.61 * 1.85 * this.topology.r * params.focalMultiplier;
    const nX = this.rotatedNormals[cellId * 4];
    const nY = this.rotatedNormals[cellId * 4 + 1];
    const nZ = this.rotatedNormals[cellId * 4 + 2];
    const nW = this.rotatedNormals[cellId * 4 + 3];

    const explode = params.explode;
    const mX = explode * (nX - this.rotatedCenter[0]);
    const mY = explode * (nY - this.rotatedCenter[1]);
    const mZ = explode * (nZ - this.rotatedCenter[2]);
    const mW = explode * (nW - this.rotatedCenter[3]);

    // The cell's 4D centroid is the rotated normal itself (we don't
    // contract toward something else here — the cell's own center is
    // the contraction target). Apply the explode shift, then perspective
    // divide along w using the same focal as the renderer.
    const x = nX + mX;
    const y = nY + mY;
    const z = nZ + mZ;
    const w = nW + mW;
    const factor = focal / (focal - w);
    out[0] = x * factor;
    out[1] = y * factor;
    out[2] = z * factor;
    return out;
  }

  update(params: DriveParams): void {
    const topo = this.topology;
    const { numCells, vertsPerFace, facesPerCell } = topo;
    const focal = 1.61 * 1.85 * topo.r * params.focalMultiplier;

    this.rotateAll(params);

    const positions = this.positionAttr.array as Float32Array;
    const normals = this.normalAttr.array as Float32Array;
    const edgePositions = this.edgePositionAttr.array as Float32Array;

    const move4D = new Float32Array(4);
    const trisPerFace = this.trisPerFace;
    const vertsPerFaceTri = this.vertsPerFaceTri;
    const edgesPerFace = vertsPerFace;
    const edgeEndpoints = edgesPerFace * 2;
    const fan = this.fan;

    const contract = params.contract;
    const explode = params.explode;

    for (let cellId = 0; cellId < numCells; cellId++) {
      // Hidden cells: collapse all their verts/edges to the origin so the
      // triangles and line segments are degenerate and contribute no
      // fragments. Keeps the buffer layout intact so restoring is just a
      // matter of removing the id from the set.
      if (this.hiddenCells.has(cellId)) {
        const triBase = cellId * facesPerCell * vertsPerFaceTri * 3;
        const triEnd = triBase + facesPerCell * vertsPerFaceTri * 3;
        positions.fill(0, triBase, triEnd);
        normals.fill(0, triBase, triEnd);
        const eBase = cellId * facesPerCell * edgeEndpoints * 3;
        const eEnd = eBase + facesPerCell * edgeEndpoints * 3;
        edgePositions.fill(0, eBase, eEnd);
        continue;
      }

      const nX = this.rotatedNormals[cellId * 4];
      const nY = this.rotatedNormals[cellId * 4 + 1];
      const nZ = this.rotatedNormals[cellId * 4 + 2];
      const nW = this.rotatedNormals[cellId * 4 + 3];

      move4D[0] = explode * (nX - this.rotatedCenter[0]);
      move4D[1] = explode * (nY - this.rotatedCenter[1]);
      move4D[2] = explode * (nZ - this.rotatedCenter[2]);
      move4D[3] = explode * (nW - this.rotatedCenter[3]);

      for (let k = 0; k < facesPerCell; k++) {
        const faceId = cellId * facesPerCell + k;

        // Build the face's polygon in 3D space.
        for (let j = 0; j < vertsPerFace; j++) {
          const vIdx = topo.faceIndices[faceId * vertsPerFace + j];

          // Apply contract: h' = h + contract * (N − h)  in rotated 4D.
          const rx = this.rotatedVerts[vIdx * 4];
          const ry = this.rotatedVerts[vIdx * 4 + 1];
          const rz = this.rotatedVerts[vIdx * 4 + 2];
          const rw = this.rotatedVerts[vIdx * 4 + 3];
          this.vTmpA[0] = rx + contract * (nX - rx);
          this.vTmpA[1] = ry + contract * (nY - ry);
          this.vTmpA[2] = rz + contract * (nZ - rz);
          this.vTmpA[3] = rw + contract * (nW - rw);

          projectShiftedTo3D(this.vTmpA, move4D, focal, this.faceVerts3D, j * 3);
        }

        // Emit the fan triangles.
        const outBase = faceId * vertsPerFaceTri * 3;
        for (let t = 0; t < trisPerFace; t++) {
          const [i0, i1, i2] = fan[t];
          const a0 = this.faceVerts3D[i0 * 3];
          const a1 = this.faceVerts3D[i0 * 3 + 1];
          const a2 = this.faceVerts3D[i0 * 3 + 2];
          const b0 = this.faceVerts3D[i1 * 3];
          const b1 = this.faceVerts3D[i1 * 3 + 1];
          const b2 = this.faceVerts3D[i1 * 3 + 2];
          const c0 = this.faceVerts3D[i2 * 3];
          const c1 = this.faceVerts3D[i2 * 3 + 1];
          const c2 = this.faceVerts3D[i2 * 3 + 2];

          // Triangle normal = unit((B-A) × (C-A)); legacy line 838.
          const ex = b0 - a0;
          const ey = b1 - a1;
          const ez = b2 - a2;
          const fx = c0 - a0;
          const fy = c1 - a1;
          const fz = c2 - a2;
          let nx = ey * fz - ez * fy;
          let ny = ez * fx - ex * fz;
          let nz = ex * fy - ey * fx;
          const len = Math.hypot(nx, ny, nz) || 1;
          nx /= len;
          ny /= len;
          nz /= len;

          const tBase = outBase + t * 9;
          positions[tBase] = a0;
          positions[tBase + 1] = a1;
          positions[tBase + 2] = a2;
          positions[tBase + 3] = b0;
          positions[tBase + 4] = b1;
          positions[tBase + 5] = b2;
          positions[tBase + 6] = c0;
          positions[tBase + 7] = c1;
          positions[tBase + 8] = c2;

          normals[tBase] = nx;
          normals[tBase + 1] = ny;
          normals[tBase + 2] = nz;
          normals[tBase + 3] = nx;
          normals[tBase + 4] = ny;
          normals[tBase + 5] = nz;
          normals[tBase + 6] = nx;
          normals[tBase + 7] = ny;
          normals[tBase + 8] = nz;
        }

        // Emit the closed polygon's edges as LineSegments pairs.
        const eBase = faceId * edgeEndpoints * 3;
        for (let e = 0; e < edgesPerFace; e++) {
          const i0 = e;
          const i1 = (e + 1) % edgesPerFace;
          const segBase = eBase + e * 6;
          edgePositions[segBase] = this.faceVerts3D[i0 * 3];
          edgePositions[segBase + 1] = this.faceVerts3D[i0 * 3 + 1];
          edgePositions[segBase + 2] = this.faceVerts3D[i0 * 3 + 2];
          edgePositions[segBase + 3] = this.faceVerts3D[i1 * 3];
          edgePositions[segBase + 4] = this.faceVerts3D[i1 * 3 + 1];
          edgePositions[segBase + 5] = this.faceVerts3D[i1 * 3 + 2];
        }
      }
    }

    this.positionAttr.needsUpdate = true;
    this.normalAttr.needsUpdate = true;
    this.edgePositionAttr.needsUpdate = true;
  }

  /** Rotate vertices, cell normals, and polytope center into scratch buffers. */
  private rotateAll(params: DriveParams): void {
    const topo = this.topology;
    const { numCells } = topo;
    const angleZW = params.angleZW;
    const extraAngle = params.extraAngle;
    const ea = params.extraPlane.a;
    const eb = params.extraPlane.b;
    const useExtra = Math.abs(extraAngle) > 1e-7;

    const rv = this.rotatedVerts;
    const src = topo.vertices4D;
    const tmp = this.vTmpB;

    // Vertices.
    const vCount = src.length / 4;
    for (let i = 0; i < vCount; i++) {
      const base = i * 4;
      this.vTmpA[0] = src[base];
      this.vTmpA[1] = src[base + 1];
      this.vTmpA[2] = src[base + 2];
      this.vTmpA[3] = src[base + 3];
      if (useExtra) {
        rotateInTwoPlanes(this.vTmpA, 2, 3, angleZW, ea, eb, extraAngle, tmp, this.vTmpA);
      } else {
        rotateInPlane(this.vTmpA, 2, 3, angleZW, tmp);
      }
      rv[base] = tmp[0];
      rv[base + 1] = tmp[1];
      rv[base + 2] = tmp[2];
      rv[base + 3] = tmp[3];
    }

    // Cell normals.
    const rn = this.rotatedNormals;
    const srcN = topo.cellNormals4D;
    for (let i = 0; i < numCells; i++) {
      const base = i * 4;
      this.vTmpA[0] = srcN[base];
      this.vTmpA[1] = srcN[base + 1];
      this.vTmpA[2] = srcN[base + 2];
      this.vTmpA[3] = srcN[base + 3];
      if (useExtra) {
        rotateInTwoPlanes(this.vTmpA, 2, 3, angleZW, ea, eb, extraAngle, tmp, this.vTmpA);
      } else {
        rotateInPlane(this.vTmpA, 2, 3, angleZW, tmp);
      }
      rn[base] = tmp[0];
      rn[base + 1] = tmp[1];
      rn[base + 2] = tmp[2];
      rn[base + 3] = tmp[3];
    }

    // Polytope center.
    if (useExtra) {
      rotateInTwoPlanes(topo.polytopeCenter4D as unknown as Float32Array, 2, 3, angleZW, ea, eb, extraAngle, this.rotatedCenter, this.vTmpA);
    } else {
      rotateInPlane(topo.polytopeCenter4D as unknown as Float32Array, 2, 3, angleZW, this.rotatedCenter);
    }
  }
}
