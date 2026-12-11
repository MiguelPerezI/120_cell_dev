// In-console documentation popup. Renders the HyperScript user manual as
// formatted markdown inside a glass-panel modal matching the project aesthetic.

import { marked } from 'marked';
import docSource from '../../doc/hyperscript-language-user-manual.md?raw';

// Parse once at module load — the doc is static.
const docHtml = marked.parse(docSource) as string;

export function openDocModal(): void {
  // Don't double-open.
  if (document.getElementById('hyper-doc-modal')) return;

  const backdrop = document.createElement('div');
  backdrop.id = 'hyper-doc-modal';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'doc-modal-title');

  backdrop.innerHTML = `
    <div class="panel glass scanlines">
      <span class="cyber-corner cyber-corner-tl">┌</span>
      <span class="cyber-corner cyber-corner-tr">┐</span>
      <header class="doc-header">
        <h2 class="doc-title" id="doc-modal-title">HYPERSCRIPT USER MANUAL</h2>
        <button class="close" type="button" aria-label="Close documentation">✕</button>
      </header>
      <div class="doc-body">${docHtml}</div>
      <span class="cyber-corner cyber-corner-bl">└</span>
      <span class="cyber-corner cyber-corner-br">┘</span>
    </div>
  `;

  const closeBtn = backdrop.querySelector<HTMLButtonElement>('.close')!;

  const close = () => {
    backdrop.classList.add('leaving');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => backdrop.remove(), 280);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener('keydown', onKey);

  document.body.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('open'));
}
