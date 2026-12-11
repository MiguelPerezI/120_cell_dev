// Floating drag-radius label for DodecScene. Appears near the cursor during an
// active emission drag, showing the current inversion sphere radius to 3 decimal
// places. Same SVG overlay pattern as DodecHudAnnotation — reuses .hud-label-bg
// and .hud-label-text CSS classes for visual consistency.

import type { DodecScene } from '../scene/DodecScene';

const SVG_NS = 'http://www.w3.org/2000/svg';

const LABEL_PAD_X = 10;
const LABEL_PAD_Y = 6;
const LABEL_HEIGHT = 22;
const LABEL_OFFSET_X = 16;   // px right of cursor
const LABEL_OFFSET_Y = -32;  // px above cursor
const TINT_COLOR = '#ff8800'; // matches emission glow sprite orange

export function mountDodecDragLabel(scene: DodecScene, host: HTMLElement): void {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('id', 'drag-radius-overlay');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = [
    'position: fixed',
    'inset: 0',
    'width: 100vw',
    'height: 100vh',
    'pointer-events: none',
    'z-index: 6',
    'overflow: visible',
    'opacity: 0',
    'transition: opacity 60ms linear',
  ].join(';');

  const labelGroup = document.createElementNS(SVG_NS, 'g');
  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('class', 'hud-label-bg');
  bg.setAttribute('rx', '2');
  bg.setAttribute('height', String(LABEL_HEIGHT));

  const text = document.createElementNS(SVG_NS, 'text');
  text.setAttribute('class', 'hud-label-text');
  text.setAttribute('dominant-baseline', 'middle');

  labelGroup.appendChild(bg);
  labelGroup.appendChild(text);
  svg.appendChild(labelGroup);
  host.appendChild(svg);

  // Off-screen text measurer.
  const measure = document.createElementNS(SVG_NS, 'svg');
  measure.setAttribute('aria-hidden', 'true');
  measure.style.cssText = 'position:absolute;left:-9999px;top:-9999px;pointer-events:none';
  const measureText = document.createElementNS(SVG_NS, 'text');
  measureText.setAttribute('class', 'hud-label-text');
  measure.appendChild(measureText);
  host.appendChild(measure);

  const labelWidth = (txt: string): number => {
    measureText.textContent = txt;
    return Math.ceil(measureText.getBBox().width);
  };

  scene.onEmissionUpdate((radius, sx, sy) => {
    if (radius === null) {
      svg.style.opacity = '0';
      return;
    }

    const txt = `r=${radius.toFixed(3)}`;
    text.textContent = txt;

    const w = labelWidth(txt) + LABEL_PAD_X * 2;
    let labelX = sx + LABEL_OFFSET_X;
    const labelY = sy + LABEL_OFFSET_Y - LABEL_HEIGHT / 2;

    // Flip to left of cursor if label would overflow the right viewport edge.
    if (labelX + w > window.innerWidth) {
      labelX = sx - w - LABEL_OFFSET_X;
    }

    bg.setAttribute('x', String(labelX));
    bg.setAttribute('y', String(labelY));
    bg.setAttribute('width', String(w));
    text.setAttribute('x', String(labelX + LABEL_PAD_X));
    text.setAttribute('y', String(labelY + LABEL_HEIGHT / 2 + LABEL_PAD_Y / 2));
    text.setAttribute('text-anchor', 'start');

    svg.style.setProperty('--hud-tint', TINT_COLOR);
    svg.style.opacity = '1';
  });
}
