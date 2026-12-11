// Opening splash screen. Gates the app: the scene renders behind it so the
// user sees a live preview, but no interactive input (orbit, keyboard,
// toddler mode) is attached until they click Start.
//
// The Contract control is a circular reactor dial (see buildContractDial
// at the bottom). Explode was retired from the splash and the controls
// panel — only the underlying scene.drive.explode remains.

import type { Scene120Cell } from '../scene/Scene120Cell';

export interface SplashHandle {
  readonly element: HTMLElement;
  onStart(cb: () => void): void;
}

export function mountSplashScreen(scene: Scene120Cell, host: HTMLElement): SplashHandle {
  const root = document.createElement('div');
  root.id = 'splash';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'splash-title');

  root.innerHTML = `
    <div class="splash-card scanlines">
      <span class="splash-corner splash-corner-tl">┌</span>
      <span class="splash-corner splash-corner-tr">┐</span>
      <span class="splash-corner splash-corner-bl">└</span>
      <span class="splash-corner splash-corner-br">┘</span>

      <header class="splash-hero">
        <p class="splash-eyebrow">// POLYTOPES MODULE ▮</p>
        <h1 id="splash-title" class="splash-title" data-text="120/CELL">
          <span class="splash-title-line">120</span>
          <span class="splash-title-slash">/</span>
          <span class="splash-title-line">CELL</span>
        </h1>
        <p class="splash-subtitle">HYPERDODECAHEDRON · 4-POLYTOPE</p>
      </header>

      <ul class="splash-stats" aria-label="120-cell statistics">
        <li><span class="splash-stat-num">600</span><span class="splash-stat-lbl">vertices</span></li>
        <li><span class="splash-stat-num">1200</span><span class="splash-stat-lbl">edges</span></li>
        <li><span class="splash-stat-num">720</span><span class="splash-stat-lbl">faces</span></li>
        <li><span class="splash-stat-num">120</span><span class="splash-stat-lbl">cells</span></li>
      </ul>

      <div class="splash-prose">
        <p>
          The <strong>120-cell</strong> is a 4-dimensional shape whose
          surface is built from 120 dodecahedral cells, glued together
          face-to-face — the way a dodecahedron's surface is built from
          12 pentagons.
        </p>
        <p>
          We can't see 4D directly, so this app projects the polytope
          down to 3D. In that projection, cells on the far side hide
          behind the ones in front.
        </p>
        <p>
          <strong>Contract</strong> shrinks each cell toward its own
          center, opening little gaps between neighbors so the inner
          structure becomes visible. <strong>0.35 is the recommended
          starting pose.</strong> Drag to orbit, scroll to zoom.
        </p>
      </div>

      <div class="splash-dial-wrap" aria-label="Contract control"></div>

      <button id="splash-start" class="splash-start neon-btn primary" type="button">
        <span class="splash-start-bracket">[</span>
        <span class="splash-start-label">START</span>
        <span class="splash-start-bracket">]</span>
      </button>
    </div>
  `;

  const dialWrap = root.querySelector<HTMLDivElement>('.splash-dial-wrap')!;
  dialWrap.appendChild(buildContractDial(0.35, (v) => {
    scene.drive.contract = v;
  }));

  host.appendChild(root);

  let startCb: (() => void) | null = null;

  root.querySelector<HTMLButtonElement>('#splash-start')!.addEventListener('click', () => {
    root.classList.add('leaving');
    window.setTimeout(() => {
      root.remove();
      startCb?.();
    }, 320);
  });

  return {
    element: root,
    onStart(cb) {
      startCb = cb;
    },
  };
}

// ---- Concentric ring dial ----------------------------------------------------
//
// A circular sci-fi reactor knob for Contract. The arc spans 270° (from
// 7 o'clock around to 5 o'clock). A coloured fill arc grows from the start
// of the track to the current value. Tick marks on an inner ring give a
// sense of position. Centre shows the numeric value in monospace.
//
// Interactions: pointer drag (angle from centre), mouse wheel (1 % per
// notch), Up/Down arrows when focused. All accessible.
//
// The dial sweeps in once on first reveal — handled with a CSS class on
// the wrapper that triggers a one-shot keyframe.

const DIAL_SIZE = 240;
const DIAL_R_OUTER = 100;
const DIAL_R_INNER = 80;
const DIAL_R_TICKS = 88;
const ARC_START_DEG = 135;  // 7 o'clock
const ARC_SWEEP_DEG = 270;  // up and around to 5 o'clock
const RECOMMENDED = 0.35;

function buildContractDial(initial: number, onChange: (v: number) => void): HTMLElement {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const wrap = document.createElement('div');
  wrap.className = 'contract-dial';
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'slider');
  wrap.setAttribute('aria-label', 'Contract');
  wrap.setAttribute('aria-valuemin', '0');
  wrap.setAttribute('aria-valuemax', '1');
  wrap.setAttribute('aria-valuenow', initial.toFixed(2));

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${DIAL_SIZE} ${DIAL_SIZE}`);
  svg.setAttribute('width', String(DIAL_SIZE));
  svg.setAttribute('height', String(DIAL_SIZE));
  svg.setAttribute('class', 'contract-dial-svg');

  // Defs: gradient for the active arc.
  const defs = document.createElementNS(SVG_NS, 'defs');
  defs.innerHTML = `
    <linearGradient id="contract-dial-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%"   stop-color="var(--accent)" />
      <stop offset="100%" stop-color="var(--accent-2)" />
    </linearGradient>
    <radialGradient id="contract-dial-core" cx="50%" cy="50%" r="50%">
      <stop offset="0%"   stop-color="rgba(184,119,255,0.18)" />
      <stop offset="70%"  stop-color="rgba(8,4,20,0.0)" />
    </radialGradient>
  `;
  svg.appendChild(defs);

  const cx = DIAL_SIZE / 2;
  const cy = DIAL_SIZE / 2;

  // Soft inner glow disc.
  const core = document.createElementNS(SVG_NS, 'circle');
  core.setAttribute('cx', String(cx));
  core.setAttribute('cy', String(cy));
  core.setAttribute('r',  String(DIAL_R_INNER - 4));
  core.setAttribute('fill', 'url(#contract-dial-core)');
  svg.appendChild(core);

  // Outer track (full sweep, dim).
  const track = document.createElementNS(SVG_NS, 'path');
  track.setAttribute('d', describeArc(cx, cy, DIAL_R_OUTER, ARC_START_DEG, ARC_START_DEG + ARC_SWEEP_DEG));
  track.setAttribute('class', 'contract-dial-track');
  svg.appendChild(track);

  // Active arc (filled portion).
  const active = document.createElementNS(SVG_NS, 'path');
  active.setAttribute('class', 'contract-dial-active');
  active.setAttribute('stroke', 'url(#contract-dial-grad)');
  svg.appendChild(active);

  // Ticks.
  const ticks = document.createElementNS(SVG_NS, 'g');
  ticks.setAttribute('class', 'contract-dial-ticks');
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const angle = ARC_START_DEG + ARC_SWEEP_DEG * t;
    const major = i % 5 === 0;
    const r1 = DIAL_R_TICKS - (major ? 8 : 4);
    const r2 = DIAL_R_TICKS;
    const a = polarToCartesian(cx, cy, r1, angle);
    const b = polarToCartesian(cx, cy, r2, angle);
    const line = document.createElementNS(SVG_NS, 'line');
    line.setAttribute('x1', String(a.x));
    line.setAttribute('y1', String(a.y));
    line.setAttribute('x2', String(b.x));
    line.setAttribute('y2', String(b.y));
    line.setAttribute('class', major ? 'contract-dial-tick major' : 'contract-dial-tick');
    ticks.appendChild(line);
  }
  svg.appendChild(ticks);

  // "Recommended 0.35" pulse marker.
  const recAngle = ARC_START_DEG + ARC_SWEEP_DEG * RECOMMENDED;
  const recA = polarToCartesian(cx, cy, DIAL_R_OUTER - 10, recAngle);
  const recB = polarToCartesian(cx, cy, DIAL_R_OUTER + 10, recAngle);
  const rec = document.createElementNS(SVG_NS, 'line');
  rec.setAttribute('x1', String(recA.x));
  rec.setAttribute('y1', String(recA.y));
  rec.setAttribute('x2', String(recB.x));
  rec.setAttribute('y2', String(recB.y));
  rec.setAttribute('class', 'contract-dial-rec');
  svg.appendChild(rec);

  // Knob — small glowing diamond at the active end.
  const knob = document.createElementNS(SVG_NS, 'rect');
  knob.setAttribute('class', 'contract-dial-knob');
  knob.setAttribute('width', '12');
  knob.setAttribute('height', '12');
  svg.appendChild(knob);

  // Centre text.
  const labelTop = document.createElementNS(SVG_NS, 'text');
  labelTop.setAttribute('class', 'contract-dial-label');
  labelTop.setAttribute('x', String(cx));
  labelTop.setAttribute('y', String(cy - 14));
  labelTop.setAttribute('text-anchor', 'middle');
  labelTop.textContent = 'CONTRACT';
  svg.appendChild(labelTop);

  const valueText = document.createElementNS(SVG_NS, 'text');
  valueText.setAttribute('class', 'contract-dial-value');
  valueText.setAttribute('x', String(cx));
  valueText.setAttribute('y', String(cy + 18));
  valueText.setAttribute('text-anchor', 'middle');
  svg.appendChild(valueText);

  wrap.appendChild(svg);

  const hint = document.createElement('p');
  hint.className = 'contract-dial-hint';
  hint.innerHTML = '▶ DRAG · SCROLL · ↑↓ &nbsp; · &nbsp; <span>0.35 RECOMMENDED</span>';
  wrap.appendChild(hint);

  let value = clamp01(initial);

  const apply = (v: number, fire = true) => {
    value = clamp01(v);
    valueText.textContent = value.toFixed(2);
    wrap.setAttribute('aria-valuenow', value.toFixed(2));

    const angle = ARC_START_DEG + ARC_SWEEP_DEG * value;
    const arcEnd = Math.max(ARC_START_DEG + 0.001, angle);
    active.setAttribute('d', describeArc(cx, cy, DIAL_R_OUTER, ARC_START_DEG, arcEnd));

    const knobPos = polarToCartesian(cx, cy, DIAL_R_OUTER, angle);
    knob.setAttribute('x', String(knobPos.x - 6));
    knob.setAttribute('y', String(knobPos.y - 6));
    knob.setAttribute('transform', `rotate(45 ${knobPos.x} ${knobPos.y})`);

    if (fire) onChange(value);
  };
  apply(value, true);

  // Drag handling.
  let dragging = false;

  const valueFromEvent = (clientX: number, clientY: number): number => {
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width)  * DIAL_SIZE;
    const py = ((clientY - rect.top)  / rect.height) * DIAL_SIZE;
    let deg = (Math.atan2(py - cy, px - cx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    let off = deg - ARC_START_DEG;
    if (off < 0) off += 360;
    if (off > ARC_SWEEP_DEG) {
      // Cursor outside the arc — snap to nearer endpoint.
      off = off > ARC_SWEEP_DEG + (360 - ARC_SWEEP_DEG) / 2 ? 0 : ARC_SWEEP_DEG;
    }
    return clamp01(off / ARC_SWEEP_DEG);
  };

  svg.addEventListener('pointerdown', (e) => {
    dragging = true;
    svg.setPointerCapture(e.pointerId);
    apply(valueFromEvent(e.clientX, e.clientY));
    e.preventDefault();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    apply(valueFromEvent(e.clientX, e.clientY));
  });
  const endDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    try { svg.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
  };
  svg.addEventListener('pointerup',     endDrag);
  svg.addEventListener('pointercancel', endDrag);

  wrap.addEventListener('wheel', (e) => {
    e.preventDefault();
    apply(value + (e.deltaY > 0 ? -0.01 : 0.01));
  }, { passive: false });

  wrap.addEventListener('keydown', (e) => {
    const big = e.shiftKey ? 0.10 : 0.01;
    if (e.key === 'ArrowUp'   || e.key === 'ArrowRight') { apply(value + big); e.preventDefault(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft')  { apply(value - big); e.preventDefault(); }
    if (e.key === 'Home') { apply(0);    e.preventDefault(); }
    if (e.key === 'End')  { apply(1);    e.preventDefault(); }
    if (e.key === 'r' || e.key === 'R') { apply(RECOMMENDED); e.preventDefault(); }
  });

  return wrap;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function polarToCartesian(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? 0 : 1;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}
