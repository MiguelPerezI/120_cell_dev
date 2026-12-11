// Astro PyME webapp adaptation guide popup. Renders the adaptation guide as
// formatted markdown inside a glass-panel modal matching the project aesthetic.
// Opened when armed cell 116 is clicked at Contract=0.34.

import { marked } from 'marked';
import docSource from '../../doc/astro-pyme-webapp.md?raw';

// Parse once at module load — the doc is static.
const docHtml = marked.parse(docSource) as string;

export function openAstroPymeModal(): void {
  // Don't double-open.
  if (document.getElementById('astro-pyme-modal')) return;

  const backdrop = document.createElement('div');
  backdrop.id = 'astro-pyme-modal';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'astro-pyme-modal-title');

  backdrop.innerHTML = `
    <div class="panel glass scanlines">
      <span class="cyber-corner cyber-corner-tl">┌</span>
      <span class="cyber-corner cyber-corner-tr">┐</span>
      <header class="doc-header">
        <h2 class="doc-title" id="astro-pyme-modal-title">ASTRO PYME · WEBAPP ADAPTATION</h2>
        <button class="copy" type="button" title="Copy raw markdown source">COPY MD</button>
        <button class="close" type="button" aria-label="Close Astro PyME guide">✕</button>
      </header>
      <div class="doc-body">${docHtml}</div>
      <span class="cyber-corner cyber-corner-bl">└</span>
      <span class="cyber-corner cyber-corner-br">┘</span>
    </div>
  `;

  const closeBtn = backdrop.querySelector<HTMLButtonElement>('.close')!;
  const copyBtn = backdrop.querySelector<HTMLButtonElement>('.copy')!;

  // Copy the raw markdown source (not the rendered HTML) to the clipboard.
  let copyResetTimer: number | undefined;
  copyBtn.addEventListener('click', () => {
    void (async () => {
      try {
        await navigator.clipboard.writeText(docSource);
        copyBtn.textContent = 'COPIED ✓';
        copyBtn.classList.add('copied');
        copyBtn.classList.remove('failed');
      } catch { /* clipboard denied */
        copyBtn.textContent = '× BLOCKED';
        copyBtn.classList.add('failed');
        copyBtn.classList.remove('copied');
      }
      window.clearTimeout(copyResetTimer);
      copyResetTimer = window.setTimeout(() => {
        copyBtn.textContent = 'COPY MD';
        copyBtn.classList.remove('copied', 'failed');
      }, 1500);
    })();
  });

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