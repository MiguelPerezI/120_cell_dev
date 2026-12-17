// Top-left HUD: polytope selector + telemetry + key legend + sliders +
// actions + hidden-cells trash. Sliders write directly to
// Scene120Cell.drive.* / scene.angleZWRate so the effect is live.
// Explode was retired here and on the splash screen.

import type { Scene120Cell } from '../scene/Scene120Cell';
import type { CinemaMode } from './CinemaMode';
import type { PolytopeSpec } from '../scene/polytopes/types';
import { CELL_120_SPEC } from '../scene/polytopes/cell120';
import { CELL_24_SPEC } from '../scene/polytopes/cell24';
import { CELL_600_SPEC } from '../scene/polytopes/cell600';
import { showStlDialog } from './StlDialog';
import { thumbForPolytope } from './PolytopeThumbs';
import { labelFor } from '../lib/cellLabels';

interface PolytopeCardData {
  spec: PolytopeSpec;
  cells: number;
  faces: number;
  edges: number;
  vertices: number;
}

const POLYTOPE_CARDS: ReadonlyArray<PolytopeCardData> = [
  { spec: CELL_120_SPEC, cells: 120, faces: 720,  edges: 1200, vertices: 600 },
  { spec: CELL_24_SPEC,  cells: 24,  faces: 96,   edges: 96,   vertices: 24  },
  { spec: CELL_600_SPEC, cells: 600, faces: 1200, edges: 720,  vertices: 120 },
];

export function mountControlsOverlay(
  scene: Scene120Cell,
  host: HTMLElement,
  cinema: CinemaMode,
): HTMLElement {
  const panel = document.createElement('section');
  panel.id = 'controls-panel';
  panel.className = 'glass scanlines';
  // Start collapsed on phones so the polytope isn't buried; users tap
  // the header bar to open. Desktop opens expanded as before.
  const startCollapsed = window.matchMedia('(max-width: 640px)').matches;
  panel.dataset.collapsed = startCollapsed ? 'true' : 'false';

  panel.innerHTML = `
    <header class="ctl-head">
      <span aria-hidden="true" class="ctl-corner ctl-corner-tl">┌</span>
      <span aria-hidden="true" class="ctl-corner ctl-corner-tr">┐</span>
      <button class="ctl-toggle" type="button" aria-expanded="true">
        <span class="ctl-toggle-dot"></span>
        <span class="ctl-toggle-label">// CONTROL ▮ <span data-active-glyph>120/CELL</span></span>
        <span class="ctl-toggle-caret">▾</span>
      </button>
    </header>
    <div class="ctl-body">
      <section class="ctl-section">
        <h2 class="ctl-section-title">// POLYTOPE</h2>
        <div class="polytope-stack" role="radiogroup" aria-label="Active polytope"></div>
      </section>

      <section class="ctl-section">
        <h2 class="ctl-section-title">// TELEMETRY</h2>
        <div class="readout-row" aria-label="Camera zoom">
          <span class="readout-label">ZOOM</span>
          <span class="readout-zoom">0.00</span>
          <span class="readout-unit">u</span>
        </div>
        <div class="readout-row" aria-label="Camera position">
          <span class="readout-label">POS</span>
          <span class="readout-zoom" data-tele="pos">&lt;0.00, 0.00, 0.00&gt;</span>
          <span class="readout-unit"></span>
        </div>
      </section>

      <section class="ctl-section">
        <h2 class="ctl-section-title">// KEYS</h2>
        <div class="keys" aria-label="Keyboard legend">
          <kbd>r</kbd><span>Orbit · <kbd>R</kbd> reverse</span>
          <kbd>f</kbd><span>Dolly out · <kbd>F</kbd> in</span>
          <kbd>v</kbd><span>4D spin (ZW) · <kbd>V</kbd> reverse</span>
          <kbd>b</kbd><span>Contract · <kbd>B</kbd> expand</span>
        </div>
      </section>

      <section class="ctl-section">
        <h2 class="ctl-section-title">// PARAMS</h2>
        <div id="sliders"></div>
        <p class="slider-tip">Some cells respond to a particular Contract value.</p>
      </section>

      <section class="ctl-section">
        <h2 class="ctl-section-title">// ACTIONS</h2>
        <div class="panel-actions">
          <button id="modules-btn" class="neon-btn ghost" type="button">← Modules</button>
          <button id="reset-btn" class="neon-btn" type="button">⟲ Reset</button>
          <button id="cinema-btn" class="neon-btn" type="button" title="ESC to exit">⛶ Cinema</button>
          <button id="stl-btn" class="neon-btn" type="button">◫ STL</button>
        </div>
      </section>

      <section class="ctl-section hidden-cells" data-empty="true">
        <h2 class="ctl-section-title">// HIDDEN ▮ <span data-hidden-count>0</span></h2>
        <ul class="trash-list" role="list"></ul>
        <p class="trash-empty">// no cells hidden — right-click a cell to remove it</p>
        <div class="trash-actions">
          <button class="neon-btn ghost" type="button" data-action="clear">⟲ Restore all</button>
        </div>
      </section>
    </div>
    <span aria-hidden="true" class="ctl-corner ctl-corner-bl">└</span>
    <span aria-hidden="true" class="ctl-corner ctl-corner-br">┘</span>
  `;

  // ---- Polytope card stack ----
  const stack = panel.querySelector<HTMLDivElement>('.polytope-stack')!;
  const activeGlyphEl = panel.querySelector<HTMLSpanElement>('[data-active-glyph]')!;

  const cards = POLYTOPE_CARDS.map((data) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'polytope-card';
    card.dataset.polytopeId = data.spec.id;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', 'false');
    card.innerHTML = `
      <span class="polytope-card-thumb">${thumbForPolytope(data.spec.id)}</span>
      <span class="polytope-card-meta">
        <span class="polytope-card-name">${data.spec.displayName}</span>
        <span class="polytope-card-schlafli">${data.spec.schlafli}</span>
      </span>
      <span class="polytope-card-stats">
        <span><b>${data.cells}</b><i>cells</i></span>
        <span><b>${data.faces}</b><i>faces</i></span>
        <span><b>${data.edges}</b><i>edges</i></span>
        <span><b>${data.vertices}</b><i>verts</i></span>
      </span>
      <span class="polytope-card-active-dot" aria-hidden="true"></span>
    `;
    card.addEventListener('click', () => {
      scene.setPolytope(data.spec);
    });
    stack.appendChild(card);
    return { data, el: card };
  });

  const updateActive = (spec: PolytopeSpec): void => {
    activeGlyphEl.textContent = spec.headerGlyph;
    for (const c of cards) {
      const isActive = c.data.spec.id === spec.id;
      c.el.dataset.active = isActive ? 'true' : 'false';
      c.el.setAttribute('aria-checked', isActive ? 'true' : 'false');
    }
  };

  // ---- Sliders (built before onPolytopeChange so the handler can find them) ----
  const sliders = panel.querySelector<HTMLDivElement>('#sliders')!;
  addSlider(sliders, 'spin',       'Spin rate',   -2,    2,    0.05, 0);
  addSlider(sliders, 'contract',   'Contract',     0,    1,    0.01, scene.drive.contract);
  addSlider(sliders, 'projection', 'Projection',   0.01, 3,    0.01, scene.drive.focalMultiplier);

  bindSlider(panel, 'spin',       (v) => (scene.angleZWRate = v));
  bindSlider(panel, 'contract',   (v) => (scene.drive.contract = v));
  bindSlider(panel, 'projection', (v) => (scene.drive.focalMultiplier = v));

  // Sync a slider's value AND its data-default to a new baseline, then
  // fire the input event so the bound handler propagates to scene.drive.
  const setSliderBaseline = (slug: string, value: number): void => {
    const input = panel.querySelector<HTMLInputElement>(`input[data-slug="${slug}"]`);
    if (!input) return;
    input.dataset.default = String(value);
    input.value = String(value);
    input.dispatchEvent(new Event('input'));
  };

  scene.onPolytopeChange((spec) => {
    updateActive(spec);
    // Push the new spec's drive defaults through the sliders. Spin rate
    // always resets to 0 — it's not part of the spec.
    setSliderBaseline('spin', 0);
    setSliderBaseline('contract', spec.defaultContract);
    setSliderBaseline('projection', spec.defaultFocalMultiplier);
  });
  updateActive(scene.currentPolytope);

  // ---- Collapse toggle ----
  const toggle = panel.querySelector<HTMLButtonElement>('.ctl-toggle')!;
  if (startCollapsed) toggle.setAttribute('aria-expanded', 'false');
  toggle.addEventListener('click', () => {
    const collapsed = panel.dataset.collapsed === 'true';
    panel.dataset.collapsed = collapsed ? 'false' : 'true';
    toggle.setAttribute('aria-expanded', collapsed ? 'true' : 'false');
  });

  // ---- Telemetry readouts (zoom + camera position) ----
  const zoomEl = panel.querySelector<HTMLSpanElement>('.readout-zoom')!;
  const posEl = panel.querySelector<HTMLSpanElement>('[data-tele="pos"]')!;
  const camera = scene.handles.camera;
  const orbit = scene.handles.orbit;
  let pending = false;
  const updateTelemetry = () => {
    pending = false;
    const d = camera.position.distanceTo(orbit.target);
    zoomEl.textContent = d.toFixed(2);
    posEl.textContent =
      `<${camera.position.x.toFixed(2)}, ${camera.position.y.toFixed(2)}, ${camera.position.z.toFixed(2)}>`;
  };
  const scheduleZoom = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(updateTelemetry);
  };
  orbit.addEventListener('change', scheduleZoom);
  updateTelemetry();

  // ---- Back to module landing ----
  panel.querySelector<HTMLButtonElement>('#modules-btn')!.addEventListener('click', () => {
    window.location.reload();
  });

  // ---- Reset ----
  panel.querySelector<HTMLButtonElement>('#reset-btn')!.addEventListener('click', () => {
    const spec = scene.currentPolytope;
    scene.drive.angleZW = 0;
    scene.drive.extraAngle = 0;
    scene.drive.explode = 0;
    scene.angleZWRate = 0;
    scene.explodeRate = 0;
    scene.contractRate = 0;
    scene.handles.camera.position.set(0, 0, spec.defaultCameraZ);
    scene.handles.orbit.target.set(0, 0, 0);
    scene.handles.orbit.update();
    setSliderBaseline('spin', 0);
    setSliderBaseline('contract', spec.defaultContract);
    setSliderBaseline('projection', spec.defaultFocalMultiplier);
  });

  panel.querySelector<HTMLButtonElement>('#cinema-btn')!.addEventListener('click', () => {
    void cinema.enter();
  });

  // ---- STL snapshot download ----
  panel.querySelector<HTMLButtonElement>('#stl-btn')!.addEventListener('click', () => {
    const data = scene.getSnapshotData();
    const filename = `${scene.currentPolytope.id}_snapshot.stl`;
    showStlDialog(data, filename, scene.currentPolytope.displayName);
  });

  // ---- Hidden cells (// HIDDEN section) ----
  const hiddenSection = panel.querySelector<HTMLElement>('.hidden-cells')!;
  const hiddenList = hiddenSection.querySelector<HTMLUListElement>('.trash-list')!;
  const hiddenCount = hiddenSection.querySelector<HTMLSpanElement>('[data-hidden-count]')!;
  const hiddenClear = hiddenSection.querySelector<HTMLButtonElement>('[data-action="clear"]')!;
  hiddenClear.addEventListener('click', () => scene.restoreAllCells());

  let lastHidden: ReadonlySet<number> = new Set();
  const renderHidden = (hidden: ReadonlySet<number>): void => {
    lastHidden = hidden;
    const spec = scene.currentPolytope;
    const ids = Array.from(hidden).sort((a, b) => a - b);
    hiddenSection.dataset.empty = ids.length === 0 ? 'true' : 'false';
    hiddenCount.textContent = String(ids.length);

    hiddenList.replaceChildren();
    for (const id of ids) {
      const li = document.createElement('li');
      li.className = 'trash-row';
      li.innerHTML = `
        <span class="trash-id">${labelFor(id, spec)}</span>
        <button class="trash-restore" type="button" aria-label="Restore">⟲</button>
      `;
      li.querySelector<HTMLButtonElement>('.trash-restore')!
        .addEventListener('click', () => scene.restoreCell(id));
      hiddenList.appendChild(li);
    }
  };
  scene.onCellsHiddenChange(renderHidden);
  scene.onPolytopeChange(() => renderHidden(lastHidden));
  renderHidden(new Set());

  host.appendChild(panel);
  return panel;
}

function addSlider(
  container: HTMLElement,
  slug: string,
  label: string,
  min: number,
  max: number,
  step: number,
  initial: number,
): void {
  const row = document.createElement('label');
  row.className = 'slider-row';
  row.innerHTML = `
    <span class="slider-label">${label}</span>
    <input type="range" data-slug="${slug}" min="${min}" max="${max}" step="${step}" value="${initial}" data-default="${initial}" />
    <output>${initial.toFixed(2)}</output>
  `;
  container.appendChild(row);
}

function bindSlider(panel: HTMLElement, slug: string, onChange: (v: number) => void): void {
  const input = panel.querySelector<HTMLInputElement>(`input[data-slug="${slug}"]`)!;
  const out = input.parentElement!.querySelector<HTMLOutputElement>('output')!;
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = v.toFixed(2);
    onChange(v);
  });
}
