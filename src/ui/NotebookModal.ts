// Notebook modal — opens when the armed cell is clicked. Locked by default:
// no network calls until the user pastes a valid PAT. After auth, lets the
// user pick (or create) one of their own gists, then lists/edits its
// comments.
//
// Privacy reality (also in README): once you have a gist URL anyone can
// read its comments via curl. The PAT gate here is UX, not access
// control.

import type { Scene120Cell } from '../scene/Scene120Cell';
import {
  DEFAULT_GIST_DESCRIPTION,
  DEFAULT_GIST_FILENAME,
  NOTEBOOK_GIST_ID_KEY,
  PAT_STORAGE_KEY,
} from '../config/gist';
import {
  createGist,
  fetchAllComments,
  listMyGists,
  postComment,
  probePat,
  updateComment,
  type GistEntry as Entry,
  type GistSummary,
} from '../lib/gist';
import 'katex/dist/katex.min.css';
import { renderChatMarkdown } from '../lib/chatMarkdown';

export function mountNotebookModal(
  scene: Scene120Cell,
  host: HTMLElement,
  onLightboxChange?: (open: boolean) => void,
): void {
  const modal = document.createElement('div');
  modal.id = 'notebook-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'notebook-modal-title');
  modal.innerHTML = `
    <div class="panel glass scanlines">
      <span class="cyber-corner cyber-corner-tl">┌</span>
      <span class="cyber-corner cyber-corner-tr">┐</span>
      <span class="cyber-corner cyber-corner-bl">└</span>
      <span class="cyber-corner cyber-corner-br">┘</span>
      <div class="notebook-header">
        <div class="notebook-title-row">
          <h2 id="notebook-modal-title">// G-CELL · 119 — NOTEBOOK</h2>
          <span class="notebook-user" hidden></span>
          <span class="notebook-armed-pill" aria-hidden="true">◇ ARMED</span>
        </div>
        <button class="close" type="button" aria-label="Close">×</button>
      </div>

      <!-- LOCKED VIEW -->
      <section class="notebook-lock">
        <p class="notebook-lock-title">⌬ ACCESS REQUIRED</p>
        <p class="notebook-lock-hint">
          Paste a GitHub PAT with the <code>gist</code> scope. Stored only
          on this device.
        </p>
        <div class="notebook-auth-row">
          <input type="password" class="notebook-pat-input"
                 autocomplete="off" spellcheck="false"
                 placeholder="ghp_… or github_pat_…" />
          <button class="notebook-pat-save neon-btn" type="button">
            Unlock
          </button>
        </div>
        <p class="notebook-lock-status" aria-live="polite"></p>
      </section>

      <!-- GIST PICKER VIEW -->
      <section class="notebook-pick" hidden>
        <p class="notebook-lock-title">◇ PICK A NOTEBOOK GIST</p>
        <p class="notebook-lock-hint">
          Choose one of your gists to use as this notebook, or create a
          new one.
        </p>
        <select class="notebook-gist-select"></select>
        <div class="notebook-pick-actions">
          <button class="neon-btn notebook-gist-use primary" type="button">
            Use selected
          </button>
          <button class="neon-btn notebook-gist-new" type="button">
            + Create new
          </button>
          <button class="neon-btn ghost notebook-gist-back" type="button">
            change PAT
          </button>
        </div>
        <p class="notebook-pick-status" aria-live="polite"></p>
      </section>

      <!-- AUTHED VIEW -->
      <section class="notebook-body" hidden>
        <div class="notebook-entries-pane">
          <div class="notebook-toolbar">
            <span class="notebook-count"></span>
            <div class="notebook-toolbar-actions">
              <button class="neon-btn notebook-reload" type="button">
                ↻ Reload
              </button>
              <button class="neon-btn notebook-copy-all" type="button">
                ⎘ Copy all
              </button>
              <button class="neon-btn ghost notebook-switch" type="button">
                ⇄ switch gist
              </button>
            </div>
          </div>
          <div class="notebook-entries" aria-live="polite"></div>
        </div>

        <div class="notebook-composer-pane">
          <div class="notebook-composer-header">
            <span>NEW ENTRY</span>
            <button class="notebook-forget" type="button">forget token</button>
          </div>
          <div class="notebook-composer-tabs">
            <button class="notebook-composer-tab active" data-mode="write" type="button">Write</button>
            <button class="notebook-composer-tab" data-mode="preview" type="button">Preview</button>
          </div>
          <textarea class="notebook-composer" spellcheck="false"
                    placeholder="// type or paste here…"></textarea>
          <div class="notebook-composer-preview" hidden></div>
          <div class="notebook-composer-actions">
            <button class="neon-btn notebook-paste" type="button">⎘ Paste</button>
            <button class="neon-btn notebook-clear" type="button">⌫ Clear</button>
            <button class="neon-btn notebook-save primary" type="button">⏎ Save</button>
          </div>
          <p class="notebook-status" aria-live="polite"></p>
        </div>
      </section>
    </div>

    <!-- Per-entry maximize lightbox -->
    <div class="notebook-lightbox" hidden>
      <div class="notebook-lightbox-backdrop"></div>
      <div class="notebook-lightbox-content panel glass scanlines">
        <span class="cyber-corner cyber-corner-tl">┌</span>
        <span class="cyber-corner cyber-corner-tr">┐</span>
        <span class="cyber-corner cyber-corner-bl">└</span>
        <span class="cyber-corner cyber-corner-br">┘</span>
        <div class="notebook-lightbox-header">
          <span class="notebook-lightbox-entry-id"></span>
          <span class="notebook-lightbox-entry-time"></span>
          <button class="notebook-lightbox-toggle neon-btn ghost" type="button"></button>
          <button class="notebook-lightbox-edit-btn neon-btn ghost" type="button">✎ Edit</button>
          <button class="close" type="button" aria-label="Close lightbox">×</button>
        </div>
        <div class="notebook-lightbox-body"></div>
        <div class="notebook-lightbox-editor" hidden>
          <div class="notebook-lightbox-edit-pane">
            <textarea class="notebook-lightbox-edit-textarea"
                      spellcheck="false"
                      placeholder="// edit markdown here…"></textarea>
          </div>
          <div class="notebook-lightbox-edit-pane">
            <div class="notebook-lightbox-edit-preview"></div>
          </div>
        </div>
        <div class="notebook-lightbox-edit-actions" hidden>
          <span class="notebook-lightbox-edit-status"></span>
          <button class="neon-btn notebook-lightbox-cancel-btn" type="button">Cancel</button>
          <button class="neon-btn notebook-lightbox-save-btn primary" type="button">⏎ Save</button>
        </div>
      </div>
    </div>
  `;
  host.appendChild(modal);

  const $ = <T extends HTMLElement>(sel: string): T =>
    modal.querySelector<T>(sel)!;

  const closeBtn = $<HTMLButtonElement>('.close');
  const lockSection = $<HTMLElement>('.notebook-lock');
  const pickSection = $<HTMLElement>('.notebook-pick');
  const bodySection = $<HTMLElement>('.notebook-body');
  const lockStatus = $<HTMLElement>('.notebook-lock-status');
  const pickStatus = $<HTMLElement>('.notebook-pick-status');
  const patInput = $<HTMLInputElement>('.notebook-pat-input');
  const patSaveBtn = $<HTMLButtonElement>('.notebook-pat-save');
  const userBadge = $<HTMLSpanElement>('.notebook-user');
  const gistSelect = $<HTMLSelectElement>('.notebook-gist-select');
  const useBtn = $<HTMLButtonElement>('.notebook-gist-use');
  const newBtn = $<HTMLButtonElement>('.notebook-gist-new');
  const backBtn = $<HTMLButtonElement>('.notebook-gist-back');
  const switchBtn = $<HTMLButtonElement>('.notebook-switch');
  const reloadBtn = $<HTMLButtonElement>('.notebook-reload');
  const copyAllBtn = $<HTMLButtonElement>('.notebook-copy-all');
  const entriesEl = $<HTMLElement>('.notebook-entries');
  const countEl = $<HTMLElement>('.notebook-count');
  const composer = $<HTMLTextAreaElement>('.notebook-composer');
  const pasteBtn = $<HTMLButtonElement>('.notebook-paste');
  const clearBtn = $<HTMLButtonElement>('.notebook-clear');
  const saveBtn = $<HTMLButtonElement>('.notebook-save');
  const forgetBtn = $<HTMLButtonElement>('.notebook-forget');
  const status = $<HTMLElement>('.notebook-status');
  const composerTabWrite = $<HTMLButtonElement>('.notebook-composer-tab[data-mode="write"]');
  const composerTabPreview = $<HTMLButtonElement>('.notebook-composer-tab[data-mode="preview"]');
  const composerPreview = $<HTMLElement>('.notebook-composer-preview');
  const lightbox = $<HTMLElement>('.notebook-lightbox');
  const lightboxBackdrop = $<HTMLElement>('.notebook-lightbox-backdrop');
  const lightboxBody = $<HTMLElement>('.notebook-lightbox-body');
  const lightboxEntryId = $<HTMLElement>('.notebook-lightbox-entry-id');
  const lightboxEntryTime = $<HTMLElement>('.notebook-lightbox-entry-time');
  const lightboxToggle = $<HTMLButtonElement>('.notebook-lightbox-toggle');
  const lightboxClose = $<HTMLButtonElement>('.notebook-lightbox .close');
  const lightboxEditBtn = $<HTMLButtonElement>('.notebook-lightbox-edit-btn');
  const lightboxEditor = $<HTMLElement>('.notebook-lightbox-editor');
  const lightboxEditTextarea = $<HTMLTextAreaElement>('.notebook-lightbox-edit-textarea');
  const lightboxEditPreview = $<HTMLElement>('.notebook-lightbox-edit-preview');
  const lightboxEditActions = $<HTMLElement>('.notebook-lightbox-edit-actions');
  const lightboxEditStatus = $<HTMLElement>('.notebook-lightbox-edit-status');
  const lightboxSaveBtn = $<HTMLButtonElement>('.notebook-lightbox-save-btn');
  const lightboxCancelBtn = $<HTMLButtonElement>('.notebook-lightbox-cancel-btn');

  // ---- state ----
  let pat: string | null = null;
  let gistId: string | null = null;
  let login: string | null = null;
  let entries: Entry[] = [];
  const rawEntryIds = new Set<number>();

  const setStatus = (
    node: HTMLElement,
    msg: string,
    kind: 'idle' | 'ok' | 'err' = 'idle',
  ) => {
    node.textContent = msg;
    node.dataset.kind = kind;
  };

  // ---- localStorage helpers ----
  const loadStoredPat = (): string | null => {
    try { return localStorage.getItem(PAT_STORAGE_KEY); } catch { return null; }
  };
  const persistPat = (token: string) => {
    try { localStorage.setItem(PAT_STORAGE_KEY, token); } catch { /* ignore */ }
  };
  const clearPat = () => {
    pat = null;
    try { localStorage.removeItem(PAT_STORAGE_KEY); } catch { /* ignore */ }
  };
  const loadStoredGistId = (): string | null => {
    try { return localStorage.getItem(NOTEBOOK_GIST_ID_KEY); } catch { return null; }
  };
  const persistGistId = (id: string) => {
    try { localStorage.setItem(NOTEBOOK_GIST_ID_KEY, id); } catch { /* ignore */ }
  };
  const clearGistId = () => {
    gistId = null;
    try { localStorage.removeItem(NOTEBOOK_GIST_ID_KEY); } catch { /* ignore */ }
  };

  // ---- view switches ----
  const showLocked = (msg = '', kind: 'idle' | 'ok' | 'err' = 'idle') => {
    bodySection.hidden = true;
    pickSection.hidden = true;
    lockSection.hidden = false;
    userBadge.hidden = true;
    setStatus(lockStatus, msg, kind);
    patInput.focus();
  };

  const showPicker = (msg = '', kind: 'idle' | 'ok' | 'err' = 'idle') => {
    lockSection.hidden = true;
    bodySection.hidden = true;
    pickSection.hidden = false;
    if (login) {
      userBadge.textContent = `authed as @${login}`;
      userBadge.hidden = false;
    }
    setStatus(pickStatus, msg, kind);
  };

  const showAuthed = () => {
    lockSection.hidden = true;
    pickSection.hidden = true;
    bodySection.hidden = false;
    if (login) {
      userBadge.textContent = `authed as @${login}`;
      userBadge.hidden = false;
    }
  };

  // ---- rendering ----
  const fmtAgo = (iso: string): string => {
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return iso;
    const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (sec < 60) return `${sec}s ago`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const day = Math.floor(hr / 24);
    if (day < 30) return `${day}d ago`;
    return new Date(t).toISOString().slice(0, 10);
  };

  const escapeHtml = (s: string): string =>
    s.replace(/[&<>"']/g, (c) =>
      c === '&' ? '&amp;'
      : c === '<' ? '&lt;'
      : c === '>' ? '&gt;'
      : c === '"' ? '&quot;'
      : '&#39;'
    );

  function renderEntries() {
    countEl.textContent = entries.length === 0
      ? 'no entries yet'
      : `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`;
    if (entries.length === 0) {
      entriesEl.innerHTML = `
        <div class="notebook-empty">
          // The gist is empty. Compose your first entry on the right.
        </div>
      `;
      return;
    }
    entriesEl.innerHTML = entries
      .map((e) => {
        const raw = rawEntryIds.has(e.id);
        const bodyHtml = raw
          ? `<pre class="notebook-entry-body">${escapeHtml(e.body)}</pre>`
          : `<div class="notebook-entry-body notebook-entry-body-md">${renderChatMarkdown(e.body)}</div>`;
        return `
        <article class="notebook-entry" data-id="${e.id}">
          <header>
            <span class="notebook-entry-id">#${e.id}</span>
            <span class="notebook-entry-time" title="${escapeHtml(e.created_at)}">${fmtAgo(e.created_at)}</span>
            <button class="notebook-entry-expand neon-btn ghost" type="button" aria-label="Maximize">↗</button>
            <button class="notebook-entry-toggle neon-btn ghost" type="button">${raw ? 'MD' : 'Raw'}</button>
            <button class="notebook-entry-copy neon-btn ghost" type="button">⎘ copy</button>
          </header>
          ${bodyHtml}
        </article>
      `;
      })
      .join('');
  }

  function gistOptionLabel(g: GistSummary): string {
    const filename = Object.keys(g.files).sort()[0] ?? '(no files)';
    return `${filename} · ${fmtAgo(g.updated_at)}`;
  }

  async function populateGistList() {
    if (!pat) return;
    setStatus(pickStatus, 'loading your gists…');
    try {
      const all = await listMyGists(pat);
      gistSelect.innerHTML = all
        .map((g) => `<option value="${g.id}">${escapeHtml(gistOptionLabel(g))}</option>`)
        .join('');
      if (all.length === 0) {
        gistSelect.innerHTML = `<option value="">(no gists — create one →)</option>`;
        gistSelect.disabled = true;
        useBtn.disabled = true;
      } else {
        gistSelect.disabled = false;
        useBtn.disabled = false;
      }
      setStatus(pickStatus, '', 'idle');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/401|403/.test(msg)) {
        clearPat();
        showLocked(`× token rejected — re-enter`, 'err');
        return;
      }
      setStatus(pickStatus, `× ${msg}`, 'err');
    }
  }

  // ---- behaviours ----
  async function authAndAdvance(token: string, persist: boolean) {
    setStatus(lockStatus, 'probing token…');
    try {
      login = await probePat(token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(lockStatus, `× ${msg}`, 'err');
      return;
    }
    pat = token;
    if (persist) persistPat(token);

    // If we already have a stored gist id, try it. If it 404s, fall
    // back to the picker. If 401/403 on PAT, fall back to lock.
    const stored = gistId ?? loadStoredGistId();
    if (stored) {
      gistId = stored;
      showAuthed();
      await loadEntries();
      return;
    }
    showPicker();
    await populateGistList();
  }

  async function loadEntries() {
    if (!pat || !gistId) {
      showLocked();
      return;
    }
    setStatus(status, 'loading entries…');
    try {
      entries = await fetchAllComments(pat, gistId);
      renderEntries();
      setStatus(status, '', 'idle');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/401|403/.test(msg)) {
        clearPat();
        clearGistId();
        showLocked(`× token rejected — re-enter`, 'err');
        return;
      }
      if (/404/.test(msg)) {
        clearGistId();
        entries = [];
        renderEntries();
        showPicker(`× selected gist no longer exists — pick another`, 'err');
        await populateGistList();
        return;
      }
      setStatus(status, `× ${msg}`, 'err');
    }
  }

  async function saveEntry() {
    const body = composer.value;
    if (!body.trim()) {
      setStatus(status, 'nothing to save.', 'err');
      return;
    }
    if (!pat || !gistId) {
      showLocked();
      return;
    }
    saveBtn.disabled = true;
    setStatus(status, 'saving…');
    try {
      const created = await postComment(pat, gistId, body);
      entries.unshift(created);
      renderEntries();
      composer.value = '';
      setStatus(status, `✓ saved #${created.id}`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(status, `× ${msg}`, 'err');
      if (/401|403/.test(msg)) {
        clearPat();
        clearGistId();
        showLocked(`× token rejected — re-enter`, 'err');
      } else if (/404/.test(msg)) {
        clearGistId();
        showPicker(`× selected gist no longer exists — pick another`, 'err');
        await populateGistList();
      }
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function copyText(text: string, okMsg = '✓ copied') {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(status, okMsg, 'ok');
    } catch {
      setStatus(status, '× clipboard blocked', 'err');
    }
  }

  // ---- lightbox ----
  let lightboxEntry: Entry | null = null;
  let lightboxEditTimer: ReturnType<typeof setTimeout> | null = null;

  function renderLightboxBody() {
    if (!lightboxEntry) return;
    const raw = rawEntryIds.has(lightboxEntry.id);
    lightboxBody.innerHTML = raw
      ? `<pre class="notebook-entry-body">${escapeHtml(lightboxEntry.body)}</pre>`
      : `<div class="notebook-entry-body notebook-entry-body-md">${renderChatMarkdown(lightboxEntry.body)}</div>`;
    lightboxToggle.textContent = raw ? 'MD' : 'Raw';
  }

  function renderEditPreview() {
    const val = lightboxEditTextarea.value.trim();
    lightboxEditPreview.innerHTML = val
      ? `<div class="notebook-entry-body-md">${renderChatMarkdown(val)}</div>`
      : `<div class="notebook-empty" style="padding:20px;text-align:center;font-style:italic;color:var(--text-muted)">// preview appears here</div>`;
  }

  function enterEditMode() {
    if (!lightboxEntry) return;
    lightboxBody.hidden = true;
    lightboxEditor.hidden = false;
    lightboxEditActions.hidden = false;
    lightboxEditBtn.hidden = true;
    lightboxToggle.hidden = true;
    lightboxEditTextarea.value = lightboxEntry.body;
    renderEditPreview();
  }

  function exitEditMode() {
    lightboxBody.hidden = false;
    lightboxEditor.hidden = true;
    lightboxEditActions.hidden = true;
    lightboxEditBtn.hidden = false;
    lightboxToggle.hidden = false;
    if (lightboxEditTimer) {
      clearTimeout(lightboxEditTimer);
      lightboxEditTimer = null;
    }
  }

  async function saveEdit() {
    if (!pat || !gistId || !lightboxEntry) return;
    const newBody = lightboxEditTextarea.value;
    if (!newBody.trim()) {
      lightboxEditStatus.textContent = 'nothing to save.';
      return;
    }
    lightboxSaveBtn.disabled = true;
    lightboxEditStatus.textContent = 'saving…';
    try {
      const updated = await updateComment(pat, gistId, lightboxEntry.id, newBody);
      const idx = entries.findIndex((e) => e.id === updated.id);
      if (idx >= 0) entries[idx] = updated;
      lightboxEntry = updated;
      renderEntries();
      renderLightboxBody();
      exitEditMode();
      lightboxEditStatus.textContent = '';
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lightboxEditStatus.textContent = `× ${msg}`;
      if (/401|403/.test(msg)) {
        clearPat();
        clearGistId();
        entries = [];
        rawEntryIds.clear();
        renderEntries();
        showLocked(`× token rejected — re-enter`, 'err');
        closeLightbox();
      }
    } finally {
      lightboxSaveBtn.disabled = false;
    }
  }

  function openLightbox(entry: Entry) {
    lightboxEntry = entry;
    lightboxEntryId.textContent = `#${entry.id}`;
    lightboxEntryTime.textContent = `${fmtAgo(entry.created_at)} — ${new Date(entry.created_at).toLocaleString()}`;
    exitEditMode();
    renderLightboxBody();
    lightbox.hidden = false;
    onLightboxChange?.(true);
  }

  function closeLightbox() {
    exitEditMode();
    lightbox.hidden = true;
    lightboxEntry = null;
    onLightboxChange?.(false);
  }

  lightboxClose.addEventListener('click', closeLightbox);
  lightboxBackdrop.addEventListener('click', closeLightbox);
  lightboxToggle.addEventListener('click', () => {
    if (!lightboxEntry) return;
    const id = lightboxEntry.id;
    if (rawEntryIds.has(id)) {
      rawEntryIds.delete(id);
    } else {
      rawEntryIds.add(id);
    }
    renderLightboxBody();
    renderEntries();
  });
  lightboxEditBtn.addEventListener('click', enterEditMode);
  lightboxCancelBtn.addEventListener('click', exitEditMode);
  lightboxSaveBtn.addEventListener('click', () => void saveEdit());
  lightboxEditTextarea.addEventListener('input', () => {
    if (lightboxEditTimer) clearTimeout(lightboxEditTimer);
    lightboxEditTimer = setTimeout(renderEditPreview, 200);
  });

  // ---- composer tabs ----
  let composerMode: 'write' | 'preview' = 'write';
  let previewTimer: ReturnType<typeof setTimeout> | null = null;

  function setComposerMode(mode: 'write' | 'preview') {
    composerMode = mode;
    composerTabWrite.classList.toggle('active', mode === 'write');
    composerTabPreview.classList.toggle('active', mode === 'preview');
    composer.hidden = mode !== 'write';
    composerPreview.hidden = mode !== 'preview';
    if (mode === 'preview') {
      composerPreview.innerHTML = composer.value.trim()
        ? `<div class="notebook-entry-body-md">${renderChatMarkdown(composer.value)}</div>`
        : `<div class="notebook-empty">// nothing to preview yet</div>`;
    }
  }

  composerTabWrite.addEventListener('click', () => setComposerMode('write'));
  composerTabPreview.addEventListener('click', () => setComposerMode('preview'));

  composer.addEventListener('input', () => {
    if (composerMode !== 'preview') return;
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      composerPreview.innerHTML = composer.value.trim()
        ? `<div class="notebook-entry-body-md">${renderChatMarkdown(composer.value)}</div>`
        : `<div class="notebook-empty">// nothing to preview yet</div>`;
    }, 200);
  });

  // ---- wire-up ----
  closeBtn.addEventListener('click', () => modal.classList.remove('open'));

  patSaveBtn.addEventListener('click', () => {
    const v = patInput.value.trim();
    if (!v) {
      setStatus(lockStatus, 'paste a token first', 'err');
      return;
    }
    patInput.value = '';
    void authAndAdvance(v, true);
  });
  patInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      patSaveBtn.click();
    }
  });

  useBtn.addEventListener('click', async () => {
    const id = gistSelect.value;
    if (!id) return;
    gistId = id;
    persistGistId(id);
    showAuthed();
    await loadEntries();
  });

  newBtn.addEventListener('click', async () => {
    if (!pat) return;
    setStatus(pickStatus, 'creating gist…');
    try {
      const g = await createGist(pat, DEFAULT_GIST_FILENAME, DEFAULT_GIST_DESCRIPTION);
      gistId = g.id;
      persistGistId(g.id);
      setStatus(pickStatus, `✓ created`, 'ok');
      showAuthed();
      await loadEntries();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(pickStatus, `× ${msg}`, 'err');
    }
  });

  backBtn.addEventListener('click', () => {
    clearPat();
    clearGistId();
    entries = [];
    rawEntryIds.clear();
    renderEntries();
    showLocked('PAT cleared.', 'ok');
  });

  switchBtn.addEventListener('click', async () => {
    clearGistId();
    entries = [];
    rawEntryIds.clear();
    renderEntries();
    showPicker();
    await populateGistList();
  });

  reloadBtn.addEventListener('click', () => void loadEntries());

  copyAllBtn.addEventListener('click', () => {
    if (entries.length === 0) {
      setStatus(status, 'nothing to copy', 'err');
      return;
    }
    const joined = entries.map((e) => e.body).join('\n\n---\n\n');
    void copyText(joined, `✓ copied ${entries.length} entries`);
  });

  entriesEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const card = target.closest<HTMLElement>('.notebook-entry');
    if (!card) return;
    const id = Number(card.dataset.id);

    if (target.classList.contains('notebook-entry-toggle')) {
      if (rawEntryIds.has(id)) {
        rawEntryIds.delete(id);
      } else {
        rawEntryIds.add(id);
      }
      renderEntries();
      return;
    }

    if (target.classList.contains('notebook-entry-copy')) {
      const entry = entries.find((x) => x.id === id);
      if (!entry) return;
      void copyText(entry.body, `✓ copied #${id}`);
      return;
    }

    if (target.classList.contains('notebook-entry-expand')) {
      const entry = entries.find((x) => x.id === id);
      if (!entry) return;
      openLightbox(entry);
      return;
    }
  });

  pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        setStatus(status, 'clipboard empty', 'err');
        return;
      }
      composer.value = composer.value
        ? `${composer.value}\n${text}`
        : text;
      composer.focus();
      setStatus(status, '✓ pasted', 'ok');
    } catch {
      setStatus(status, '× clipboard blocked', 'err');
    }
  });

  clearBtn.addEventListener('click', () => {
    if (composer.value && !window.confirm('Clear the draft?')) return;
    composer.value = '';
    composer.focus();
  });

  saveBtn.addEventListener('click', () => void saveEntry());

  forgetBtn.addEventListener('click', () => {
    clearPat();
    clearGistId();
    entries = [];
    rawEntryIds.clear();
    renderEntries();
    showLocked('token removed from this device.', 'ok');
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('open');
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.shiftKey) return;
    if (!lightbox.hidden) {
      e.preventDefault();
      closeLightbox();
      return;
    }
    if (modal.classList.contains('open')) {
      e.preventDefault();
      modal.classList.remove('open');
    }
  });

  // ---- open hook from the scene ----
  scene.onCellClickLeft((cellId) => {
    if (cellId !== 119) return;
    if (modal.classList.contains('open')) return;
    modal.classList.add('open');

    const storedPat = pat ?? loadStoredPat();
    if (storedPat) {
      void authAndAdvance(storedPat, false);
    } else {
      showLocked();
    }
  });
}
