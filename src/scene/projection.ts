// 4D rotation + 4D→3D perspective-divide projection.
// Ports the math from 120_cell_legacy/MainOpenGL.cpp — specifically the
// ZW-plane rotation at MainOpenGL.cpp:904-907 and the perspective divide at
// drawPentagon4D (MainOpenGL.cpp:861-894).

export type Axis = 0 | 1 | 2 | 3; // x, y, z, w
export type Vec4 = Float32Array; // length 4
export type Vec3 = Float32Array; // length 3

export function vec4(x = 0, y = 0, z = 0, w = 0): Vec4 {
  const v = new Float32Array(4);
  v[0] = x;
  v[1] = y;
  v[2] = z;
  v[3] = w;
  return v;
}

export const AXIS = {
  x: 0 as Axis,
  y: 1 as Axis,
  z: 2 as Axis,
  w: 3 as Axis,
} as const;

// Rotate a single 4D vector in the plane spanned by axes (a, b) by `angle` radians.
// Writes result into `out`. In-place when `out === v` is allowed.
export function rotateInPlane(
  v: Readonly<Vec4>,
  a: Axis,
  b: Axis,
  angle: number,
  out: Vec4,
): Vec4 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Copy untouched components first (handles in-place).
  for (let i = 0; i < 4; i++) out[i] = v[i];
  const va = v[a];
  const vb = v[b];
  out[a] = c * va - s * vb;
  out[b] = s * va + c * vb;
  return out;
}

// Rotate in two orthogonal planes simultaneously (SO(4) double-plane form).
export function rotateInTwoPlanes(
  v: Readonly<Vec4>,
  a: Axis,
  b: Axis,
  angleAB: number,
  c: Axis,
  d: Axis,
  angleCD: number,
  out: Vec4,
  scratch: Vec4,
): Vec4 {
  rotateInPlane(v, a, b, angleAB, scratch);
  rotateInPlane(scratch, c, d, angleCD, out);
  return out;
}

// 4D → 3D perspective divide along the w-axis.
// focal plays the role of legacy `A = 1.61 * 1.85 * r`.
// Writes (x, y, z) into `out3` at offset `outOffset` (floats).
export function projectTo3D(
  v: Readonly<Vec4>,
  focal: number,
  out3: Float32Array,
  outOffset: number,
): void {
  const w = v[3];
  const factor = focal / (focal - w);
  out3[outOffset] = v[0] * factor;
  out3[outOffset + 1] = v[1] * factor;
  out3[outOffset + 2] = v[2] * factor;
}

// Perspective divide of a single 4D point shifted by translation `T` (also 4D).
// This matches the legacy per-cell explode: legacy shifts each cell in 4D
// (MainOpenGL.cpp:916-917) then projects.
export function projectShiftedTo3D(
  v: Readonly<Vec4>,
  t: Readonly<Vec4>,
  focal: number,
  out3: Float32Array,
  outOffset: number,
): void {
  const w = v[3] + t[3];
  const factor = focal / (focal - w);
  out3[outOffset] = (v[0] + t[0]) * factor;
  out3[outOffset + 1] = (v[1] + t[1]) * factor;
  out3[outOffset + 2] = (v[2] + t[2]) * factor;
}
