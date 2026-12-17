// 3D Hyperbolic Sandbox — Dodecahedron scene with recursive spherical inversion.
//
// Owns a list of interactive DodecInstance objects (each a dodecahedron with
// its own meshes and local geometry data). The raycaster hits all instances.
// Left-click-hold on a face emits an expanding inversion sphere; every frame,
// the source instance's vertices are spherically inverted through it, producing
// a preview DodecInstance that morphs in real time. Right-click commits the
// preview as a permanent interactive instance. CTRL+Z / CTRL+Y undo/redo.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import {
  DODEC_VERTICES,
  DODEC_FACES,
} from '../data/dodec';
import {
  createBackgroundMaterial,
  createCellMaterial,
  createCylinderMaterial,
  createEdgeMaterial,
  createStudioEnvironment,
  type BackgroundUniforms,
} from './materials';
import { VISUALS, hexToColor3, hexToVec3 } from '../config/visuals';
import { computeEdgePairsFromFaces } from './dodecEdges';

// ---- Exports ----

export interface DodecHandles {
  readonly bgUniforms: BackgroundUniforms;
  readonly camera: THREE.PerspectiveCamera;
  readonly orbit: OrbitControls;
  readonly renderer: THREE.WebGLRenderer;
}

export interface PolyhedronSpec {
  readonly vertices: Float32Array;
  readonly faces: Uint16Array;
  readonly numFaces: number;
  readonly vertsPerFace: number;
  readonly edgePairs: ReadonlyArray<[number, number]>;
  readonly numEdges: number;
  readonly facePalette: readonly string[];
}

// ---- Constants ----

const DODEC_EDGE_PAIRS_FROM_FACES = computeEdgePairsFromFaces(DODEC_FACES, 5);

export const DODEC_SPEC: PolyhedronSpec = {
  vertices: DODEC_VERTICES,
  faces: DODEC_FACES,
  numFaces: 12,
  vertsPerFace: 5,
  edgePairs: DODEC_EDGE_PAIRS_FROM_FACES,
  numEdges: 30,
  facePalette: [
    VISUALS.palette.accentCyan,
    VISUALS.palette.accentMagenta,
    VISUALS.palette.accentPurple,
    VISUALS.palette.accentLime,
  ],
};

const DEFAULT_CAMERA_Z = 8;
const TRAVEL_SPEED = 0.9;
// Flip to true to restore the original time-based automatic expansion.
const USE_TIME_BASED_GROWTH = false;
// Numerical stability guards for recursive inversion.
export const MIN_RADIUS = 0.05;
export const MAX_RADIUS = 25.0;
export const MAX_INVERSION_FACTOR = 1e8;

function buildFan(n: number): ReadonlyArray<readonly [number, number, number]> {
  const fan: Array<readonly [number, number, number]> = [];
  for (let i = 1; i < n - 1; i++) fan.push([0, i + 1, i]);
  return fan;
}

// ---- Shaders ----

export const fresnelVert = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

export const fresnelFrag = /* glsl */ `
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
uniform vec3 uCameraPos;
uniform vec3 uColor;
void main() {
  vec3 viewDir = normalize(uCameraPos - vWorldPos);
  float fresnel = 1.0 - abs(dot(normalize(vWorldNormal), viewDir));
  fresnel = pow(fresnel, 2.5);
  float alpha = fresnel * 0.55;
  gl_FragColor = vec4(uColor, alpha);
}
`;

// ---- Glow sprite ----

export function createGlowSprite(hex: string): THREE.Sprite {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const c = new THREE.Color(hex);
  const r = Math.floor(c.r * 255);
  const g = Math.floor(c.g * 255);
  const b = Math.floor(c.b * 255);

  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.15, `rgba(${r}, ${g}, ${b}, 0.95)`);
  gradient.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, 0.6)`);
  gradient.addColorStop(0.7, `rgba(${r}, ${Math.floor(g * 0.4)}, 0, 0.15)`);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({
    map: texture,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    transparent: true,
    opacity: 0.9,
  });

  const sprite = new THREE.Sprite(material);
  sprite.scale.set(0.35, 0.35, 1);
  sprite.renderOrder = 999;
  return sprite;
}

// ---- DodecInstance ----

export interface DodecInstanceData {
  verticesLocal: Float32Array;
  faces: Uint16Array;
  numFaces: number;
  vertsPerFace: number;
  faceCentroidsLocal: THREE.Vector3[];
  faceNormalsLocal: THREE.Vector3[];
}

let nextInstanceId = 0;

export function resetNextInstanceId(): void {
  nextInstanceId = 0;
}

export class DodecInstance {
  readonly id: number;
  readonly group: THREE.Group;
  cellMesh: THREE.Mesh;
  edgeMesh: THREE.LineSegments;
  cylinderMesh: THREE.InstancedMesh | null;
  cylinderGroup: THREE.Group;
  cylinderMat: THREE.MeshStandardMaterial;
  cellMat: THREE.MeshStandardMaterial;
  cylinderRadius: number;
  readonly data: DodecInstanceData;
  readonly parentId: number | null;
  readonly sourceFaceId: number | null; // global face ID on parent
  readonly depth: number;
  radius: number | null = null; // inversion sphere radius used to create this instance

  private constructor(
    id: number,
    group: THREE.Group,
    cellMesh: THREE.Mesh,
    edgeMesh: THREE.LineSegments,
    cylinderGroup: THREE.Group,
    cylinderMesh: THREE.InstancedMesh | null,
    cylinderMat: THREE.MeshStandardMaterial,
    cellMat: THREE.MeshStandardMaterial,
    cylinderRadius: number,
    data: DodecInstanceData,
    parentId: number | null,
    sourceFaceId: number | null,
    depth: number,
    radius: number | null = null,
  ) {
    this.id = id;
    this.group = group;
    this.cellMesh = cellMesh;
    this.edgeMesh = edgeMesh;
    this.cylinderGroup = cylinderGroup;
    this.cylinderMesh = cylinderMesh;
    this.cylinderMat = cylinderMat;
    this.cellMat = cellMat;
    this.cylinderRadius = cylinderRadius;
    this.data = data;
    this.parentId = parentId;
    this.sourceFaceId = sourceFaceId;
    this.depth = depth;
    this.radius = radius;
  }

  /** World-space center of this instance. */
  get center(): THREE.Vector3 {
    return this.group.getWorldPosition(new THREE.Vector3());
  }

  /** Build a polyhedron instance from local vertex + face index data. */
  static create(
    verticesLocal: Float32Array,
    faces: Uint16Array,
    spec: PolyhedronSpec,
    cellMat: THREE.MeshStandardMaterial,
    edgeMat: THREE.LineBasicMaterial,
    cylinderGeo: THREE.CylinderGeometry,
    cylinderMat: THREE.MeshStandardMaterial,
    parentId: number | null = null,
    sourceFaceId: number | null = null,
    depth: number = 0,
    radius: number | null = null,
  ): DodecInstance {
    const id = nextInstanceId++;
    const data = computeInstanceData(verticesLocal, faces, spec.numFaces, spec.vertsPerFace);

    const instCellMat = cellMat.clone();
    const instCylinderMat = cylinderMat.clone();

    const cylRadius = computeAvgEdgeLength(verticesLocal, spec.numEdges, spec.edgePairs) * VISUALS.cells.cylinderRadiusFactor;

    const { cellMesh, edgeMesh } = buildInstanceGeometry(
      verticesLocal, faces, instCellMat, edgeMat,
      spec.numFaces, spec.vertsPerFace, spec.facePalette,
    );

    const { cylinderGroup, cylinderMesh } = buildCylinderGeometry(
      verticesLocal, cylinderGeo, instCylinderMat, cylRadius,
      spec.numEdges, spec.edgePairs,
    );

    const group = new THREE.Group();
    group.add(cellMesh);
    group.add(edgeMesh);
    group.add(cylinderGroup);

    return new DodecInstance(
      id, group, cellMesh, edgeMesh,
      cylinderGroup, cylinderMesh, instCylinderMat, instCellMat,
      cylRadius,
      data, parentId, sourceFaceId, depth, radius,
    );
  }

  /** Rebuild this instance's geometry from new vertices (same topology). */
  rebuildGeometry(
    verticesLocal: Float32Array,
    faces: Uint16Array,
    spec: PolyhedronSpec,
    cellMat: THREE.MeshStandardMaterial,
    edgeMat: THREE.LineBasicMaterial,
    cylinderGeo: THREE.CylinderGeometry,
    cylinderMat: THREE.MeshStandardMaterial,
  ): void {
    // Dispose old.
    this.cellMesh.geometry.dispose();
    this.edgeMesh.geometry.dispose();
    if (this.cylinderMesh) {
      this.cylinderMesh.dispose();
    }

    // Recompute local data.
    const data = computeInstanceData(verticesLocal, faces, spec.numFaces, spec.vertsPerFace);
    (this as any).data = data;

    const instCellMat = cellMat.clone();
    const instCylinderMat = cylinderMat.clone();
    this.cellMat = instCellMat;
    this.cylinderMat = instCylinderMat;

    const cylRadius = computeAvgEdgeLength(verticesLocal, spec.numEdges, spec.edgePairs) * VISUALS.cells.cylinderRadiusFactor;
    this.cylinderRadius = cylRadius;

    const { cellMesh, edgeMesh } = buildInstanceGeometry(
      verticesLocal, faces, instCellMat, edgeMat,
      spec.numFaces, spec.vertsPerFace, spec.facePalette,
    );
    const { cylinderGroup, cylinderMesh } = buildCylinderGeometry(
      verticesLocal, cylinderGeo, instCylinderMat, cylRadius,
      spec.numEdges, spec.edgePairs,
    );

    this.group.remove(this.cellMesh);
    this.group.remove(this.edgeMesh);
    this.group.remove(this.cylinderGroup);

    this.cellMesh = cellMesh;
    this.edgeMesh = edgeMesh;
    this.cylinderGroup = cylinderGroup;
    this.cylinderMesh = cylinderMesh;

    this.group.add(cellMesh);
    this.group.add(edgeMesh);
    this.group.add(cylinderGroup);
  }

  dispose(): void {
    this.cellMesh.geometry.dispose();
    this.edgeMesh.geometry.dispose();
    if (this.cylinderMesh) {
      this.cylinderMesh.dispose();
    }
    this.cellMat.dispose();
    this.cylinderMat.dispose();
  }
}

function computeInstanceData(
  verticesLocal: Float32Array,
  faces: Uint16Array,
  numFaces: number,
  vertsPerFace: number,
): DodecInstanceData {
  const faceCentroidsLocal: THREE.Vector3[] = [];
  const faceNormalsLocal: THREE.Vector3[] = [];

  for (let faceId = 0; faceId < numFaces; faceId++) {
    // Gather polygon vertices.
    const poly: number[] = [];
    for (let j = 0; j < vertsPerFace; j++) {
      const vi = faces[faceId * vertsPerFace + j];
      poly.push(
        verticesLocal[vi * 3],
        verticesLocal[vi * 3 + 1],
        verticesLocal[vi * 3 + 2],
      );
    }
    // Centroid.
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < vertsPerFace; j++) {
      cx += poly[j * 3];
      cy += poly[j * 3 + 1];
      cz += poly[j * 3 + 2];
    }
    faceCentroidsLocal.push(new THREE.Vector3(
      cx / vertsPerFace,
      cy / vertsPerFace,
      cz / vertsPerFace,
    ));
    // Outward normal from first 3 vertices (CCW winding).
    const ax = poly[0], ay = poly[1], az = poly[2];
    const bx = poly[3], by = poly[4], bz = poly[5];
    const cx2 = poly[6], cy2 = poly[7], cz2 = poly[8];
    const fnx = (by - ay) * (cz2 - az) - (bz - az) * (cy2 - ay);
    const fny = (bz - az) * (cx2 - ax) - (bx - ax) * (cz2 - az);
    const fnz = (bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax);
    const flen = Math.hypot(fnx, fny, fnz) || 1;
    faceNormalsLocal.push(new THREE.Vector3(fnx / flen, fny / flen, fnz / flen));
  }

  return {
    verticesLocal: new Float32Array(verticesLocal),
    faces: new Uint16Array(faces),
    numFaces,
    vertsPerFace,
    faceCentroidsLocal,
    faceNormalsLocal,
  };
}

function buildInstanceGeometry(
  verticesLocal: Float32Array,
  faces: Uint16Array,
  cellMat: THREE.MeshStandardMaterial,
  edgeMat: THREE.LineBasicMaterial,
  numFaces: number,
  vertsPerFace: number,
  facePalette: readonly string[],
): { cellMesh: THREE.Mesh; edgeMesh: THREE.LineSegments } {
  const fan = buildFan(vertsPerFace);
  const trisPerFace = fan.length;
  const vertsPerFaceTri = trisPerFace * 3;
  const edgesPerFace = vertsPerFace;
  const edgeEndpoints = edgesPerFace * 2;
  const totalVerts = numFaces * vertsPerFaceTri;
  const totalEdgeVerts = numFaces * edgeEndpoints;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const edgePositions = new Float32Array(totalEdgeVerts * 3);
  const colors = new Float32Array(totalVerts * 3);

  for (let faceId = 0; faceId < numFaces; faceId++) {
    const hex = facePalette[faceId % facePalette.length];
    const [cr, cg, cb] = hexToVec3(hex);

    // Gather polygon vertices.
    const poly: number[] = [];
    for (let j = 0; j < vertsPerFace; j++) {
      const vi = faces[faceId * vertsPerFace + j];
      poly.push(verticesLocal[vi * 3], verticesLocal[vi * 3 + 1], verticesLocal[vi * 3 + 2]);
    }

    // Fan tris.
    for (let t = 0; t < trisPerFace; t++) {
      const [i0, i1, i2] = fan[t];
      const ax = poly[i0 * 3], ay = poly[i0 * 3 + 1], az = poly[i0 * 3 + 2];
      const bx = poly[i1 * 3], by = poly[i1 * 3 + 1], bz = poly[i1 * 3 + 2];
      const cx_ = poly[i2 * 3], cy_ = poly[i2 * 3 + 1], cz_ = poly[i2 * 3 + 2];

      const ex = bx - ax, ey = by - ay, ez = bz - az;
      const fx = cx_ - ax, fy = cy_ - ay, fz = cz_ - az;
      let nx = ey * fz - ez * fy;
      let ny = ez * fx - ex * fz;
      let nz = ex * fy - ey * fx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      const outBase = (faceId * vertsPerFaceTri + t * 3) * 3;
      positions[outBase] = ax; positions[outBase + 1] = ay; positions[outBase + 2] = az;
      normals[outBase] = nx; normals[outBase + 1] = ny; normals[outBase + 2] = nz;
      positions[outBase + 3] = bx; positions[outBase + 4] = by; positions[outBase + 5] = bz;
      normals[outBase + 3] = nx; normals[outBase + 4] = ny; normals[outBase + 5] = nz;
      positions[outBase + 6] = cx_; positions[outBase + 7] = cy_; positions[outBase + 8] = cz_;
      normals[outBase + 6] = nx; normals[outBase + 7] = ny; normals[outBase + 8] = nz;

      for (let k = 0; k < 3; k++) {
        colors[outBase + k * 3] = cr;
        colors[outBase + k * 3 + 1] = cg;
        colors[outBase + k * 3 + 2] = cb;
      }
    }

    // Edges.
    const eBase = faceId * edgeEndpoints * 3;
    for (let e = 0; e < edgesPerFace; e++) {
      const i0 = e;
      const i1 = (e + 1) % edgesPerFace;
      const segBase = eBase + e * 6;
      edgePositions[segBase] = poly[i0 * 3];
      edgePositions[segBase + 1] = poly[i0 * 3 + 1];
      edgePositions[segBase + 2] = poly[i0 * 3 + 2];
      edgePositions[segBase + 3] = poly[i1 * 3];
      edgePositions[segBase + 4] = poly[i1 * 3 + 1];
      edgePositions[segBase + 5] = poly[i1 * 3 + 2];
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();

  const cellMesh = new THREE.Mesh(geometry, cellMat);
  cellMesh.frustumCulled = false;

  const edgeGeometry = new THREE.BufferGeometry();
  edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
  edgeGeometry.computeBoundingSphere();
  const edgeMesh = new THREE.LineSegments(edgeGeometry, edgeMat);
  edgeMesh.frustumCulled = false;
  edgeMesh.renderOrder = 1;

  return { cellMesh, edgeMesh };
}

// ---- Cylinder edge geometry ----

const _dummy = new THREE.Object3D();
const _pa = new THREE.Vector3();
const _pb = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function buildCylinderGeometry(
  verticesLocal: Float32Array,
  geo: THREE.CylinderGeometry,
  mat: THREE.MeshStandardMaterial,
  cylinderRadius: number,
  numEdges: number,
  edgePairs: ReadonlyArray<[number, number]>,
): { cylinderGroup: THREE.Group; cylinderMesh: THREE.InstancedMesh } {
  const group = new THREE.Group();
  const mesh = new THREE.InstancedMesh(geo, mat, numEdges);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.visible = false;
  group.add(mesh);

  updateCylinderMatrices(mesh, verticesLocal, cylinderRadius, numEdges, edgePairs);

  return { cylinderGroup: group, cylinderMesh: mesh };
}

function updateCylinderMatrices(
  mesh: THREE.InstancedMesh,
  verticesLocal: Float32Array,
  cylinderRadius: number,
  numEdges: number,
  edgePairs: ReadonlyArray<[number, number]>,
): void {
  for (let i = 0; i < numEdges; i++) {
    const [v0, v1] = edgePairs[i];
    _pa.set(verticesLocal[v0 * 3], verticesLocal[v0 * 3 + 1], verticesLocal[v0 * 3 + 2]);
    _pb.set(verticesLocal[v1 * 3], verticesLocal[v1 * 3 + 1], verticesLocal[v1 * 3 + 2]);

    _mid.addVectors(_pa, _pb).multiplyScalar(0.5);
    _dir.subVectors(_pb, _pa);
    const length = _dir.length();
    if (length < 1e-10) continue;
    _dir.normalize();

    _dummy.position.copy(_mid);
    _dummy.scale.set(cylinderRadius, length, cylinderRadius);
    _dummy.quaternion.setFromUnitVectors(_up, _dir);
    _dummy.updateMatrix();

    mesh.setMatrixAt(i, _dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

function computeAvgEdgeLength(
  verticesLocal: Float32Array,
  numEdges: number,
  edgePairs: ReadonlyArray<[number, number]>,
): number {
  let sum = 0;
  for (let i = 0; i < numEdges; i++) {
    const [v0, v1] = edgePairs[i];
    const dx = verticesLocal[v1 * 3]     - verticesLocal[v0 * 3];
    const dy = verticesLocal[v1 * 3 + 1] - verticesLocal[v0 * 3 + 1];
    const dz = verticesLocal[v1 * 3 + 2] - verticesLocal[v0 * 3 + 2];
    sum += Math.hypot(dx, dy, dz);
  }
  return sum / numEdges;
}

// ---- Spherical inversion ----

/**
 * σ(x, a, r) = a + (r² / |x-a|²) · (x-a)
 * Returns new local-space vertices (relative to world origin) for a new instance.
 */
export function invertVertices(
  source: DodecInstance,
  center: THREE.Vector3,
  radius: number,
): Float32Array {
  const srcVerts = source.data.verticesLocal;
  const wm = source.group.matrixWorld;
  const v = new THREE.Vector3();
  const result = new Float32Array(srcVerts.length);
  const r2 = radius * radius;

  for (let i = 0; i < srcVerts.length / 3; i++) {
    // Local → world.
    v.set(srcVerts[i * 3], srcVerts[i * 3 + 1], srcVerts[i * 3 + 2]);
    v.applyMatrix4(wm);

    // Inversion in world space.
    const dx = v.x - center.x;
    const dy = v.y - center.y;
    const dz = v.z - center.z;
    const dist2 = dx * dx + dy * dy + dz * dz;
    const factor = dist2 > 1e-10 ? Math.min(r2 / dist2, MAX_INVERSION_FACTOR) : 0;

    // Result in world space → store directly (new instances start at identity).
    result[i * 3] = center.x + dx * factor;
    result[i * 3 + 1] = center.y + dy * factor;
    result[i * 3 + 2] = center.z + dz * factor;
  }

  for (let i = 0; i < result.length; i++) {
    if (!Number.isFinite(result[i])) {
      throw new Error(`invertVertices: non-finite value at index ${i} — source geometry may be degenerate`);
    }
  }

  return result;
}

/** Ensure all face normals point outward from the polyhedron center.
 *  Spherical inversion is orientation-reversing — some normals may flip.
 *  If n·(f-c) < 0, the face winding is reversed.
 *  Returns a new faces array (or the original if no changes needed). */
export function ensureOutwardNormals(
  vertices: Float32Array,
  faces: Uint16Array,
  numFaces: number,
  vertsPerFace: number,
): Uint16Array {
  // Polyhedron center.
  let cx = 0, cy = 0, cz = 0;
  const numVerts = vertices.length / 3;
  for (let i = 0; i < numVerts; i++) {
    cx += vertices[i * 3];
    cy += vertices[i * 3 + 1];
    cz += vertices[i * 3 + 2];
  }
  cx /= numVerts; cy /= numVerts; cz /= numVerts;

  const out = new Uint16Array(faces);
  let corrected = false;

  for (let faceId = 0; faceId < numFaces; faceId++) {
    const base = faceId * vertsPerFace;
    const i0 = faces[base], i1 = faces[base + 1], i2 = faces[base + 2];

    // Face center.
    let fx = 0, fy = 0, fz = 0;
    for (let j = 0; j < vertsPerFace; j++) {
      const vi = faces[base + j];
      fx += vertices[vi * 3];
      fy += vertices[vi * 3 + 1];
      fz += vertices[vi * 3 + 2];
    }
    fx /= vertsPerFace; fy /= vertsPerFace; fz /= vertsPerFace;

    // Face normal from first 3 verts.
    const ax = vertices[i0 * 3], ay = vertices[i0 * 3 + 1], az = vertices[i0 * 3 + 2];
    const bx = vertices[i1 * 3], by = vertices[i1 * 3 + 1], bz = vertices[i1 * 3 + 2];
    const cx2 = vertices[i2 * 3], cy2 = vertices[i2 * 3 + 1], cz2 = vertices[i2 * 3 + 2];
    const nx = (by - ay) * (cz2 - az) - (bz - az) * (cy2 - ay);
    const ny = (bz - az) * (cx2 - ax) - (bx - ax) * (cz2 - az);
    const nz = (bx - ax) * (cy2 - ay) - (by - ay) * (cx2 - ax);

    // Dot with outward direction from center to face.
    const dot = nx * (fx - cx) + ny * (fy - cy) + nz * (fz - cz);
    if (dot < 0) {
      corrected = true;
      // Reverse vertex order: [0, 1, ..., n-1] → [0, n-1, n-2, ..., 1].
      for (let j = 1; j < vertsPerFace; j++) {
        out[base + j] = faces[base + vertsPerFace - j];
      }
    }
  }
  return corrected ? out : faces;
}

/** 3D circumcenter of triangle (a,b,c) — projects to 2D, computes circumcenter
 *  in the plane, unprojects back. For a regular pentagon after inversion, any 3
 *  of the 5 concyclic vertices yield the same point (the circle center). */
function computeCircumcenter3D(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): THREE.Vector3 {
  const u = new THREE.Vector3().subVectors(b, a).normalize();
  const n = new THREE.Vector3().crossVectors(u, new THREE.Vector3().subVectors(c, a));
  if (n.lengthSq() < 1e-20) {
    // Degenerate — points are collinear. Fall back to centroid.
    return new THREE.Vector3().addVectors(a, b).add(c).multiplyScalar(1 / 3);
  }
  n.normalize();
  const v = new THREE.Vector3().crossVectors(n, u).normalize();

  // 2D coords with a as origin.
  const b2 = new THREE.Vector2(b.clone().sub(a).dot(u), b.clone().sub(a).dot(v));
  const c2 = new THREE.Vector2(c.clone().sub(a).dot(u), c.clone().sub(a).dot(v));

  // Circumcenter of triangle (0,0), b2, c2.
  const d = 2 * (b2.x * c2.y - c2.x * b2.y);
  if (Math.abs(d) < 1e-10) {
    return new THREE.Vector3().addVectors(a, b).add(c).multiplyScalar(1 / 3);
  }
  const ux = (b2.lengthSq() * c2.y - c2.lengthSq() * b2.y) / d;
  const uy = (c2.lengthSq() * b2.x - b2.lengthSq() * c2.x) / d;

  return a.clone().addScaledVector(u, ux).addScaledVector(v, uy);
}

// ---- Emission state ----

interface Emission {
  sprite: THREE.Sprite;
  sphere: THREE.Mesh;
  sourceInstance: DodecInstance;
  sourceFaceId: number;         // global face ID
  previewInstance: DodecInstance;
  frozen: boolean;
  // Phase 4: drag-driven radius control.
  dragStartPos: THREE.Vector3;     // sprite world position at drag start (circumcenter)
  dragStartClient: THREE.Vector2;  // screen-space clientX/Y at drag start
}

interface AnimationTask {
  sourceId: number;
  localFaceId: number;
  requestedRadius: number;        // user-provided radius arg (pre-clamp)
  previewInstance: DodecInstance;
  sourceInstance: DodecInstance;
  sourceFaceId: number;           // global face ID

  // Filled in at activation time (in startNextAnimation), not creation time —
  // the parent must finish its own animation before its face data is stable.
  targetRadius: number;
  center: THREE.Vector3;          // circumcenter (start position)
  normal: THREE.Vector3;          // face outward normal
  circumradius: number;
  currentOffset: number;          // current displacement along normal
  initialized: boolean;
}

/** Batch of instances pushed to the undo stack together (e.g. SHIFT+click grid reflection). */
interface UndoBatch {
  __batch: true;
  instances: DodecInstance[];
}

// ---- DodecScene ----

export class DodecScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly handles: DodecHandles;
  /** All permanent interactive polyhedron instances. */
  readonly instances: DodecInstance[] = [];
  readonly spec: PolyhedronSpec;

  /** Public accessor for the underlying THREE.Scene (needed by external controllers). */
  get threeScene(): THREE.Scene { return this.scene; }

  private readonly composer: EffectComposer;
  private bloomPass: UnrealBloomPass | null = null;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly orbit: OrbitControls;
  private readonly scene: THREE.Scene;
  readonly cellMat: THREE.MeshStandardMaterial;
  readonly edgeMat: THREE.LineBasicMaterial;

  private readonly raycaster = new THREE.Raycaster();
  private readonly hoverHandlers: ((globalFaceId: number | null, sx: number, sy: number) => void)[] = [];
  private readonly hoverCenter = new THREE.Vector3();
  private readonly normalMatrix = new THREE.Matrix3();
  private hoverDirty = false;
  private hoverClientX = 0;
  private hoverClientY = 0;
  private lastHoverId: number | null = null;

  private readonly clock = new THREE.Clock();
  private activeEmission: Emission | null = null;
  faceLockId: number | null = null;

  // Phase 4: drag-radius label callback system (same pattern as onFaceHover).
  private readonly emissionUpdateHandlers:
    ((radius: number | null, sx: number, sy: number) => void)[] = [];

  onEmissionUpdate(handler: (radius: number | null, sx: number, sy: number) => void): () => void {
    this.emissionUpdateHandlers.push(handler);
    return () => {
      const i = this.emissionUpdateHandlers.indexOf(handler);
      if (i >= 0) this.emissionUpdateHandlers.splice(i, 1);
    };
  }

  private notifyEmissionUpdate(radius: number | null, sx: number, sy: number): void {
    for (const h of this.emissionUpdateHandlers) h(radius, sx, sy);
  }

  // Inversion-sphere config callback (CTRL+ALT+right-click face).
  private readonly inversionConfigHandlers:
    ((center: THREE.Vector3, radius: number) => void)[] = [];

  onInversionConfig(handler: (center: THREE.Vector3, radius: number) => void): () => void {
    this.inversionConfigHandlers.push(handler);
    return () => {
      const i = this.inversionConfigHandlers.indexOf(handler);
      if (i >= 0) this.inversionConfigHandlers.splice(i, 1);
    };
  }

  private notifyInversionConfig(center: THREE.Vector3, radius: number): void {
    for (const h of this.inversionConfigHandlers) h(center, radius);
  }

  // Phase 5: instance-change event system (same pattern as onFaceHover).
  private readonly instanceChangeHandlers: (() => void)[] = [];

  onInstancesChanged(handler: () => void): () => void {
    this.instanceChangeHandlers.push(handler);
    return () => {
      const i = this.instanceChangeHandlers.indexOf(handler);
      if (i >= 0) this.instanceChangeHandlers.splice(i, 1);
    };
  }

  private notifyInstancesChanged(): void {
    for (const h of this.instanceChangeHandlers) h();
  }

  // Phase 5: public controls.
  tugMultiplier = 1.0;
  visibilityFlags = { inversionSpheres: true, emitterPoints: true, wireframes: true, cylinders: false };
  /** When false, suppresses the face-based orange emission sphere (used by mobius module). */
  pointerEmissionEnabled = true;

  // Cylinder visualization mode.
  renderMode: 'mesh' | 'cylinders' | 'transitioning' = 'mesh';
  private transitionProgress = 0;
  private transitionDir: 1 | -1 = 1;
  private readonly TRANSITION_DURATION = 0.4;
  private prevCylinderFlag = false;

  // Phase 9: default radius multiplier for quick-click instant spawn.
  defaultSpawnRadius = 1.618; // golden ratio

  // Phase 12: animation system.
  animationEnabled = false;
  animationVelocity = 1.0;

  // Phase 14: maximum recursion depth for inversion.
  maxDepth = 32;
  private animationQueue: AnimationTask[] = [];
  private activeAnimation: AnimationTask | null = null;

  // Phase 5: highlight state.
  private highlightedInstanceId: number | null = null;
  private highlightSprite: THREE.Sprite | null = null;

  // Phase 5: camera fly-to state.
  private flyState: {
    startPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endPos: THREE.Vector3;
    endTarget: THREE.Vector3;
    progress: number;
  } | null = null;

  // Shared geometry/materials that live as long as the scene.
  private readonly sphereGeo = new THREE.SphereGeometry(1, 64, 32);
  readonly cylinderGeo: THREE.CylinderGeometry;
  readonly cylinderMat: THREE.MeshStandardMaterial;

  // Undo / redo.
  private readonly undoStack: (DodecInstance | UndoBatch)[] = [];
  private readonly redoStack: (DodecInstance | UndoBatch)[] = [];

  constructor(canvas: HTMLCanvasElement, spec?: PolyhedronSpec) {
    this.spec = spec ?? DODEC_SPEC;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = VISUALS.renderer.toneMappingExposure;
    this.renderer = renderer;

    // Scene + lighting.
    const scene = new THREE.Scene();
    scene.environment = createStudioEnvironment(renderer);
    this.scene = scene;

    const L = VISUALS.lights;
    scene.add(new THREE.HemisphereLight(
      hexToColor3(L.hemiSky), hexToColor3(L.hemiGround), L.hemiIntensity,
    ));
    const key = new THREE.DirectionalLight(hexToColor3(L.keyColor), L.keyIntensity);
    key.position.set(L.keyPos[0], L.keyPos[1], L.keyPos[2]);
    scene.add(key);
    const fill = new THREE.DirectionalLight(hexToColor3(L.fillColor), L.fillIntensity);
    fill.position.set(L.fillPos[0], L.fillPos[1], L.fillPos[2]);
    scene.add(fill);

    this.cellMat = createCellMaterial();
    this.edgeMat = createEdgeMaterial();
    this.cylinderMat = createCylinderMaterial();
    this.cylinderGeo = new THREE.CylinderGeometry(
      1,
      1,
      1,
      VISUALS.cells.cylinderSegments,
      1,
    );

    // Create instance 0 — the original polyhedron.
    const inst0 = DodecInstance.create(
      this.spec.vertices, this.spec.faces, this.spec,
      this.cellMat, this.edgeMat,
      this.cylinderGeo, this.cylinderMat,
    );
    this.instances.push(inst0);
    scene.add(inst0.group);

    // Camera + orbit.
    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 0, DEFAULT_CAMERA_Z);
    this.camera = camera;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = VISUALS.camera.dampingFactor;
    orbit.minDistance = VISUALS.camera.minDistance;
    orbit.maxDistance = VISUALS.camera.maxDistance;
    orbit.autoRotate = false;
    orbit.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: null,
      RIGHT: null,
    };
    this.orbit = orbit;

    // Background scene.
    const bgScene = new THREE.Scene();
    const bgCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const bgMat = createBackgroundMaterial();
    const bgGeo = new THREE.PlaneGeometry(2, 2);
    const bgMesh = new THREE.Mesh(bgGeo, bgMat);
    bgScene.add(bgMesh);

    // Post processing.
    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(window.innerWidth, window.innerHeight);

    const bgPass = new RenderPass(bgScene, bgCamera);
    bgPass.clear = true;
    composer.addPass(bgPass);

    const mainPass = new RenderPass(scene, camera);
    mainPass.clear = false;
    composer.addPass(mainPass);

    const outPass = new OutputPass();
    composer.addPass(outPass);
    this.composer = composer;

    this.handles = {
      bgUniforms: bgMat.bgUniforms,
      camera,
      orbit,
      renderer,
    };

    window.addEventListener('resize', () => this.handleResize());
    this.handleResize();

    this.installPointer();
    this.installKeyboard();
  }

  // ---- Public API ----

  /** Enable UnrealBloomPass for emissive glow effects. Inserted before the
   *  OutputPass. Safe to call multiple times (replaces previous pass). */
  enableBloom(options?: { strength?: number; radius?: number; threshold?: number }): void {
    if (this.bloomPass) this.disableBloom();
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      options?.strength ?? 0.35,
      options?.radius ?? 0.4,
      options?.threshold ?? 0.3,
    );
    const outIdx = this.composer.passes.length - 1;
    this.composer.passes.splice(outIdx, 0, this.bloomPass);
  }

  disableBloom(): void {
    if (!this.bloomPass) return;
    const idx = this.composer.passes.indexOf(this.bloomPass);
    if (idx >= 0) this.composer.passes.splice(idx, 1);
    this.bloomPass.dispose();
    this.bloomPass = null;
  }

  /** Remove all instances, dispose their GPU geometry, and reset runtime
   *  state. Does NOT touch camera, renderer, materials, or UI. */
  clearAllInstances(): void {
    while (this.instances.length > 0) {
      const inst = this.instances.pop()!;
      this.scene.remove(inst.group);
      inst.dispose();
    }
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.removeEmission();
    this.clearAnimationQueue();
    this.highlightInstance(null);
    this.flyState = null;
    this.lastHoverId = null;
    this.hoverDirty = false;
    resetNextInstanceId();
    this.notifyInstancesChanged();
  }

  /** Add a permanent instance (used by undo/redo). */
  addInstance(inst: DodecInstance): void {
    this.instances.push(inst);
    this.scene.add(inst.group);
  }

  /** Remove an instance and all its descendants. Pushes removed instances
   *  to the undo stack (no dispose — same pattern as undo). */
  removeInstance(id: number): void {
    const toRemove = new Set<number>();
    const walk = (parentId: number) => {
      for (const inst of this.instances) {
        if (inst.parentId === parentId && !toRemove.has(inst.id)) {
          toRemove.add(inst.id);
          walk(inst.id);
        }
      }
    };
    toRemove.add(id);
    walk(id);

    // Clear highlight if the highlighted instance is being removed.
    if (this.highlightedInstanceId !== null && toRemove.has(this.highlightedInstanceId)) {
      this.highlightInstance(null);
    }

    const removed: DodecInstance[] = [];
    for (let i = this.instances.length - 1; i >= 0; i--) {
      const inst = this.instances[i];
      if (toRemove.has(inst.id)) {
        this.scene.remove(inst.group);
        this.instances.splice(i, 1);
        removed.push(inst);
      }
    }
    removed.reverse();
    for (const inst of removed) {
      this.undoStack.push(inst);
    }

    this.notifyInstancesChanged();
  }

  /** Programmatic spherical inversion from a face — no mouse interaction needed.
   *  Returns the newly created child instance. */
  reflectFromFace(sourceId: number, localFaceId: number, radius: number): DodecInstance {
    const sourceIdx = this.instances.findIndex(i => i.id === sourceId);
    if (sourceIdx < 0) throw new Error(`unknown instance D${sourceId}`);
    const source = this.instances[sourceIdx];
    if (source.depth >= this.maxDepth) {
      throw new Error(`maximum recursion depth ${this.maxDepth} reached — cannot reflect from D${sourceId}`);
    }
    if (localFaceId < 0 || localFaceId >= this.spec.numFaces) {
      throw new Error(`face ${localFaceId} out of range (0–${this.spec.numFaces - 1})`);
    }

    const globalFaceId = this.globalFaceId(sourceIdx, localFaceId);
    const data = this.faceWorldData(globalFaceId);
    const verts = this.faceWorldVertices(globalFaceId);
    if (!data || !verts || verts.length < 3) {
      throw new Error(`cannot resolve face data for D${sourceId}.face(${localFaceId})`);
    }

    // Inversion center: circumcenter + offset along normal, where the offset is
    // derived from the Pythagorean relationship R² = circumradius² + offset².
    // The sphere must pass through the face perimeter — `radius` is the distance
    // from the center to any face vertex, not the distance along the normal.
    // This matches the interactive drag path exactly.
    const circumcenter = computeCircumcenter3D(verts[0], verts[1], verts[2]);
    const circumradius = circumcenter.distanceTo(verts[0]);
    const clampedR = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, Math.max(circumradius, radius)));
    if (!Number.isFinite(clampedR)) throw new Error('computed radius is not finite — geometry may be degenerate');
    const offset = Math.sqrt(clampedR * clampedR - circumradius * circumradius);
    const center = circumcenter.clone().addScaledVector(data.normal, offset);

    // Invert source vertices through the sphere.
    // The actual inversion radius = distance(center, vertex) = sqrt(cr² + offset²) = clampedR.
    const actualRadius = center.distanceTo(verts[0]);
    const newVerts = invertVertices(source, center, actualRadius);
    const correctedFaces = ensureOutwardNormals(newVerts, source.data.faces, this.spec.numFaces, this.spec.vertsPerFace);

    const inst = DodecInstance.create(
      newVerts, correctedFaces, this.spec,
      this.cellMat, this.edgeMat,
      this.cylinderGeo, this.cylinderMat,
      source.id, globalFaceId, source.depth + 1,
      actualRadius,
    );
    this.instances.push(inst);
    this.scene.add(inst.group);
    this.undoStack.push(inst);
    this.redoStack.length = 0;
    this.notifyInstancesChanged();
    return inst;
  }

  /** SHIFT+click: invert every visible instance through a sphere positioned
   *  at the given face. The sphere uses the same construction as reflectFromFace
   *  (circumcenter + normal offset, golden-ratio radius). Returns the created instances. */
  invertGridFromFace(globalFaceId: number): DodecInstance[] {
    const data = this.faceWorldData(globalFaceId);
    const verts = this.faceWorldVertices(globalFaceId);
    if (!data || !verts || verts.length < 3) return [];

    const circumcenter = computeCircumcenter3D(verts[0], verts[1], verts[2]);
    const circumradius = circumcenter.distanceTo(verts[0]);
    const targetRadius = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, this.defaultSpawnRadius * circumradius));
    if (!Number.isFinite(targetRadius)) return [];

    const offset = Math.sqrt(targetRadius * targetRadius - circumradius * circumradius);
    const center = circumcenter.clone().addScaledVector(data.normal, offset);
    const actualRadius = center.distanceTo(verts[0]);

    // Snapshot current instances — the loop must not include the new ones.
    const currentInstances = [...this.instances];
    const created: DodecInstance[] = [];

    for (const source of currentInstances) {
      if (!source.group.visible) continue;
      if (source.depth >= this.maxDepth) continue;

      try {
        const newVerts = invertVertices(source, center, actualRadius);
        const correctedFaces = ensureOutwardNormals(
          newVerts, source.data.faces,
          this.spec.numFaces, this.spec.vertsPerFace,
        );

        const inst = DodecInstance.create(
          newVerts, correctedFaces, this.spec,
          this.cellMat, this.edgeMat,
          this.cylinderGeo, this.cylinderMat,
          source.id, globalFaceId, source.depth + 1,
          actualRadius,
        );
        this.instances.push(inst);
        this.scene.add(inst.group);
        created.push(inst);
      } catch (err) {
        console.warn(`invertGridFromFace: skipping instance D${source.id}`, err);
      }
    }

    if (created.length > 0) {
      this.pushUndoBatch(created);
      this.redoStack.length = 0;
      this.notifyInstancesChanged();
    }
    return created;
  }

  /** Animation-mode reflect: create a preview at circumradius and queue
   *  time-driven expansion to the target radius. Sequential queue processing
   *  ensures parent completes before children begin. */
  reflectFromFaceAnimated(sourceId: number, localFaceId: number, radius: number): DodecInstance {
    const sourceIdx = this.instances.findIndex(i => i.id === sourceId);
    if (sourceIdx < 0) throw new Error(`unknown instance D${sourceId}`);
    const source = this.instances[sourceIdx];
    if (source.depth >= this.maxDepth) {
      throw new Error(`maximum recursion depth ${this.maxDepth} reached — cannot reflect from D${sourceId}`);
    }
    if (localFaceId < 0 || localFaceId >= this.spec.numFaces) {
      throw new Error(`face ${localFaceId} out of range (0–${this.spec.numFaces - 1})`);
    }

    const globalFaceId = this.globalFaceId(sourceIdx, localFaceId);

    // Defer geometric capture until the task activates — the source's face
    // data is only stable after its own animation (if any) has finalized.
    // Until then, the preview is hidden so it doesn't appear as a flat ghost.
    const placeholderVerts = new Float32Array(source.data.verticesLocal);
    const previewInstance = DodecInstance.create(
      placeholderVerts, source.data.faces, this.spec,
      this.cellMat, this.edgeMat,
      this.cylinderGeo, this.cylinderMat,
      source.id, globalFaceId, source.depth + 1,
      null,
    );
    previewInstance.group.visible = false;
    this.scene.add(previewInstance.group);
    this.instances.push(previewInstance);

    const task: AnimationTask = {
      sourceId,
      localFaceId,
      requestedRadius: radius,
      previewInstance,
      sourceInstance: source,
      sourceFaceId: globalFaceId,
      targetRadius: 0,
      center: new THREE.Vector3(),
      normal: new THREE.Vector3(),
      circumradius: 0,
      currentOffset: 0,
      initialized: false,
    };
    this.animationQueue.push(task);

    // If nothing is animating, start this one immediately.
    if (!this.activeAnimation) this.startNextAnimation();

    return previewInstance;
  }

  private startNextAnimation(): void {
    if (this.animationQueue.length === 0) return;
    const task = this.animationQueue.shift()!;
    this.activeAnimation = task;
    this.refreshAnimationTask(task);
    task.previewInstance.group.visible = true;
  }

  /** Recompute geometric fields from the parent's CURRENT state, and seed
   *  the preview with a clean starting frame at circumradius. Called when a
   *  task becomes active — by then the parent's own animation (if any) has
   *  finalized, so its face data is stable. */
  private refreshAnimationTask(task: AnimationTask): void {
    const data = this.faceWorldData(task.sourceFaceId);
    const verts = this.faceWorldVertices(task.sourceFaceId);
    if (!data || !verts || verts.length < 3) {
      // Source face no longer resolvable (e.g. parent was undone) — abort cleanly.
      task.initialized = true;
      task.targetRadius = 0;
      return;
    }
    const circumcenter = computeCircumcenter3D(verts[0], verts[1], verts[2]);
    const circumradius = circumcenter.distanceTo(verts[0]);
    const targetRadius = Math.min(
      MAX_RADIUS,
      Math.max(MIN_RADIUS, Math.max(circumradius, task.requestedRadius)),
    );
    task.center.copy(circumcenter);
    task.normal.copy(data.normal);
    task.circumradius = circumradius;
    task.targetRadius = targetRadius;
    task.currentOffset = 0;
    task.initialized = true;

    const initialVerts = invertVertices(task.sourceInstance, circumcenter, circumradius);
    const correctedFaces = ensureOutwardNormals(initialVerts, task.sourceInstance.data.faces, this.spec.numFaces, this.spec.vertsPerFace);
    task.previewInstance.rebuildGeometry(initialVerts, correctedFaces, this.spec, this.cellMat, this.edgeMat, this.cylinderGeo, this.cylinderMat);
    task.previewInstance.radius = circumradius;
  }

  private finalizeAnimation(task: AnimationTask): void {
    // Build final geometry at target radius.
    const data = this.faceWorldData(task.sourceFaceId);
    const verts = this.faceWorldVertices(task.sourceFaceId);
    if (data && verts && verts.length >= 3) {
      const targetCenter = task.center.clone().addScaledVector(
        task.normal,
        Math.sqrt(task.targetRadius * task.targetRadius - task.circumradius * task.circumradius),
      );
      const newVerts = invertVertices(task.sourceInstance, targetCenter, task.targetRadius);
      const correctedFaces = ensureOutwardNormals(newVerts, task.sourceInstance.data.faces, this.spec.numFaces, this.spec.vertsPerFace);
      task.previewInstance.rebuildGeometry(newVerts, correctedFaces, this.spec, this.cellMat, this.edgeMat, this.cylinderGeo, this.cylinderMat);
      task.previewInstance.radius = task.targetRadius;
    }

    // Push to undo stack (the preview instance is already in this.instances).
    this.undoStack.push(task.previewInstance);
    this.redoStack.length = 0;
    this.activeAnimation = null;
    this.notifyInstancesChanged();

    // Start the next queued animation, if any.
    this.startNextAnimation();
  }

  clearAnimationQueue(): void {
    this.activeAnimation = null;
    this.animationQueue.length = 0;
  }

  /** Quick-click animated spawn: compute correct transformed radius via
   *  face_radius() and queue an animated child. Always animates, regardless
   *  of the scripted animationEnabled flag — manual recursion should feel
   *  as alive as scripted animation. */
  private instantSpawn(globalFaceId: number): void {
    const instanceIdx = Math.floor(globalFaceId / this.spec.numFaces);
    const sourceInstance = this.instances[instanceIdx];
    if (!sourceInstance) return;
    const localFaceId = globalFaceId % this.spec.numFaces;
    const circumradius = this.getFaceCircumradius(sourceInstance.id, localFaceId);
    const radius = circumradius * this.defaultSpawnRadius;
    this.reflectFromFaceAnimated(sourceInstance.id, localFaceId, radius);
  }

  /** Highlight an instance with a cyan glow sprite at its center, or clear. */
  highlightInstance(id: number | null): void {
    if (this.highlightSprite) {
      this.scene.remove(this.highlightSprite);
      this.highlightSprite.material.dispose();
      (this.highlightSprite.material as THREE.SpriteMaterial).map?.dispose();
      this.highlightSprite = null;
    }
    this.highlightedInstanceId = id;
    if (id === null) return;

    const inst = this.instances.find(i => i.id === id);
    if (!inst) return;

    const sprite = createGlowSprite(VISUALS.palette.accentCyan);
    sprite.position.copy(inst.center);
    sprite.scale.setScalar(0.6);
    sprite.renderOrder = 1000;
    this.scene.add(sprite);
    this.highlightSprite = sprite;
  }

  /** Smoothly fly the camera to an instance's center. */
  flyToInstance(id: number): void {
    const inst = this.instances.find(i => i.id === id);
    if (!inst) return;

    const center = inst.center;
    const currentDist = this.camera.position.distanceTo(this.orbit.target);
    const offset = new THREE.Vector3(0, 0, currentDist);

    this.flyState = {
      startPos: this.camera.position.clone(),
      startTarget: this.orbit.target.clone(),
      endPos: center.clone().add(offset),
      endTarget: center.clone(),
      progress: 0,
    };
  }

  /** Lock the camera view to a face circumcenter, leaving camera position intact. */
  lockCameraToFace(globalFaceId: number): void {
    const data = this.faceWorldData(globalFaceId);
    if (!data) return;
    this.faceLockId = globalFaceId;
    this.orbit.target.copy(data.center);
  }

  /** Release the face lock so the camera tracks the inversion sphere center again. */
  unlockCamera(): void {
    if (this.faceLockId === null) return;
    this.faceLockId = null;
  }

  /** Compute the inversion sphere center and radius for spawning from a face. */
  computeFaceInversionConfig(globalFaceId: number): { center: THREE.Vector3; radius: number } | null {
    const data = this.faceWorldData(globalFaceId);
    const verts = this.faceWorldVertices(globalFaceId);
    if (!data || !verts || verts.length < 3) return null;

    const circumcenter = computeCircumcenter3D(verts[0], verts[1], verts[2]);
    const circumradius = circumcenter.distanceTo(verts[0]);
    const radius = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS,
      Math.max(circumradius, circumradius * this.defaultSpawnRadius)));
    if (!Number.isFinite(radius)) return null;
    const offset = Math.sqrt(radius * radius - circumradius * circumradius);
    const center = circumcenter.clone().addScaledVector(data.normal, offset);
    return { center, radius };
  }

  /** World-space center and normal for a global face ID. */
  faceWorldData(globalFaceId: number): { center: THREE.Vector3; normal: THREE.Vector3 } | null {
    const r = this.resolveGlobalFace(globalFaceId);
    if (!r) return null;
    const { instance, localFaceId } = r;
    const localCenter = instance.data.faceCentroidsLocal[localFaceId];
    const localNormal = instance.data.faceNormalsLocal[localFaceId];
    const wm = instance.cellMesh.matrixWorld;
    this.normalMatrix.getNormalMatrix(wm);
    return {
      center: localCenter.clone().applyMatrix4(wm),
      normal: localNormal.clone().applyMatrix3(this.normalMatrix).normalize(),
    };
  }

  /** World-space positions of the 5 face vertices for a global face ID. */
  faceWorldVertices(globalFaceId: number): THREE.Vector3[] | null {
    const r = this.resolveGlobalFace(globalFaceId);
    if (!r) return null;
    const { instance, localFaceId } = r;
    const wm = instance.cellMesh.matrixWorld;
    const faces = instance.data.faces;
    const verts = instance.data.verticesLocal;
    const out: THREE.Vector3[] = [];
    for (let j = 0; j < this.spec.vertsPerFace; j++) {
      const vi = faces[localFaceId * this.spec.vertsPerFace + j];
      out.push(new THREE.Vector3(verts[vi * 3], verts[vi * 3 + 1], verts[vi * 3 + 2]).applyMatrix4(wm));
    }
    return out;
  }

  /** World-space circumradius of a face — the minimum inversion-sphere radius
   *  that can encompass the face. Useful for scripting neat recursive chains. */
  getFaceCircumradius(instanceId: number, localFaceId: number): number {
    const instIdx = this.instances.findIndex(i => i.id === instanceId);
    if (instIdx === -1) throw new Error(`instance D${instanceId} not found`);
    const globalFaceId = instIdx * this.spec.numFaces + localFaceId;
    const verts = this.faceWorldVertices(globalFaceId);
    if (!verts) throw new Error(`face ${localFaceId} not found on D${instanceId}`);
    const cc = computeCircumcenter3D(verts[0], verts[1], verts[2]);
    return cc.distanceTo(verts[0]);
  }

  onFaceHover(handler: (globalFaceId: number | null, sx: number, sy: number) => void): () => void {
    this.hoverHandlers.push(handler);
    return () => {
      const i = this.hoverHandlers.indexOf(handler);
      if (i >= 0) this.hoverHandlers.splice(i, 1);
    };
  }

  tick(): void {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.orbit.update();
    this.refreshHover();

    // Phase 5: apply visibility flags to all instances.
    for (const inst of this.instances) {
      inst.edgeMesh.visible = this.visibilityFlags.wireframes;
    }

    // Cylinder mode transition.
    const cylTarget = this.visibilityFlags.cylinders;
    if (cylTarget !== this.prevCylinderFlag) {
      this.prevCylinderFlag = cylTarget;
      this.renderMode = 'transitioning';
      this.transitionDir = cylTarget ? 1 : -1;
      this.transitionProgress = cylTarget ? 0 : 1;
      for (const inst of this.instances) {
        inst.cylinderGroup.visible = true;
      }
    }

    if (this.renderMode === 'transitioning') {
      this.transitionProgress += dt * (1.0 / this.TRANSITION_DURATION) * this.transitionDir;

      if (this.transitionDir > 0 && this.transitionProgress >= 1) {
        this.transitionProgress = 1;
        this.renderMode = 'cylinders';
      } else if (this.transitionDir < 0 && this.transitionProgress <= 0) {
        this.transitionProgress = 0;
        this.renderMode = 'mesh';
        for (const inst of this.instances) {
          inst.cylinderGroup.visible = false;
        }
      }

      const faceOpacity = 1 - this.transitionProgress;
      const cylOpacity = this.transitionProgress;

      for (const inst of this.instances) {
        inst.cellMat.opacity = faceOpacity;
        inst.cellMat.transparent = faceOpacity < 1;
        inst.cellMat.depthWrite = faceOpacity >= 1;
        inst.cellMat.needsUpdate = true;
        inst.cylinderMat.opacity = cylOpacity;
        inst.cylinderMat.needsUpdate = true;
      }
    }

    // Phase 5: highlight sprite tracks instance position.
    if (this.highlightSprite && this.highlightedInstanceId !== null) {
      const inst = this.instances.find(i => i.id === this.highlightedInstanceId);
      if (inst) {
        this.highlightSprite.position.copy(inst.center);
      } else {
        this.highlightInstance(null);
      }
    }

    // Phase 5: camera fly-to animation (smoothstep).
    if (this.flyState) {
      const s = this.flyState;
      s.progress = Math.min(1, s.progress + dt * 1.8);
      const t = s.progress * s.progress * (3 - 2 * s.progress);
      this.camera.position.lerpVectors(s.startPos, s.endPos, t);
      this.orbit.target.lerpVectors(s.startTarget, s.endTarget, t);
      if (s.progress >= 1) this.flyState = null;
    }

    // Face-lock camera: continuously track the locked face.
    if (this.faceLockId !== null) {
      const data = this.faceWorldData(this.faceLockId);
      if (data) {
        this.orbit.target.copy(data.center);
      } else {
        this.unlockCamera();
      }
    }

    // Apply emission visibility flags.
    if (this.activeEmission) {
      this.activeEmission.sprite.visible = this.visibilityFlags.emitterPoints;
      this.activeEmission.sphere.visible = this.visibilityFlags.inversionSpheres;
    }

    // Animate active emission. Time-based path gated behind rollback flag;
    // pointermove drives the position when USE_TIME_BASED_GROWTH is false.
    if (this.activeEmission && !this.activeEmission.frozen && USE_TIME_BASED_GROWTH) {
      const em = this.activeEmission;
      const data = this.faceWorldData(em.sourceFaceId);
      if (data) {
        // Move point.
        em.sprite.position.addScaledVector(data.normal, TRAVEL_SPEED * dt);
        // Update sphere.
        em.sphere.position.copy(em.sprite.position);
        const verts = this.faceWorldVertices(em.sourceFaceId);
        if (verts && verts.length > 0) {
          const r = em.sprite.position.distanceTo(verts[0]);
          em.sphere.scale.setScalar(r);
          em.previewInstance.radius = r;
          // Recompute inversion and rebuild preview geometry.
          const newVerts = invertVertices(em.sourceInstance, em.sprite.position, r);
          const correctedFaces = ensureOutwardNormals(newVerts, em.sourceInstance.data.faces, this.spec.numFaces, this.spec.vertsPerFace);
          em.previewInstance.rebuildGeometry(newVerts, correctedFaces, this.spec, this.cellMat, this.edgeMat, this.cylinderGeo, this.cylinderMat);
        }
      }
    }

    // Process animation queue (sequential parent→child growth).
    if (this.activeAnimation) {
      const a = this.activeAnimation;
      if (!a.initialized || a.targetRadius <= 0) {
        this.finalizeAnimation(a);
      } else {
        const speed = TRAVEL_SPEED * this.animationVelocity;
        const targetOffset = Math.sqrt(a.targetRadius * a.targetRadius - a.circumradius * a.circumradius);
        a.currentOffset = Math.min(a.currentOffset + speed * dt, targetOffset * 1.01);
        const center = a.center.clone().addScaledVector(a.normal, a.currentOffset);
        const verts = this.faceWorldVertices(a.sourceFaceId);
        if (verts && verts.length > 0) {
          const currentR = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, center.distanceTo(verts[0])));
          a.previewInstance.radius = currentR;
          const newVerts = invertVertices(a.sourceInstance, center, currentR);
          const correctedFaces = ensureOutwardNormals(newVerts, a.sourceInstance.data.faces, this.spec.numFaces, this.spec.vertsPerFace);
          a.previewInstance.rebuildGeometry(newVerts, correctedFaces, this.spec, this.cellMat, this.edgeMat, this.cylinderGeo, this.cylinderMat);
          if (currentR >= a.targetRadius) {
            this.finalizeAnimation(a);
          }
        }
      }
    }

    this.composer.render();
  }

  /** Drive emission sprite position from mouse displacement relative to drag-start.
   *  Projects the face normal to screen space (NDC), computes signed mouse
   *  displacement along that direction, converts back to world units using the
   *  NDC-per-world-unit ratio at the drag-start circumcenter. */
  private updateEmissionDrag(clientX: number, clientY: number): void {
    const em = this.activeEmission!;
    const data = this.faceWorldData(em.sourceFaceId);
    const verts = this.faceWorldVertices(em.sourceFaceId);
    if (!data || !verts || verts.length < 3) return;

    const normal = data.normal;
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();

    const mouseNDC = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );

    // Build NDC reference from the fixed drag-start circumcenter.
    const pRef = em.dragStartPos.clone().project(this.camera);
    const pStep = em.dragStartPos.clone().add(normal).project(this.camera);
    const dScreenX = pStep.x - pRef.x;
    const dScreenY = pStep.y - pRef.y;
    const ndcPerWorldUnit = Math.hypot(dScreenX, dScreenY);
    if (ndcPerWorldUnit < 1e-10) return; // normal || view direction

    // Signed mouse displacement along screen-space outward direction, in NDC.
    const mdx = mouseNDC.x - pRef.x;
    const mdy = mouseNDC.y - pRef.y;
    const signedNDC = (mdx * dScreenX + mdy * dScreenY) / ndcPerWorldUnit;

    // Convert to world units along the face normal.
    let worldDelta = (signedNDC / ndcPerWorldUnit) * this.tugMultiplier;
    worldDelta = Math.max(-2.0, Math.min(20.0, worldDelta));

    const newPos = em.dragStartPos.clone().addScaledVector(normal, worldDelta);
    em.sprite.position.copy(newPos);
    em.sphere.position.copy(newPos);

    const r = Math.max(0.01, newPos.distanceTo(verts[0]));
    em.sphere.scale.setScalar(r);
    em.previewInstance.radius = r;

    const newVerts = invertVertices(em.sourceInstance, newPos, r);
    const correctedFaces = ensureOutwardNormals(newVerts, em.sourceInstance.data.faces, this.spec.numFaces, this.spec.vertsPerFace);
    em.previewInstance.rebuildGeometry(newVerts, correctedFaces, this.spec, this.cellMat, this.edgeMat, this.cylinderGeo, this.cylinderMat);

    this.notifyEmissionUpdate(r, clientX, clientY);
  }

  dispose(): void {
    for (const inst of this.instances) inst.dispose();
    this.removeEmission();
    this.cellMat.dispose();
    this.edgeMat.dispose();
    this.cylinderMat.dispose();
    this.cylinderGeo.dispose();
    this.sphereGeo.dispose();
    if (this.bloomPass) { this.bloomPass.dispose(); this.bloomPass = null; }
    this.composer.dispose();
    this.renderer.dispose();
  }

  // ---- Internal helpers ----

  /** Resolve globalFaceId → (instance, localFaceId). */
  private resolveGlobalFace(globalFaceId: number): { instance: DodecInstance; localFaceId: number } | null {
    const idx = Math.floor(globalFaceId / this.spec.numFaces);
    const local = globalFaceId % this.spec.numFaces;
    const instance = this.instances[idx] ?? null;
    if (!instance || local < 0 || local >= this.spec.numFaces) return null;
    return { instance, localFaceId: local };
  }

  /** Convert instance index + local face → global face ID. */
  private globalFaceId(instanceIdx: number, localFaceId: number): number {
    return instanceIdx * this.spec.numFaces + localFaceId;
  }

  /** Find which instance a mesh belongs to. */
  private instanceIndexFor(mesh: THREE.Object3D): number {
    for (let i = 0; i < this.instances.length; i++) {
      if (this.instances[i].cellMesh === mesh) return i;
    }
    return -1;
  }

  /** Raycast from screen-space coordinates and return the global face ID,
   *  or null if no face is hit. Stateless — independent of the hover system. */
  raycastFace(clientX: number, clientY: number): number | null {
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const allMeshes = this.instances.map(inst => inst.cellMesh);
    const hits = this.raycaster.intersectObjects(allMeshes, false);
    const hit = hits.find(h => h.faceIndex !== undefined && h.faceIndex !== null);
    if (!hit || hit.faceIndex == null) return null;

    const instanceIdx = this.instanceIndexFor(hit.object as THREE.Mesh);
    if (instanceIdx < 0) return null;

    const trisPerFace = this.spec.vertsPerFace - 2;
    const localFaceId = Math.floor(hit.faceIndex / trisPerFace);
    return this.globalFaceId(instanceIdx, localFaceId);
  }

  // ---- Pointer ----

  private installPointer(): void {
    const dom = this.renderer.domElement;
    const HOLD_THRESHOLD_MS = 200;
    const MOVE_THRESHOLD_PX = 3;
    let clickTimer: ReturnType<typeof setTimeout> | null = null;
    let clickStartPos: { x: number; y: number } | null = null;

    dom.addEventListener('pointermove', (e) => {
      // If the pointer moves during the hold-threshold window, treat as drag.
      if (clickTimer && clickStartPos) {
        const dx = e.clientX - clickStartPos.x;
        const dy = e.clientY - clickStartPos.y;
        if (Math.abs(dx) > MOVE_THRESHOLD_PX || Math.abs(dy) > MOVE_THRESHOLD_PX) {
          clearTimeout(clickTimer);
          clickTimer = null;
          clickStartPos = null;
          if (this.pointerEmissionEnabled) this.startEmission(this.lastHoverId!, e.clientX, e.clientY);
        }
      }

      if (this.activeEmission && !this.activeEmission.frozen && this.pointerEmissionEnabled) {
        if (!USE_TIME_BASED_GROWTH) {
          this.updateEmissionDrag(e.clientX, e.clientY);
        }
        this.hoverClientX = e.clientX;
        this.hoverClientY = e.clientY;
        this.hoverDirty = false; // suppress face-hover jumping during drag
      } else {
        this.hoverClientX = e.clientX;
        this.hoverClientY = e.clientY;
        this.hoverDirty = true;
      }
    });

    dom.addEventListener('pointerleave', () => {
      this.hoverDirty = false;
      if (this.lastHoverId !== null) {
        this.lastHoverId = null;
        for (const h of this.hoverHandlers) h(null, 0, 0);
      }
      // Don't auto-remove emission on leave — user might be holding.
    });

    dom.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && e.shiftKey && e.altKey && this.pointerEmissionEnabled) {
        // SHIFT+ALT+Left — start hold-timer; quick release = instant spawn, hold = emission.
        this.hoverDirty = true;
        this.resolveHover();
        if (this.lastHoverId === null) return;
        this.removeEmission();
        this.orbit.enabled = false;
        clickStartPos = { x: e.clientX, y: e.clientY };
        const hoveredFace = this.lastHoverId;
        clickTimer = setTimeout(() => {
          clickTimer = null;
          this.startEmission(hoveredFace, e.clientX, e.clientY);
        }, HOLD_THRESHOLD_MS);
        e.preventDefault();
      } else if (e.button === 2) {
        if (e.ctrlKey && e.altKey) {
          // CTRL+ALT+Right — update global inversion sphere to face spawn config.
          this.hoverDirty = true;
          this.resolveHover();
          if (this.lastHoverId !== null) {
            const config = this.computeFaceInversionConfig(this.lastHoverId);
            if (config) {
              this.notifyInversionConfig(config.center, config.radius);
              e.preventDefault();
            }
          }
        } else if (e.altKey) {
          // ALT+Right — lock camera to face.
          this.hoverDirty = true;
          this.resolveHover();
          if (this.lastHoverId !== null) {
            this.lockCameraToFace(this.lastHoverId);
            e.preventDefault();
          }
        } else if (this.activeEmission && this.activeEmission.frozen) {
          // Right — commit frozen emission.
          this.commitEmission();
        }
      }
    });

    dom.addEventListener('pointerup', (e) => {
      if (e.button === 0 && e.shiftKey && e.altKey && this.pointerEmissionEnabled) {
        if (clickTimer) {
          // Quick click — instant spawn.
          clearTimeout(clickTimer);
          clickTimer = null;
          clickStartPos = null;
          this.instantSpawn(this.lastHoverId!);
          this.orbit.enabled = true;
        } else if (this.activeEmission) {
          this.activeEmission.frozen = true;
          this.orbit.enabled = true;
          this.notifyEmissionUpdate(null, 0, 0);
        }
      }
    });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---- Keyboard ----

  private installKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.key === 'z') {
        e.preventDefault();
        this.undo();
      } else if (e.ctrlKey && e.key === 'y') {
        e.preventDefault();
        this.redo();
      } else if (e.key === 'Escape' && this.faceLockId !== null) {
        this.unlockCamera();
      }
    });
  }

  // ---- Emission ----

  private startEmission(globalFaceId: number, clientX: number, clientY: number): void {
    const instanceIdx = Math.floor(globalFaceId / this.spec.numFaces);
    const sourceInstance = this.instances[instanceIdx];
    if (!sourceInstance) return;

    const data = this.faceWorldData(globalFaceId);
    const verts = this.faceWorldVertices(globalFaceId);
    if (!data || !verts || verts.length < 3) return;

    // Start from circumcenter so the point lies on the perpendicular through
    // the circle center; distances to all face vertices are equal.
    const origin = computeCircumcenter3D(verts[0], verts[1], verts[2]);

    const sprite = createGlowSprite('#ff8800');
    sprite.position.copy(origin);
    this.scene.add(sprite);

    // Fresnel sphere.
    const sphereMat = new THREE.ShaderMaterial({
      vertexShader: fresnelVert,
      fragmentShader: fresnelFrag,
      uniforms: {
        uCameraPos: { value: this.camera.position },
        uColor: { value: new THREE.Color('#ff7700') },
      },
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    const sphere = new THREE.Mesh(this.sphereGeo, sphereMat);
    sphere.position.copy(origin);
    const r = origin.distanceTo(verts[0]);
    sphere.scale.setScalar(r);
    sphere.renderOrder = 998;
    this.scene.add(sphere);

    // Preview instance — start with current inverse position.
    const initialVerts = invertVertices(sourceInstance, sprite.position, r);
    const correctedFaces = ensureOutwardNormals(initialVerts, sourceInstance.data.faces, this.spec.numFaces, this.spec.vertsPerFace);
    const previewInstance = DodecInstance.create(
      initialVerts, correctedFaces, this.spec,
      this.cellMat, this.edgeMat,
      this.cylinderGeo, this.cylinderMat,
      sourceInstance.id, globalFaceId, sourceInstance.depth + 1,
      r,
    );
    this.scene.add(previewInstance.group);

    this.activeEmission = {
      sprite, sphere, sourceInstance, sourceFaceId: globalFaceId,
      previewInstance, frozen: false,
      dragStartPos: origin.clone(),
      dragStartClient: new THREE.Vector2(clientX, clientY),
    };
  }

  private removeEmission(): void {
    if (!this.activeEmission) return;
    this.notifyEmissionUpdate(null, 0, 0);
    this.orbit.enabled = true;
    const { sprite, sphere, previewInstance } = this.activeEmission;
    this.scene.remove(sprite);
    this.scene.remove(sphere);
    this.scene.remove(previewInstance.group);
    sprite.material.dispose();
    (sprite.material as THREE.SpriteMaterial).map?.dispose();
    (sphere.material as THREE.ShaderMaterial).dispose();
    previewInstance.dispose();
    this.activeEmission = null;
  }

  private commitEmission(): void {
    if (!this.activeEmission) return;
    this.notifyEmissionUpdate(null, 0, 0);
    this.orbit.enabled = true;
    const { sprite, sphere, previewInstance } = this.activeEmission;

    // Store the final radius from the sphere scale.
    previewInstance.radius = sphere.scale.x;

    // Remove emission visuals, keep the preview instance as permanent.
    this.scene.remove(sprite);
    this.scene.remove(sphere);
    sprite.material.dispose();
    (sprite.material as THREE.SpriteMaterial).map?.dispose();
    (sphere.material as THREE.ShaderMaterial).dispose();

    this.instances.push(previewInstance);
    this.undoStack.push(previewInstance);
    this.redoStack.length = 0;
    this.activeEmission = null;
    this.notifyInstancesChanged();
  }

  // ---- Undo / Redo ----

  private pushUndoBatch(instances: DodecInstance[]): void {
    this.undoStack.push({ __batch: true, instances } as UndoBatch);
  }

  private isUndoBatch(item: DodecInstance | UndoBatch): item is UndoBatch {
    return (item as UndoBatch).__batch === true;
  }

  private undo(): void {
    if (this.undoStack.length === 0) return;
    const item = this.undoStack.pop()!;

    if (this.isUndoBatch(item)) {
      for (const inst of item.instances) {
        const idx = this.instances.indexOf(inst);
        if (idx >= 0) {
          this.instances.splice(idx, 1);
          this.scene.remove(inst.group);
        }
      }
      this.redoStack.push(item);
    } else {
      const inst = item as DodecInstance;
      const idx = this.instances.indexOf(inst);
      if (idx >= 0) {
        this.instances.splice(idx, 1);
        this.scene.remove(inst.group);
      }
      this.redoStack.push(inst);
    }
    this.notifyInstancesChanged();
  }

  private redo(): void {
    if (this.redoStack.length === 0) return;
    const item = this.redoStack.pop()!;

    if (this.isUndoBatch(item)) {
      for (const inst of item.instances) {
        this.instances.push(inst);
        this.scene.add(inst.group);
      }
      this.undoStack.push(item);
    } else {
      const inst = item as DodecInstance;
      this.instances.push(inst);
      this.scene.add(inst.group);
      this.undoStack.push(inst);
    }
    this.notifyInstancesChanged();
  }

  // ---- Hover ----

  private resolveHover(): void {
    if (!this.hoverDirty) return;
    this.hoverDirty = false;

    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((this.hoverClientX - rect.left) / rect.width) * 2 - 1,
      -((this.hoverClientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    // Hit-test all instances, keep closest.
    const allMeshes = this.instances.map(inst => inst.cellMesh);
    const hits = this.raycaster.intersectObjects(allMeshes, false);
    const hit = hits.find(h => h.faceIndex !== undefined && h.faceIndex !== null);
    if (!hit || hit.faceIndex == null || hit.faceIndex === undefined) {
      if (this.lastHoverId !== null) {
        this.lastHoverId = null;
        for (const h of this.hoverHandlers) h(null, 0, 0);
      }
      return;
    }

    const instanceIdx = this.instanceIndexFor(hit.object as THREE.Mesh);
    if (instanceIdx < 0) {
      if (this.lastHoverId !== null) {
        this.lastHoverId = null;
        for (const h of this.hoverHandlers) h(null, 0, 0);
      }
      return;
    }

    const trisPerFace = this.spec.vertsPerFace - 2;
    const localFaceId = Math.floor(hit.faceIndex / trisPerFace);
    const gfid = this.globalFaceId(instanceIdx, localFaceId);
    const instance = this.instances[instanceIdx];
    const wm = instance.cellMesh.matrixWorld;
    const worldCentroid = instance.data.faceCentroidsLocal[localFaceId].clone().applyMatrix4(wm);
    this.hoverCenter.copy(worldCentroid).project(this.camera);
    if (this.hoverCenter.z > 1) {
      if (this.lastHoverId !== null) {
        this.lastHoverId = null;
        for (const h of this.hoverHandlers) h(null, 0, 0);
      }
      return;
    }
    const sx = (this.hoverCenter.x * 0.5 + 0.5) * rect.width + rect.left;
    const sy = (-this.hoverCenter.y * 0.5 + 0.5) * rect.height + rect.top;
    this.lastHoverId = gfid;
    for (const h of this.hoverHandlers) h(gfid, sx, sy);
  }

  private refreshHover(): void {
    if (this.hoverDirty) {
      this.resolveHover();
      return;
    }
    if (this.lastHoverId === null) return;
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    const r = this.resolveGlobalFace(this.lastHoverId);
    if (!r) return;
    const wm = r.instance.cellMesh.matrixWorld;
    const worldCentroid = r.instance.data.faceCentroidsLocal[r.localFaceId].clone().applyMatrix4(wm);
    this.hoverCenter.copy(worldCentroid).project(this.camera);
    if (this.hoverCenter.z > 1) return;
    const sx = (this.hoverCenter.x * 0.5 + 0.5) * rect.width + rect.left;
    const sy = (-this.hoverCenter.y * 0.5 + 0.5) * rect.height + rect.top;
    for (const h of this.hoverHandlers) h(this.lastHoverId, sx, sy);
  }

  // ---- Resize ----

  private handleResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.handles.bgUniforms.uResolution.value.set(w, h);
  }
}
