// Shape contract for any regular convex 4-polytope rendered by the viewer.
// The geometry, topology, and scene math is identical for every member of
// this family — the only differences are the structural numbers (vertex
// count, faces per cell, vertices per face) and the raw incidence tables.

import type { Vec4Tuple } from '../../data/vertices';

export type PolytopeId = 'cell120' | 'cell24' | 'cell600';

export interface PolytopeSpec {
  readonly id: PolytopeId;
  /** Display name shown in UI ("120-Cell" / "24-Cell"). */
  readonly displayName: string;
  /** Header glyph used by the controls panel toggle ("120/CELL"). */
  readonly headerGlyph: string;
  /** Schläfli symbol literal — already wrapped in braces ("{5,3,3}"). */
  readonly schlafli: string;

  readonly numVertices: number;
  readonly numCells: number;
  /** Total cell-face records (cells × facesPerCell). Faces are duplicated per owning cell. */
  readonly numFaces: number;
  /** 5 for pentagons (120-cell), 3 for triangles (24-cell). */
  readonly vertsPerFace: number;
  /** 12 dodecahedral faces (120-cell), 8 octahedral faces (24-cell). */
  readonly facesPerCell: number;

  /** Scale factor applied at topology load so different-sized polytopes
   *  render at comparable apparent sizes under the same camera. The
   *  120-cell's literals already reach ±2.618 so r=1 is fine; the 24-cell
   *  literals only reach ±1, so it needs a larger r. */
  readonly renderScale: number;
  /** Default camera Z distance when this polytope becomes active or Reset
   *  is pressed while it's active. */
  readonly defaultCameraZ: number;
  /** Default contract value (drive.contract) for this polytope, applied
   *  on initial load, polytope switch, and Reset. 0..1. */
  readonly defaultContract: number;
  /** Default projection (drive.focalMultiplier) for this polytope. */
  readonly defaultFocalMultiplier: number;

  /** Flat 4D vertex literals, length = numVertices. */
  readonly vertices4D: readonly Vec4Tuple[];
  /** Flat numFaces × vertsPerFace vertex indices. */
  readonly faces: ReadonlyArray<ReadonlyArray<number>>;
  /** Flat numCells × facesPerCell face indices. */
  readonly cells: ReadonlyArray<ReadonlyArray<number>>;

  /** Per-cell tint overrides keyed by cell id (e.g. 119 → '#b878ff'). */
  readonly specialCellColors: ReadonlyMap<number, string>;
  /** Cell ids whose left-click is "armed" (modal opens at the right contract). */
  readonly armedCellIds: ReadonlySet<number>;
  /** Cell-id → friendly label override (e.g. 119 → 'G-Cell-119'). */
  readonly specialCellLabels: ReadonlyMap<number, string>;
}
