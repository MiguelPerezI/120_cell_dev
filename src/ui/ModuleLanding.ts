// Landing page that gates the app. A scrolling page in three parts: a title
// block over a live line drawing of the 120-cell, the papers (content lives
// in src/data/papers.ts) with notes on how they connect, and the interactive
// models. Choosing a model fades the page out and hands over to main.ts.
//
// Returns a handle with onProceed(cb), same pattern as SplashScreen.ts.

import katex from 'katex';
import 'katex/dist/katex.min.css';
import { SCHLEGEL_120_SVG } from './PolytopeThumbs';
import { mountHeroPolytope } from './HeroPolytope';
import {
  CATEGORY_NAMES,
  OPEN_PROJECT,
  OTHER_WORK,
  THREAD,
  type Paper,
  type Project,
} from '../data/papers';

type ModuleId = 'polytopes' | 'hyperbolic' | 'mobius';

export interface ModuleLandingHandle {
  readonly element: HTMLElement;
  onProceed(cb: (moduleId: ModuleId) => void): void;
}

const AUTHOR = 'Miguel Esteban Perez Ibarra';
const GITHUB_PROFILE = 'https://github.com/MiguelPerezI';
const GITHUB_REPO = 'https://github.com/MiguelPerezI/120_cell_dev';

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

// A regular pentagon with its five diagonals: the eleven-piece dissection the
// 120-cell paper starts from. Used as the page mark and as the thread marker.
const PENTAGRAM_SVG = (() => {
  const pts = Array.from({ length: 5 }, (_, k) => {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
    return `${(50 + 46 * Math.cos(a)).toFixed(2)},${(50 + 46 * Math.sin(a)).toFixed(2)}`;
  });
  const star = [0, 2, 4, 1, 3].map((k) => pts[k]).join(' ');
  return `
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="${pts.join(' ')}" />
      <polygon points="${star}" />
    </svg>
  `;
})();

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Escape text and typeset every `$…$` span with KaTeX. */
function typeset(s: string): string {
  return s
    .split(/\$([^$]+)\$/)
    .map((part, i) =>
      i % 2 === 1 ? katex.renderToString(part, { throwOnError: false }) : escapeHtml(part),
    )
    .join('');
}

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function joinNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function paperHtml(p: Paper): string {
  const subtitle = p.subtitle
    ? `<span class="lp-paper-subtitle">${typeset(p.subtitle)}</span>`
    : '';
  const authors = p.coauthors.length ? `With ${escapeHtml(joinNames(p.coauthors))}` : 'Sole author';
  const explainer = p.explainer
    ? `<li><a href="${escapeHtml(p.explainer)}">Watch the explainer</a></li>`
    : '';
  const related = p.related
    ? `<li><a href="${escapeHtml(p.related.href)}">${escapeHtml(p.related.label)}</a></li>`
    : '';
  return `
    <article class="lp-paper">
      <div class="lp-paper-main">
        <p class="lp-paper-date"><time datetime="${p.date}">${formatDate(p.date)}</time></p>
        <h4 class="lp-paper-title">
          <a href="https://arxiv.org/abs/${p.arxiv}" rel="noopener">${typeset(p.title)}${subtitle}</a>
        </h4>
        <p class="lp-paper-summary">${typeset(p.summary)}</p>
      </div>
      <ul class="lp-paper-meta">
        <li class="lp-paper-id">arXiv:${p.arxiv}</li>
        <li>${escapeHtml(CATEGORY_NAMES[p.category] ?? p.category)}</li>
        <li>${authors}</li>
        <li><a href="https://arxiv.org/pdf/${p.arxiv}" rel="noopener">Read the PDF</a></li>${explainer}${related}
      </ul>
    </article>
  `;
}

/** Same layout as a paper: the kind of project stands where the arXiv id would. */
function projectHtml(p: Project): string {
  const subtitle = p.subtitle
    ? `<span class="lp-paper-subtitle">${typeset(p.subtitle)}</span>`
    : '';
  const items = [
    ...p.facts.map((f) => `<li>${escapeHtml(f)}</li>`),
    ...p.links.map((l) => `<li><a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a></li>`),
  ].join('');
  return `
    <article class="lp-paper">
      <div class="lp-paper-main">
        <p class="lp-paper-date">${escapeHtml(p.edition)}</p>
        <h4 class="lp-paper-title">
          <a href="${escapeHtml(p.href)}">${typeset(p.title)}${subtitle}</a>
        </h4>
        <p class="lp-paper-summary">${typeset(p.summary)}</p>
      </div>
      <ul class="lp-paper-meta">
        <li class="lp-paper-id">${escapeHtml(p.kind)}</li>${items}
      </ul>
    </article>
  `;
}

function threadHtml(): string {
  return THREAD.map((p) => {
    const carries = p.carries
      ? `<li class="lp-thread-link"><p>${typeset(p.carries)}</p></li>`
      : '';
    return `<li class="lp-thread-paper"><span class="lp-thread-node">${PENTAGRAM_SVG}</span>${paperHtml(p)}</li>${carries}`;
  }).join('');
}

export function mountModuleLanding(host: HTMLElement): ModuleLandingHandle {
  const root = document.createElement('div');
  root.id = 'module-landing';

  root.innerHTML = `
    <header class="lp-hero">
      <div class="lp-figure"><canvas aria-hidden="true"></canvas></div>

      <nav class="lp-nav lp-wrap" aria-label="Page sections">
        <span class="lp-mark">${PENTAGRAM_SVG}</span>
        <ul>
          <li><a href="#papers">Papers</a></li>
          <li><a href="#models">Models</a></li>
          <li><a href="${GITHUB_PROFILE}" rel="noopener">GitHub</a></li>
        </ul>
      </nav>

      <div class="lp-hero-body lp-wrap">
        <h1 id="landing-title" class="lp-title">The 120-cell and the arithmetic of the golden ratio</h1>
        <p class="lp-byline">${AUTHOR}</p>
        <p class="lp-abstract">${typeset(
          'Papers and interactive models on the polytopes of icosahedral symmetry: the dodecahedron, the 120-cell, and the foams and tilings built from their pieces. The geometry is computed exactly, with integers, in the golden ring $\\mathbb{Z}[\\phi]$.',
        )}</p>
        <div class="lp-actions">
          <button type="button" class="lp-button" data-open="polytopes">Open the 120-cell</button>
          <a class="lp-textlink" href="#papers">Read the papers</a>
        </div>
      </div>

      <p class="lp-caption lp-wrap">
        <span>The 120-cell: 600 vertices, 1200 edges, 720 pentagons and 120 dodecahedra, drawn from its coordinates and turning in four dimensions.</span>
      </p>
    </header>

    <section id="papers" class="lp-papers lp-wrap" aria-labelledby="lp-papers-title">
      <h2 id="lp-papers-title" class="lp-heading">Papers</h2>

      <div class="lp-group-head">
        <h3 class="lp-subheading">Four papers on the dodecahedron and the 120-cell</h3>
        <p class="lp-lead">Read in order, each one hands something to the next: a solid, its pieces, the module they live in. The notes between them say what carries over.</p>
      </div>
      <ol class="lp-thread">${threadHtml()}</ol>
      <p class="lp-note">${typeset(
        'The golden ratio $(1+\\sqrt{5})/2$ is written $\\phi$ in the 120-cell paper and $\\tau$ in the two that follow it.',
      )}</p>

      <div class="lp-group-head">
        <h3 class="lp-subheading">Three other lines of work</h3>
        <p class="lp-lead">One in probabilistic number theory, one in combinatorial topology, one in fluid dynamics. The Gilbreath paper continues work of Chase, Hunter and Tao and comes with an animated explainer. The topology paper shares its method with the geometry above: search by computer, then certify the answer exactly.</p>
      </div>
      <div class="lp-others">${OTHER_WORK.map(paperHtml).join('')}</div>

      <div class="lp-group-head">
        <h3 class="lp-subheading">An open project in topological complexity</h3>
        <p class="lp-lead">Topological complexity asks how hard it is to plan motion in a space, and the explicit covers paper above is one contribution to it. This project is meant for everyone who works in the area: a shared map of the subject that will keep growing, starting from the papers of Jesús González.</p>
      </div>
      <div class="lp-project">${projectHtml(OPEN_PROJECT)}</div>
    </section>

    <section id="models" class="lp-models" aria-labelledby="lp-models-title">
      <div class="lp-wrap">
        <h2 id="lp-models-title" class="lp-heading">Interactive models</h2>
        <p class="lp-lead">The models run in the browser. The polytopes stay in their four-dimensional coordinates and are projected to the screen as they turn.</p>

        <div class="lp-model-grid">
          <button type="button" class="lp-model" id="card-polytopes" data-open="polytopes">
            <span class="lp-model-thumb">${SCHLEGEL_120_SVG}</span>
            <span class="lp-model-name">4-polytopes</span>
            <span class="lp-model-desc">The 120-cell, 24-cell and 600-cell, rotated in four dimensions.</span>
            <span class="lp-model-state">Open</span>
          </button>

          <button type="button" class="lp-model" id="card-mobius" data-open="mobius">
            <span class="lp-model-thumb">${MOBIUS_THUMB_SVG}</span>
            <span class="lp-model-name">Möbius</span>
            <span class="lp-model-desc">A grid of cubes, inverted in a sphere that you steer.</span>
            <span class="lp-model-state">Open</span>
          </button>

          <button type="button" class="lp-model" id="card-hyperbolic" data-open="hyperbolic">
            <span class="lp-model-thumb">${HYPERBOLIC_THUMB_SVG}</span>
            <span class="lp-model-name">Hyperbolic</span>
            <span class="lp-model-desc">Trees of dodecahedra built by repeated sphere inversion, by hand or by script.</span>
            <span class="lp-model-state">Open</span>
          </button>

          <button type="button" class="lp-model lp-model-soon" id="card-chess" aria-disabled="true">
            <span class="lp-model-thumb">${CHESS_THUMB_SVG}</span>
            <span class="lp-model-name">Möbius chess</span>
            <span class="lp-model-desc">A chess set for Möbius geometry. Not built yet.</span>
            <span class="lp-model-state">Coming soon</span>
          </button>
        </div>
      </div>
    </section>

    <footer class="lp-footer">
      <div class="lp-wrap">
        <p class="lp-footer-name">${AUTHOR}</p>
        <ul>
          <li><a href="${GITHUB_PROFILE}" rel="noopener">GitHub profile</a></li>
          <li><a href="${GITHUB_REPO}" rel="noopener">Source code of this site</a></li>
          <li><a href="${GITHUB_REPO}/tree/main/120_cell_legacy" rel="noopener">The original C++ program</a></li>
        </ul>
        <p class="lp-footer-note">Code released under the GNU General Public License, version 3.</p>
      </div>
    </footer>
  `;

  host.appendChild(root);

  const stopHero = mountHeroPolytope(root.querySelector<HTMLCanvasElement>('.lp-figure canvas')!);

  let proceedCb: ((moduleId: ModuleId) => void) | null = null;
  let leaving = false;

  const proceed = (moduleId: ModuleId) => {
    if (leaving) return;
    leaving = true;
    root.classList.add('leaving');
    window.setTimeout(() => {
      stopHero();
      root.remove();
      proceedCb?.(moduleId);
    }, 320);
  };

  for (const el of root.querySelectorAll<HTMLElement>('[data-open]')) {
    el.addEventListener('click', () => proceed(el.dataset.open as ModuleId));
  }

  // "Coming soon" has nowhere to go: pulse its label so the click is answered.
  const soon = root.querySelector<HTMLElement>('#card-chess')!;
  const soonState = soon.querySelector<HTMLElement>('.lp-model-state')!;
  soon.addEventListener('click', () => {
    soonState.classList.remove('lp-pulse');
    void soonState.offsetWidth; // force reflow so the animation restarts
    soonState.classList.add('lp-pulse');
  });

  return {
    element: root,
    onProceed(cb) {
      proceedCb = cb;
    },
  };
}
