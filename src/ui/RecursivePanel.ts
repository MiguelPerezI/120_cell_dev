// Left-docked recursive geometry control panel for the hyperbolic sandbox.
// Sections: interaction instructions, scene metrics, family tree, tug strength
// slider, visibility toggles. Matches the glass-panel + corner-bracket aesthetic
// of ControlsOverlay.ts and RightInspector.ts.

import type { DodecScene } from '../scene/DodecScene';
import { mountRecursiveTreeView } from './RecursiveTreeView';
import { buildFamilySnapshotData } from '../lib/instanceExport';
import { serializeToHyperScript } from '../lib/hyperScriptExport';
import { showStlDialog } from './StlDialog';
import { DODEC_NUM_FACES, DODEC_NUM_VERTICES } from '../data/dodec';

export function mountRecursivePanel(scene: DodecScene, host: HTMLElement): HTMLElement {
  const panel = document.createElement('section');
  panel.id = 'recursive-panel';
  panel.className = 'glass scanlines';
  panel.setAttribute('role', 'complementary');
  panel.setAttribute('aria-label', 'Recursive geometry controls');

  panel.innerHTML = `
    <header class="ctl-head">
      <span aria-hidden="true" class="ctl-corner ctl-corner-tl">┌</span>
      <span aria-hidden="true" class="ctl-corner ctl-corner-tr">┐</span>
      <button class="ctl-toggle" type="button" aria-expanded="true">
        <span class="ctl-toggle-dot"></span>
        <span class="ctl-toggle-label">
          <span class="rc-header-title">SPHERICAL INVERSION ENGINE</span>
          <span class="rc-header-sub">Recursive Conformal Geometry &nbsp;·&nbsp; H₃ / {5,3}</span>
        </span>
        <span class="ctl-toggle-caret">▾</span>
      </button>
    </header>
    <div class="ctl-body">

      <!-- Section 1: Interaction Instructions -->
      <section class="ctl-section" data-section="instructions">
        <h2 class="ctl-section-title">// CONTROLS</h2>
        <div class="instr-grid">
          <span><kbd>Shift + Alt + Click</kbd>Instant spawn at default radius</span>
          <span><kbd>Shift + Alt + Hold+Drag</kbd>Create &amp; shape inversion</span>
          <span><kbd>Drag&nbsp;Outward/Inward</kbd>Expand / contract sphere</span>
          <span><kbd>Release&nbsp;Left</kbd>Freeze preview</span>
          <span><kbd>Right&nbsp;Click</kbd>Commit dodecahedron</span>
          <span><kbd>CTRL+Z</kbd>Undo</span>
          <span><kbd>CTRL+Y</kbd>Redo</span>
        </div>
      </section>

      <!-- Section 2: Global Scene Metrics -->
      <section class="ctl-section" data-section="metrics">
        <h2 class="ctl-section-title">// SCENE METRICS</h2>
        <div class="readout-row">
          <span class="readout-label">DODECAHEDRA</span>
          <span class="readout-zoom" data-metric="count">1</span>
          <span class="readout-unit">n</span>
        </div>
        <div class="readout-row">
          <span class="readout-label">MAX DEPTH</span>
          <span class="readout-zoom" data-metric="depth">0</span>
          <span class="readout-unit">lvl</span>
        </div>
        <div class="readout-row">
          <span class="readout-label">PREVIEW ACTIVE</span>
          <span class="readout-zoom" data-metric="preview">0</span>
          <span class="readout-unit">obj</span>
        </div>
        <div class="readout-row">
          <span class="readout-label">TOTAL FACES</span>
          <span class="readout-zoom" data-metric="faces">12</span>
          <span class="readout-unit"></span>
        </div>
        <div class="readout-row">
          <span class="readout-label">TOTAL VERTS</span>
          <span class="readout-zoom" data-metric="verts">20</span>
          <span class="readout-unit"></span>
        </div>
      </section>

      <!-- Section 3: Live Mathematical Readouts -->
      <section class="ctl-section" data-section="readouts">
        <h2 class="ctl-section-title">// LIVE READOUTS</h2>
        <div class="readout-row">
          <span class="readout-label">INVERSION RADIUS</span>
          <span class="readout-zoom" data-metric="radius">—</span>
          <span class="readout-unit">r</span>
        </div>
        <div class="readout-row">
          <span class="readout-label">ACTIVE FACE</span>
          <span class="readout-zoom" data-metric="activeFace">—</span>
          <span class="readout-unit"></span>
        </div>
        <div class="readout-row">
          <span class="readout-label">TUG FACTOR</span>
          <span class="readout-zoom" data-metric="tug">1.00</span>
          <span class="readout-unit">x</span>
        </div>
      </section>

      <!-- Section 3: Recursive Family Tree -->
      <section class="ctl-section" data-section="tree">
        <h2 class="ctl-section-title">// FAMILY TREE</h2>
        <div data-tree-host></div>
      </section>

      <!-- Section 4: Tug Strength -->
      <section class="ctl-section" data-section="tug">
        <h2 class="ctl-section-title">// TUG STRENGTH</h2>
        <div class="slider-row">
          <span class="slider-label">Sensitivity</span>
          <input type="range" data-param="tug" min="0.25" max="3.0" step="0.05" value="1.0" />
          <output>1.00x</output>
        </div>
      </section>

      <!-- Section 5b: Default Spawn Radius (quick-click multiplier) -->
      <section class="ctl-section" data-section="spawn-radius">
        <h2 class="ctl-section-title">// DEFAULT SPAWN RADIUS</h2>
        <div class="slider-row">
          <span class="slider-label">Multiplier</span>
          <input type="range" data-param="spawnRadius" min="1.0" max="5.0" step="0.05" value="1.618" />
          <output>1.62x</output>
        </div>
      </section>

      <!-- Section 6: Recursive Exports -->
      <section class="ctl-section" data-section="export">
        <h2 class="ctl-section-title">// RECURSIVE EXPORTS</h2>
        <button class="rc-export-btn" data-action="export-family" type="button">
          EXPORT ENTIRE FAMILY
        </button>
        <button class="rc-export-btn" data-action="save-hyperscript" type="button">
          SAVE TO HYPERSCRIPT
        </button>
        <button class="rc-console-btn" data-action="toggle-console" type="button">
          >_ HYPERBOLIC CONSOLE
        </button>
      </section>

      <!-- Visibility Toggles -->
      <section class="ctl-section" data-section="visibility">
        <h2 class="ctl-section-title">// VISIBILITY</h2>
        <label class="toggle-row">
          <input type="checkbox" data-flag="wireframes" checked />
          <span>Wireframes</span>
        </label>
        <label class="toggle-row">
          <input type="checkbox" data-flag="emitterPoints" checked />
          <span>Emitter points</span>
        </label>
        <label class="toggle-row">
          <input type="checkbox" data-flag="inversionSpheres" checked />
          <span>Inversion spheres</span>
        </label>
        <label class="toggle-row">
          <input type="checkbox" data-flag="cylinders" />
          <span>Cylinder edges</span>
        </label>
        <label class="toggle-row">
          <input type="checkbox" data-flag="faceLabels" checked />
          <span>Face labels</span>
        </label>
      </section>

    </div>
    <span aria-hidden="true" class="ctl-corner ctl-corner-bl">└</span>
    <span aria-hidden="true" class="ctl-corner ctl-corner-br">┘</span>
  `;

  host.appendChild(panel);

  // ---- Collapse toggle ----
  const toggleBtn = panel.querySelector<HTMLButtonElement>('.ctl-toggle')!;
  const caret = panel.querySelector<HTMLElement>('.ctl-toggle-caret')!;
  toggleBtn.addEventListener('click', () => {
    const collapsed = panel.dataset.collapsed !== 'true';
    panel.dataset.collapsed = collapsed ? 'true' : 'false';
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    caret.style.transform = collapsed ? 'rotate(-90deg)' : '';
  });

  // ---- Metric readout elements ----
  const countEl = panel.querySelector<HTMLElement>('[data-metric="count"]')!;
  const depthEl = panel.querySelector<HTMLElement>('[data-metric="depth"]')!;
  const previewEl = panel.querySelector<HTMLElement>('[data-metric="preview"]')!;
  const facesEl = panel.querySelector<HTMLElement>('[data-metric="faces"]')!;
  const vertsEl = panel.querySelector<HTMLElement>('[data-metric="verts"]')!;

  // ---- Live readout elements ----
  const radiusEl = panel.querySelector<HTMLElement>('[data-metric="radius"]')!;
  const activeFaceEl = panel.querySelector<HTMLElement>('[data-metric="activeFace"]')!;
  const tugReadoutEl = panel.querySelector<HTMLElement>('[data-metric="tug"]')!;

  // Track latest emission radius and hovered face for live readouts.
  scene.onEmissionUpdate((radius) => {
    radiusEl.textContent = radius !== null ? radius.toFixed(3) : '—';
  });

  scene.onFaceHover((faceId) => {
    if (faceId === null) {
      activeFaceEl.textContent = '—';
    } else {
      activeFaceEl.textContent = `F-${faceId % DODEC_NUM_FACES}`;
    }
  });

  // Active emission tracking (activeEmission is private on DodecScene, so we
  // track it via the emissionUpdate callback — non-null radius = active).
  let previewActive = false;
  scene.onEmissionUpdate((radius) => {
    const wasActive = previewActive;
    previewActive = radius !== null;
    if (wasActive !== previewActive) scheduleMetrics();
  });

  let pendingMetrics = false;
  const updateMetrics = () => {
    pendingMetrics = false;
    const count = scene.instances.length;
    let maxDepth = 0;
    for (const inst of scene.instances) {
      if (inst.depth > maxDepth) maxDepth = inst.depth;
    }
    countEl.textContent = String(count);
    depthEl.textContent = String(maxDepth);
    previewEl.textContent = previewActive ? '1' : '0';
    facesEl.textContent = String(count * DODEC_NUM_FACES);
    vertsEl.textContent = String(count * DODEC_NUM_VERTICES);
  };
  const scheduleMetrics = () => {
    if (pendingMetrics) return;
    pendingMetrics = true;
    requestAnimationFrame(updateMetrics);
  };

  // Subscribe to instance changes and do an immediate update.
  scene.onInstancesChanged(scheduleMetrics);
  updateMetrics();

  // ---- Tug strength slider ----
  const tugSlider = panel.querySelector<HTMLInputElement>('[data-param="tug"]')!;
  const tugOutput = tugSlider.nextElementSibling as HTMLOutputElement;
  tugSlider.addEventListener('input', () => {
    const v = parseFloat(tugSlider.value);
    scene.tugMultiplier = v;
    tugOutput.textContent = v.toFixed(2) + 'x';
    tugReadoutEl.textContent = v.toFixed(2);
  });

  // ---- Default spawn radius slider ----
  const spawnRadiusSlider = panel.querySelector<HTMLInputElement>('[data-param="spawnRadius"]')!;
  const spawnRadiusOutput = spawnRadiusSlider.nextElementSibling as HTMLOutputElement;
  spawnRadiusSlider.addEventListener('input', () => {
    const v = parseFloat(spawnRadiusSlider.value);
    scene.defaultSpawnRadius = v;
    spawnRadiusOutput.textContent = v.toFixed(2) + 'x';
  });

  // ---- Visibility toggles ----
  panel.querySelectorAll<HTMLInputElement>('input[data-flag]').forEach(cb => {
    cb.addEventListener('change', () => {
      const flag = cb.dataset.flag!;
      if (flag === 'faceLabels') {
        const overlay = document.getElementById('hud-overlay');
        if (overlay) overlay.style.display = cb.checked ? '' : 'none';
        return;
      }
      (scene.visibilityFlags as any)[flag] = cb.checked;
    });
  });

  // ---- Export button ----
  const exportBtn = panel.querySelector<HTMLButtonElement>('[data-action="export-family"]')!;
  exportBtn.addEventListener('click', () => {
    if (scene.instances.length === 0) return;
    const data = buildFamilySnapshotData(scene.instances);
    showStlDialog(data, 'hyperbolic_family.stl', 'Recursive Family');
  });

  // ---- Save to HyperScript ----
  const saveBtn = panel.querySelector<HTMLButtonElement>('[data-action="save-hyperscript"]')!;
  saveBtn.addEventListener('click', () => {
    if (scene.instances.length === 0) return;
    const script = serializeToHyperScript(scene.instances);
    const blob = new Blob([script], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'recursive_structure.hyper';
    a.click();
    URL.revokeObjectURL(url);
  });

  // ---- Console toggle (toggles the bottom-docked #hyper-console) ----
  const consoleBtn = panel.querySelector<HTMLButtonElement>('[data-action="toggle-console"]')!;
  consoleBtn.addEventListener('click', () => {
    const con = document.getElementById('hyper-console') as HTMLElement & { toggleConsole?: () => void };
    con?.toggleConsole?.();
  });

  // ---- Family tree ----
  const treeHost = panel.querySelector<HTMLDivElement>('[data-tree-host]')!;
  const treeView = mountRecursiveTreeView(treeHost, scene, {
    onDelete: (id) => scene.removeInstance(id),
    onSelect: (id) => scene.highlightInstance(id),
    onFocus: (id) => scene.flyToInstance(id),
  });

  // Update tree when instances change.
  scene.onInstancesChanged(() => treeView.update());

  return panel;
}
