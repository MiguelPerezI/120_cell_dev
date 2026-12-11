// SVG hover annotation for the dodecahedron scene. Same leader-line +
// floating label pattern as HudAnnotation.ts, but keyed to face ids (Face-N).

import type { DodecScene } from '../scene/DodecScene';
import { VISUALS } from '../config/visuals';
import { DODEC_NUM_FACES } from '../data/dodec';

const SVG_NS = 'http://www.w3.org/2000/svg';

const STUB = 60;
const RISE = 50;
const TAIL = 30;
const LABEL_PAD_X = 10;
const LABEL_PAD_Y = 6;
const LABEL_HEIGHT = 22;

export function mountDodecHudAnnotation(scene: DodecScene, host: HTMLElement): void {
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

  // Off-screen text for measuring.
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
    return Math.ceil(measureText.getBBox().width);
  };

  scene.onFaceHover((faceId, sx, sy) => {
    if (faceId === null) {
      svg.classList.remove('visible');
      return;
    }

    const flip = sx > window.innerWidth / 2;
    const dx = flip ? -1 : 1;

    // Anchor diamond at face centroid.
    anchor.setAttribute('x', String(sx - 3));
    anchor.setAttribute('y', String(sy - 3));
    anchor.setAttribute('transform', `rotate(45 ${sx} ${sy})`);

    // Polyline: centroid → stub → rise → tail.
    const p0x = sx;
    const p0y = sy;
    const p1x = sx + dx * STUB;
    const p1y = sy;
    const p2x = p1x;
    const p2y = sy - RISE;
    const p3x = p2x + dx * TAIL;
    const p3y = p2y;
    polyline.setAttribute('points', `${p0x},${p0y} ${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y}`);

    // Label.
    const instIdx = Math.floor(faceId / DODEC_NUM_FACES);
    const localId = faceId % DODEC_NUM_FACES;
    const txt = `D${instIdx}-F${localId}`;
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

    svg.style.setProperty('--hud-tint', VISUALS.palette.accentCyan);
    svg.classList.add('visible');
  });
}
