// HUD-style hover annotation. Subscribes to Scene120Cell's hover events
// and draws an angular leader line + floating label in screen space over
// the canvas.
//
// Implementation: a single fixed-position SVG covering the viewport,
// pointer-events: none. On every hover update we just rewrite the
// polyline points and label text — SVG handles antialiasing and stroke
// glow via CSS.

import type { Scene120Cell } from '../scene/Scene120Cell';
import { VISUALS } from '../config/visuals';
import { labelFor } from '../lib/cellLabels';

const SVG_NS = 'http://www.w3.org/2000/svg';

const DEFAULT_TINT = VISUALS.palette.accentCyan;

// Leader geometry (px). Two 90° bends, total 3 segments.
const STUB = 60;        // first horizontal stub from anchor
const RISE = 50;        // vertical rise to label baseline
const TAIL = 30;        // short horizontal into label

// Label box (px).
const LABEL_PAD_X = 10;
const LABEL_PAD_Y = 6;
const LABEL_HEIGHT = 22;

export function mountHudAnnotation(scene: Scene120Cell, host: HTMLElement): void {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('id', 'hud-overlay');
  svg.setAttribute('aria-hidden', 'true');

  const polyline = document.createElementNS(SVG_NS, 'polyline');
  polyline.setAttribute('class', 'hud-leader');
  svg.appendChild(polyline);

  const anchor = document.createElementNS(SVG_NS, 'rect');
  anchor.setAttribute('class', 'hud-anchor');
  anchor.setAttribute('width', '6');
  anchor.setAttribute('height', '6');
  svg.appendChild(anchor);

  const labelGroup = document.createElementNS(SVG_NS, 'g');
  labelGroup.setAttribute('class', 'hud-label');
  const labelBg = document.createElementNS(SVG_NS, 'rect');
  labelBg.setAttribute('class', 'hud-label-bg');
  labelBg.setAttribute('rx', '2');
  labelBg.setAttribute('height', String(LABEL_HEIGHT));
  const labelText = document.createElementNS(SVG_NS, 'text');
  labelText.setAttribute('class', 'hud-label-text');
  labelText.setAttribute('dominant-baseline', 'middle');
  labelGroup.appendChild(labelBg);
  labelGroup.appendChild(labelText);
  svg.appendChild(labelGroup);

  host.appendChild(svg);

  // Off-screen helper to measure text width before rendering.
  const measure = document.createElementNS(SVG_NS, 'svg');
  measure.setAttribute('aria-hidden', 'true');
  measure.style.position = 'absolute';
  measure.style.left = '-9999px';
  measure.style.top = '-9999px';
  measure.style.pointerEvents = 'none';
  const measureText = document.createElementNS(SVG_NS, 'text');
  measureText.setAttribute('class', 'hud-label-text');
  measure.appendChild(measureText);
  host.appendChild(measure);

  const measureLabelWidth = (text: string): number => {
    measureText.textContent = text;
    const bb = measureText.getBBox();
    return Math.ceil(bb.width);
  };

  scene.onCellHover((cellId, sx, sy) => {
    if (cellId === null) {
      svg.classList.remove('visible');
      return;
    }

    const spec = scene.currentPolytope;

    // Pick label side based on cursor position (use cell centroid sx).
    const flip = sx > window.innerWidth / 2;
    const dx = flip ? -1 : 1;

    // Anchor diamond at the cell centroid (rotate via transform).
    anchor.setAttribute('x', String(sx - 3));
    anchor.setAttribute('y', String(sy - 3));
    anchor.setAttribute('transform', `rotate(45 ${sx} ${sy})`);

    // 4-point polyline (3 segments, 2 bends): centroid → stub → rise → tail.
    const p0x = sx;
    const p0y = sy;
    const p1x = sx + dx * STUB;
    const p1y = sy;
    const p2x = p1x;
    const p2y = sy - RISE;
    const p3x = p2x + dx * TAIL;
    const p3y = p2y;
    polyline.setAttribute(
      'points',
      `${p0x},${p0y} ${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y}`,
    );

    // Label box at p3, growing horizontally in the leader's direction.
    const txt = labelFor(cellId, spec);
    labelText.textContent = txt;
    const w = measureLabelWidth(txt) + LABEL_PAD_X * 2;
    const labelX = flip ? p3x - w : p3x;
    const labelY = p3y - LABEL_HEIGHT / 2;
    labelBg.setAttribute('x', String(labelX));
    labelBg.setAttribute('y', String(labelY));
    labelBg.setAttribute('width', String(w));
    labelText.setAttribute('x', String(labelX + LABEL_PAD_X));
    labelText.setAttribute('y', String(labelY + LABEL_HEIGHT / 2 + LABEL_PAD_Y / 2));
    labelText.setAttribute('text-anchor', 'start');

    // Tint based on the cell — push into a CSS custom property so the
    // stroke / glow / label can all share one knob.
    const tint = spec.specialCellColors.get(cellId) ?? DEFAULT_TINT;
    svg.style.setProperty('--hud-tint', tint);

    svg.classList.add('visible');
  });
}
