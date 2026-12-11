// Metroid-style ambient text overlay shown only while cinema mode is on.
// Sparse: at most 2 tokens visible at any time, fading in/out at random
// viewport positions. Mounted as a sibling of #ui (on document.body) so
// the body.cinema #ui > * { display: none } rule doesn't sweep it away.

import type { CinemaMode } from './CinemaMode';

const TOKENS: readonly string[] = [
  '120-CELL',
  '{5,3,3}',
  'H₄ [5,3,3]',
  'CONVEX REGULAR 4-POLYTOPE',
  '600 vertices',
  '1200 edges',
  '720 pentagons',
  '120 dodecahedra',
  'VERTEX FIGURE · TETRAHEDRON',
  'PETRIE · 30-GON',
  'DUAL · 600-CELL',
  'CONVEX',
  'ISOGONAL',
  'ISOTOXAL',
  'ISOHEDRAL',
  'UNIFORM INDEX · 32',
  'COXETER · o—5—o—3—o—3—o',
  'SCHLÄFLI · {5,3,3}',
  'HYPERDODECAHEDRON',
];

const SPAWN_INTERVAL_MS = 1500;
const MAX_VISIBLE = 2;
const ANCHOR_PROB = 0.18;

export function mountCinemaShowcase(host: HTMLElement, cinema: CinemaMode): void {
  const overlay = document.createElement('div');
  overlay.id = 'cinema-showcase';
  overlay.setAttribute('aria-hidden', 'true');
  host.appendChild(overlay);

  let timer: number | undefined;

  const spawn = (): void => {
    if (overlay.children.length >= MAX_VISIBLE) return;
    const text = TOKENS[Math.floor(Math.random() * TOKENS.length)];
    const el = document.createElement('div');
    const anchor = Math.random() < ANCHOR_PROB;
    el.className = anchor ? 'cs-token cs-anchor' : 'cs-token';
    el.textContent = text;
    el.style.left = `${5 + Math.random() * 90}vw`;
    el.style.top = `${10 + Math.random() * 80}vh`;
    el.style.setProperty('--cs-dx', `${(Math.random() - 0.5) * 60}px`);
    el.style.setProperty('--cs-dy', `${(Math.random() - 0.5) * 60}px`);
    el.addEventListener('animationend', () => el.remove());
    overlay.appendChild(el);
  };

  const start = (): void => {
    if (timer !== undefined) return;
    spawn();
    timer = window.setInterval(spawn, SPAWN_INTERVAL_MS);
  };
  const stop = (): void => {
    if (timer === undefined) return;
    clearInterval(timer);
    timer = undefined;
  };

  const obs = new MutationObserver(() => {
    if (cinema.isOn()) start();
    else stop();
  });
  obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });

  if (cinema.isOn()) start();
}
