// 120-cell ({5,3,3}) — wraps the existing vertex/face/cell tables into a
// PolytopeSpec so the renderer can treat it identically to the 24-cell.

import { VERTICES_4D } from '../../data/vertices';
import cellsRaw from '../../../public/data/cells.json';
import facesRaw from '../../../public/data/faces.json';
import { VISUALS } from '../../config/visuals';
import type { PolytopeSpec } from './types';

const facesTable = facesRaw as ReadonlyArray<ReadonlyArray<number>>;
const cellsTable = cellsRaw as ReadonlyArray<ReadonlyArray<number>>;

export const CELL_120_SPEC: PolytopeSpec = {
  id: 'cell120',
  displayName: '120-Cell',
  headerGlyph: '120/CELL',
  schlafli: '{5,3,3}',

  numVertices: 600,
  numCells: 120,
  numFaces: 1440,
  vertsPerFace: 5,
  facesPerCell: 12,

  renderScale: 1.0,
  defaultCameraZ: 17.93,
  defaultContract: 0.35,
  defaultFocalMultiplier: 1.0,

  vertices4D: VERTICES_4D,
  faces: facesTable,
  cells: cellsTable,

  specialCellColors: new Map<number, string>([
    [115, VISUALS.cells.landing115],
    [116, VISUALS.cells.astro116],
    [117, VISUALS.cells.weather117],
    [118, VISUALS.cells.deep118],
    [119, VISUALS.cells.gCell119],
  ]),
  armedCellIds: new Set<number>([115, 116, 117, 118, 119]),
  specialCellLabels: new Map<number, string>([
    [115, 'Landing-Cell-115'],
    [116, 'Astro-Cell-116'],
    [117, 'Weather-Cell-117'],
    [118, 'Deep-Cell-118'],
    [119, 'G-Cell-119'],
  ]),
};
