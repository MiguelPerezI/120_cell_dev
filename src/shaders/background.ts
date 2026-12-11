// Quiet dark vertical gradient. No animation, no stars — keeps focus on the
// matte cells. Colours and vignette radii come from src/config/visuals.ts via
// uniforms so a single edit there reflows the background.

export const backgroundVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

export const backgroundFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform vec2  uResolution;
  uniform vec3  uTop;
  uniform vec3  uBottom;
  uniform float uVignetteOuter;
  uniform float uVignetteInner;

  void main() {
    vec3 base = mix(uBottom, uTop, vUv.y);

    vec2 p = (vUv - 0.5) * vec2(uResolution.x / uResolution.y, 1.0);
    base *= smoothstep(uVignetteOuter, uVignetteInner, length(p));

    gl_FragColor = vec4(base, 1.0);
  }
`;
