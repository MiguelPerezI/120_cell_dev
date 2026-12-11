// Line drawing of the 120-cell for the landing page hero. Plain canvas 2D,
// no three.js: the 600 vertices are rotated in 4D (a double rotation in the
// xw and yz planes), projected to 3D by perspective divide along w, then to
// the screen. Edges nearer in w are drawn brighter and heavier, so the large
// outer cells read over the dense core.

import { VERTICES_4D } from '../data/vertices';

const N = VERTICES_4D.length;
const BUCKETS = 6;
const GOLD = '227, 191, 110';

/** Vertex pairs at the minimum distance — the 1200 edges. */
function findEdges(): Uint16Array {
  const dist2 = (a: number, b: number): number => {
    const p = VERTICES_4D[a];
    const q = VERTICES_4D[b];
    return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 + (p[3] - q[3]) ** 2;
  };
  let min = Infinity;
  for (let j = 1; j < N; j++) min = Math.min(min, dist2(0, j));
  const limit = min * 1.01;
  const out: number[] = [];
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      if (dist2(i, j) < limit) out.push(i, j);
    }
  }
  return Uint16Array.from(out);
}

/** Starts drawing into `canvas`; returns a function that stops it. */
export function mountHeroPolytope(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const edges = findEdges();
  const edgeCount = edges.length / 2;
  const radius = Math.hypot(...VERTICES_4D[0]);
  const eye4 = radius * 1.55; // w-distance of the 4D eye
  const eye3 = radius * 4.2;  // z-distance of the 3D eye

  // Per-frame scratch: projected x, y and rotated w for every vertex, and one
  // flat list of segment coordinates per brightness bucket.
  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const pw = new Float32Array(N);
  const segs = Array.from({ length: BUCKETS }, () => new Float32Array(edgeCount * 4));
  const fill = new Int32Array(BUCKETS);

  let size = 0;
  let dpr = 1;

  const resize = (): void => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    size = Math.round(canvas.clientWidth * dpr);
    canvas.width = size;
    canvas.height = size;
  };

  const draw = (t: number): void => {
    if (size === 0) return;
    const a = 0.62 + t * 0.085; // xw plane
    const b = 0.38 + t * 0.052; // yz plane
    const ca = Math.cos(a), sa = Math.sin(a);
    const cb = Math.cos(b), sb = Math.sin(b);
    const half = size / 2;
    const scale = (size * 0.47) / (radius * 1.62);

    for (let i = 0; i < N; i++) {
      const v = VERTICES_4D[i];
      const x = v[0] * ca - v[3] * sa;
      const w = v[0] * sa + v[3] * ca;
      const y = v[1] * cb - v[2] * sb;
      const z = v[1] * sb + v[2] * cb;
      const k4 = eye4 / (eye4 - w);
      const k3 = eye3 / (eye3 - z * k4);
      px[i] = half + x * k4 * k3 * scale;
      py[i] = half - y * k4 * k3 * scale;
      pw[i] = w;
    }

    fill.fill(0);
    for (let e = 0; e < edgeCount; e++) {
      const i = edges[2 * e];
      const j = edges[2 * e + 1];
      const near = ((pw[i] + pw[j]) / 2 + radius) / (2 * radius); // 0 far … 1 near
      const bucket = Math.min(BUCKETS - 1, Math.floor(near * BUCKETS));
      const s = segs[bucket];
      let n = fill[bucket];
      s[n++] = px[i]; s[n++] = py[i]; s[n++] = px[j]; s[n++] = py[j];
      fill[bucket] = n;
    }

    ctx.clearRect(0, 0, size, size);
    ctx.lineCap = 'round';
    for (let k = 0; k < BUCKETS; k++) {
      const near = (k + 0.5) / BUCKETS;
      ctx.strokeStyle = `rgba(${GOLD}, ${(0.13 + 0.62 * near * near).toFixed(3)})`;
      ctx.lineWidth = (0.55 + 0.75 * near) * dpr;
      ctx.beginPath();
      const s = segs[k];
      for (let n = 0; n < fill[k]; n += 4) {
        ctx.moveTo(s[n], s[n + 1]);
        ctx.lineTo(s[n + 2], s[n + 3]);
      }
      ctx.stroke();
    }
  };

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0;
  let visible = true;
  const start = performance.now();

  const frame = (now: number): void => {
    draw((now - start) / 1000);
    raf = visible && !still ? requestAnimationFrame(frame) : 0;
  };
  const kick = (): void => {
    if (raf === 0) raf = requestAnimationFrame(frame);
  };

  const sizeObserver = new ResizeObserver(() => {
    resize();
    kick();
  });
  sizeObserver.observe(canvas);

  // Stop drawing once the hero has scrolled out of view.
  const viewObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) kick();
  });
  viewObserver.observe(canvas);

  resize();
  kick();

  return () => {
    cancelAnimationFrame(raf);
    raf = 0;
    visible = false;
    sizeObserver.disconnect();
    viewObserver.disconnect();
  };
}
