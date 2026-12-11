// Landing file-bay popup. Lists the files baked into landing/ at build time
// (import.meta.glob with ?url → hashed same-origin assets) and offers one
// download link per file. Opened when armed cell 115 is clicked at
// Contract=0.34. Adding a file is: drop it into landing/, then rebuild/deploy.

const fileUrls = import.meta.glob('../../landing/*', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const files = Object.entries(fileUrls)
  .map(([path, url]) => ({ name: path.split('/').pop()!, url }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Bytes → human-readable B/KB/MB/GB with one decimal. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit += 1;
  } while (value >= 1024 && unit < units.length - 1);
  return `${value.toFixed(1)} ${units[unit]}`;
}

/** File size for display. Files under Vite's assetsInlineLimit are inlined
 * as data: URIs at build (no Content-Length) — parse those directly;
 * everything else answers a HEAD request. Returns null when unknown. */
async function fileSize(url: string): Promise<number | null> {
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    const meta = url.slice(5, comma);
    const payload = url.slice(comma + 1);
    if (meta.includes('base64')) {
      const pad = /=$/.test(payload) ? (/==$/)!.test(payload) ? 2 : 1 : 0;
      return Math.floor((payload.length * 3) / 4) - pad;
    }
    return new TextEncoder().encode(decodeURIComponent(payload)).length;
  }
  try {
    const res = await fetch(url, { method: 'HEAD' });
    const len = Number(res.headers.get('Content-Length'));
    return res.ok && Number.isFinite(len) && len >= 0 ? len : null;
  } catch {
    return null;
  }
}

export function openLandingModal(): void {
  // Don't double-open.
  if (document.getElementById('landing-modal')) return;

  const backdrop = document.createElement('div');
  backdrop.id = 'landing-modal';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'landing-modal-title');

  // Filenames are user-controlled content — build rows via the DOM, never
  // innerHTML. The download attribute restores the original filename even
  // though the served asset is hash-named (same-origin, so it's honored).
  const list = document.createElement('div');
  list.className = 'file-list';
  list.setAttribute('role', 'list');

  if (files.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'file-empty';
    empty.textContent = 'LANDING BAY EMPTY · drop files into landing/ and redeploy';
    list.appendChild(empty);
  }

  for (const file of files) {
    const row = document.createElement('div');
    row.className = 'file-row';
    row.setAttribute('role', 'listitem');

    const name = document.createElement('span');
    name.className = 'file-name';
    name.textContent = file.name;
    name.title = file.name;

    const size = document.createElement('span');
    size.className = 'file-size';
    size.textContent = '···';
    void fileSize(file.url).then((n) => {
      size.textContent = n === null ? '—' : formatBytes(n);
    });

    const dl = document.createElement('a');
    dl.className = 'dl';
    dl.href = file.url;
    dl.setAttribute('download', file.name);
    dl.textContent = 'DOWNLOAD';

    row.append(name, size, dl);
    list.appendChild(row);
  }

  backdrop.innerHTML = `
    <div class="panel glass scanlines">
      <span class="cyber-corner cyber-corner-tl">┌</span>
      <span class="cyber-corner cyber-corner-tr">┐</span>
      <header class="doc-header">
        <h2 class="doc-title" id="landing-modal-title">LANDING-CELL-115 ▮ FILE BAY</h2>
        <button class="close" type="button" aria-label="Close landing file bay">✕</button>
      </header>
      <div class="file-body"></div>
      <span class="cyber-corner cyber-corner-bl">└</span>
      <span class="cyber-corner cyber-corner-br">┘</span>
    </div>
  `;

  backdrop.querySelector('.file-body')!.replaceChildren(list);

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