// DeepSeek chat modal — opens when armed cell 118 is clicked. Locked
// behind a DeepSeek API key (paste-once per device). After unlock, two
// panes: parameter sidebar on the left, transcript + composer on the
// right. Streaming responses, Stop button aborts mid-stream.
//
// The key never leaves the browser — fetches go straight to
// api.deepseek.com from the user's machine.

import 'katex/dist/katex.min.css';
import type { Scene120Cell } from '../scene/Scene120Cell';
import type { CinemaMode } from './CinemaMode';
import { renderChatMarkdown } from '../lib/chatMarkdown';
import {
  ChatMessage,
  ChatParams,
  DEEPSEEK_API_BASE,
  DEEPSEEK_KEY_STORAGE_KEY,
  DEEPSEEK_MODELS,
  DEFAULT_MAX_TOKENS,
  DEFAULT_MODEL,
  DEFAULT_REASONING,
  DEFAULT_TEMPERATURE,
  DEFAULT_THINKING,
  DeepSeekUsage,
  estimateMmr,
  estimateTokens,
  heatLevel,
  mmrCurveFor,
} from '../config/deepseek';
import {
  CHAT_GIST_ID_KEY,
  CHAT_GIST_PAT_STORAGE_KEY,
  CHAT_TRANSCRIPT_HEIGHT_KEY,
  DEFAULT_GIST_DESCRIPTION,
  DEFAULT_GIST_FILENAME,
} from '../config/gist';
import {
  createGist,
  fetchAllComments,
  listMyGists,
  postComment,
  probePat,
  type GistSummary,
} from '../lib/gist';

const TARGET_CELL = 118;
const COMPLETIONS_URL = `${DEEPSEEK_API_BASE}/chat/completions`;
const TRANSCRIPT_MIN_PX = 160;
const COMPOSER_MIN_PX = 140;
const IDLE_MS = 480_000;

// Note: hiding via the existing `body.cinema #chat-modal { display: none }`
// rule is intentional — the JS module keeps every piece of state
// (messages, key, gistPat, sidebar params, in-flight stream, textarea
// values, scroll position) referenced by closure, and `display: none`
// doesn't drop those. Don't replace this with element removal.
const ACTIVITY_EVENTS = [
  'pointermove',
  'pointerdown',
  'keydown',
  'wheel',
  'touchstart',
] as const;

export function mountChatModal(
  scene: Scene120Cell,
  host: HTMLElement,
  cinema: CinemaMode,
): void {
  const modal = document.createElement('div');
  modal.id = 'chat-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'chat-modal-title');
  modal.innerHTML = `
    <div class="panel glass scanlines">
      <span class="cyber-corner cyber-corner-tl">┌</span>
      <span class="cyber-corner cyber-corner-tr">┐</span>
      <span class="cyber-corner cyber-corner-bl">└</span>
      <span class="cyber-corner cyber-corner-br">┘</span>
      <div class="chat-header">
        <div class="chat-title-row">
          <h2 id="chat-modal-title">// 120-CELL · DEEPSEEK CHAT</h2>
          <span class="chat-model-badge"></span>
          <span class="chat-status-pill" aria-hidden="true">
            <span class="chat-status-dot"></span>
            STREAM · ONLINE
          </span>
          <span class="chat-stat-pill chat-stat-in"
                title="Total input tokens this session">
            IN <output>0</output>
          </span>
          <span class="chat-stat-pill chat-stat-last"
                title="Input tokens sent on the previous request">
            LAST <output>0</output>
          </span>
          <span class="chat-stat-pill chat-stat-out"
                title="Total output tokens this session">
            OUT <output>0</output>
          </span>
          <span class="chat-stat-pill chat-stat-live"
                title="Tokens that will be sent on the next request (history + composer)">
            LIVE <output>0</output>
          </span>
          <span class="chat-stat-pill chat-stat-mmr"
                title="Estimated MMR-8-needle for this prompt size">
            MMR <output>—</output>
          </span>
        </div>
        <button class="close" type="button" aria-label="Close">×</button>
      </div>

      <!-- LOCKED -->
      <section class="chat-lock">
        <p class="chat-lock-title">⌬ ACCESS REQUIRED</p>
        <p class="chat-lock-hint">
          Paste your DeepSeek API key. It will be probed against
          <code>${DEEPSEEK_API_BASE}</code> and stored only on this device.
        </p>
        <div class="chat-auth-row">
          <input type="password" class="chat-key-input"
                 autocomplete="off" spellcheck="false"
                 placeholder="sk-… or your DeepSeek key" />
          <button class="chat-key-save neon-btn primary" type="button">
            Unlock
          </button>
        </div>
        <p class="chat-lock-status" aria-live="polite"></p>
      </section>

      <!-- AUTHED -->
      <section class="chat-body" hidden>
        <aside class="chat-sidebar">
          <div class="chat-side-row">
            <label>Model</label>
            <select class="chat-model"></select>
          </div>
          <div class="chat-side-row">
            <label>Temperature</label>
            <input type="range" class="chat-temp" min="0" max="2" step="0.05" />
            <output class="chat-temp-out"></output>
          </div>
          <div class="chat-side-row">
            <label>Max tokens</label>
            <input type="range" class="chat-maxtok" min="256" max="384000" step="1024" />
            <output class="chat-maxtok-out"></output>
          </div>
          <div class="chat-side-row chat-v4-only">
            <label>Reasoning</label>
            <select class="chat-reason">
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
          </div>
          <div class="chat-side-row chat-v4-only">
            <label>
              <input type="checkbox" class="chat-thinking" />
              Thinking on
            </label>
          </div>
          <div class="chat-side-col">
            <label>System prompt</label>
            <textarea class="chat-system" rows="3"
                      placeholder="// optional system prompt"></textarea>
          </div>
          <div class="chat-side-actions">
            <button class="neon-btn chat-clear" type="button">⌫ Clear convo</button>
            <button class="neon-btn chat-forget" type="button">forget key</button>
          </div>

          <div class="chat-file-upload">
            <label>Upload .txt → input</label>
            <input type="file" class="chat-file-input" hidden
                   accept=".txt,.md,.json,.csv,.log,.yml,.yaml,.xml,.html,.css,.js,.ts,.py,.sh" />
            <button class="chat-file-btn" type="button">Choose file…</button>
            <p class="chat-file-status"></p>
          </div>

          <div class="chat-side-actions" style="margin-top:0">
            <button class="neon-btn ghost chat-copy-all" type="button">Copy entire chat</button>
          </div>

          <details class="chat-gist">
            <summary>⌬ Gist integration</summary>
            <div class="chat-gist-lock">
              <p class="chat-gist-hint">
                Separate GitHub PAT (gist scope) for chat. Lets you load
                existing comments into the prompt or save replies as new
                comments.
              </p>
              <div class="chat-gist-auth-row">
                <input type="password" class="chat-gist-pat"
                       autocomplete="off" spellcheck="false"
                       placeholder="ghp_…" />
                <button class="neon-btn chat-gist-unlock primary" type="button">
                  Activate
                </button>
              </div>
              <p class="chat-gist-status" aria-live="polite"></p>
            </div>
            <div class="chat-gist-pick" hidden>
              <p class="chat-gist-hint">Pick a gist for chat or create one.</p>
              <select class="chat-gist-select"></select>
              <div class="chat-gist-pick-actions">
                <button class="neon-btn chat-gist-use primary" type="button">
                  Use selected
                </button>
                <button class="neon-btn chat-gist-new" type="button">
                  + Create new
                </button>
              </div>
              <p class="chat-gist-pick-status" aria-live="polite"></p>
            </div>
            <div class="chat-gist-active" hidden>
              <p class="chat-gist-user"></p>
              <div class="chat-gist-actions">
                <button class="neon-btn chat-load-all" type="button">
                  Load all → input
                </button>
                <button class="neon-btn chat-load-last" type="button">
                  Load latest → input
                </button>
              </div>
              <div class="chat-gist-active-foot">
                <button class="neon-btn ghost chat-gist-switch" type="button">
                  ⇄ switch gist
                </button>
                <button class="neon-btn ghost chat-gist-forget" type="button">
                  forget gist token
                </button>
              </div>
            </div>
          </details>
        </aside>

        <main class="chat-main">
          <div class="chat-tabs" role="tablist">
            <button class="chat-tab active" type="button" role="tab"
                    data-tab="chat" aria-selected="true">Chat</button>
            <button class="chat-tab" type="button" role="tab"
                    data-tab="logs" aria-selected="false">
              Backend Logs<span class="chat-tab-badge" hidden>0</span>
            </button>
            <button class="chat-tab" type="button" role="tab"
                    data-tab="article" aria-selected="false">Load Article</button>
          </div>
          <div class="chat-transcript" aria-live="polite"></div>
          <div class="chat-logs" hidden>
            <div class="chat-logs-toolbar">
              <button class="neon-btn ghost chat-logs-clear" type="button">Clear</button>
              <button class="neon-btn ghost chat-logs-copy" type="button">Copy</button>
              <label class="chat-logs-autoscroll">
                <input type="checkbox" class="chat-logs-autoscroll-cb" checked>
                <span>auto-scroll</span>
              </label>
              <span class="chat-logs-spacer"></span>
              <span class="chat-logs-filters">
                <button class="chat-logs-chip active" type="button" data-level="info">info</button>
                <button class="chat-logs-chip active" type="button" data-level="warn">warn</button>
                <button class="chat-logs-chip active" type="button" data-level="err">err</button>
                <button class="chat-logs-chip active" type="button" data-level="raw">raw</button>
              </span>
            </div>
            <div class="chat-logs-body" aria-live="polite"></div>
          </div>
          <div class="chat-transcript-resizer" role="separator"
               aria-label="Resize transcript" aria-hidden="false"></div>
          <div class="chat-composer">
            <textarea class="chat-input" spellcheck="false"
                      placeholder="// type or paste — Ctrl+Enter to send"></textarea>
            <button class="chat-input-copy" type="button" title="Copy input to clipboard">Copy</button>
            <div class="chat-actions">
              <button class="neon-btn chat-send primary" type="button">⏎ Send</button>
              <button class="neon-btn chat-stop" type="button" hidden>■ Stop</button>
              <button class="neon-btn chat-continue" type="button" hidden title="Resume after truncation">↪ Continue</button>
            </div>
          </div>
          <p class="chat-status" aria-live="polite"></p>
        </main>
      </section>
    </div>
  `;
  host.appendChild(modal);

  const $ = <T extends HTMLElement>(sel: string): T => modal.querySelector<T>(sel)!;
  const closeBtn = $<HTMLButtonElement>('.close');
  const lockSection = $<HTMLElement>('.chat-lock');
  const bodySection = $<HTMLElement>('.chat-body');
  const lockStatus = $<HTMLElement>('.chat-lock-status');
  const keyInput = $<HTMLInputElement>('.chat-key-input');
  const keySaveBtn = $<HTMLButtonElement>('.chat-key-save');
  const modelBadge = $<HTMLSpanElement>('.chat-model-badge');
  const modelSel = $<HTMLSelectElement>('.chat-model');
  const tempInput = $<HTMLInputElement>('.chat-temp');
  const tempOut = $<HTMLOutputElement>('.chat-temp-out');
  const maxTokInput = $<HTMLInputElement>('.chat-maxtok');
  const maxTokOut = $<HTMLOutputElement>('.chat-maxtok-out');
  const reasonSel = $<HTMLSelectElement>('.chat-reason');
  const thinkingChk = $<HTMLInputElement>('.chat-thinking');
  const systemTa = $<HTMLTextAreaElement>('.chat-system');
  const clearBtn = $<HTMLButtonElement>('.chat-clear');
  const forgetBtn = $<HTMLButtonElement>('.chat-forget');
  const transcriptEl = $<HTMLDivElement>('.chat-transcript');
  const transcriptResizer = $<HTMLDivElement>('.chat-transcript-resizer');
  const composerEl = $<HTMLDivElement>('.chat-composer');
  const inputTa = $<HTMLTextAreaElement>('.chat-input');
  const sendBtn = $<HTMLButtonElement>('.chat-send');
  const stopBtn = $<HTMLButtonElement>('.chat-stop');
  const continueBtn = $<HTMLButtonElement>('.chat-continue');
  const statusEl = $<HTMLElement>('.chat-status');
  const inPill   = $<HTMLOutputElement>('.chat-stat-in output');
  const lastPill = $<HTMLOutputElement>('.chat-stat-last output');
  const outPill  = $<HTMLOutputElement>('.chat-stat-out output');
  const livePill = $<HTMLOutputElement>('.chat-stat-live output');
  const mmrPill  = $<HTMLOutputElement>('.chat-stat-mmr output');
  const lastPillBox = $<HTMLElement>('.chat-stat-last');
  const inputCopyBtn = $<HTMLButtonElement>('.chat-input-copy');

  // Backend Logs tab
  const tabBtns = Array.from(modal.querySelectorAll<HTMLButtonElement>('.chat-tab'));
  const tabBadgeEl = $<HTMLSpanElement>('.chat-tab[data-tab="logs"] .chat-tab-badge');
  const logsPaneEl = $<HTMLDivElement>('.chat-logs');
  const logsBodyEl = $<HTMLDivElement>('.chat-logs-body');
  const logsClearBtn = $<HTMLButtonElement>('.chat-logs-clear');
  const logsCopyBtn = $<HTMLButtonElement>('.chat-logs-copy');
  const logsAutoscrollCb = $<HTMLInputElement>('.chat-logs-autoscroll-cb');
  const logsChips = Array.from(modal.querySelectorAll<HTMLButtonElement>('.chat-logs-chip'));

  // Gist sub-panel
  const gistDetails = $<HTMLDetailsElement>('.chat-gist');
  const gistLock = $<HTMLDivElement>('.chat-gist-lock');
  const gistPick = $<HTMLDivElement>('.chat-gist-pick');
  const gistActive = $<HTMLDivElement>('.chat-gist-active');
  const gistPatInput = $<HTMLInputElement>('.chat-gist-pat');
  const gistUnlockBtn = $<HTMLButtonElement>('.chat-gist-unlock');
  const gistStatus = $<HTMLElement>('.chat-gist-status');
  const gistPickStatus = $<HTMLElement>('.chat-gist-pick-status');
  const gistSelect = $<HTMLSelectElement>('.chat-gist-select');
  const gistUseBtn = $<HTMLButtonElement>('.chat-gist-use');
  const gistNewBtn = $<HTMLButtonElement>('.chat-gist-new');
  const gistUserEl = $<HTMLElement>('.chat-gist-user');
  const loadAllBtn = $<HTMLButtonElement>('.chat-load-all');
  const loadLastBtn = $<HTMLButtonElement>('.chat-load-last');
  const gistSwitchBtn = $<HTMLButtonElement>('.chat-gist-switch');
  const gistForgetBtn = $<HTMLButtonElement>('.chat-gist-forget');

  // File upload
  const fileInput = $<HTMLInputElement>('.chat-file-input');
  const fileBtn = $<HTMLButtonElement>('.chat-file-btn');
  const fileStatus = $<HTMLElement>('.chat-file-status');

  // Copy all chat
  const copyAllBtn = $<HTMLButtonElement>('.chat-copy-all');

  // Heat warning banner (created dynamically)
  const heatWarn = document.createElement('div');
  heatWarn.className = 'chat-heat-warn';
  heatWarn.innerHTML =
    '<strong>⚠ High token load</strong>At this prompt size the model may lose accuracy and hallucinate. Consider clearing the conversation (⌫ Clear convo) and starting fresh.';
  // Insert after the file-upload section in sidebar
  const fileUploadEl = $<HTMLElement>('.chat-file-upload');
  fileUploadEl.after(heatWarn);

  // Populate model dropdown.
  modelSel.innerHTML = DEEPSEEK_MODELS.map(
    (m) => `<option value="${m.id}">${m.label}</option>`,
  ).join('');

  // ----- state -----
  let key: string | null = null;
  let gistPat: string | null = null;
  let gistId: string | null = null;
  let gistLogin: string | null = null;
  const messages: ChatMessage[] = [];
  let abortCtrl: AbortController | null = null;
  // Cumulative session counts. Truth comes from the API's `usage`
  // object; the live composer estimate is added on top per keystroke.
  const sessionUsage = { input: 0, output: 0 };
  // Prompt tokens reported by the API on the most recent successful turn —
  // shown verbatim in the LAST pill so the user sees exactly what was sent.
  let lastPromptTokens = 0;
  // Calibration scale for the rule-of-thumb char/4 estimator. After each
  // turn we set this so estimateTokens(transcript) ≈ usage.prompt_tokens,
  // which keeps LIVE accurate without re-implementing the tokenizer.
  let tokenScale = 1;
  // Saved scene spin rate while chat is open (restored on close).
  let prevAngleZWRate = 0;
  const params: ChatParams = {
    model: DEFAULT_MODEL,
    temperature: DEFAULT_TEMPERATURE,
    maxTokens: DEFAULT_MAX_TOKENS,
    reasoningEffort: DEFAULT_REASONING,
    thinking: DEFAULT_THINKING,
    systemPrompt: '',
  };

  // Init defaults in the UI.
  modelSel.value = params.model;
  tempInput.value = String(params.temperature);
  tempOut.textContent = params.temperature.toFixed(2);
  maxTokInput.value = String(params.maxTokens);
  maxTokOut.textContent = String(params.maxTokens);
  reasonSel.value = params.reasoningEffort;
  thinkingChk.checked = params.thinking;
  modelBadge.textContent = params.model;

  // Slider's `max` follows the selected model's documented output ceiling.
  // On model switch we re-cap and clamp the current value down if needed.
  const updateMaxTokensRange = () => {
    const m = DEEPSEEK_MODELS.find((x) => x.id === params.model);
    const cap = m?.maxOutput ?? 8192;
    maxTokInput.max = String(cap);
    if (params.maxTokens > cap) {
      params.maxTokens = cap;
      maxTokInput.value = String(cap);
      maxTokOut.textContent = String(cap);
    }
  };
  updateMaxTokensRange();

  // ----- transcript resizer (two-panel: transcript + composer split) -----
  const mainEl = transcriptEl.parentElement!;
  const tabsEl = mainEl.querySelector<HTMLElement>('.chat-tabs')!;
  const chatStatusEl = mainEl.querySelector<HTMLElement>('.chat-status')!;

  const applyTranscriptHeight = (px: number) => {
    const mainH = mainEl.clientHeight;
    const tabsH = tabsEl.getBoundingClientRect().height;
    const resizerH = transcriptResizer.getBoundingClientRect().height;
    const statusH = chatStatusEl.getBoundingClientRect().height;
    const style = getComputedStyle(mainEl);
    const padTop = parseFloat(style.paddingTop) || 0;
    const padBottom = parseFloat(style.paddingBottom) || 0;
    const rowGap = parseFloat(style.rowGap) || 0;
    const gapCount = 4; // tabs, transcript, resizer, composer, status
    const totalOverhead = tabsH + resizerH + statusH + padTop + padBottom + rowGap * gapCount;
    const available = mainH - totalOverhead;
    const maxTranscript = Math.max(TRANSCRIPT_MIN_PX, available - COMPOSER_MIN_PX);
    const clamped = Math.max(TRANSCRIPT_MIN_PX, Math.min(maxTranscript, px));
    transcriptEl.style.flex = '0 0 auto';
    transcriptEl.style.height = `${clamped}px`;
    const remaining = available - clamped;
    composerEl.style.flex = '0 0 auto';
    composerEl.style.height = `${Math.max(COMPOSER_MIN_PX, remaining)}px`;
  };

  const restoreTranscriptHeight = () => {
    try {
      const v = localStorage.getItem(CHAT_TRANSCRIPT_HEIGHT_KEY);
      if (!v) return;
      const px = Number(v);
      if (Number.isFinite(px) && px >= TRANSCRIPT_MIN_PX) {
        applyTranscriptHeight(px);
      }
    } catch { /* ignore */ }
  };
  const persistTranscriptHeight = (px: number) => {
    try { localStorage.setItem(CHAT_TRANSCRIPT_HEIGHT_KEY, String(px)); } catch { /* ignore */ }
  };
  transcriptResizer.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    transcriptResizer.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startH = transcriptEl.getBoundingClientRect().height;
    const onMove = (ev: PointerEvent) => {
      const next = startH + (ev.clientY - startY);
      applyTranscriptHeight(next);
    };
    const onUp = (ev: PointerEvent) => {
      transcriptResizer.releasePointerCapture(ev.pointerId);
      transcriptResizer.removeEventListener('pointermove', onMove);
      transcriptResizer.removeEventListener('pointerup', onUp);
      transcriptResizer.removeEventListener('pointercancel', onUp);
      const finalH = transcriptEl.getBoundingClientRect().height;
      persistTranscriptHeight(Math.round(finalH));
    };
    transcriptResizer.addEventListener('pointermove', onMove);
    transcriptResizer.addEventListener('pointerup', onUp);
    transcriptResizer.addEventListener('pointercancel', onUp);
  });

  const setStatus = (
    node: HTMLElement,
    msg: string,
    kind: 'idle' | 'ok' | 'err' = 'idle',
  ) => {
    node.textContent = msg;
    node.dataset.kind = kind;
  };

  // ----- Backend Logs -----
  // Append-only structured log of every API event for the active session,
  // surfaced in the Logs tab so the user can see *why* a response stopped.
  type LogLevel = 'info' | 'warn' | 'err' | 'raw';
  interface LogEntry {
    t: number;          // ms since modal mount
    level: LogLevel;
    msg: string;
    data?: unknown;
  }
  const LOG_CAP = 500;
  const logs: LogEntry[] = [];
  const logsMountedAt = performance.now();
  let activeTab: 'chat' | 'logs' | 'article' = 'chat';
  let unreadWarnErr = 0;
  const articleMsgIndices = new Set<number>();

  const fmtTime = (ms: number): string => {
    const s = ms / 1000;
    return s < 10 ? s.toFixed(2) + 's'
      : s < 100 ? s.toFixed(1) + 's'
      : Math.round(s) + 's';
  };

  const renderLogEntry = (e: LogEntry): HTMLElement => {
    const node = document.createElement('article');
    node.className = `chat-log chat-log-level-${e.level}`;
    node.dataset.level = e.level;
    const hasData = e.data !== undefined;
    const dataStr = hasData ? JSON.stringify(e.data, null, 2) : '';
    const summary = hasData
      ? JSON.stringify(e.data).slice(0, 140)
      : '';
    node.innerHTML = `
      <span class="chat-log-time">${fmtTime(e.t)}</span>
      <span class="chat-log-level">${e.level}</span>
      <span class="chat-log-msg">${escapeHtml(e.msg)}</span>
      ${hasData
        ? `<details class="chat-log-data"><summary>${escapeHtml(summary)}</summary><pre>${escapeHtml(dataStr)}</pre></details>`
        : ''}
    `;
    return node;
  };

  const updateBadge = () => {
    if (unreadWarnErr <= 0) {
      tabBadgeEl.hidden = true;
      tabBadgeEl.textContent = '0';
    } else {
      tabBadgeEl.hidden = false;
      tabBadgeEl.textContent = String(unreadWarnErr);
    }
  };

  const logEvent = (level: LogLevel, msg: string, data?: unknown): void => {
    const entry: LogEntry = {
      t: performance.now() - logsMountedAt,
      level,
      msg,
      data,
    };
    logs.push(entry);
    if (logs.length > LOG_CAP) {
      // FIFO eviction: drop oldest entry from both array and DOM.
      logs.shift();
      const first = logsBodyEl.firstElementChild;
      if (first) first.remove();
    }
    logsBodyEl.appendChild(renderLogEntry(entry));
    if (logsAutoscrollCb.checked) {
      logsBodyEl.scrollTop = logsBodyEl.scrollHeight;
    }
    // Mirror to console so devtools users get pipeable output.
    const tag = `[chat ${msg}]`;
    if (level === 'err') console.error(tag, data ?? '');
    else if (level === 'warn') console.warn(tag, data ?? '');
    else console.log(tag, data ?? '');
    if ((level === 'warn' || level === 'err') && activeTab !== 'logs') {
      unreadWarnErr += 1;
      updateBadge();
    }
  };

  const setTab = (tab: 'chat' | 'logs' | 'article'): void => {
    activeTab = tab;
    tabBtns.forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    const showChat = tab === 'chat' || tab === 'article';
    transcriptEl.hidden = !showChat;
    transcriptResizer.style.display = showChat ? '' : 'none';
    logsPaneEl.hidden = showChat;
    if (tab === 'logs') {
      unreadWarnErr = 0;
      updateBadge();
      if (logsAutoscrollCb.checked) {
        logsBodyEl.scrollTop = logsBodyEl.scrollHeight;
      }
    }
  };

  tabBtns.forEach((b) => {
    b.addEventListener('click', () => {
      const tab = b.dataset.tab as 'chat' | 'logs' | 'article';
      setTab(tab);
    });
  });

  logsClearBtn.addEventListener('click', () => {
    logs.length = 0;
    logsBodyEl.innerHTML = '';
  });
  logsCopyBtn.addEventListener('click', () => {
    const txt = logs
      .map((e) => `${fmtTime(e.t).padStart(7)} ${e.level.padEnd(4)} ${e.msg}${e.data !== undefined ? ' ' + JSON.stringify(e.data) : ''}`)
      .join('\n');
    void navigator.clipboard.writeText(txt).catch(() => { /* ignore */ });
  });
  logsChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      const lvl = chip.dataset.level || '';
      const enabled = chip.classList.toggle('active');
      if (enabled) {
        delete logsBodyEl.dataset[`mute${lvl[0].toUpperCase()}${lvl.slice(1)}`];
      } else {
        logsBodyEl.dataset[`mute${lvl[0].toUpperCase()}${lvl.slice(1)}`] = '1';
      }
    });
  });

  // Heuristic post-mortem after each request — points the user at the
  // most likely root cause when responses stop short.
  const diagnose = (
    finishReason: string | null,
    usage: DeepSeekUsage | null,
    finalChars: number,
    clampedMaxTokens: number,
    lastUserMsg: string,
  ): void => {
    if (finishReason === 'length' && usage) {
      const visibleTokens = finalChars / 4;
      const burnedHidden = usage.completion_tokens >= clampedMaxTokens * 0.95
        && visibleTokens < usage.completion_tokens * 0.5;
      if (burnedHidden) {
        logEvent('info', 'diagnosis', {
          message:
            `Reasoning consumed ${usage.completion_tokens}/${clampedMaxTokens} tokens but only emitted ${finalChars} visible chars (~${Math.round(visibleTokens)} tokens). The reasoner is using its budget on hidden chain-of-thought. Try thinking=disabled or switch to deepseek-v4-pro with a higher max_tokens.`,
          usage,
          clampedMaxTokens,
          finalChars,
        });
        return;
      }
      logEvent('info', 'diagnosis', {
        message:
          `Hit max_tokens=${clampedMaxTokens}. Click Continue to resume, or raise the slider.`,
        usage,
      });
      return;
    }
    if (finishReason === 'stop' && usage) {
      const longPrompt = /\b(\d+\s*(words?|tokens?)|essay|long|detailed|exhaustive)\b/i
        .test(lastUserMsg);
      if (finalChars < 200 && longPrompt) {
        logEvent('info', 'diagnosis', {
          message:
            `Model chose to stop early (${finalChars} chars) despite a long-answer prompt. Check the system prompt for instructions limiting length, or try a different model.`,
          usage,
        });
        return;
      }
      if (usage.completion_tokens < 100) {
        logEvent('info', 'diagnosis', {
          message:
            `Server reported clean stop after ${usage.completion_tokens} completion tokens. The model decided this was complete. Refine the prompt or system message if you wanted more.`,
          usage,
        });
        return;
      }
    }
  };

  const fmtTok = (n: number): string =>
    n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M`
  : n >= 10_000   ? `${Math.round(n / 1_000)}k`
  : n >= 1_000    ? `${(n / 1_000).toFixed(1)}k`
  : String(n);

  const estimateTokensCalibrated = (s: string): number =>
    Math.ceil(estimateTokens(s) * tokenScale);

  // Live estimate of what the next request will send: system prompt +
  // the entire current transcript. We never short-circuit to a cached
  // total: the API's `total_tokens` includes completion bytes from the
  // *previous* response, which would inflate this number incorrectly.
  const transcriptTokenEstimate = (): number => {
    let n = params.systemPrompt ? estimateTokensCalibrated(params.systemPrompt) : 0;
    for (const m of messages) n += estimateTokensCalibrated(m.content);
    return n;
  };

  const updateMetrics = () => {
    const composerTokens = estimateTokensCalibrated(inputTa.value);
    const live = transcriptTokenEstimate() + composerTokens;
    inPill.textContent   = fmtTok(sessionUsage.input);
    lastPill.textContent = fmtTok(lastPromptTokens);
    outPill.textContent  = fmtTok(sessionUsage.output);
    livePill.textContent = fmtTok(live);
    const curve = mmrCurveFor(params.model);
    mmrPill.textContent = curve ? estimateMmr(curve, live).toFixed(2) : '—';
    const heat = heatLevel(live);
    modal.style.setProperty('--chat-heat', heat.toFixed(3));
    const bucket =
      heat < 0.125 ? 0
    : heat < 0.25  ? 1
    : heat < 0.5   ? 2
    : heat < 0.75  ? 3
    : 4;
    modal.dataset.heat = String(bucket);

    // Header hue: interpolate blue (220°) → red (0°) from 0 to 256k tokens.
    // Beyond 256k (heat >= 0.25) it stays at red.
    const headerHue = 220 * (1 - Math.min(heat / 0.25, 1));
    modal.style.setProperty('--chat-header-hue', headerHue.toFixed(1));

    // Show heat warning banner in sidebar when at/above 256k tokens.
    if (heat >= 0.25) {
      heatWarn.classList.add('visible');
    } else {
      heatWarn.classList.remove('visible');
    }
  };

  const isV4 = (modelId: string): boolean =>
    DEEPSEEK_MODELS.find((m) => m.id === modelId)?.v4 ?? false;

  const refreshV4Visibility = () => {
    const v4 = isV4(params.model);
    modal.querySelectorAll<HTMLElement>('.chat-v4-only').forEach((el) => {
      el.style.display = v4 ? '' : 'none';
    });
  };
  refreshV4Visibility();

  // ----- key storage -----
  const loadStoredKey = (): string | null => {
    try { return localStorage.getItem(DEEPSEEK_KEY_STORAGE_KEY); } catch { return null; }
  };
  const persistKey = (k: string) => {
    try { localStorage.setItem(DEEPSEEK_KEY_STORAGE_KEY, k); } catch { /* ignore */ }
  };
  const clearKey = () => {
    key = null;
    try { localStorage.removeItem(DEEPSEEK_KEY_STORAGE_KEY); } catch { /* ignore */ }
  };

  // ----- gist key + gist-id storage (separate from notebook PAT) -----
  const loadStoredGistPat = (): string | null => {
    try { return localStorage.getItem(CHAT_GIST_PAT_STORAGE_KEY); } catch { return null; }
  };
  const persistGistPat = (k: string) => {
    try { localStorage.setItem(CHAT_GIST_PAT_STORAGE_KEY, k); } catch { /* ignore */ }
  };
  const clearGistPat = () => {
    gistPat = null;
    try { localStorage.removeItem(CHAT_GIST_PAT_STORAGE_KEY); } catch { /* ignore */ }
  };
  const loadStoredGistId = (): string | null => {
    try { return localStorage.getItem(CHAT_GIST_ID_KEY); } catch { return null; }
  };
  const persistGistId = (id: string) => {
    try { localStorage.setItem(CHAT_GIST_ID_KEY, id); } catch { /* ignore */ }
  };
  const clearGistId = () => {
    gistId = null;
    try { localStorage.removeItem(CHAT_GIST_ID_KEY); } catch { /* ignore */ }
  };

  const showGistLocked = (msg = '', kind: 'idle' | 'ok' | 'err' = 'idle') => {
    gistLock.hidden = false;
    gistPick.hidden = true;
    gistActive.hidden = true;
    setStatus(gistStatus, msg, kind);
    modal.classList.remove('chat-modal--gist-on');
  };
  const showGistPicker = (msg = '', kind: 'idle' | 'ok' | 'err' = 'idle') => {
    gistLock.hidden = true;
    gistPick.hidden = false;
    gistActive.hidden = true;
    setStatus(gistPickStatus, msg, kind);
    modal.classList.remove('chat-modal--gist-on');
  };
  const showGistActive = (login: string) => {
    gistLock.hidden = true;
    gistPick.hidden = true;
    gistActive.hidden = false;
    gistUserEl.textContent = `@${login}`;
    modal.classList.add('chat-modal--gist-on');
    renderAll();   // re-render so assistant bubbles get save buttons
  };

  // Map a gist's primary filename + relative timestamp into one option.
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
  const gistOptionLabel = (g: GistSummary): string => {
    const filename = Object.keys(g.files).sort()[0] ?? '(no files)';
    return `${filename} · ${fmtAgo(g.updated_at)}`;
  };

  async function populateGistList() {
    if (!gistPat) return;
    setStatus(gistPickStatus, 'loading your gists…');
    try {
      const all = await listMyGists(gistPat);
      gistSelect.innerHTML = all
        .map((g) => `<option value="${g.id}">${escapeHtml(gistOptionLabel(g))}</option>`)
        .join('');
      if (all.length === 0) {
        gistSelect.innerHTML = `<option value="">(no gists — create one →)</option>`;
        gistSelect.disabled = true;
        gistUseBtn.disabled = true;
      } else {
        gistSelect.disabled = false;
        gistUseBtn.disabled = false;
      }
      setStatus(gistPickStatus, '', 'idle');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/401|403/.test(msg)) {
        clearGistPat();
        clearGistId();
        showGistLocked(`× token rejected — re-enter`, 'err');
        return;
      }
      setStatus(gistPickStatus, `× ${msg}`, 'err');
    }
  }

  // ----- view switches -----
  const showLocked = (msg = '', kind: 'idle' | 'ok' | 'err' = 'idle') => {
    bodySection.hidden = true;
    lockSection.hidden = false;
    setStatus(lockStatus, msg, kind);
    keyInput.focus();
  };
  const showAuthed = () => {
    lockSection.hidden = true;
    bodySection.hidden = false;
    restoreTranscriptHeight();
    inputTa.focus();
  };

  // ----- API: probe -----
  const probeKey = async (k: string): Promise<void> => {
    const res = await fetch(COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${k}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'deepseek-v4-flash',
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1,
        stream: false,
      }),
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error(`token rejected (${res.status})`);
    }
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}${txt ? `: ${txt.slice(0, 80)}` : ''}`);
    }
  };

  // ----- transcript rendering -----
  const escapeHtml = (s: string): string =>
    s.replace(/[&<>"']/g, (c) =>
      c === '&' ? '&amp;'
      : c === '<' ? '&lt;'
      : c === '>' ? '&gt;'
      : c === '"' ? '&quot;'
      : '&#39;'
    );

  const renderAll = () => {
    const visible = messages.filter((m) => m.role !== 'system');
    if (visible.length === 0) {
      transcriptEl.innerHTML = `
        <div class="chat-empty">// no messages yet — type and Send.</div>
      `;
      return;
    }
    transcriptEl.innerHTML = visible
      .map((m) => {
        const isAssist = m.role === 'assistant';
        const idx = messages.indexOf(m);
        const isArticle = articleMsgIndices.has(idx);
        const saveBtn = `<button class="chat-msg-save neon-btn ghost" type="button"
                     data-idx="${idx}">⎘ save to gist</button>`;
        const copyBtn = `<button class="chat-msg-copy" type="button"
                     data-idx="${idx}">Copy</button>`;
        const delBtn = `<button class="chat-msg-del" type="button"
                     data-idx="${idx}">×</button>`;
        const tokenBadge = isAssist
          ? `<span class="chat-msg-tokens">~${fmtTok(estimateTokensCalibrated(m.content))} tokens</span>`
          : '';
        const renderMarkdown = isAssist || isArticle;
        const bodyHtml = renderMarkdown
          ? renderChatMarkdown(m.content)
          : escapeHtml(m.content);
        const bodyClass = renderMarkdown ? 'chat-msg-body chat-msg-body-md' : 'chat-msg-body';
        return `
          <article class="chat-msg chat-msg-${m.role}" data-idx="${idx}">
            <header>
              <span>${m.role}</span>
              ${saveBtn}
            </header>
            <div class="${bodyClass}">${bodyHtml}</div>
            <footer style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              ${copyBtn}
              ${delBtn}
              ${tokenBadge}
            </footer>
          </article>`;
      })
      .join('');
    transcriptEl.scrollTop = transcriptEl.scrollHeight;
  };
  renderAll();
  updateMetrics();

  // ----- streaming send -----
  const send = async () => {
    const text = inputTa.value.trim();
    if (!text) {
      setStatus(statusEl, 'nothing to send.', 'err');
      return;
    }
    if (activeTab === 'article') {
      inputTa.value = '';
      const idx = messages.push({ role: 'user', content: text }) - 1;
      articleMsgIndices.add(idx);
      renderAll();
      updateMetrics();
      return;
    }
    if (!key) {
      showLocked();
      return;
    }
    inputTa.value = '';
    messages.push({ role: 'user', content: text });
    // Append a streaming assistant placeholder.
    const assistant: ChatMessage = { role: 'assistant', content: '' };
    messages.push(assistant);
    renderAll();
    updateMetrics();

    const transcriptMsgs: ChatMessage[] = [];
    if (params.systemPrompt.trim()) {
      transcriptMsgs.push({ role: 'system', content: params.systemPrompt });
    }
    for (const m of messages) {
      if (m === assistant) break;  // don't include the empty placeholder
      transcriptMsgs.push(m);
    }

    // Clamp max_tokens to the model's documented output ceiling. DeepSeek
    // silently caps server-side, which then truncates output mid-thought
    // and leaves the user wondering why the response stopped.
    const modelInfo = DEEPSEEK_MODELS.find((x) => x.id === params.model);
    const modelCap = modelInfo?.maxOutput ?? params.maxTokens;
    const clampedMaxTokens = Math.min(params.maxTokens, modelCap);

    const body: Record<string, unknown> = {
      model: params.model,
      messages: transcriptMsgs,
      temperature: params.temperature,
      max_tokens: clampedMaxTokens,
      stream: true,
      // Ask DeepSeek to emit a final SSE chunk carrying `usage` so we
      // can update the session token totals authoritatively.
      stream_options: { include_usage: true },
    };
    if (isV4(params.model)) {
      body.reasoning_effort = params.reasoningEffort;
      body.thinking = { type: params.thinking ? 'enabled' : 'disabled' };
    }

    logEvent('info', 'request', {
      model: params.model,
      temperature: params.temperature,
      sliderMaxTokens: params.maxTokens,
      clampedMaxTokens,
      reasoningEffort: isV4(params.model) ? params.reasoningEffort : null,
      thinking: isV4(params.model) ? params.thinking : null,
      systemPromptChars: params.systemPrompt.length,
      messageCount: transcriptMsgs.length,
      transcriptChars: transcriptMsgs.reduce((a, m) => a + m.content.length, 0),
    });

    abortCtrl = new AbortController();
    sendBtn.hidden = true;
    stopBtn.hidden = false;
    continueBtn.hidden = true;

    // Progress ticker — DeepSeek (especially reasoner / v4 + thinking) can
    // sit silent for 10–30 s before the first delta. Without feedback the
    // page looks frozen. A real progress *bar* isn't possible (no length
    // upfront), so we live-update the status pill instead.
    const startedAt = performance.now();
    let firstChunkAt: number | null = null;
    let lastFinishReason: string | null = null;
    setStatus(statusEl, `→ ${params.model} · max_tokens=${clampedMaxTokens}`);
    const tickerId = window.setInterval(() => {
      const elapsedMs = performance.now() - startedAt;
      if (elapsedMs < 600) return;  // let the request-start flash linger
      if (firstChunkAt === null) {
        const s = (elapsedMs / 1000).toFixed(1);
        const hint = elapsedMs >= 20_000 ? ' (reasoner can take 30–60 s)' : '';
        setStatus(statusEl, `connecting… ${s}s${hint}`);
      } else {
        const streamMs = performance.now() - firstChunkAt;
        const chars = assistant.content.length;
        const tps = streamMs > 250
          ? Math.round(estimateTokens(assistant.content) / (streamMs / 1000))
          : 0;
        setStatus(statusEl, `streaming · ${chars} chars · ${tps} tok/s`);
      }
    }, 250);

    let lastUsage: DeepSeekUsage | null = null;
    try {
      const res = await fetch(COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(body),
        signal: abortCtrl.signal,
      });
      const httpHeaders: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        if (/^(content-type|x-ratelimit|retry-after|x-request-id|cache-control|server)/i.test(k)) {
          httpHeaders[k] = v;
        }
      });
      logEvent(res.ok ? 'info' : 'err', 'http', {
        status: res.status,
        statusText: res.statusText,
        headers: httpHeaders,
      });
      if (res.status === 401 || res.status === 403) {
        clearKey();
        throw new Error(`token rejected (${res.status})`);
      }
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        logEvent('err', 'http-body', { body: txt.slice(0, 600) });
        throw new Error(`HTTP ${res.status}${txt ? `: ${txt.slice(0, 200)}` : ''}`);
      }
      if (!res.body) throw new Error('no response body');

      await consumeStream(
        res.body,
        (chunk) => {
          if (firstChunkAt === null) {
            firstChunkAt = performance.now();
            logEvent('info', 'first-chunk', {
              waitMs: Math.round(firstChunkAt - startedAt),
            });
          }
          assistant.content += chunk;
          logEvent('raw', 'delta', {
            chars: chunk.length,
            preview: chunk.slice(0, 80),
          });
          renderAll();
          updateMetrics();
        },
        (usage) => {
          lastUsage = usage;
          logEvent('info', 'usage', usage);
          sessionUsage.input  += usage.prompt_tokens;
          sessionUsage.output += usage.completion_tokens;
          lastPromptTokens     = usage.prompt_tokens;
          // Calibrate the rule-of-thumb estimator from the just-sent
          // transcript so future LIVE readouts match what the API will
          // report. transcriptMsgs is the exact payload that was sent
          // (excluding the empty assistant placeholder), so we can pin
          // the scale precisely.
          const sentRaw = transcriptMsgs.reduce(
            (acc, m) => acc + estimateTokens(m.content),
            0,
          );
          if (sentRaw > 0) tokenScale = usage.prompt_tokens / sentRaw;
          updateMetrics();
          // Brief flash on the LAST pill so the user notices the value
          // landed.
          lastPillBox.classList.remove('chat-stat-flash');
          // Force reflow so re-adding the class restarts the animation.
          void lastPillBox.offsetWidth;
          lastPillBox.classList.add('chat-stat-flash');
        },
        (reason) => {
          lastFinishReason = reason;
          logEvent(reason === 'stop' ? 'info' : 'warn', 'finish_reason', { reason });
        },
        (line) => {
          logEvent('raw', 'sse', { line: line.slice(0, 300) });
        },
        (line, err) => {
          logEvent('warn', 'parse-fail', {
            line: line.slice(0, 200),
            err: err instanceof Error ? err.message : String(err),
          });
        },
      );
      // finish_reason wasn't 'stop' → tell the user *why* the response
      // ended. This is the fix for the "stopped early" bug: previously
      // the UI showed ✓ done regardless of finish_reason.
      if (lastFinishReason === 'length') {
        setStatus(
          statusEl,
          '⚠ truncated (max_tokens reached) — click Continue to resume',
          'err',
        );
        continueBtn.hidden = false;
      } else if (lastFinishReason === 'content_filter') {
        setStatus(statusEl, '⚠ filtered by content policy', 'err');
      } else if (lastFinishReason && lastFinishReason !== 'stop') {
        setStatus(statusEl, `⚠ ${lastFinishReason}`, 'err');
      } else {
        setStatus(statusEl, '✓ done', 'ok');
      }
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === 'AbortError';
      if (aborted) {
        setStatus(statusEl, '× stopped', 'err');
        logEvent('warn', 'aborted', { reason: 'user pressed Stop' });
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        setStatus(statusEl, `× ${msg}`, 'err');
        logEvent('err', 'send-error', { message: msg });
        if (/401|403|rejected/i.test(msg)) {
          showLocked(`× ${msg} — re-enter key`, 'err');
        }
      }
    } finally {
      window.clearInterval(tickerId);
      logEvent('info', 'end', {
        elapsedMs: Math.round(performance.now() - startedAt),
        firstChunkMs: firstChunkAt
          ? Math.round(firstChunkAt - startedAt) : null,
        finalChars: assistant.content.length,
        finishReason: lastFinishReason,
      });
      diagnose(
        lastFinishReason,
        lastUsage,
        assistant.content.length,
        clampedMaxTokens,
        text,
      );
      sendBtn.hidden = false;
      stopBtn.hidden = true;
      abortCtrl = null;
      // Drop the assistant message if it's still empty (probe failed
      // before any content streamed).
      if (assistant.content === '') {
        const idx = messages.indexOf(assistant);
        if (idx >= 0) messages.splice(idx, 1);
        renderAll();
      }
    }
  };

  // SSE-style line parser. DeepSeek's stream emits `data: {…}\n\n` chunks
  // matching the OpenAI streaming protocol. `[DONE]` ends the stream.
  async function consumeStream(
    stream: ReadableStream<Uint8Array>,
    onChunk: (s: string) => void,
    onUsage: (u: DeepSeekUsage) => void,
    onFinish: (reason: string) => void,
    onRaw: (line: string) => void,
    onParseFail: (line: string, err: unknown) => void,
  ): Promise<void> {
    const reader = stream.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const rawLine = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        const line = rawLine.trim();
        if (!line) continue;
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        onRaw(payload);
        if (payload === '[DONE]') return;
        let evt: unknown;
        try {
          evt = JSON.parse(payload);
        } catch (err) {
          onParseFail(payload, err);
          continue;
        }
        // Anything below this line is *not* a parse failure — keep it
        // outside the try block so renderer crashes propagate cleanly
        // instead of being relabelled as SSE parse-fails.
        const e = evt as {
          choices?: Array<{
            delta?: { content?: unknown };
            finish_reason?: unknown;
          }>;
          usage?: { total_tokens?: unknown };
        };
        const delta = e?.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          onChunk(delta);
        }
        const reason = e?.choices?.[0]?.finish_reason;
        if (typeof reason === 'string' && reason.length > 0) {
          onFinish(reason);
        }
        if (e?.usage && typeof e.usage.total_tokens === 'number') {
          onUsage(e.usage as DeepSeekUsage);
        }
      }
    }
  }

  // ----- idle → cinema (60 s of no activity hides the chat) -----
  // The chat modal stays mounted; `body.cinema` hides it via CSS, so
  // closures (messages, in-flight stream, etc.) remain intact.
  let idleTimer: number | null = null;
  let restoreArmed = false;

  const onActivity = () => {
    if (cinema.isOn()) return;
    resetIdle();
  };

  const onRestoreOnce = (e: Event) => {
    // Cinema's own ESC handler exits manually; don't double-fire here.
    if (e instanceof KeyboardEvent && e.key === 'Escape') return;
    removeRestoreListeners();
    if (cinema.isOn()) {
      void cinema.exit();
      // Re-pause scene now that we're back to chat.
      scene.paused = true;
      resetIdle();
    }
  };

  const armRestoreListeners = () => {
    if (restoreArmed) return;
    restoreArmed = true;
    window.addEventListener('pointermove', onRestoreOnce, { capture: true });
    window.addEventListener('pointerdown', onRestoreOnce, { capture: true });
    window.addEventListener('keydown', onRestoreOnce, { capture: true });
  };

  const removeRestoreListeners = () => {
    if (!restoreArmed) return;
    restoreArmed = false;
    window.removeEventListener('pointermove', onRestoreOnce, { capture: true });
    window.removeEventListener('pointerdown', onRestoreOnce, { capture: true });
    window.removeEventListener('keydown', onRestoreOnce, { capture: true });
  };

  const onIdleTimeout = () => {
    if (!modal.classList.contains('open')) return;
    if (cinema.isOn()) return;
    // Resume scene rendering with default spin rate for cinema.
    scene.paused = false;
    scene.angleZWRate = 0.40;
    void cinema.enter();
    armRestoreListeners();
  };

  const resetIdle = () => {
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = window.setTimeout(onIdleTimeout, IDLE_MS);
  };

  const startIdleTracking = () => {
    resetIdle();
    ACTIVITY_EVENTS.forEach((evt) =>
      window.addEventListener(evt, onActivity, { passive: true }),
    );
    inputTa.addEventListener('input', onActivity);
  };

  const stopIdleTracking = () => {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    ACTIVITY_EVENTS.forEach((evt) =>
      window.removeEventListener(evt, onActivity),
    );
    inputTa.removeEventListener('input', onActivity);
    removeRestoreListeners();
  };

  const closeModal = () => {
    modal.classList.remove('open');
    stopIdleTracking();
    // Unpause scene and restore previous spin rate.
    scene.paused = false;
    scene.angleZWRate = prevAngleZWRate;
  };

  // ----- wire-up -----
  closeBtn.addEventListener('click', closeModal);

  keySaveBtn.addEventListener('click', async () => {
    const v = keyInput.value.trim();
    if (!v) {
      setStatus(lockStatus, 'paste a key first', 'err');
      return;
    }
    setStatus(lockStatus, 'probing key…');
    try {
      await probeKey(v);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(lockStatus, `× ${msg}`, 'err');
      return;
    }
    keyInput.value = '';
    key = v;
    persistKey(v);
    showAuthed();
  });
  keyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      keySaveBtn.click();
    }
  });

  modelSel.addEventListener('change', () => {
    params.model = modelSel.value;
    modelBadge.textContent = params.model;
    refreshV4Visibility();
    updateMaxTokensRange();
    updateMetrics();
  });
  tempInput.addEventListener('input', () => {
    params.temperature = Number(tempInput.value);
    tempOut.textContent = params.temperature.toFixed(2);
  });
  maxTokInput.addEventListener('input', () => {
    params.maxTokens = Number(maxTokInput.value);
    maxTokOut.textContent = String(params.maxTokens);
  });
  reasonSel.addEventListener('change', () => {
    params.reasoningEffort = reasonSel.value as 'low' | 'medium' | 'high';
  });
  thinkingChk.addEventListener('change', () => {
    params.thinking = thinkingChk.checked;
  });
  systemTa.addEventListener('input', () => {
    params.systemPrompt = systemTa.value;
    updateMetrics();
  });

  clearBtn.addEventListener('click', () => {
    if (abortCtrl) {
      abortCtrl.abort();
    }
    continueBtn.hidden = true;
    messages.length = 0;
    articleMsgIndices.clear();
    sessionUsage.input = 0;
    sessionUsage.output = 0;
    lastPromptTokens = 0;
    tokenScale = 1;
    renderAll();
    updateMetrics();
    setStatus(statusEl, 'conversation cleared.', 'ok');
  });
  forgetBtn.addEventListener('click', () => {
    if (abortCtrl) abortCtrl.abort();
    clearKey();
    messages.length = 0;
    articleMsgIndices.clear();
    renderAll();
    showLocked('key removed from this device.', 'ok');
  });

  sendBtn.addEventListener('click', () => void send());
  stopBtn.addEventListener('click', () => {
    if (abortCtrl) abortCtrl.abort();
  });
  continueBtn.addEventListener('click', () => {
    continueBtn.hidden = true;
    inputTa.value = 'Continue from where you stopped.';
    void send();
  });

  // ----- gist integration -----
  const appendToInput = (text: string) => {
    if (!text) return;
    inputTa.value = inputTa.value
      ? `${inputTa.value}\n\n${text}`
      : text;
    inputTa.focus();
  };

  async function authGistAndAdvance(token: string, persist: boolean) {
    setStatus(gistStatus, 'probing token…');
    try {
      gistLogin = await probePat(token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(gistStatus, `× ${msg}`, 'err');
      return;
    }
    gistPat = token;
    if (persist) persistGistPat(token);
    const stored = gistId ?? loadStoredGistId();
    if (stored) {
      gistId = stored;
      showGistActive(gistLogin);
      return;
    }
    showGistPicker();
    await populateGistList();
  }

  gistUnlockBtn.addEventListener('click', () => {
    const v = gistPatInput.value.trim();
    if (!v) {
      setStatus(gistStatus, 'paste a token first', 'err');
      return;
    }
    gistPatInput.value = '';
    void authGistAndAdvance(v, true);
  });
  gistPatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      gistUnlockBtn.click();
    }
  });

  gistUseBtn.addEventListener('click', () => {
    const id = gistSelect.value;
    if (!id) return;
    gistId = id;
    persistGistId(id);
    showGistActive(gistLogin ?? '');
  });

  gistNewBtn.addEventListener('click', async () => {
    if (!gistPat) return;
    setStatus(gistPickStatus, 'creating gist…');
    try {
      const g = await createGist(gistPat, DEFAULT_GIST_FILENAME, DEFAULT_GIST_DESCRIPTION);
      gistId = g.id;
      persistGistId(g.id);
      setStatus(gistPickStatus, `✓ created`, 'ok');
      showGistActive(gistLogin ?? '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(gistPickStatus, `× ${msg}`, 'err');
    }
  });

  gistSwitchBtn.addEventListener('click', async () => {
    clearGistId();
    showGistPicker();
    await populateGistList();
  });

  loadAllBtn.addEventListener('click', async () => {
    if (!gistPat || !gistId) return;
    setStatus(statusEl, 'loading gist…');
    try {
      const all = await fetchAllComments(gistPat, gistId);
      if (all.length === 0) {
        setStatus(statusEl, 'no comments yet', 'err');
        return;
      }
      const joined = all.map((e) => e.body).join('\n\n---\n\n');
      appendToInput(joined);
      setStatus(statusEl, `✓ loaded ${all.length} entries`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(statusEl, `× ${msg}`, 'err');
      if (/404/.test(msg)) {
        clearGistId();
        showGistPicker(`× selected gist no longer exists — pick another`, 'err');
        await populateGistList();
      }
    }
  });

  loadLastBtn.addEventListener('click', async () => {
    if (!gistPat || !gistId) return;
    setStatus(statusEl, 'loading latest…');
    try {
      const all = await fetchAllComments(gistPat, gistId);
      if (all.length === 0) {
        setStatus(statusEl, 'no comments yet', 'err');
        return;
      }
      appendToInput(all[0].body);
      setStatus(statusEl, `✓ loaded #${all[0].id}`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(statusEl, `× ${msg}`, 'err');
      if (/404/.test(msg)) {
        clearGistId();
        showGistPicker(`× selected gist no longer exists — pick another`, 'err');
        await populateGistList();
      }
    }
  });

  gistForgetBtn.addEventListener('click', () => {
    clearGistPat();
    clearGistId();
    showGistLocked('gist token removed.', 'ok');
  });

  // Save-to-gist + copy on assistant bubbles (event delegation).
  transcriptEl.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;

    // Copy button — any message
    if (target.classList.contains('chat-msg-copy')) {
      const idxStr = target.getAttribute('data-idx');
      if (idxStr === null) return;
      const idx = Number(idxStr);
      const msg = messages[idx];
      if (!msg) return;
      try {
        await navigator.clipboard.writeText(msg.content);
        target.textContent = 'Copied';
        target.classList.add('copied');
        setTimeout(() => {
          target.textContent = 'Copy';
          target.classList.remove('copied');
        }, 1500);
      } catch { /* clipboard denied */ }
      return;
    }

    // Save-to-gist button — any message
    if (target.classList.contains('chat-msg-save')) {
      if (!gistPat || !gistId) {
        setStatus(statusEl, 'activate gist first', 'err');
        gistDetails.open = true;
        return;
      }
      const idxStr = target.getAttribute('data-idx');
      if (idxStr === null) return;
      const idx = Number(idxStr);
      const msg = messages[idx];
      if (!msg) return;
      const btn = target as HTMLButtonElement;
      btn.disabled = true;
      const orig = btn.textContent;
      btn.textContent = '…saving';
      setStatus(statusEl, 'saving to gist…');
      try {
        const created = await postComment(gistPat, gistId, msg.content);
        setStatus(statusEl, `✓ saved to gist (#${created.id})`, 'ok');
      } catch (err) {
        const m = err instanceof Error ? err.message : String(err);
        setStatus(statusEl, `× ${m}`, 'err');
        if (/404/.test(m)) {
          clearGistId();
          showGistPicker(`× selected gist no longer exists — pick another`, 'err');
          await populateGistList();
        }
      } finally {
        btn.textContent = orig;
        btn.disabled = false;
      }
      return;
    }

    // Delete button — any message
    if (target.classList.contains('chat-msg-del')) {
      if (abortCtrl) {
        setStatus(statusEl, 'cannot delete while streaming', 'err');
        return;
      }
      const idxStr = target.getAttribute('data-idx');
      if (idxStr === null) return;
      const idx = Number(idxStr);
      if (!messages[idx]) return;
      messages.splice(idx, 1);
      renderAll();
      updateMetrics();
    }
  });
  inputTa.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void send();
    }
  });
  inputTa.addEventListener('input', updateMetrics);

  // Input copy button
  inputCopyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(inputTa.value);
      inputCopyBtn.textContent = 'Copied';
      inputCopyBtn.classList.add('copied');
      setTimeout(() => {
        inputCopyBtn.textContent = 'Copy';
        inputCopyBtn.classList.remove('copied');
      }, 1500);
    } catch { /* clipboard denied */ }
  });

  // File upload
  fileBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    // Validate size (5 MB max)
    if (file.size > 5 * 1024 * 1024) {
      setStatus(fileStatus, 'file too large (max 5 MB)', 'err');
      fileInput.value = '';
      return;
    }
    // Validate text MIME or extension
    const textTypes = /^(text\/|application\/json|application\/xml|application\/x-yaml|application\/javascript|application\/typescript)/;
    if (!textTypes.test(file.type) && file.type !== '') {
      setStatus(fileStatus, 'not a recognized text file', 'err');
      fileInput.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      let text = reader.result as string;
      // Security: strip null bytes
      if (text.indexOf('\0') !== -1) {
        setStatus(fileStatus, 'binary content rejected', 'err');
        fileInput.value = '';
        return;
      }
      if (!text.trim()) {
        setStatus(fileStatus, 'file is empty', 'err');
        fileInput.value = '';
        return;
      }
      // Truncate at 500 KB to avoid DOM bloat
      const MAX = 500_000;
      const truncated = text.length > MAX;
      if (truncated) text = text.slice(0, MAX);
      appendToInput(text);
      const kb = (text.length / 1024).toFixed(1);
      setStatus(fileStatus, `✓ loaded ${kb} kB${truncated ? ' (truncated)' : ''}`, 'ok');
      updateMetrics();
      fileInput.value = '';
    };
    reader.onerror = () => {
      setStatus(fileStatus, 'failed to read file', 'err');
      fileInput.value = '';
    };
    reader.readAsText(file);
  });

  // Copy entire chat
  copyAllBtn.addEventListener('click', async () => {
    const visible = messages.filter((m) => m.role !== 'system');
    if (visible.length === 0) {
      setStatus(statusEl, 'nothing to copy', 'err');
      return;
    }
    const text = visible
      .map((m) => `${m.role}: ${m.content}`)
      .join('\n\n---\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setStatus(statusEl, `✓ copied ${visible.length} messages`, 'ok');
    } catch {
      setStatus(statusEl, 'clipboard access denied', 'err');
    }
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  window.addEventListener('keydown', (e) => {
    if (
      e.key === 'Escape' &&
      !e.shiftKey &&
      modal.classList.contains('open') &&
      !cinema.isOn()
    ) {
      e.preventDefault();
      closeModal();
    }
  });

  // ----- open hook -----
  scene.onCellClickLeft((cellId) => {
    if (cellId !== TARGET_CELL) return;
    if (modal.classList.contains('open')) return;
    modal.classList.add('open');
    // Pause the 120-cell rendering to save resources while chatting.
    prevAngleZWRate = scene.angleZWRate;
    scene.paused = true;
    const stored = key ?? loadStoredKey();
    if (stored) {
      key = stored;
      showAuthed();
    } else {
      showLocked();
    }
    // Restore gist sub-panel state independently of DeepSeek auth.
    const storedGistPat = gistPat ?? loadStoredGistPat();
    const storedGistId = gistId ?? loadStoredGistId();
    if (storedGistPat && storedGistId) {
      gistPat = storedGistPat;
      gistId = storedGistId;
      // Probe lazily on first user action; first failed gist call
      // recovers via 401/404 paths.
      gistLock.hidden = true;
      gistPick.hidden = true;
      gistActive.hidden = false;
      gistUserEl.textContent = '@authed';
      modal.classList.add('chat-modal--gist-on');
    } else if (storedGistPat) {
      // Have PAT but no gist id — go to picker.
      gistPat = storedGistPat;
      showGistPicker();
      void populateGistList();
    } else {
      showGistLocked();
    }
    startIdleTracking();
  });
}
