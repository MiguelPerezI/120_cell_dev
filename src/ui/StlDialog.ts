// Confirmation dialog for STL export. Shows file metadata (size, triangle
// count, visible/hidden cells) and lets the user edit the filename before
// downloading. Matches the glass-panel + corner-bracket HUD aesthetic.
//
// The STL string is generated once when the dialog opens and held in a
// closure so the download button uses it directly — no re-generation.

import { buildSTL, downloadSTL, type SnapshotData } from '../lib/stlExport';

function fmtFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtNum(n: number): string {
  return n.toLocaleString('en-US');
}

export function showStlDialog(
  data: SnapshotData,
  defaultFilename: string,
  polytopeName: string,
): void {
  const stl = buildSTL(data, polytopeName);
  const visibleCells = data.numCells - data.hiddenCells.size;
  const hiddenCells = data.hiddenCells.size;
  const triangleCount = visibleCells * data.facesPerCell * data.trisPerFace;
  const fileSizeBytes = new TextEncoder().encode(stl).length;

  const backdrop = document.createElement('div');
  backdrop.className = 'stl-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'stl-dialog-title');

  backdrop.innerHTML = `
    <div class="stl-dialog glass scanlines">
      <span class="stl-corner stl-corner-tl">┌</span>
      <span class="stl-corner stl-corner-tr">┐</span>
      <span class="stl-corner stl-corner-bl">└</span>
      <span class="stl-corner stl-corner-br">┘</span>

      <h2 id="stl-dialog-title">// EXPORT STL</h2>

      <div class="stl-field">
        <label for="stl-filename">FILENAME</label>
        <input id="stl-filename" type="text" value="${defaultFilename}" spellcheck="false" />
      </div>

      <dl class="stl-meta">
        <div class="stl-meta-row"><dt>File size</dt><dd>${fmtFileSize(fileSizeBytes)}</dd></div>
        <div class="stl-meta-row"><dt>Triangles</dt><dd>${fmtNum(triangleCount)}</dd></div>
        <div class="stl-meta-row"><dt>STL vertices</dt><dd>${fmtNum(triangleCount * 3)}</dd></div>
        <div class="stl-meta-row"><dt>Visible cells</dt><dd>${fmtNum(visibleCells)}</dd></div>
        <div class="stl-meta-row"><dt>Hidden cells</dt><dd>${fmtNum(hiddenCells)}</dd></div>
      </dl>

      <div class="stl-actions">
        <button class="stl-cancel-btn" type="button">Cancel</button>
        <button class="stl-download-btn" type="button">Download</button>
      </div>
    </div>
  `;

  const filenameInput = backdrop.querySelector<HTMLInputElement>('#stl-filename')!;
  const downloadBtn = backdrop.querySelector<HTMLButtonElement>('.stl-download-btn')!;
  const cancelBtn = backdrop.querySelector<HTMLButtonElement>('.stl-cancel-btn')!;

  const close = () => backdrop.remove();

  const download = () => {
    const name = filenameInput.value.trim() || defaultFilename;
    downloadSTL(stl, name);
    close();
  };

  downloadBtn.addEventListener('click', download);
  cancelBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  filenameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') download();
    if (e.key === 'Escape') close();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  }, { once: true });

  document.body.appendChild(backdrop);
  filenameInput.focus();
  filenameInput.select();
}
