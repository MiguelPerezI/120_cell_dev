// Single source of truth for human-readable cell names.
// Internal cellId is 0-indexed. The 120-cell has two named specials
// ("Deep-Cell-118" / "G-Cell-119"); the 24-cell has none. Other polytopes
// can supply their own overrides via PolytopeSpec.specialCellLabels.

import type { PolytopeSpec } from '../scene/polytopes/types';

export function labelFor(cellId: number, spec: PolytopeSpec): string {
  return spec.specialCellLabels.get(cellId) ?? `Cell-${cellId}`;
}
