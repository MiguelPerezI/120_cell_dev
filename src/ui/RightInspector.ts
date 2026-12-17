// Top-right metadata inspector: a luxury sci-fi panel showing the active
// polytope's mathematical metadata (Schläfli, classification, structure,
// properties, uniform index) plus a small live telemetry block (hovered
// cell + camera distance). Re-renders when the user switches polytope.

import type { Scene120Cell } from '../scene/Scene120Cell';
import type { PolytopeSpec, PolytopeId } from '../scene/polytopes/types';
import { labelFor } from '../lib/cellLabels';
import { thumbForPolytope } from './PolytopeThumbs';

interface InspectorMeta {
  displayName: string;
  schlafli: string;
  coxeter: ReadonlyArray<string>;       // edge labels: e.g. ['5','3','3'] for {5,3,3}
  cellsLabel: string;
  facesLabel: string;
  edgesLabel: string;
  verticesLabel: string;
  vertexFigure: string;
  petriePolygon: string;
  coxeterGroup: string;
  dual: string;
  uniformIndex: string;
}

const META: Record<PolytopeId, InspectorMeta> = {
  cell120: {
    displayName: '120-Cell',
    schlafli: '{5,3,3}',
    coxeter: ['5', '3', '3'],
    cellsLabel: '120 dodecahedra',
    facesLabel: '720 pentagons',
    edgesLabel: '1200',
    verticesLabel: '600',
    vertexFigure: 'Tetrahedron',
    petriePolygon: '30-gon',
    coxeterGroup: 'H₄ [5,3,3]',
    dual: '600-cell',
    uniformIndex: '32',
  },
  cell24: {
    displayName: '24-Cell',
    schlafli: '{3,4,3}',
    coxeter: ['3', '4', '3'],
    cellsLabel: '24 octahedra',
    facesLabel: '96 triangles',
    edgesLabel: '96',
    verticesLabel: '24',
    vertexFigure: 'Cube',
    petriePolygon: 'Dodecagon',
    coxeterGroup: 'F₄ [3,4,3]',
    dual: 'self-dual',
    uniformIndex: '22',
  },
  cell600: {
    displayName: '600-Cell',
    schlafli: '{3,3,5}',
    coxeter: ['3', '3', '5'],
    cellsLabel: '600 tetrahedra',
    facesLabel: '1200 triangles',
    edgesLabel: '720',
    verticesLabel: '120',
    vertexFigure: 'Icosahedron',
    petriePolygon: '30-gon',
    coxeterGroup: 'H₄ [3,3,5]',
    dual: '120-cell',
    uniformIndex: '35',
  },
};

export function mountRightInspector(
  scene: Scene120Cell,
  host: HTMLElement,
): HTMLElement {
  const panel = document.createElement('section');
  panel.id = 'right-inspector';
  panel.className = 'glass scanlines';
  // Collapse by default on phones so the polytope isn't buried.
  const startCollapsed = window.matchMedia('(max-width: 640px)').matches;
  panel.dataset.collapsed = startCollapsed ? 'true' : 'false';

  panel.innerHTML = `
    <header class="ctl-head">
      <span aria-hidden="true" class="ctl-corner ctl-corner-tl">┌</span>
      <span aria-hidden="true" class="ctl-corner ctl-corner-tr">┐</span>
      <button class="ctl-toggle" type="button" aria-expanded="true">
        <span class="ctl-toggle-dot"></span>
        <span class="ctl-toggle-label">// <span data-active-glyph>120-CELL</span> ▮ INSPECTOR</span>
        <span class="ctl-toggle-caret">▾</span>
      </button>
    </header>

    <div class="ctl-body" data-inspector-body></div>

    <span aria-hidden="true" class="ctl-corner ctl-corner-bl">└</span>
    <span aria-hidden="true" class="ctl-corner ctl-corner-br">┘</span>
  `;

  // ---- Collapse toggle ----
  const toggle = panel.querySelector<HTMLButtonElement>('.ctl-toggle')!;
  if (startCollapsed) toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    const collapsed = panel.dataset.collapsed === 'true';
    panel.dataset.collapsed = collapsed ? 'false' : 'true';
    toggle.setAttribute('aria-expanded', collapsed ? 'true' : 'false');
  });

  const body = panel.querySelector<HTMLDivElement>('[data-inspector-body]')!;
  const activeGlyph = panel.querySelector<HTMLSpanElement>('[data-active-glyph]')!;

  let lastHoverId: number | null = null;
  let hoverEl: HTMLElement | null = null;
  let distEl: HTMLElement | null = null;
  let posEl: HTMLElement | null = null;
  let pendingDist = false;

  const camera = scene.handles.camera;
  const orbit = scene.handles.orbit;
  const updateTelemetry = (): void => {
    pendingDist = false;
    if (distEl) {
      distEl.textContent = camera.position.distanceTo(orbit.target).toFixed(2);
    }
    if (posEl) {
      posEl.textContent =
        `<${camera.position.x.toFixed(2)}, ${camera.position.y.toFixed(2)}, ${camera.position.z.toFixed(2)}>`;
    }
  };
  const scheduleDist = (): void => {
    if (pendingDist) return;
    pendingDist = true;
    requestAnimationFrame(updateTelemetry);
  };
  orbit.addEventListener('change', scheduleDist);

  const render = (spec: PolytopeSpec): void => {
    const m = META[spec.id];
    activeGlyph.textContent = m.displayName.toUpperCase();

    const coxeterHtml = m.coxeter
      .map((e, i) =>
        i === 0
          ? `<span class="ri-node"></span><span class="ri-edge">${e}</span>`
          : `<span class="ri-node"></span><span class="ri-edge">${e}</span>`,
      )
      .join('') + '<span class="ri-node"></span>';

    body.innerHTML = `
      <section class="ctl-section ri-titlecard">
        <div class="ri-title">${m.displayName}</div>
        <div class="ri-schlafli"><span class="ri-mono">${m.schlafli}</span></div>
        <div class="ri-thumb">${thumbForPolytope(spec.id)}</div>
      </section>

      <section class="ctl-section">
        <h2 class="ctl-section-title">// CLASSIFICATION</h2>
        <dl class="ri-kv">
          <dt>Type</dt><dd>Convex regular 4-polytope</dd>
          <dt>Schläfli</dt><dd class="ri-mono">${m.schlafli}</dd>
          <dt>Coxeter</dt>
          <dd>
            <span class="ri-coxeter" aria-label="Coxeter diagram">
              ${coxeterHtml}
            </span>
          </dd>
          <dt>Cells</dt><dd>${m.cellsLabel}</dd>
          <dt>Faces</dt><dd>${m.facesLabel}</dd>
          <dt>Edges</dt><dd>${m.edgesLabel}</dd>
          <dt>Vertices</dt><dd>${m.verticesLabel}</dd>
        </dl>
      </section>

      <section class="ctl-section">
        <h2 class="ctl-section-title">// GEOMETRIC STRUCTURE</h2>
        <dl class="ri-kv">
          <dt>Vertex figure</dt><dd>${m.vertexFigure}</dd>
          <dt>Petrie polygon</dt><dd>${m.petriePolygon}</dd>
          <dt>Coxeter group</dt><dd class="ri-mono">${m.coxeterGroup}</dd>
          <dt>Dual polytope</dt><dd>${m.dual}</dd>
        </dl>
      </section>

      <section class="ctl-section">
        <h2 class="ctl-section-title">// PROPERTIES</h2>
        <div class="ri-chips">
          <span class="ri-chip">Convex</span>
          <span class="ri-chip">Isogonal</span>
          <span class="ri-chip">Isotoxal</span>
          <span class="ri-chip">Isohedral</span>
        </div>
      </section>

      <section class="ctl-section">
        <h2 class="ctl-section-title">// UNIFORM INDEX</h2>
        <div class="ri-uindex">
          <span class="ri-uindex-num">${m.uniformIndex}</span>
          <span class="readout-unit">U₄</span>
        </div>
      </section>

      <section class="ctl-section ri-telemetry">
        <h2 class="ctl-section-title">// TELEMETRY</h2>
        <div class="readout-row" aria-label="Hovered cell">
          <span class="readout-label">HOVER</span>
          <span class="readout-zoom" data-tele="hover">—</span>
          <span class="readout-unit">id</span>
        </div>
        <div class="readout-row" aria-label="Camera distance">
          <span class="readout-label">DIST</span>
          <span class="readout-zoom" data-tele="dist">0.00</span>
          <span class="readout-unit">u</span>
        </div>
        <div class="readout-row" aria-label="Camera position">
          <span class="readout-label">POS</span>
          <span class="readout-zoom" data-tele="pos">&lt;0.00, 0.00, 0.00&gt;</span>
          <span class="readout-unit"></span>
        </div>
      </section>
    `;

    hoverEl = body.querySelector<HTMLElement>('[data-tele="hover"]');
    distEl = body.querySelector<HTMLElement>('[data-tele="dist"]');
    posEl = body.querySelector<HTMLElement>('[data-tele="pos"]');
    if (hoverEl) {
      hoverEl.textContent = lastHoverId === null ? '—' : labelFor(lastHoverId, spec);
    }
    updateTelemetry();
  };

  scene.onPolytopeChange((spec) => {
    // Clear stale hover state — the cell ids don't translate.
    lastHoverId = null;
    render(spec);
  });

  scene.onCellHover((cellId) => {
    lastHoverId = cellId;
    if (hoverEl) {
      hoverEl.textContent =
        cellId === null ? '—' : labelFor(cellId, scene.currentPolytope);
    }
  });

  render(scene.currentPolytope);

  host.appendChild(panel);
  return panel;
}
