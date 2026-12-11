// Serialize the current recursive family tree into executable HyperScript.
// Sorts instances by depth then id so parents are emitted before children.
// Instance IDs come from a global counter and are NOT stable across replay,
// so we renumber every reference to its emission-order position and bind
// each instance via `as D{n}` so subsequent lookups resolve through user
// vars rather than the auto-ID fallback.

import type { DodecInstance } from '../scene/DodecScene';
import { DODEC_NUM_FACES } from '../data/dodec';

export function serializeToHyperScript(instances: readonly DodecInstance[]): string {
  const lines: string[] = [];
  const sorted = [...instances].sort((a, b) => a.depth - b.depth || a.id - b.id);

  const idMap = new Map<number, number>();
  sorted.forEach((inst, i) => idMap.set(inst.id, i));

  for (let i = 0; i < sorted.length; i++) {
    const inst = sorted[i];
    if (inst.depth === 0) {
      lines.push(`spawn as D${i}`);
    } else {
      const localFace = (inst.sourceFaceId ?? 0) % DODEC_NUM_FACES;
      const r = inst.radius != null ? inst.radius.toFixed(3) : '1.0';
      const remappedParent = inst.parentId != null ? idMap.get(inst.parentId) : undefined;
      if (remappedParent === undefined) {
        lines.push(`# skipped: instance with missing parent (original id D${inst.id})`);
        continue;
      }
      lines.push(`reflect from D${remappedParent} face ${localFace} radius ${r} as D${i}`);
    }
  }

  return lines.join('\n') + '\n';
}
