// Module-selection landing page that gates the app before the existing
// polytope splash screen. Shows one active card (Polytopes → splash) and
// three "coming soon" placeholders (Möbius Transformations, 3D Hyperbolic
// Sandbox, Möbius-Chess Set) with badge pulse on click.
//
// Same pattern as SplashScreen.ts: full-screen overlay with glass card +
// corner brackets, returns a handle with onProceed(cb).

import { SCHLEGEL_120_SVG } from './PolytopeThumbs';

export interface ModuleLandingHandle {
  readonly element: HTMLElement;
  onProceed(cb: (moduleId: 'polytopes' | 'hyperbolic' | 'mobius') => void): void;
}

const MOBIUS_THUMB_SVG = `
  <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="mobius-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%"   stop-color="var(--accent-cyan)" />
        <stop offset="100%" stop-color="var(--accent-2)" />
      </linearGradient>
      <linearGradient id="mobius-bg" x1="50%" y1="0%" x2="50%" y2="100%">
        <stop offset="0%"   stop-color="var(--accent-cyan)" stop-opacity="0.12" />
        <stop offset="100%" stop-color="var(--accent-2)" stop-opacity="0.06" />
      </linearGradient>
    </defs>
    <circle cx="50" cy="50" r="47" fill="url(#mobius-bg)" />
    <circle cx="50" cy="50" r="47" fill="none" stroke="var(--border-dim)" stroke-width="0.6" />
    <path d="M32,70 C12,70 12,30 32,30 C52,30 48,70 68,70 C88,70 88,30 68,30 C48,30 52,70 32,70"
          fill="none" stroke="url(#mobius-grad)" stroke-width="2.8" stroke-linecap="round"
          filter="drop-shadow(0 0 4px rgba(95,200,255,0.45))" />
  </svg>
`;

const HYPERBOLIC_THUMB_SVG = `
  <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="hyp-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%"   stop-color="var(--accent-cyan)" />
        <stop offset="100%" stop-color="var(--accent-2)" />
      </linearGradient>
    </defs>
    <!-- Poincaré disk boundary -->
    <circle cx="50" cy="50" r="46" fill="none" stroke="var(--border-dim)" stroke-width="0.7" opacity="0.9"/>
    <!-- concentric rings suggesting hyperbolic tiling -->
    <circle cx="50" cy="50" r="32" fill="none" stroke="var(--border-dim)" stroke-width="0.4" opacity="0.5"/>
    <circle cx="50" cy="50" r="18" fill="none" stroke="var(--border-dim)" stroke-width="0.5" opacity="0.55"/>
    <circle cx="50" cy="50" r="6"  fill="none" stroke="var(--border-dim)" stroke-width="0.6" opacity="0.6"/>
    <!-- radial geodesics -->
    <g opacity="0.45" stroke="var(--accent-cyan)" stroke-width="0.5">
      <line x1="50" y1="50" x2="50" y2="4" />
      <line x1="50" y1="50" x2="50" y2="96" />
      <line x1="50" y1="50" x2="4"  y2="50" />
      <line x1="50" y1="50" x2="96" y2="50" />
      <line x1="50" y1="50" x2="17.5" y2="17.5" />
      <line x1="50" y1="50" x2="82.5" y2="82.5" />
      <line x1="50" y1="50" x2="17.5" y2="82.5" />
      <line x1="50" y1="50" x2="82.5" y2="17.5" />
    </g>
    <!-- core glow -->
    <circle cx="50" cy="50" r="4" fill="var(--accent-cyan)" opacity="0.7">
      <animate attributeName="opacity" values="0.5;0.9;0.5" dur="3s" repeatCount="indefinite"/>
    </circle>
  </svg>
`;

const CHESS_THUMB_SVG = `
  <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="chess-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%"   stop-color="var(--accent-cyan)" />
        <stop offset="100%" stop-color="var(--accent-2)" />
      </linearGradient>
    </defs>
    <!-- Möbius-like band behind the knight -->
    <path d="M20,65 C35,45 65,20 80,35 C65,55 35,80 20,65"
          fill="none" stroke="var(--border-dim)" stroke-width="0.8" opacity="0.5"/>
    <!-- Knight silhouette (abstract) -->
    <path d="M42,78 L42,62 C32,60 26,48 28,36 C30,24 38,22 42,26 L42,18
             C44,18 48,18 50,18 L50,26 C54,22 60,26 62,34
             C64,44 60,54 50,58 L50,78 Z"
          fill="none" stroke="url(#chess-grad)" stroke-width="2.2"
          stroke-linejoin="round" stroke-linecap="round"
          filter="drop-shadow(0 0 4px rgba(95,200,255,0.45))"/>
    <!-- Base pedestal -->
    <line x1="34" y1="78" x2="58" y2="78" stroke="url(#chess-grad)" stroke-width="2.5"
          stroke-linecap="round" filter="drop-shadow(0 0 3px rgba(95,200,255,0.35))"/>
    <line x1="36" y1="82" x2="56" y2="82" stroke="var(--border-dim)" stroke-width="1.2"
          stroke-linecap="round" opacity="0.7"/>
  </svg>
`;

export function mountModuleLanding(host: HTMLElement): ModuleLandingHandle {
  const root = document.createElement('div');
  root.id = 'module-landing';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'landing-title');

  root.innerHTML = `
    <div class="landing-card scanlines">
      <span class="landing-corner landing-corner-tl">┌</span>
      <span class="landing-corner landing-corner-tr">┐</span>
      <span class="landing-corner landing-corner-bl">└</span>
      <span class="landing-corner landing-corner-br">┘</span>

      <header class="landing-header">
        <p class="landing-eyebrow">// SYS.LOADER</p>
        <h1 id="landing-title" class="landing-title">SELECT MODULE</h1>
      </header>

      <div class="landing-cards">
        <div class="module-card module-card-active"
             id="card-polytopes"
             role="button"
             tabindex="0"
             aria-label="Explore 4-polytopes">
          <span class="module-card-thumb">${SCHLEGEL_120_SVG}</span>
          <span class="module-card-body">
            <span class="module-card-name">4-POLYTOPES</span>
            <span class="module-card-desc">Regular convex 4-polytopes</span>
            <span class="module-card-stats">120-cell · 24-cell · 600-cell</span>
          </span>
        </div>

        <div class="module-card module-card-active"
             id="card-mobius"
             role="button"
             tabindex="0"
             aria-label="Möbius cube">
          <span class="module-card-thumb">${MOBIUS_THUMB_SVG}</span>
          <span class="module-card-body">
            <span class="module-card-name">MÖBIUS</span>
            <span class="module-card-desc">3D Cube (hexahedron)</span>
          </span>
        </div>

        <div class="module-card module-card-active"
             id="card-hyperbolic"
             role="button"
             tabindex="0"
             aria-label="3D hyperbolic sandbox">
          <span class="module-card-thumb">${HYPERBOLIC_THUMB_SVG}</span>
          <span class="module-card-body">
            <span class="module-card-name">HYPERBOLIC</span>
            <span class="module-card-desc">3D Hyperbolic Sandbox</span>
          </span>
        </div>

        <div class="module-card module-card-disabled"
             id="card-chess"
             role="button"
             tabindex="0"
             aria-disabled="true"
             aria-label="Möbius-chess set — coming soon">
          <span class="module-card-thumb">${CHESS_THUMB_SVG}</span>
          <span class="module-card-body">
            <span class="module-card-name">MÖBIUS CHESS</span>
            <span class="module-card-desc">Möbius-Chess Set</span>
          </span>
          <span class="module-card-badge" aria-hidden="true">COMING SOON</span>
        </div>
      </div>
    </div>
  `;

  host.appendChild(root);

  let proceedCb: ((moduleId: 'polytopes' | 'hyperbolic' | 'mobius') => void) | null = null;
  let leaving = false;

  const proceed = (moduleId: 'polytopes' | 'hyperbolic' | 'mobius') => {
    if (leaving) return;
    leaving = true;
    root.classList.add('leaving');
    window.setTimeout(() => {
      root.remove();
      proceedCb?.(moduleId);
    }, 320);
  };

  // Shared badge-pulse helper for disabled "coming soon" cards.
  const wireComingSoon = (cardEl: HTMLElement): void => {
    const badge = cardEl.querySelector<HTMLElement>('.module-card-badge')!;
    cardEl.addEventListener('click', () => {
      badge.classList.remove('badge-pulse');
      void badge.offsetWidth; // force reflow so animation restarts
      badge.classList.add('badge-pulse');
      window.setTimeout(() => badge.classList.remove('badge-pulse'), 800);
    });
    cardEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        cardEl.click();
      }
    });
  };

  const polytopesCard = root.querySelector<HTMLElement>('#card-polytopes')!;
  const hyperbolicCard = root.querySelector<HTMLElement>('#card-hyperbolic')!;

  const wireActiveCard = (cardEl: HTMLElement, moduleId: 'polytopes' | 'hyperbolic' | 'mobius') => {
    cardEl.addEventListener('click', () => proceed(moduleId));
    cardEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        proceed(moduleId);
      }
    });
  };

  const mobiusCard = root.querySelector<HTMLElement>('#card-mobius')!;

  wireActiveCard(polytopesCard, 'polytopes');
  wireActiveCard(mobiusCard, 'mobius');
  wireActiveCard(hyperbolicCard, 'hyperbolic');

  wireComingSoon(root.querySelector<HTMLElement>('#card-chess')!);

  // Auto-focus the Polytopes card for keyboard users.
  polytopesCard.focus();

  return {
    element: root,
    onProceed(cb) {
      proceedCb = cb;
    },
  };
}
