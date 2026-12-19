// Papers shown on the landing page. Text between $…$ is TeX and is typeset
// with KaTeX by ModuleLanding.ts; everything else is escaped as plain text.
//
// To add a paper: append an entry to THREAD (papers that build on one
// another, oldest first) or to OTHER_WORK. `carries` on a THREAD entry is the
// note drawn on the spine between that paper and the next one. OPEN_PROJECT is
// the project shown after the papers; its page lives in public/gonzalez-map/.

export interface Paper {
  /** arXiv identifier, e.g. "2610.38369". */
  arxiv: string;
  title: string;
  /** Part of the title after the colon, set smaller. */
  subtitle?: string;
  /** Date of first submission (v1), ISO yyyy-mm-dd. */
  date: string;
  /** Primary arXiv category, e.g. "math.MG". */
  category: string;
  coauthors: string[];
  summary: string;
  /** What this paper hands to the next one in the thread. */
  carries?: string;
  /** Path of an animated explainer under public/, relative to the site root. */
  explainer?: string;
  /** A further link shown with the paper, to a page under public/. */
  related?: { label: string; href: string };
}

/** An open project: a page under public/ rather than an arXiv paper. */
export interface Project {
  title: string;
  subtitle?: string;
  /** Shown where a paper shows its arXiv identifier. */
  kind: string;
  /** Shown where a paper shows its date. */
  edition: string;
  summary: string;
  /** Path of the project page under public/, relative to the site root. */
  href: string;
  facts: string[];
  links: { label: string; href: string }[];
}

export const CATEGORY_NAMES: Record<string, string> = {
  'math.MG': 'Metric geometry',
  'math.AT': 'Algebraic topology',
  'math.AP': 'Analysis of PDEs',
  'math.PR': 'Probability',
};

export const THREAD: Paper[] = [
  {
    arxiv: '2610.33975',
    title: 'A Pythagoras Tree Grown from a Dodecahedron',
    date: '2026-10-25',
    category: 'math.MG',
    coauthors: [],
    summary:
      'Bosman’s Pythagoras tree is drawn with squares, or in space with cubes. This one is built from regular dodecahedra: each carries five smaller copies, one on every edge of a single pentagonal face. The paper recovers the construction from an old Blender scene and two undocumented C++ programs, recasts it as an iterated function system, and proves that the tree never collides with itself. At scale $1/\\sqrt{5}$ the five children have exactly the surface area of their parent, and the crown is a fractal of Hausdorff dimension exactly 2.',
    carries:
      'The same solid, taken the other way. The tree grows outward from a dodecahedron along its six face axes; the next paper cuts the dodecahedron apart along the planes of its faces, and those six axes return later as the generators of the golden module.',
  },
  {
    arxiv: '2610.38369',
    title: 'The 120-Cell Dissected by the Hyperplanes of Its Final Stellation',
    subtitle:
      'the golden ring $\\mathbb{Z}[\\phi]$ as foundation, from Kramer’s seven cells to 2,455,201 cells in 338 orbits',
    date: '2026-10-28',
    category: 'math.MG',
    coauthors: ['Jaziel Flores Rodríguez'],
    summary:
      'The diagonals of a pentagon cut it into eleven pieces. The same cut on a dodecahedron gives Kramer’s seven kinds of cells. This paper defines that dissection in any dimension and carries it out on the 120-cell for the first time, with every orientation test decided by integers in the golden ring $\\mathbb{Z}[\\phi]$. In four dimensions the definition splits in two: the star cut has 2,455,201 cells in 338 orbits, and the hereditary cut has 8,161 cells in 8 orbits.',
    carries:
      'The seven kinds of cells are the pieces Goodman-Strauss’s foam is assembled from. The foam paper also goes back to four dimensions: its linear system, run on the star cut of the 120-cell, reproduces the 718 clusters of a geometric search and adds the scale $\\sqrt{5}\\,\\tau^{2}$.',
  },
  {
    arxiv: '2611.28955',
    title: 'The $\\mathbb{Z}[\\tau]$-foam',
    subtitle: 'Goodman-Strauss’s Dodecafoam as arithmetic in the icosahedral module',
    date: '2026-11-21',
    category: 'math.MG',
    coauthors: ['Jaziel Flores Rodríguez'],
    summary:
      'The Dodecafoam fills a regular dodecahedron with dodecahedral bubbles of sizes $\\tau^{-k}$. Here it is rewritten as integer arithmetic in one module of rank three, the span of the six five-fold axes. A finite linear system recovers exactly the 22 substitution rules known from a geometric search and shows that none exist at any other scale. Whether a point is the centre of a bubble is decided from at most $k+3$ exact sign vectors, without building the foam.',
    carries:
      'The same module carries the tiles. One of the modified tiles turns out to be the foam’s spike, a cell of the star cut, and all seven cells of the star cut are unions of Mosseri-Sadoc composite tiles.',
  },
  {
    arxiv: '2612.04278',
    title: 'The Mosseri-Sadoc tiles in the golden module',
    subtitle:
      'every inflation rule, an inflation matrix without a tiling, and dodecahedra that fill $\\tau^{-2}$ of space',
    date: '2026-12-02',
    category: 'math.MG',
    coauthors: ['Jaziel Flores Rodríguez'],
    summary:
      'Four composite tiles fill space with icosahedral symmetry and inflate by the golden ratio. Their inflation was known as a $4\\times4$ matrix and as one decorated rule. An exact, complete search finds every dissection behind the matrix, and shows that a matrix allowed by volume and Dehn invariant can still have no dissection at all. Exactly one rule, up to symmetry, agrees with the projection method. It puts disjoint unit dodecahedra in the tiling that occupy exactly $\\tau^{-2}$ of space.',
  },
];

export const OTHER_WORK: Paper[] = [
  {
    arxiv: '2612.17568',
    title: 'Gilbreath’s conjecture for a sieved random set',
    subtitle: 'Granville’s model',
    date: '2026-12-10',
    category: 'math.PR',
    coauthors: ['Jaziel Flores Rodríguez'],
    summary:
      'Take repeated absolute differences of the primes and every row after the first seems to begin with 1. Chase, Hunter and Tao proved the analogue almost surely for Cramér’s random model, where the gaps are independent, and left aside Granville’s refinement, which sieves out small prime factors first. This paper proves it for Granville’s model, where the gaps are dependent and some patterns are forbidden. It keeps their towers and adds a weighted tower lemma, the exact law of a gap given the later elements, and a count of twin pairs among sieve survivors. It also shows that the admissible next gaps eventually form a full interval $[0, \\sigma_n + 1]$ with $\\sigma_n \\ge c\\,n/\\log n$.',
    explainer: 'explainers/gilbreath-granville/index.html',
  },
  {
    arxiv: '2611.33804',
    title: 'Explicit covers and rigid obstructions for simplicial complexity',
    subtitle: 'from spheres to surfaces',
    date: '2026-11-25',
    category: 'math.AT',
    coauthors: ['Jaziel Flores Rodríguez'],
    summary:
      'Simplicial complexity is the combinatorial counterpart of topological complexity, the number that measures how hard motion planning is on a space. This paper bounds its strict version from both sides. Upper bounds come from explicit covers found with vertex stars, a GPU annealer and SAT. Lower bounds come from rigid subcomplexes that no cover can avoid. On the simplex boundaries that triangulate odd spheres up to dimension 19, the five-vertex Möbius band and the seven-vertex torus, the strict complexity is larger than the topological one.',
    related: {
      label: 'Simplicial complexity on the González map',
      href: 'gonzalez-map/index.html#map/1701.07612',
    },
  },
  {
    arxiv: '2609.16442',
    title: 'A Differential Algebraic Framework for Boundary Layer $\\alpha$-Models',
    date: '2026-09-14',
    category: 'math.AP',
    coauthors: ['C. Valencia-Negrete', 'J. Flores', 'M. Romero de Terreros', 'M. Favela'],
    summary:
      'A collaboration in fluid dynamics. It compares the Prandtl and Leray-$\\alpha$ boundary layers through their saturation monoids and isolates the algebraic action of the Helmholtz operator. Halting the filter at its minimum scale avoids the paradox of a solution that reaches infinite velocity in finite time, and the method gives the Taylor coefficients of the flow near the wall.',
  },
];

export const OPEN_PROJECT: Project = {
  title: 'A map of Jesús González’s papers',
  subtitle: 'topological complexity and its neighbours, 2007 to 2026',
  kind: 'Open project',
  edition: 'First edition, December 2026',
  summary:
    'Jesús González has posted 52 papers on arXiv since 2007; the most cited of them, with Basabe, Rudyak and Tamaki, studies higher topological complexity and its symmetrization. The map draws each paper as a circle, coloured by cluster and sized by citations, with a line wherever one paper continues another or shares its theme. The eight clusters run from higher and symmetric topological complexity and sectional category to projective and lens spaces, robotics and simplicial complexity, configuration spaces, graph braids, polyhedral products and embeddings. In three dimensions height is time, so the map also reads as a history of the subject. This edition shows his papers only. Results of the project that build on them will be added once they are on arXiv.',
  href: 'gonzalez-map/index.html',
  facts: ['Algebraic topology', '52 papers in eight clusters'],
  links: [
    { label: 'Open the map', href: 'gonzalez-map/index.html' },
    { label: 'All papers by cluster', href: 'gonzalez-map/index.html#papers' },
  ],
};
