// Left-docked control panel for the Möbius cube grid. Three inputs —
// Grid Width, Grid Depth, Filter Expression — plus a REBUILD button.
// Matches the glass-panel + corner-bracket aesthetic of RecursivePanel.

export interface MobiusDefaults {
  gridWidth: number;
  gridDepth: number;
  filterExpr: string;
}

export interface MobiusInversionDefaults {
  radius: number;
  velocity: number;
}

export type MobiusRebuildFn = (width: number, depth: number, expr: string) => void;

export function mountMobiusPanel(
  host: HTMLElement,
  defaults: MobiusDefaults,
  inversionDefaults: MobiusInversionDefaults,
  rebuild: MobiusRebuildFn,
): HTMLElement {
  const panel = document.createElement('section');
  panel.id = 'mobius-panel';
  panel.className = 'glass scanlines';
  panel.setAttribute('role', 'complementary');
  panel.setAttribute('aria-label', 'Möbius grid controls');

  panel.innerHTML = `
    <header class="ctl-head">
      <span aria-hidden="true" class="ctl-corner ctl-corner-tl">┌</span>
      <span aria-hidden="true" class="ctl-corner ctl-corner-tr">┐</span>
      <button class="ctl-toggle" type="button" aria-expanded="true">
        <span class="ctl-toggle-dot"></span>
        <span class="ctl-toggle-label">MÖBIUS GRID</span>
        <span class="ctl-toggle-caret">▾</span>
      </button>
    </header>
    <div class="ctl-body">
      <section class="ctl-section">
        <h2 class="ctl-section-title">// GRID WIDTH</h2>
        <input type="number" data-param="gridWidth" min="1" max="50" value="${defaults.gridWidth}" />
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// GRID DEPTH</h2>
        <input type="number" data-param="gridDepth" min="1" max="50" value="${defaults.gridDepth}" />
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// FILTER EXPRESSION</h2>
        <input type="text" data-param="filterExpr" value="${escapeHtml(defaults.filterExpr)}" spellcheck="false" />
        <div class="mobius-filter-error" data-error></div>
      </section>
      <section class="ctl-section">
        <button data-action="rebuild" class="neon-btn primary" style="width:100%">REBUILD</button>
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// INVERSION SPHERE</h2>
        <div class="slider-row">
          <span class="slider-label">Radius</span>
          <input type="range" data-param="invRadius" min="0.1" max="10.0" step="0.05" value="${inversionDefaults.radius}" />
          <output>${inversionDefaults.radius.toFixed(2)}</output>
        </div>
        <div class="readout-row" style="margin-top:4px">
          <span class="readout-label">POS X</span>
          <span class="readout-zoom" data-metric="invX">0.00</span>
        </div>
        <div class="readout-row">
          <span class="readout-label">POS Y</span>
          <span class="readout-zoom" data-metric="invY">0.00</span>
        </div>
        <div class="readout-row">
          <span class="readout-label">POS Z</span>
          <span class="readout-zoom" data-metric="invZ">0.00</span>
        </div>
        <div class="slider-row">
          <span class="slider-label">Velocity</span>
          <input type="number" data-param="invVelocity" min="0.01" max="50.0" step="0.1" value="${inversionDefaults.velocity}" />
        </div>
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// LIVE PREVIEW</h2>
        <label class="toggle-row">
          <input type="checkbox" data-flag="livePreview" />
          <span>Continuous inversion preview</span>
        </label>
      </section>
    </div>
    <span aria-hidden="true" class="ctl-corner ctl-corner-bl">└</span>
    <span aria-hidden="true" class="ctl-corner ctl-corner-br">┘</span>
  `;

  host.appendChild(panel);

  const widthInput = panel.querySelector<HTMLInputElement>('[data-param="gridWidth"]')!;
  const depthInput = panel.querySelector<HTMLInputElement>('[data-param="gridDepth"]')!;
  const filterInput = panel.querySelector<HTMLInputElement>('[data-param="filterExpr"]')!;
  const rebuildBtn = panel.querySelector<HTMLButtonElement>('[data-action="rebuild"]')!;
  const errorEl = panel.querySelector<HTMLElement>('[data-error]')!;

  // ---- Collapse toggle ----
  const toggleBtn = panel.querySelector<HTMLButtonElement>('.ctl-toggle')!;
  toggleBtn.addEventListener('click', () => {
    const collapsed = panel.dataset.collapsed !== 'true';
    panel.dataset.collapsed = collapsed ? 'true' : 'false';
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  });

  // ---- Rebuild ----
  const doRebuild = () => {
    const w = parseInt(widthInput.value, 10);
    const d = parseInt(depthInput.value, 10);
    const expr = filterInput.value.trim();
    if (!expr) {
      errorEl.textContent = 'Expression cannot be empty';
      errorEl.style.display = 'block';
      return;
    }
    // Validate expression before passing to rebuild
    try {
      new Function('i', 'j', 'return (' + expr + ')') as (i: number, j: number) => boolean;
    } catch {
      errorEl.textContent = 'Syntax error in filter expression';
      errorEl.style.display = 'block';
      return;
    }
    errorEl.style.display = 'none';
    rebuild(w, d, expr);
  };

  rebuildBtn.addEventListener('click', doRebuild);

  [widthInput, depthInput, filterInput].forEach((el) => {
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') doRebuild();
    });
  });

  return panel;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
