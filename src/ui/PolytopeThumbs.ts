// Compact wireframe thumbnails for the polytope selector cards (and the
// matching right-inspector title cards). Pure-SVG, no three.js — they're
// stylised Schlegel-style projections that read well at 56–140 px.
//
// Both thumbnails sit in a 100×100 viewBox and share the same primitives
// (concentric n-gons + spokes + glowing core), so the visual family stays
// consistent between the two polytopes.

const CX = 50;
const CY = 50;
const ROT_OFFSET = -Math.PI / 2; // first vertex points up

function ngonVerts(n: number, r: number, rot = 0): Array<[number, number]> {
  const tau = (Math.PI * 2) / n;
  return Array.from({ length: n }, (_, k) => {
    const a = ROT_OFFSET + rot + k * tau;
    return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
  });
}

function pointsAttr(verts: Array<[number, number]>): string {
  return verts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
}

const PENT_OUTER = ngonVerts(5, 44);
const PENT_MID = ngonVerts(5, 28, Math.PI / 5);
const PENT_INNER = ngonVerts(5, 14);

export const SCHLEGEL_120_SVG = `
  <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="ri-thumb-glow" cx="50%" cy="50%" r="55%">
        <stop offset="0%"  stop-color="#fff8d8" stop-opacity="0.85"/>
        <stop offset="55%" stop-color="#b877ff" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#5fc8ff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="50" cy="50" r="46" fill="url(#ri-thumb-glow)" opacity="0.35"/>
    <g class="ri-thumb-spokes">
      ${PENT_OUTER.map(
        ([ox, oy], i) =>
          `<line x1="${ox.toFixed(2)}" y1="${oy.toFixed(2)}" x2="${PENT_INNER[i][0].toFixed(2)}" y2="${PENT_INNER[i][1].toFixed(2)}"/>`,
      ).join('')}
    </g>
    <polygon class="ri-thumb-outer" points="${pointsAttr(PENT_OUTER)}"/>
    <polygon class="ri-thumb-mid"   points="${pointsAttr(PENT_MID)}"/>
    <polygon class="ri-thumb-inner" points="${pointsAttr(PENT_INNER)}"/>
    <circle class="ri-thumb-core" cx="50" cy="50" r="2.2"/>
  </svg>
`;

// 24-cell: three concentric squares (rotated by 0, π/4, 0) with spokes
// connecting matching outer/inner vertices. Stylised, not literal Schlegel.
const SQ_OUTER = ngonVerts(4, 44);
const SQ_MID = ngonVerts(4, 28, Math.PI / 4);
const SQ_INNER = ngonVerts(4, 14);

export const SCHLEGEL_24_SVG = `
  <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="ri-thumb-glow-24" cx="50%" cy="50%" r="55%">
        <stop offset="0%"  stop-color="#d8f4ff" stop-opacity="0.85"/>
        <stop offset="55%" stop-color="#5fc8ff" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#b877ff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="50" cy="50" r="46" fill="url(#ri-thumb-glow-24)" opacity="0.35"/>
    <g class="ri-thumb-spokes">
      ${SQ_OUTER.map(
        ([ox, oy], i) =>
          `<line x1="${ox.toFixed(2)}" y1="${oy.toFixed(2)}" x2="${SQ_INNER[i][0].toFixed(2)}" y2="${SQ_INNER[i][1].toFixed(2)}"/>`,
      ).join('')}
    </g>
    <polygon class="ri-thumb-outer" points="${pointsAttr(SQ_OUTER)}"/>
    <polygon class="ri-thumb-mid"   points="${pointsAttr(SQ_MID)}"/>
    <polygon class="ri-thumb-inner" points="${pointsAttr(SQ_INNER)}"/>
    <circle class="ri-thumb-core" cx="50" cy="50" r="2.2"/>
  </svg>
`;

// 600-cell: three concentric triangles (rotated 0, π/3, 0) with spokes,
// matching the visual family of the other thumbnails.
const TRI_OUTER = ngonVerts(3, 44);
const TRI_MID = ngonVerts(3, 28, Math.PI / 3);
const TRI_INNER = ngonVerts(3, 14);

export const SCHLEGEL_600_SVG = `
  <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="ri-thumb-glow-600" cx="50%" cy="50%" r="55%">
        <stop offset="0%"  stop-color="#fff8d8" stop-opacity="0.85"/>
        <stop offset="55%" stop-color="#9bff7e" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="#5fc8ff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="50" cy="50" r="46" fill="url(#ri-thumb-glow-600)" opacity="0.35"/>
    <g class="ri-thumb-spokes">
      ${TRI_OUTER.map(
        ([ox, oy], i) =>
          `<line x1="${ox.toFixed(2)}" y1="${oy.toFixed(2)}" x2="${TRI_INNER[i][0].toFixed(2)}" y2="${TRI_INNER[i][1].toFixed(2)}"/>`,
      ).join('')}
    </g>
    <polygon class="ri-thumb-outer" points="${pointsAttr(TRI_OUTER)}"/>
    <polygon class="ri-thumb-mid"   points="${pointsAttr(TRI_MID)}"/>
    <polygon class="ri-thumb-inner" points="${pointsAttr(TRI_INNER)}"/>
    <circle class="ri-thumb-core" cx="50" cy="50" r="2.2"/>
  </svg>
`;

export function thumbForPolytope(id: 'cell120' | 'cell24' | 'cell600'): string {
  if (id === 'cell120') return SCHLEGEL_120_SVG;
  if (id === 'cell24')  return SCHLEGEL_24_SVG;
  return SCHLEGEL_600_SVG;
}
