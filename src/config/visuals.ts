// Single source of truth for every visual tunable in the 120-Cell viewer:
// palette, fonts, lights, materials, background, special-cell colours, motion.
//
// Edit the values in this file and Vite HMR will reflow the scene + UI live.
// Keep the shape stable — the rest of the codebase imports the inner objects
// directly. Hex strings are used everywhere for human readability; helpers
// at the bottom convert them to the formats three.js / WebGL want.

import * as THREE from 'three';

export const VISUALS = {
  fonts: {
    display: "'Orbitron', 'JetBrains Mono', ui-monospace, monospace",
    body:    "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace",
  },

  palette: {
    bg:            '#05030a',
    bgPanel:       '#0c0816',
    bgGridA:       '#140a26',
    bgGridB:       '#070410',
    accentPurple:  '#b877ff',
    accentMagenta: '#ff5de8',
    accentCyan:    '#5fc8ff',
    accentLime:    '#9bff7e',
    text:          'rgba(238, 232, 255, 0.94)',
    textMuted:     'rgba(200, 190, 230, 0.55)',
    border:        'rgba(184, 119, 255, 0.35)',
    borderDim:     'rgba(184, 119, 255, 0.15)',
  },

  background: {
    top:           '#1a0e2e',
    bottom:        '#06030d',
    vignetteOuter: 1.25,
    vignetteInner: 0.35,
  },

  lights: {
    hemiSky:       '#b6c8ff',
    hemiGround:    '#190d2a',
    hemiIntensity: 0.30,
    keyColor:      '#fff6ee',
    keyIntensity:  0.85,
    keyPos:        [2.5, 3.5, 2.0] as const,
    fillColor:     '#a78bff',
    fillIntensity: 0.35,
    fillPos:       [-3.0, -1.0, -2.0] as const,
  },

  // Studio reflected by the metallic cells (see createStudioEnvironment).
  // Softbox intensities are HDR multipliers; positions are on a radius-10 dome.
  environment: {
    intensity: 0.8,
    floor:     '#06030c',
    horizon:   '#241640',
    zenith:    '#4a3b78',
    softboxes: [
      { color: '#fff3ea', intensity: 3.6, pos: [6, 7, 6]   as const, size: [6, 4] as const },
      { color: '#5fc8ff', intensity: 2.0, pos: [-8, 2, -5] as const, size: [3, 8] as const },
      { color: '#b877ff', intensity: 1.6, pos: [-7, -1, 6] as const, size: [4, 6] as const },
      { color: '#ff5de8', intensity: 1.1, pos: [3, -8, 3]  as const, size: [7, 2] as const },
    ],
  },

  // Depth cue: the far side of the polytope sinks toward this colour. The
  // band is re-centred on the orbit target every frame (updateDepthFog).
  fog: {
    color:      '#140b26',
    radius:     6,
    nearFactor: 0.25,
    farFactor:  2.6,
  },

  renderer: {
    toneMappingExposure: 1.05,
  },

  camera: {
    defaultZ:      17.93,
    minDistance:   0.01,
    maxDistance:   60,
    dampingFactor: 0.08,
  },

  cells: {
    default:     '#9999a8',
    landing115:  '#9bff7e',
    astro116:   '#f5b840',
    weather117:  '#5fc8ff',
    gCell119:    '#b878ff',
    deep118:     '#4d8cff',
    edge:        '#c7a2ff',
    edgeOpacity: 0.7,
    metalness:   0.62,
    roughness:   0.44,
    cylinderColor:        '#b877ff',
    cylinderMetalness:    0.75,
    cylinderRoughness:    0.25,
    cylinderRadiusFactor: 0.05,
    cylinderSegments:     12,
  },

  motion: {
    bootFadeMs:      700,
    scanlineSpeedMs: 6000,
    gridPanMs:       22000,
    dialSweepMs:     900,
  },
} as const;

/** Hex (#rrggbb / #rgb) → [r, g, b] in 0..1 range. */
export function hexToVec3(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3
    ? h.split('').map((c) => c + c).join('')
    : h;
  const n = parseInt(full, 16);
  return [
    ((n >> 16) & 0xff) / 255,
    ((n >>  8) & 0xff) / 255,
    ( n        & 0xff) / 255,
  ];
}

/** Hex → THREE.Color (sRGB). */
export function hexToColor3(hex: string): THREE.Color {
  return new THREE.Color(hex);
}

/** Hex → 0xRRGGBB number (for legacy three.js APIs that take a hex literal). */
export function hexToInt(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}
