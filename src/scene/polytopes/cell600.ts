// 600-cell (hexacosichoron, {3,3,5}) — 600 tetrahedral cells, 1200
// triangular faces (recorded as 2400 cell-face entries to mirror the
// duplication convention used by the 120-cell and 24-cell tables),
// 720 edges, 120 vertices. The user wants no armed cells — left-click
// is inert; only right-click hide and the polytope-switch share with
// the other polytopes.

import { VERTICES_600 } from '../../data/vertices600';
import cellsRaw from '../../../public/data/cells600.json';
import facesRaw from '../../../public/data/faces600.json';
import type { PolytopeSpec } from './types';

const facesTable = facesRaw as ReadonlyArray<ReadonlyArray<number>>;
const cellsTable = cellsRaw as ReadonlyArray<ReadonlyArray<number>>;

export const CELL_600_SPEC: PolytopeSpec = {
  id: 'cell600',
  displayName: '600-Cell',
  headerGlyph: '600/CELL',
  schlafli: '{3,3,5}',

  numVertices: 120,
  numCells: 600,
  numFaces: 2400,
  vertsPerFace: 3,
  facesPerCell: 4,

  vertices4D: VERTICES_600,
  faces: facesTable,
  cells: cellsTable,

  // Vertex literals reach ±1 (same as 24-cell). Use the same φ²
  // up-scale so all small-radius polytopes share an apparent size.
  renderScale: 2.618,
  // Match the 24-cell starting pose — fish-eye projection with
  // mid-contract opens up the inner shells of the polytope.
  defaultCameraZ: 40.0,
  defaultContract: 0.50,
  defaultFocalMultiplier: 0.32,

  specialCellColors: new Map(),
  armedCellIds: new Set(),
  specialCellLabels: new Map(),
};
