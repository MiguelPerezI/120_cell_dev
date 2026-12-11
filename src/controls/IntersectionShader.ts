// Injects sphere-cube intersection visualization (glowing ring + energized inside)
// into a THREE.MeshStandardMaterial via onBeforeCompile.

import * as THREE from 'three';

export interface IntersectionUniforms {
  uInvSphereCenter:         THREE.IUniform<THREE.Vector3>;
  uInvSphereRadius:         THREE.IUniform<number>;
  uRingColor:               THREE.IUniform<THREE.Color>;
  uRingThickness:           THREE.IUniform<number>;
  uInsideEmissiveColor:     THREE.IUniform<THREE.Color>;
  uInsideEmissiveIntensity: THREE.IUniform<number>;
  uBoundaryGlowColor:       THREE.IUniform<THREE.Color>;
  uBoundaryGlowIntensity:   THREE.IUniform<number>;
  uBoundaryGlowFalloff:     THREE.IUniform<number>;
}

export function createIntersectionUniforms(): IntersectionUniforms {
  return {
    uInvSphereCenter:         { value: new THREE.Vector3(0, 0, 0) },
    uInvSphereRadius:         { value: 1.0 },
    uRingColor:               { value: new THREE.Color('#00ffcc') },
    uRingThickness:           { value: 0.04 },
    uInsideEmissiveColor:     { value: new THREE.Color('#00a0e0') },
    uInsideEmissiveIntensity: { value: 2.0 },
    uBoundaryGlowColor:       { value: new THREE.Color('#00e5ff') },
    uBoundaryGlowIntensity:   { value: 3.0 },
    uBoundaryGlowFalloff:     { value: 4.0 },
  };
}

export function setupCellMatIntersection(
  cellMat: THREE.MeshStandardMaterial,
  uniforms: IntersectionUniforms,
): void {
  cellMat.onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    // --- Vertex shader: pass world position to fragment ---
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vWorldPosition;',
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n\tvec4 worldPos = modelMatrix * vec4(transformed, 1.0);\n\tvWorldPosition = worldPos.xyz;',
    );

    // --- Fragment shader: uniforms + intersection logic ---
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying vec3 vWorldPosition;
uniform vec3 uInvSphereCenter;
uniform float uInvSphereRadius;
uniform vec3 uRingColor;
uniform float uRingThickness;
uniform vec3 uInsideEmissiveColor;
uniform float uInsideEmissiveIntensity;
uniform vec3 uBoundaryGlowColor;
uniform float uBoundaryGlowIntensity;
uniform float uBoundaryGlowFalloff;`,
    );

    // Inject emissive glow just before the final colourspace conversion.
    const injection = `
  // --- sphere-cube intersection ---
  float distToCenter = length(vWorldPosition - uInvSphereCenter);

  // Ring at boundary
  float ring = smoothstep(uRingThickness, 0.0, abs(distToCenter - uInvSphereRadius));
  outgoingLight += uRingColor * ring * 2.5;

  // Inside detection with smooth transition zone
  float isInside = 1.0 - smoothstep(uInvSphereRadius - 0.02, uInvSphereRadius, distToCenter);

  // Distance from sphere wall (positive inside, zero outside)
  float distFromWall = max(0.0, uInvSphereRadius - distToCenter);

  // Boundary glow: strongest at the wall, decays exponentially inward
  float boundaryGlow = exp(-distFromWall * uBoundaryGlowFalloff) * uBoundaryGlowIntensity;

  // Combined emissive contribution
  vec3 insideGlow = uInsideEmissiveColor * uInsideEmissiveIntensity + uBoundaryGlowColor * boundaryGlow;

  // Add emissive glow on top of existing PBR lighting (preserves vertex colors underneath)
  outgoingLight += insideGlow * isInside;
`;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      injection + '\n#include <opaque_fragment>',
    );

    // Attach shared uniform references.
    Object.assign(shader.uniforms, uniforms);
  };
}
