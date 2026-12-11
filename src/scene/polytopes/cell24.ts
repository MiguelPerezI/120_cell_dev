// 24-cell (icositetrachoron, {3,4,3}) — 24 octahedral cells, 96 triangular
// faces (recorded as 192 cell-face entries to mirror the 120-cell layout
// where each face is duplicated per owning cell), 96 edges, 24 vertices.
// No armed cells — left-click is inert; only the right-click hide/restore
// mechanic is shared with the 120-cell.

import { VERTICES_24 } from '../../data/vertices24';
import cellsRaw from '../../../public/data/cells24.json';
import facesRaw from '../../../public/data/faces24.json';
import type { PolytopeSpec } from './types';

const facesTable = facesRaw as ReadonlyArray<ReadonlyArray<number>>;
const cellsTable = cellsRaw as ReadonlyArray<ReadonlyArray<number>>;

export const CELL_24_SPEC: PolytopeSpec = {
  id: 'cell24',
  displayName: '24-Cell',
  headerGlyph: '24/CELL',
  schlafli: '{3,4,3}',

  numVertices: 24,
  numCells: 24,
  numFaces: 192,
  vertsPerFace: 3,
  facesPerCell: 8,

  // 120-cell literals reach ±2.618 (φ²); 24-cell literals only ±1. Scale up
  // so both polytopes share the same apparent size under the same camera.
  renderScale: 2.618,
  defaultCameraZ: 25.10,
  defaultContract: 0.50,
  defaultFocalMultiplier: 0.27,

  vertices4D: VERTICES_24,
  faces: facesTable,
  cells: cellsTable,

  specialCellColors: new Map<number, string>(),
  armedCellIds: new Set<number>(),
  specialCellLabels: new Map<number, string>(),
};
