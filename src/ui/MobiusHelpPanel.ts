// Top-right [ ? ] help button that toggles a right-docked glass panel
// documenting all Möbius module controls. Panel starts open so new users
// see the controls immediately.

export function mountMobiusHelpPanel(host: HTMLElement): HTMLElement {
  // ---- Button ----
  const btn = document.createElement('button');
  btn.id = 'help-btn';
  btn.type = 'button';
  btn.textContent = '?';
  btn.setAttribute('aria-label', 'Toggle help panel');
  btn.setAttribute('aria-expanded', 'true');

  // ---- Panel ----
  const panel = document.createElement('section');
  panel.id = 'help-panel';
  panel.className = 'glass scanlines';
  panel.setAttribute('role', 'complementary');
  panel.setAttribute('aria-label', 'Controls reference');

  panel.innerHTML = `
    <header class="ctl-head">
      <span aria-hidden="true" class="ctl-corner ctl-corner-tl">┌</span>
      <span aria-hidden="true" class="ctl-corner ctl-corner-tr">┐</span>
      <button class="ctl-toggle" type="button" aria-expanded="true">
        <span class="ctl-toggle-dot"></span>
        <span class="ctl-toggle-label">CONTROLS</span>
        <span class="ctl-toggle-caret">▾</span>
      </button>
    </header>
    <div class="ctl-body">
      <section class="ctl-section">
        <h2 class="ctl-section-title">// SPHERE NAVIGATION</h2>
        <div class="instr-grid">
          <span><kbd>Arrow Keys</kbd>Move sphere in XZ plane</span>
          <span><kbd>Shift + Up/Down</kbd>Move sphere in Y axis</span>
          <span><kbd>Shift + Drag</kbd>Resize sphere radius</span>
        </div>
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// GLOBAL INVERSION</h2>
        <div class="instr-grid">
          <span><kbd>Enter</kbd>Apply spherical inversion to all cubes</span>
          <span><kbd>Shift + Click Face</kbd>Reflect entire grid through sphere</span>
          <span><kbd>Ctrl + Alt + Right-click Face</kbd>Set sphere to face spawn config</span>
        </div>
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// FACE INTERACTION</h2>
        <div class="instr-grid">
          <span><kbd>Shift + Alt + Click Face</kbd>Spawn reflected cube</span>
          <span><kbd>Shift + Alt + Hold + Drag</kbd>Manual emission sphere</span>
          <span><kbd>Right-click</kbd>Commit preview instance</span>
        </div>
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// CAMERA</h2>
        <div class="instr-grid">
          <span><kbd>Alt + Right-click Face</kbd>Lock camera to face</span>
          <span><kbd>Esc</kbd>Lock to sphere center</span>
        </div>
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// LIVE PREVIEW</h2>
        <div class="instr-grid">
          <span><kbd>Toggle (Left Panel)</kbd>Enable live inversion preview</span>
          <span>When ON, Enter is disabled and sphere changes preview in real-time</span>
        </div>
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// HISTORY</h2>
        <div class="instr-grid">
          <span><kbd>Ctrl + Z</kbd>Undo last operation</span>
          <span><kbd>Ctrl + Y</kbd>Redo last operation</span>
        </div>
      </section>
      <section class="ctl-section">
        <h2 class="ctl-section-title">// PANEL</h2>
        <div class="instr-grid">
          <span><kbd>Radius Slider</kbd>Set sphere radius (left panel)</span>
          <span><kbd>Velocity Input</kbd>Set movement speed (left panel)</span>
        </div>
      </section>
    </div>
    <span aria-hidden="true" class="ctl-corner ctl-corner-bl">└</span>
    <span aria-hidden="true" class="ctl-corner ctl-corner-br">┘</span>
  `;

  host.appendChild(btn);
  host.appendChild(panel);

  // ---- Toggle logic ----

  // [ ? ] button toggles the entire panel visibility
  btn.addEventListener('click', () => {
    const hidden = panel.style.display === 'none';
    panel.style.display = hidden ? '' : 'none';
    btn.setAttribute('aria-expanded', String(hidden));
  });

  // Internal collapse toggle folds just the body
  const toggleBtn = panel.querySelector<HTMLButtonElement>('.ctl-toggle')!;
  toggleBtn.addEventListener('click', () => {
    const collapsed = panel.dataset.collapsed !== 'true';
    panel.dataset.collapsed = collapsed ? 'true' : 'false';
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  });

  return panel;
}
