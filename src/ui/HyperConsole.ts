// Bottom-docked HyperScript console — expandable multi-line editor + REPL.
// Hidden by default; toggled via a button docked in the RecursivePanel.
// Three states: hidden | open | minimized (header-only).
//
// Matches the glass-panel + corner-bracket aesthetic of RecursivePanel.ts.

import type { DodecScene } from '../scene/DodecScene';
import { executeScript } from '../lang/index';
import { openDocModal } from './DocModal';

export function mountHyperConsole(scene: DodecScene, host: HTMLElement): HTMLElement {
  // ---- Console panel ----
  const panel = document.createElement('section');
  panel.id = 'hyper-console';
  panel.className = 'glass scanlines';
  panel.setAttribute('role', 'complementary');
  panel.setAttribute('aria-label', 'Hyperbolic Console');
  panel.dataset.state = 'hidden';

  panel.innerHTML = `
    <header class="hc-header">
      <span aria-hidden="true" class="ctl-corner ctl-corner-tl">┌</span>
      <span aria-hidden="true" class="ctl-corner ctl-corner-tr">┐</span>
      <button class="hc-minimize" type="button" title="Minimize console">—</button>
      <button class="hc-doc-btn" type="button" title="HyperScript Documentation">?</button>
      <span class="hc-header-label">HYPERBOLIC CONSOLE</span>
      <span class="hc-header-hint">HyperScript v0.1</span>
    </header>
    <div class="hc-body">
      <div class="hc-editor-wrap">
        <textarea
          class="hc-editor"
          spellcheck="false"
          placeholder="spawn&#10;reflect from D0 face 3 radius 2.5&#10;export family &quot;test.stl&quot;"
          rows="5"
        ></textarea>
      </div>
      <div class="hc-actions">
        <button class="hc-run-btn" type="button">RUN</button>
        <button class="hc-import-btn" type="button">IMPORT .HYPER</button>
        <input type="file" class="hc-file-input" accept=".hyper" style="display:none" />
      </div>
      <div class="hc-output" aria-live="polite"></div>
    </div>
    <span aria-hidden="true" class="ctl-corner ctl-corner-bl">└</span>
    <span aria-hidden="true" class="ctl-corner ctl-corner-br">┘</span>
  `;

  host.appendChild(panel);

  // ---- Element refs ----
  const textarea = panel.querySelector<HTMLTextAreaElement>('.hc-editor')!;
  const outputEl = panel.querySelector<HTMLDivElement>('.hc-output')!;
  const runBtn = panel.querySelector<HTMLButtonElement>('.hc-run-btn')!;
  const importBtn = panel.querySelector<HTMLButtonElement>('.hc-import-btn')!;
  const fileInput = panel.querySelector<HTMLInputElement>('.hc-file-input')!;
  const minimizeBtn = panel.querySelector<HTMLButtonElement>('.hc-minimize')!;
  const docBtn = panel.querySelector<HTMLButtonElement>('.hc-doc-btn')!;

  // ---- State management ----
  const setState = (state: 'hidden' | 'open' | 'minimized') => {
    panel.dataset.state = state;
  };

  // Public toggle — called by the button in RecursivePanel.
  (panel as any).toggleConsole = () => {
    const current = panel.dataset.state;
    setState(current === 'hidden' ? 'open' : 'hidden');
    if (current === 'hidden') textarea.focus();
  };

  minimizeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setState(panel.dataset.state === 'minimized' ? 'open' : 'minimized');
  });

  docBtn.addEventListener('click', () => openDocModal());

  // ---- Execute ----
  const run = () => {
    const source = textarea.value.trim();
    if (!source) return;

    // Clear previous recursive geometry so every run starts clean.
    scene.clearAllInstances();
    outputEl.appendChild(logLine('[INFO] Previous recursive family cleared.', 'hint'));

    // Timestamp header.
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    outputEl.appendChild(logLine(`--- ${ts} ---`, 'hint'));

    const result = executeScript(source, scene);
    for (const entry of result.logs) {
      outputEl.appendChild(logLine(`[${entry.level.toUpperCase()}] ${entry.message}`, entry.level));
    }
    outputEl.scrollTop = outputEl.scrollHeight;
  };

  runBtn.addEventListener('click', run);

  // Ctrl+Enter in textarea also runs.
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      run();
    }
  });

  // ---- Import ----
  importBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      textarea.value = reader.result as string;
      panel.dataset.state = 'open';
      run();
      fileInput.value = '';
    };
    reader.readAsText(file);
  });

  // ---- Lightweight syntax highlighting on keyup (debounced) ----
  let hlTimer: ReturnType<typeof setTimeout> | null = null;
  textarea.addEventListener('input', () => {
    if (hlTimer) clearTimeout(hlTimer);
    hlTimer = setTimeout(() => {
      // Only store — actual highlight could be done with a transparent overlay.
      // For now, we rely on the monospace font + caret color for aesthetics.
    }, 200);
  });

  return panel;
}

function logLine(text: string, level: string): HTMLDivElement {
  const div = document.createElement('div');
  div.className = `hc-log-line hc-log-${level}`;
  div.textContent = text;
  return div;
}
